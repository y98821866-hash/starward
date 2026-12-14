import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Blueprint,
  PartDefinition,
  PartUiCategory,
  PartVariantConfig,
  PlacedPart,
  SIZE_TIERS,
  SizeTier,
  TANK_SKINS,
  TankSkinId,
  UI_COLORS,
} from '../types';
import { useGameStore } from '../store/gameStore';
import { ALL_PARTS, PART_CATALOG, PART_UI_CATEGORIES, filterParts } from '../data/parts';
import {
  BUILDING_SPECS,
  TECH_NODE_MAP,
  getUnlockedPartIds,
  getUnlockedSizeTiers,
} from '../data/career/techTree';
import { STARTER_BLUEPRINTS } from '../data/career/starterBlueprints';
import {
  SnapCandidate,
  collectSubtreeIds,
  computeAutoFairingDimensions,
  computeBlueprintStats,
  findBestAttachmentSnap,
  rotateVec2,
} from '../engine/blueprintCalc';
import { getPartThumbnailDataUrl, renderResolvedPart } from '../renderer/partRenderer';
import { audioEngine } from '../engine/audio';
import {
  ActionIcon,
  CurrencyIcon,
  PartCategoryIcon,
} from './icons/StarwardIcons';
import { ModalDialog, SliderControl, SizeTierBadge, ToggleSwitch } from './ui/Widgets';
import { PartInspectorCard } from './PartInspectorCard';

interface DraggingPartSession {
  mode: 'new' | 'move';
  partId: string;
  variant: PartVariantConfig;
  rotation: number;
  movingRootInstanceId?: string;
  movingSubtreeOffsets?: { instanceId: string; dx: number; dy: number }[];
  pointerType: string;
  screenX: number;
  screenY: number;
  worldX: number;
  worldY: number;
  snap: SnapCandidate | null;
  overTrash: boolean;
}

interface HandleDragSession {
  instanceId: string;
  kind: 'topLength' | 'bottomLength' | 'topDiameter' | 'bottomDiameter' | 'fairingSize';
  startScreenX: number;
  startScreenY: number;
  initialVariant: PartVariantConfig;
  initialY: number;
  pushedUndo: boolean;
}

const ALL_SIZE_TIERS_ORDERED: SizeTier[] = ['XS', 'S', 'R', 'M', 'P2', 'L', 'XL', 'XXL'];

let partUidCounter = 100;
function nextInstanceId(prefix = 'inst'): string {
  partUidCounter += 1;
  return `${prefix}_${Date.now().toString(36)}_${partUidCounter}`;
}

/** 根据纵向高度智能自动编排分级（底部引擎/发射架在 Stage 0，向上逐级分离与点火） */
function autoBuildStages(parts: PlacedPart[], catalog: Record<string, PartDefinition>): string[][] {
  const stageable = parts.filter((p) => {
    const d = catalog[p.partId];
    if (!d) return false;
    const g = d.resolve(p.variant);
    return Boolean(
      g.engine ||
        d.capabilities.decoupleForceKN ||
        d.capabilities.isLaunchClamp ||
        d.capabilities.isFairing ||
        d.capabilities.parachute
    );
  });
  if (stageable.length === 0) return [[]];

  const enginesAndClamps = stageable
    .filter((p) => {
      const d = catalog[p.partId]!;
      return Boolean(d.resolve(p.variant).engine || d.capabilities.isLaunchClamp);
    })
    .sort((a, b) => a.y - b.y);

  const decouplers = stageable
    .filter((p) => Boolean(catalog[p.partId]?.capabilities.decoupleForceKN))
    .sort((a, b) => a.y - b.y);

  const fairings = stageable.filter((p) => Boolean(catalog[p.partId]?.capabilities.isFairing));
  const chutes = stageable.filter((p) => Boolean(catalog[p.partId]?.capabilities.parachute));

  // 按分离器高度切分各推进级
  const stages: string[][] = [];
  const used = new Set<string>();

  if (decouplers.length === 0) {
    const s0 = enginesAndClamps.map((p) => p.instanceId);
    s0.forEach((id) => used.add(id));
    if (s0.length > 0) stages.push(s0);
  } else {
    // 第一级：最低分离器以下（或与之侧挂）的所有发动机与夹钳
    const firstCutY = decouplers[0].y + 0.15;
    const s0 = enginesAndClamps
      .filter((p) => p.y <= firstCutY || catalog[p.partId]?.capabilities.isLaunchClamp)
      .map((p) => p.instanceId);
    s0.forEach((id) => used.add(id));
    if (s0.length > 0) stages.push(s0);

    for (let i = 0; i < decouplers.length; i++) {
      const dec = decouplers[i];
      if (used.has(dec.instanceId)) continue;
      // 同高度（±0.4m）的对称分离器归入同一级
      const sameGroupDecs = decouplers.filter(
        (d) => !used.has(d.instanceId) && Math.abs(d.y - dec.y) < 0.45
      );
      const groupIds = sameGroupDecs.map((d) => d.instanceId);
      groupIds.forEach((id) => used.add(id));

      // 如果是堆叠分离器，同时把紧邻其上方、且在下一个分离器下方的上面级发动机并入本级或下一级
      const isRadial = Boolean(catalog[dec.partId]?.capabilities.isRadialDecoupler);
      if (isRadial) {
        stages.push(groupIds);
      } else {
        const nextCutY =
          i + 1 < decouplers.length ? decouplers[i + 1].y + 0.15 : Infinity;
        const upperEngs = enginesAndClamps
          .filter((e) => !used.has(e.instanceId) && e.y > dec.y - 0.3 && e.y <= nextCutY)
          .map((e) => e.instanceId);
        upperEngs.forEach((id) => used.add(id));
        stages.push([...groupIds, ...upperEngs]);
      }
    }

    const leftoverEngs = enginesAndClamps
      .filter((e) => !used.has(e.instanceId))
      .map((e) => e.instanceId);
    if (leftoverEngs.length > 0) {
      leftoverEngs.forEach((id) => used.add(id));
      stages.push(leftoverEngs);
    }
  }

  if (fairings.length > 0) {
    stages.push(fairings.map((f) => f.instanceId));
  }
  if (chutes.length > 0) {
    stages.push(chutes.map((c) => c.instanceId));
  }

  return stages.length > 0 ? stages : [[]];
}

export const VABEditor: React.FC = () => {
  const save = useGameStore((s) => s.save);
  const bp = useGameStore((s) => s.editorBlueprint);
  const setEditorBlueprint = useGameStore((s) => s.setEditorBlueprint);
  const loadBlueprintIntoEditor = useGameStore((s) => s.loadBlueprintIntoEditor);
  const undoEditor = useGameStore((s) => s.undoEditor);
  const redoEditor = useGameStore((s) => s.redoEditor);
  const undoCount = useGameStore((s) => s.undoStack.length);
  const redoCount = useGameStore((s) => s.redoStack.length);
  const selectedId = useGameStore((s) => s.selectedInstanceId);
  const setSelectedId = useGameStore((s) => s.setSelectedInstanceId);
  const symmetryEnabled = useGameStore((s) => s.symmetryEnabled);
  const toggleSymmetry = useGameStore((s) => s.toggleSymmetry);
  const angleSnapEnabled = useGameStore((s) => s.angleSnapEnabled);
  const toggleAngleSnap = useGameStore((s) => s.toggleAngleSnap);
  const showNodes = useGameStore((s) => s.showNodes);
  const toggleShowNodes = useGameStore((s) => s.toggleShowNodes);
  const showCenters = useGameStore((s) => s.showCenters);
  const toggleShowCenters = useGameStore((s) => s.toggleShowCenters);
  const saveCurrentBlueprintToLibrary = useGameStore((s) => s.saveCurrentBlueprintToLibrary);
  const deleteSavedBlueprint = useGameStore((s) => s.deleteSavedBlueprint);
  const launchFromEditor = useGameStore((s) => s.launchFromEditor);
  const setScreen = useGameStore((s) => s.setScreen);
  const setSettingsOpen = useGameStore((s) => s.setSettingsOpen);
  const updateSettings = useGameStore((s) => s.updateSettings);
  const pushToast = useGameStore((s) => s.pushToast);

  const lang = save.settings.language;
  const isCareer = save.mode === 'career';

  // 零件库状态
  const [activeCat, setActiveCat] = useState<PartUiCategory>('command');
  const [drawerCollapsed, setDrawerCollapsed] = useState<boolean>(false);
  const [searchQuery, setSearchQuery] = useState<string>('');
  const [tierFilter, setTierFilter] = useState<SizeTier | 'all'>('all');
  const [inspectedPart, setInspectedPart] = useState<{
    part: PartDefinition;
    variant?: PartVariantConfig;
  } | null>(null);
  const [stagingCollapsed, setStagingCollapsed] = useState<boolean>(
    () => typeof window !== 'undefined' && window.innerWidth < 1160
  );
  const [linkingSourceId, setLinkingSourceId] = useState<string | null>(null);
  const [activeHandleLabel, setActiveHandleLabel] = useState<{
    sx: number;
    sy: number;
    text: string;
  } | null>(null);
  const [libraryModalOpen, setLibraryModalOpen] = useState<boolean>(false);
  const [importJsonText, setImportJsonText] = useState<string>('');

  // 画布相机：centerX (m), centerY (m), pxPerMeter
  const [camera, setCamera] = useState<{ cx: number; cy: number; scale: number }>({
    cx: 0,
    cy: 7,
    scale: 34,
  });

  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const cameraRef = useRef(camera);
  cameraRef.current = camera;

  const [dragSession, setDragSession] = useState<DraggingPartSession | null>(null);
  const dragSessionRef = useRef<DraggingPartSession | null>(null);
  dragSessionRef.current = dragSession;

  const handleDragRef = useRef<HandleDragSession | null>(null);
  const snapFlashRef = useRef<{ x: number; y: number; untilMs: number } | null>(null);

  // 多点触控手势与平移跟踪
  const pointersRef = useRef<Map<number, { x: number; y: number }>>(new Map());
  const panGestureRef = useRef<{
    active: boolean;
    lastX: number;
    lastY: number;
    pinchDist: number;
    tapCount: number;
    downAtMs: number;
    moved: boolean;
  }>({
    active: false,
    lastX: 0,
    lastY: 0,
    pinchDist: 0,
    tapCount: 0,
    downAtMs: 0,
    moved: false,
  });
  const lastBlankTapMsRef = useRef<number>(0);
  const longPressTimerRef = useRef<number | null>(null);

  const unlockedPartIds = useMemo(
    () => (isCareer ? getUnlockedPartIds(save.unlockedTechIds) : new Set(ALL_PARTS.map((p) => p.id))),
    [isCareer, save.unlockedTechIds]
  );
  const unlockedSizeTiers = useMemo(
    () =>
      isCareer
        ? new Set(getUnlockedSizeTiers(save.unlockedTechIds))
        : new Set(ALL_SIZE_TIERS_ORDERED),
    [isCareer, save.unlockedTechIds]
  );

  const filteredCatalogParts = useMemo(
    () =>
      filterParts({
        category: searchQuery.trim() ? 'all' : activeCat,
        searchQuery,
        tierFilter,
      }),
    [activeCat, searchQuery, tierFilter]
  );

  const stats = useMemo(() => computeBlueprintStats(bp, PART_CATALOG), [bp]);

  const selectedPart = useMemo(
    () => bp.parts.find((p) => p.instanceId === selectedId) ?? null,
    [bp.parts, selectedId]
  );
  const selectedDef = selectedPart ? PART_CATALOG[selectedPart.partId] ?? null : null;

  const drawerWidthPx = drawerCollapsed ? 54 : 316;
  const isSph = bp.facility === 'sph';

  // 世界坐标 <-> 屏幕画布像素坐标转换（07 §3.1：SPH 机库整体顺时针旋转 90° 横放展示，机头 +Y 朝右！）
  const worldToScreen = (wx: number, wy: number, w: number, h: number, cam = cameraRef.current) => {
    const centerScreenX = drawerWidthPx + (w - drawerWidthPx - (stagingCollapsed ? 48 : 188)) * 0.5;
    const centerScreenY = h * 0.52;
    if (bp.facility === 'sph') {
      return {
        sx: centerScreenX + (wy - cam.cy) * cam.scale,
        sy: centerScreenY + (wx - cam.cx) * cam.scale,
      };
    }
    return {
      sx: centerScreenX + (wx - cam.cx) * cam.scale,
      sy: centerScreenY - (wy - cam.cy) * cam.scale,
    };
  };

  const screenToWorld = (sx: number, sy: number, w: number, h: number, cam = cameraRef.current) => {
    const centerScreenX = drawerWidthPx + (w - drawerWidthPx - (stagingCollapsed ? 48 : 188)) * 0.5;
    const centerScreenY = h * 0.52;
    if (bp.facility === 'sph') {
      return {
        wx: cam.cx + (sy - centerScreenY) / cam.scale,
        wy: cam.cy + (sx - centerScreenX) / cam.scale,
      };
    }
    return {
      wx: cam.cx + (sx - centerScreenX) / cam.scale,
      wy: cam.cy - (sy - centerScreenY) / cam.scale,
    };
  };

  const screenDeltaToWorldDelta = (dScreenX: number, dScreenY: number, scale: number, sphMode: boolean) => {
    if (sphMode) {
      return { dwx: dScreenY / scale, dwy: dScreenX / scale };
    }
    return { dwx: dScreenX / scale, dwy: -dScreenY / scale };
  };

  const recenterCameraOnRocket = () => {
    if (bp.parts.length === 0) {
      setCamera({ cx: 0, cy: 6, scale: 34 });
      return;
    }
    let minY = Infinity;
    let maxY = -Infinity;
    for (const p of bp.parts) {
      const d = PART_CATALOG[p.partId];
      if (!d) continue;
      const g = d.resolve(p.variant);
      minY = Math.min(minY, p.y - g.height / 2);
      maxY = Math.max(maxY, p.y + g.height / 2);
    }
    const midY = (minY + maxY) / 2;
    const spanH = Math.max(6, maxY - minY + 4);
    const viewH = (window.innerHeight || 800) * 0.68;
    const fitScale = Math.max(10, Math.min(52, viewH / spanH));
    setCamera({ cx: 0, cy: midY, scale: fitScale });
  };

  // 更新某个已放置零件的 variant（同步更新其镜像对称伙伴，并自动级联重排上下连接树！）
  const updatePlacedPartVariant = (
    instanceId: string,
    updater: (prev: PartVariantConfig) => PartVariantConfig,
    pushHistory = true
  ) => {
    const target = bp.parts.find((p) => p.instanceId === instanceId);
    if (!target) return;
    const nextVariant = updater(target.variant);
    const partnerId = target.symmetryPartnerId;

    const nextParts = bp.parts.map((p) => {
      if (p.instanceId === instanceId || (partnerId && p.instanceId === partnerId)) {
        return { ...p, variant: { ...nextVariant } };
      }
      return p;
    });

    setEditorBlueprint({ ...bp, parts: nextParts }, pushHistory);
  };

  // 删除已放置零件及其子树与镜像伙伴
  const deletePlacedPartSubtree = (instanceId: string) => {
    const target = bp.parts.find((p) => p.instanceId === instanceId);
    if (!target) return;
    const toRemove = collectSubtreeIds(bp.parts, instanceId);
    if (target.symmetryPartnerId) {
      const symSub = collectSubtreeIds(bp.parts, target.symmetryPartnerId);
      symSub.forEach((id) => toRemove.add(id));
    }
    const remaining = bp.parts.filter((p) => !toRemove.has(p.instanceId));
    const nextRoot =
      bp.rootInstanceId && !toRemove.has(bp.rootInstanceId)
        ? bp.rootInstanceId
        : remaining[0]?.instanceId ?? null;
    const nextStages = bp.stages
      .map((s) => s.filter((id) => !toRemove.has(id)))
      .filter((s, idx, arr) => s.length > 0 || arr.length === 1);

    audioEngine.playPartDelete();
    setSelectedId(null);
    setEditorBlueprint(
      {
        ...bp,
        rootInstanceId: nextRoot,
        parts: remaining,
        stages: nextStages.length > 0 ? nextStages : [[]],
      },
      true
    );
  };

  // 从零件库开始拖出一个新零件
  const startDraggingNewPart = (
    def: PartDefinition,
    clientX: number,
    clientY: number,
    pointerType: string
  ) => {
    if (isCareer && !unlockedPartIds.has(def.id)) {
      const tNode = TECH_NODE_MAP[def.techNodeId];
      pushToast(
        lang === 'zh'
          ? `该零件需先在研发中心解锁「${tNode?.nameZh ?? def.techNodeId}」`
          : `Unlock "${tNode?.nameEn ?? def.techNodeId}" in R&D first`,
        'warning'
      );
      return;
    }

    const canvas = canvasRef.current;
    const w = canvas?.clientWidth || window.innerWidth;
    const h = canvas?.clientHeight || window.innerHeight;
    const touchOffsetPx = pointerType === 'touch' ? 48 : 0;
    const { wx, wy } = screenToWorld(clientX, clientY - touchOffsetPx, w, h);

    const initVariant: PartVariantConfig = { ...def.defaultVariant };
    if (isCareer && !unlockedSizeTiers.has(initVariant.tier)) {
      const avail = def.availableTiers.find((t) => unlockedSizeTiers.has(t));
      if (avail) initVariant.tier = avail;
    }

    const snap = findBestAttachmentSnap({
      blueprint: bp,
      partCatalog: PART_CATALOG,
      draggingPartId: def.id,
      draggingVariant: initVariant,
      draggingRotation: 0,
      cursorX: wx,
      cursorY: wy,
      maxSnapDistM: Math.max(0.85, 36 / cameraRef.current.scale),
    });

    setDragSession({
      mode: 'new',
      partId: def.id,
      variant: initVariant,
      rotation: snap ? snap.rotation : 0,
      pointerType,
      screenX: clientX,
      screenY: clientY,
      worldX: snap ? snap.x : wx,
      worldY: snap ? snap.y : wy,
      snap,
      overTrash: clientX < drawerWidthPx,
    });
  };

  // 全局指针移动与松手处理（支持跨出零件库抽屉无缝拖入画布 + 画布尺寸手柄实时拖拽）
  useEffect(() => {
    const onWindowPointerMove = (e: PointerEvent) => {
      // 1. 处理燃料箱/转接器/整流罩画布尺寸手柄拖拽
      const hDrag = handleDragRef.current;
      if (hDrag) {
        const target = useGameStore
          .getState()
          .editorBlueprint.parts.find((p) => p.instanceId === hDrag.instanceId);
        if (!target) return;
        const def = PART_CATALOG[target.partId];
        if (!def) return;
        const scale = cameraRef.current.scale;
        const curFacilitySph = useGameStore.getState().editorBlueprint.facility === 'sph';
        const { dwx: dxM, dwy: dyM } = screenDeltaToWorldDelta(
          e.clientX - hDrag.startScreenX,
          e.clientY - hDrag.startScreenY,
          scale,
          curFacilitySph
        );

        if ((hDrag.kind === 'topLength' || hDrag.kind === 'bottomLength') && def.adjustableLength) {
          const baseLen = hDrag.initialVariant.length ?? def.defaultVariant.length ?? 2.0;
          const rawDelta = hDrag.kind === 'topLength' ? dyM : -dyM;
          const step = def.adjustableLength.step || 0.25;
          const nextLen = Math.max(
            def.adjustableLength.min,
            Math.min(
              def.adjustableLength.max,
              Math.round((baseLen + rawDelta) / step) * step
            )
          );
          if (nextLen !== target.variant.length) {
            const curBp = useGameStore.getState().editorBlueprint;
            const partnerId = target.symmetryPartnerId;
            // 若该零件是根节点（无父零件），拉动单侧手柄时让另一端保持原地不动
            const actualDelta = nextLen - baseLen;
            const shiftRootY =
              !target.parentInstanceId
                ? hDrag.initialY + (hDrag.kind === 'topLength' ? actualDelta / 2 : -actualDelta / 2)
                : target.y;

            const nextParts = curBp.parts.map((p) => {
              if (p.instanceId === target.instanceId) {
                return {
                  ...p,
                  y: shiftRootY,
                  variant: { ...p.variant, length: Number(nextLen.toFixed(2)) },
                };
              }
              if (partnerId && p.instanceId === partnerId) {
                return {
                  ...p,
                  variant: { ...p.variant, length: Number(nextLen.toFixed(2)) },
                };
              }
              return p;
            });

            useGameStore.getState().setEditorBlueprint(
              { ...curBp, parts: nextParts },
              !hDrag.pushedUndo
            );
            hDrag.pushedUndo = true;
            const gNow = def.resolve({ ...target.variant, length: Number(nextLen.toFixed(2)) });
            setActiveHandleLabel({
              sx: e.clientX + 18,
              sy: e.clientY - 18,
              text: `Ø${gNow.width.toFixed(2)}m × ${nextLen.toFixed(2)}m | ${(gNow.dryMassKg / 1000).toFixed(2)}t dry`,
            });
          }
        } else if (
          (hDrag.kind === 'topDiameter' || hDrag.kind === 'bottomDiameter') &&
          def.adjustableTopBottomTiers
        ) {
          const allowedTiers = def.adjustableTopBottomTiers.filter(
            (t) => !isCareer || unlockedSizeTiers.has(t)
          );
          if (allowedTiers.length > 1) {
            const initTier =
              (hDrag.kind === 'topDiameter'
                ? hDrag.initialVariant.topTier
                : hDrag.initialVariant.bottomTier) ?? hDrag.initialVariant.tier;
            const initRadius = SIZE_TIERS[initTier].diameter / 2;
            const targetDiameter = Math.max(0.4, (initRadius + dxM) * 2);
            // 找最接近的合法档位
            let closest = allowedTiers[0];
            let bestDiff = Infinity;
            for (const t of allowedTiers) {
              const diff = Math.abs(SIZE_TIERS[t].diameter - targetDiameter);
              if (diff < bestDiff) {
                bestDiff = diff;
                closest = t;
              }
            }
            const curField = hDrag.kind === 'topDiameter' ? 'topTier' : 'bottomTier';
            if ((target.variant[curField] ?? target.variant.tier) !== closest) {
              const curBp = useGameStore.getState().editorBlueprint;
              const partnerId = target.symmetryPartnerId;
              const nextParts = curBp.parts.map((p) => {
                if (p.instanceId === target.instanceId || (partnerId && p.instanceId === partnerId)) {
                  const otherField = hDrag.kind === 'topDiameter' ? 'bottomTier' : 'topTier';
                  return {
                    ...p,
                    variant: {
                      ...p.variant,
                      [curField]: closest,
                      [otherField]: p.variant[otherField] ?? p.variant.tier,
                    },
                  };
                }
                return p;
              });
              audioEngine.playUiClick();
              useGameStore.getState().setEditorBlueprint(
                { ...curBp, parts: nextParts },
                !hDrag.pushedUndo
              );
              hDrag.pushedUndo = true;
            }
          }
        } else if (hDrag.kind === 'fairingSize') {
          const baseD = SIZE_TIERS[hDrag.initialVariant.tier].diameter;
          const initR = hDrag.initialVariant.fairingRadius ?? baseD * 0.55;
          const initH = hDrag.initialVariant.fairingHeight ?? baseD * 2.2;
          const nextR = Number(
            Math.max(baseD * 0.5, Math.min(baseD * 0.9, initR + dxM)).toFixed(2)
          );
          const nextH = Number(
            Math.max(baseD * 0.9, Math.min(baseD * 5.5, initH + dyM)).toFixed(2)
          );
          const curBp = useGameStore.getState().editorBlueprint;
          const nextParts = curBp.parts.map((p) =>
            p.instanceId === target.instanceId
              ? { ...p, variant: { ...p.variant, fairingRadius: nextR, fairingHeight: nextH } }
              : p
          );
          useGameStore.getState().setEditorBlueprint(
            { ...curBp, parts: nextParts },
            !hDrag.pushedUndo
          );
          hDrag.pushedUndo = true;
        }
        return;
      }

      // 2. 处理零件拖拽与实时节点吸附
      const cur = dragSessionRef.current;
      if (!cur) return;

      const canvas = canvasRef.current;
      const w = canvas?.clientWidth || window.innerWidth;
      const h = canvas?.clientHeight || window.innerHeight;
      const touchOffsetPx = cur.pointerType === 'touch' ? 48 : 0;
      const { wx, wy } = screenToWorld(e.clientX, e.clientY - touchOffsetPx, w, h);

      const curBp = useGameStore.getState().editorBlueprint;
      const excluded =
        cur.mode === 'move' && cur.movingRootInstanceId
          ? collectSubtreeIds(curBp.parts, cur.movingRootInstanceId)
          : new Set<string>();

      const rootTarget =
        cur.mode === 'move' && cur.movingRootInstanceId
          ? curBp.parts.find((p) => p.instanceId === cur.movingRootInstanceId)
          : null;
      if (rootTarget?.symmetryPartnerId) {
        collectSubtreeIds(curBp.parts, rootTarget.symmetryPartnerId).forEach((id) =>
          excluded.add(id)
        );
      }

      const snap = findBestAttachmentSnap({
        blueprint: curBp,
        partCatalog: PART_CATALOG,
        draggingPartId: cur.partId,
        draggingVariant: cur.variant,
        draggingRotation: cur.rotation,
        excludedInstanceIds: excluded,
        cursorX: wx,
        cursorY: wy,
        maxSnapDistM: Math.max(0.85, 38 / cameraRef.current.scale),
      });

      const overTrash = !drawerCollapsed && e.clientX < drawerWidthPx;
      setDragSession({
        ...cur,
        screenX: e.clientX,
        screenY: e.clientY,
        worldX: snap ? snap.x : wx,
        worldY: snap ? snap.y : wy,
        snap,
        overTrash,
      });
    };

    const onWindowPointerUp = () => {
      if (handleDragRef.current) {
        handleDragRef.current = null;
        setActiveHandleLabel(null);
        return;
      }

      const cur = dragSessionRef.current;
      if (!cur) return;
      setDragSession(null);

      const state = useGameStore.getState();
      const curBp = state.editorBlueprint;

      // 拖回零件库垃圾桶 -> 删除
      if (cur.overTrash) {
        if (cur.mode === 'move' && cur.movingRootInstanceId) {
          deletePlacedPartSubtree(cur.movingRootInstanceId);
        } else {
          audioEngine.playUiClick();
        }
        return;
      }

      const def = PART_CATALOG[cur.partId];
      if (!def) return;

      // 若是空白画布第一件零件，或者是吸附成功，或者是允许自由根放置
      if (cur.mode === 'new') {
        if (curBp.parts.length > 0 && !cur.snap) {
          state.pushToast(
            lang === 'zh'
              ? '请将新零件靠近现有火箭的绿色挂载节点或侧壁吸附连接'
              : 'Snap the part onto an available attachment node or hull surface',
            'info'
          );
          return;
        }

        const newId = nextInstanceId(def.id.toLowerCase().replace('-', '_'));
        const finalX = curBp.parts.length === 0 ? 0 : cur.snap!.x;
        const finalY =
          curBp.parts.length === 0 ? Math.max(2, def.resolve(cur.variant).height / 2 + 1.5) : cur.snap!.y;
        const finalRot = cur.snap ? cur.snap.rotation : cur.rotation;
        const finalMirrored = cur.snap ? cur.snap.mirrored : false;

        const shouldCreateMirror =
          state.symmetryEnabled &&
          cur.snap &&
          (cur.snap.snapType === 'radial' || cur.snap.snapType === 'surface') &&
          Math.abs(finalX) > 0.08;

        const mirrorId = shouldCreateMirror ? nextInstanceId('sym') : undefined;

        const primaryPart: PlacedPart = {
          instanceId: newId,
          partId: def.id,
          variant: { ...cur.variant },
          x: Number(finalX.toFixed(4)),
          y: Number(finalY.toFixed(4)),
          rotation: finalRot,
          mirrored: finalMirrored,
          symmetryPartnerId: mirrorId,
          parentInstanceId: cur.snap ? cur.snap.parentInstanceId : null,
          parentNodeId: cur.snap?.parentNodeId,
          attachedNodeId: cur.snap?.attachedNodeId,
          stageIndex: 0,
        };

        const addedParts: PlacedPart[] = [primaryPart];
        if (shouldCreateMirror && mirrorId) {
          // 如果宿主本身有对称伙伴，则对称件挂在宿主的对称伙伴上；否则挂在同一中央宿主另一侧
          const host = curBp.parts.find((p) => p.instanceId === cur.snap!.parentInstanceId);
          const mirrorParentId = host?.symmetryPartnerId ?? cur.snap!.parentInstanceId;
          addedParts.push({
            ...primaryPart,
            instanceId: mirrorId,
            x: Number((-finalX).toFixed(4)),
            rotation: -finalRot,
            mirrored: !finalMirrored,
            symmetryPartnerId: newId,
            parentInstanceId: mirrorParentId,
          });
        }

        const mergedParts = [...curBp.parts, ...addedParts];
        const nextStages = autoBuildStages(mergedParts, PART_CATALOG);

        audioEngine.playPartSnap();
        if (cur.snap) {
          snapFlashRef.current = {
            x: cur.snap.targetNodeWorldX,
            y: cur.snap.targetNodeWorldY,
            untilMs: performance.now() + 180,
          };
        }

        state.setEditorBlueprint(
          {
            ...curBp,
            rootInstanceId: curBp.rootInstanceId ?? newId,
            parts: mergedParts,
            stages: nextStages,
          },
          true
        );
        state.setSelectedInstanceId(newId);
        if (def.capabilities.isStrutOrFuelLine) {
          setLinkingSourceId(newId);
          state.pushToast(
            lang === 'zh'
              ? '已锚定起点，请点击目标舱段完成管路/撑杆连接'
              : 'Click target part to complete strut / fuel line',
            'info'
          );
        }
      } else if (cur.mode === 'move' && cur.movingRootInstanceId) {
        const rootId = cur.movingRootInstanceId;
        const rootPart = curBp.parts.find((p) => p.instanceId === rootId);
        if (!rootPart) return;

        // 如果是整船根节点且没有吸附到别处 -> 整体平移整枚火箭
        if (rootId === curBp.rootInstanceId && !cur.snap) {
          const dx = cur.worldX - rootPart.x;
          const dy = cur.worldY - rootPart.y;
          const shifted = curBp.parts.map((p) => ({
            ...p,
            x: Number((p.x + dx).toFixed(4)),
            y: Number((p.y + dy).toFixed(4)),
          }));
          state.setEditorBlueprint({ ...curBp, parts: shifted }, true);
          return;
        }

        if (!cur.snap) {
          // 未吸附到有效位置则弹回原位
          return;
        }

        const dx = cur.snap.x - rootPart.x;
        const dy = cur.snap.y - rootPart.y;
        const subtree = collectSubtreeIds(curBp.parts, rootId);
        const symPartnerId = rootPart.symmetryPartnerId;
        const symSubtree = symPartnerId
          ? collectSubtreeIds(curBp.parts, symPartnerId)
          : new Set<string>();

        const nextParts = curBp.parts.map((p) => {
          if (p.instanceId === rootId) {
            return {
              ...p,
              x: Number(cur.snap!.x.toFixed(4)),
              y: Number(cur.snap!.y.toFixed(4)),
              rotation: cur.snap!.rotation,
              mirrored: cur.snap!.mirrored,
              parentInstanceId: cur.snap!.parentInstanceId,
              parentNodeId: cur.snap!.parentNodeId,
              attachedNodeId: cur.snap!.attachedNodeId,
            };
          }
          if (subtree.has(p.instanceId)) {
            return {
              ...p,
              x: Number((p.x + dx).toFixed(4)),
              y: Number((p.y + dy).toFixed(4)),
            };
          }
          if (symPartnerId && p.instanceId === symPartnerId) {
            const host = curBp.parts.find((hp) => hp.instanceId === cur.snap!.parentInstanceId);
            return {
              ...p,
              x: Number((-cur.snap!.x).toFixed(4)),
              y: Number(cur.snap!.y.toFixed(4)),
              rotation: -cur.snap!.rotation,
              mirrored: !cur.snap!.mirrored,
              parentInstanceId: host?.symmetryPartnerId ?? cur.snap!.parentInstanceId,
            };
          }
          if (symSubtree.has(p.instanceId)) {
            return {
              ...p,
              x: Number((p.x - dx).toFixed(4)),
              y: Number((p.y + dy).toFixed(4)),
            };
          }
          return p;
        });

        audioEngine.playPartSnap();
        snapFlashRef.current = {
          x: cur.snap.targetNodeWorldX,
          y: cur.snap.targetNodeWorldY,
          untilMs: performance.now() + 180,
        };
        state.setEditorBlueprint(
          {
            ...curBp,
            parts: nextParts,
            stages: autoBuildStages(nextParts, PART_CATALOG),
          },
          true
        );
      }
    };

    window.addEventListener('pointermove', onWindowPointerMove);
    window.addEventListener('pointerup', onWindowPointerUp);
    window.addEventListener('pointercancel', onWindowPointerUp);
    return () => {
      window.removeEventListener('pointermove', onWindowPointerMove);
      window.removeEventListener('pointerup', onWindowPointerUp);
      window.removeEventListener('pointercancel', onWindowPointerUp);
    };
  }, [drawerCollapsed, drawerWidthPx, isCareer, lang, unlockedSizeTiers]);

  // 计算当前选中零件在屏幕上的直接操纵手柄坐标（长度拉伸手柄 + 顶底独立变径手柄）
  const getSelectedPartHandles = (w: number, h: number) => {
    if (!selectedPart || !selectedDef) return [];
    const geo = selectedDef.resolve(selectedPart.variant);
    const handles: {
      kind: HandleDragSession['kind'];
      sx: number;
      sy: number;
      color: string;
      label: string;
    }[] = [];

    if (selectedDef.adjustableLength) {
      const topOff = rotateVec2(0, geo.height / 2, selectedPart.rotation);
      const botOff = rotateVec2(0, -geo.height / 2, selectedPart.rotation);
      const topScr = worldToScreen(selectedPart.x + topOff.x, selectedPart.y + topOff.y, w, h);
      const botScr = worldToScreen(selectedPart.x + botOff.x, selectedPart.y + botOff.y, w, h);
      handles.push({
        kind: 'topLength',
        sx: topScr.sx,
        sy: topScr.sy - 14,
        color: UI_COLORS.accentBlue,
        label: '↕',
      });
      handles.push({
        kind: 'bottomLength',
        sx: botScr.sx,
        sy: botScr.sy + 14,
        color: UI_COLORS.accentBlue,
        label: '↕',
      });
    }

    if (selectedDef.adjustableTopBottomTiers && selectedDef.adjustableTopBottomTiers.length > 1) {
      const topTier = selectedPart.variant.topTier ?? selectedPart.variant.tier;
      const botTier = selectedPart.variant.bottomTier ?? selectedPart.variant.tier;
      const topHalfW = SIZE_TIERS[topTier].diameter / 2;
      const botHalfW = SIZE_TIERS[botTier].diameter / 2;

      const tRight = rotateVec2(topHalfW, geo.height / 2 - 0.12, selectedPart.rotation);
      const bRight = rotateVec2(botHalfW, -geo.height / 2 + 0.12, selectedPart.rotation);
      const trScr = worldToScreen(selectedPart.x + tRight.x, selectedPart.y + tRight.y, w, h);
      const brScr = worldToScreen(selectedPart.x + bRight.x, selectedPart.y + bRight.y, w, h);
      handles.push({
        kind: 'topDiameter',
        sx: trScr.sx + 16,
        sy: trScr.sy,
        color: UI_COLORS.milestoneGold,
        label: '↔',
      });
      handles.push({
        kind: 'bottomDiameter',
        sx: brScr.sx + 16,
        sy: brScr.sy,
        color: UI_COLORS.milestoneGold,
        label: '↔',
      });
    }

    if (selectedDef.capabilities.isFairing) {
      const topRight = rotateVec2(geo.width / 2, geo.height * 0.35, selectedPart.rotation);
      const fScr = worldToScreen(selectedPart.x + topRight.x, selectedPart.y + topRight.y, w, h);
      handles.push({
        kind: 'fairingSize',
        sx: fScr.sx + 16,
        sy: fScr.sy,
        color: UI_COLORS.success,
        label: '⤡',
      });
    }

    return handles;
  };

  // 画布主渲染循环（蓝图/车间背景、整枚火箭、吸附幽灵、节点圆点、三中心、尺寸手柄、左上角 2.5x 节点对齐放大镜）
  useEffect(() => {
    let rafId = 0;

    const renderSceneParts = (
      ctx: CanvasRenderingContext2D,
      pxPerMeter: number,
      nowSec: number
    ) => {
      // 1. 已放置的所有零件（整流罩在最后以半透明 0.42 绘制以便看清舱内有效载荷）
      const sortedParts = [...bp.parts].sort((a, b) => {
        const aFair = PART_CATALOG[a.partId]?.capabilities.isFairing ? 1 : 0;
        const bFair = PART_CATALOG[b.partId]?.capabilities.isFairing ? 1 : 0;
        if (aFair !== bFair) return aFair - bFair;
        const aOver = PART_CATALOG[a.partId]?.isSurfaceOverlay ? 1 : 0;
        const bOver = PART_CATALOG[b.partId]?.isSurfaceOverlay ? 1 : 0;
        return aOver - bOver;
      });

      for (const p of sortedParts) {
        const def = PART_CATALOG[p.partId];
        if (!def) continue;
        const geo = def.resolve(p.variant);
        const hasLowerChild =
          Boolean(geo.engine) &&
          bp.parts.some(
            (ch) => ch.parentInstanceId === p.instanceId && ch.parentNodeId === 'bottom'
          );
        ctx.save();
        ctx.translate(p.x, -p.y); // Canvas 屏幕 +y 朝下
        ctx.rotate(-p.rotation);
        renderResolvedPart(ctx, def, p.variant, geo, pxPerMeter, {
          mirrored: p.mirrored,
          deployProgress: p.initialDeployed ? 1 : 0,
          fairingAlpha: def.capabilities.isFairing ? 0.42 : 1.0,
          batteryRatio: 1,
          hasInterstageShroud: hasLowerChild,
          timeSec: nowSec,
        });

        // 选中零件高亮蓝框
        if (p.instanceId === selectedId) {
          ctx.strokeStyle = UI_COLORS.accentBlue;
          ctx.lineWidth = 2 / pxPerMeter;
          ctx.setLineDash([0.18, 0.12]);
          ctx.strokeRect(-geo.width / 2 - 0.06, -geo.height / 2 - 0.06, geo.width + 0.12, geo.height + 0.12);
          ctx.setLineDash([]);
        }
        ctx.restore();
      }

      // 1.5 绘制 DEC-10 外置单向燃料管路与 DEC-11 重型结构撑杆跨舱段连线 (P0-10)
      for (const p of bp.parts) {
        if (!p.targetInstanceId) continue;
        const def = PART_CATALOG[p.partId];
        const kind = def?.capabilities.isStrutOrFuelLine;
        if (!kind) continue;
        const dst = bp.parts.find((x) => x.instanceId === p.targetInstanceId);
        if (!dst) continue;
        const x1 = p.x;
        const y1 = -p.y;
        const x2 = dst.x;
        const y2 = -dst.y;
        ctx.save();
        ctx.strokeStyle = kind === 'fuelLine' ? '#F2A541' : '#A8B5C8';
        ctx.lineWidth = Math.max(0.06, 3 / pxPerMeter);
        ctx.beginPath();
        ctx.moveTo(x1, y1);
        ctx.lineTo(x2, y2);
        ctx.stroke();

        // 燃料管中间绘制流向目标的白色三角箭头
        if (kind === 'fuelLine') {
          const mx = (x1 + x2) * 0.5;
          const my = (y1 + y2) * 0.5;
          const ang = Math.atan2(y2 - y1, x2 - x1);
          const sz = Math.max(0.11, 5 / pxPerMeter);
          ctx.translate(mx, my);
          ctx.rotate(ang);
          ctx.fillStyle = '#FFF6D8';
          ctx.beginPath();
          ctx.moveTo(sz, 0);
          ctx.lineTo(-sz * 0.7, -sz * 0.65);
          ctx.lineTo(-sz * 0.7, sz * 0.65);
          ctx.closePath();
          ctx.fill();
        }
        ctx.restore();
      }

      // 2. 显示空闲挂载节点绿点
      if (showNodes || dragSessionRef.current) {
        const occupied = new Set<string>();
        for (const p of bp.parts) {
          if (p.parentInstanceId && p.parentNodeId) {
            occupied.add(`${p.parentInstanceId}:${p.parentNodeId}`);
          }
          if (p.attachedNodeId) {
            occupied.add(`${p.instanceId}:${p.attachedNodeId}`);
          }
        }
        const pulse = 1 + 0.18 * Math.sin(nowSec * 6);
        for (const p of bp.parts) {
          const def = PART_CATALOG[p.partId];
          if (!def) continue;
          const geo = def.resolve(p.variant);
          for (const n of geo.nodes) {
            if (n.type !== 'stack') continue;
            const isOcc = occupied.has(`${p.instanceId}:${n.id}`);
            const off = rotateVec2(n.x, n.y, p.rotation);
            const nx = p.x + off.x;
            const ny = -(p.y + off.y);
            const rM = Math.max(0.09, Math.min(0.24, n.diameter * 0.09)) * (isOcc ? 0.65 : pulse);

            ctx.beginPath();
            ctx.arc(nx, ny, rM, 0, Math.PI * 2);
            ctx.fillStyle = isOcc ? 'rgba(130, 155, 190, 0.35)' : 'rgba(76, 216, 132, 0.85)';
            ctx.fill();
            ctx.strokeStyle = '#FFFFFF';
            ctx.lineWidth = 1.2 / pxPerMeter;
            ctx.stroke();
          }
        }
      }

      // 3. 正在拖拽的预览零件与镜像预览
      const drag = dragSessionRef.current;
      if (drag && !drag.overTrash) {
        const dDef = PART_CATALOG[drag.partId];
        if (dDef) {
          const dGeo = dDef.resolve(drag.variant);
          ctx.save();
          ctx.globalAlpha = drag.snap ? 0.92 : 0.68;
          ctx.translate(drag.worldX, -drag.worldY);
          ctx.rotate(-drag.rotation);
          renderResolvedPart(ctx, dDef, drag.variant, dGeo, pxPerMeter, {
            mirrored: drag.snap?.mirrored ?? false,
            fairingAlpha: 0.45,
            batteryRatio: 1,
            timeSec: nowSec,
          });
          ctx.restore();

          // 镜像对称半透明预览
          if (
            symmetryEnabled &&
            drag.snap &&
            (drag.snap.snapType === 'radial' || drag.snap.snapType === 'surface') &&
            Math.abs(drag.worldX) > 0.08
          ) {
            ctx.save();
            ctx.globalAlpha = 0.72;
            ctx.translate(-drag.worldX, -drag.worldY);
            ctx.rotate(drag.rotation);
            renderResolvedPart(ctx, dDef, drag.variant, dGeo, pxPerMeter, {
              mirrored: !(drag.snap?.mirrored ?? false),
              fairingAlpha: 0.45,
              batteryRatio: 1,
              timeSec: nowSec,
            });
            ctx.restore();
          }

          // 吸附目标节点高亮光圈
          if (drag.snap) {
            ctx.beginPath();
            ctx.arc(
              drag.snap.targetNodeWorldX,
              -drag.snap.targetNodeWorldY,
              12 / pxPerMeter,
              0,
              Math.PI * 2
            );
            ctx.strokeStyle = UI_COLORS.success;
            ctx.lineWidth = 2.4 / pxPerMeter;
            ctx.stroke();
          }
        }
      }
    };

    const loop = (nowMs: number) => {
      const canvas = canvasRef.current;
      if (canvas) {
        const dpr = Math.min(2, window.devicePixelRatio || 1);
        const w = canvas.clientWidth || window.innerWidth;
        const h = canvas.clientHeight || window.innerHeight;
        if (canvas.width !== Math.round(w * dpr) || canvas.height !== Math.round(h * dpr)) {
          canvas.width = Math.round(w * dpr);
          canvas.height = Math.round(h * dpr);
        }

        const ctx = canvas.getContext('2d');
        if (ctx) {
          const nowSec = nowMs / 1000;
          const cam = cameraRef.current;
          ctx.save();
          ctx.scale(dpr, dpr);

          // 1. 背景绘制（蓝图精确工程网格 vs 总装机库钢架暖灯）
          const isHangarBg = save.settings.vabBackgroundMode === 'hangar';
          if (!isHangarBg) {
            ctx.fillStyle = '#0F1B2D';
            ctx.fillRect(0, 0, w, h);

            const tl = screenToWorld(0, 0, w, h, cam);
            const br = screenToWorld(w, h, w, h, cam);
            const minWX = Math.floor(tl.wx);
            const maxWX = Math.ceil(br.wx);
            const minWY = Math.floor(br.wy);
            const maxWY = Math.ceil(tl.wy);

            // 1m 细网格（缩放 >= 14 px/m 时显示）
            if (cam.scale >= 14) {
              ctx.strokeStyle = 'rgba(61, 165, 255, 0.09)';
              ctx.lineWidth = 1;
              ctx.beginPath();
              for (let x = minWX; x <= maxWX; x++) {
                if (x % 5 === 0) continue;
                const { sx } = worldToScreen(x, 0, w, h, cam);
                ctx.moveTo(sx, 0);
                ctx.lineTo(sx, h);
              }
              for (let y = minWY; y <= maxWY; y++) {
                if (y % 5 === 0) continue;
                const { sy } = worldToScreen(0, y, w, h, cam);
                ctx.moveTo(0, sy);
                ctx.lineTo(w, sy);
              }
              ctx.stroke();
            }

            // 5m 主工程网格线
            ctx.strokeStyle = 'rgba(61, 165, 255, 0.21)';
            ctx.lineWidth = 1;
            ctx.beginPath();
            for (let x = Math.floor(minWX / 5) * 5; x <= maxWX; x += 5) {
              const { sx } = worldToScreen(x, 0, w, h, cam);
              ctx.moveTo(sx, 0);
              ctx.lineTo(sx, h);
            }
            for (let y = Math.floor(minWY / 5) * 5; y <= maxWY; y += 5) {
              const { sy } = worldToScreen(0, y, w, h, cam);
              ctx.moveTo(0, sy);
              ctx.lineTo(w, sy);
            }
            ctx.stroke();
          } else {
            // 暖光总装车间背景
            const hg = ctx.createLinearGradient(0, 0, 0, h);
            hg.addColorStop(0, '#141B26');
            hg.addColorStop(0.65, '#1E2837');
            hg.addColorStop(1, '#232B35');
            ctx.fillStyle = hg;
            ctx.fillRect(0, 0, w, h);

            // 顶部高空暖光聚光灯束
            const spotX = drawerWidthPx + (w - drawerWidthPx) * 0.5;
            const beam = ctx.createRadialGradient(spotX, 20, 20, spotX, h * 0.5, h * 0.75);
            beam.addColorStop(0, 'rgba(255, 226, 175, 0.14)');
            beam.addColorStop(1, 'rgba(255, 226, 175, 0)');
            ctx.fillStyle = beam;
            ctx.fillRect(0, 0, w, h);

            // 钢结构立柱剪影
            ctx.strokeStyle = 'rgba(120, 140, 168, 0.14)';
            ctx.lineWidth = 2;
            for (let gx = -20; gx <= 20; gx += 10) {
              const { sx } = worldToScreen(gx, 0, w, h, cam);
              ctx.beginPath();
              ctx.moveTo(sx, 0);
              ctx.lineTo(sx, h);
              ctx.stroke();
            }
          }

          // 中轴对称参考虚线 (x = 0) 与车间地面线 (y = 0)
          const originScr = worldToScreen(0, 0, w, h, cam);
          ctx.save();
          ctx.strokeStyle = 'rgba(61, 165, 255, 0.32)';
          ctx.setLineDash([6, 6]);
          ctx.beginPath();
          if (isSph) {
            ctx.moveTo(0, originScr.sy);
            ctx.lineTo(w, originScr.sy);
          } else {
            ctx.moveTo(originScr.sx, 0);
            ctx.lineTo(originScr.sx, h);
          }
          ctx.stroke();
          ctx.setLineDash([]);

          if (!isSph) {
            // 地面基准平台 (y <= 0)
            ctx.fillStyle = 'rgba(8, 13, 23, 0.55)';
            ctx.fillRect(0, originScr.sy, w, Math.max(0, h - originScr.sy));
            ctx.strokeStyle = '#3DA5FF';
            ctx.lineWidth = 2;
            ctx.beginPath();
            ctx.moveTo(0, originScr.sy);
            ctx.lineTo(w, originScr.sy);
            ctx.stroke();

            // 高度标尺文字（每 5m）
            ctx.fillStyle = 'rgba(154, 170, 196, 0.65)';
            ctx.font = '11px "JetBrains Mono", monospace';
            for (let ym = 0; ym <= 160; ym += 5) {
              const { sy } = worldToScreen(0, ym, w, h, cam);
              if (sy < 60 || sy > h - 70) continue;
              ctx.fillText(`${ym}m`, drawerWidthPx + 10, sy - 3);
            }
          }
          ctx.restore();

          // 2. 进入世界米制空间渲染所有零件（SPH 整体旋转 +90° 使机头朝右）
          const centerScrX = drawerWidthPx + (w - drawerWidthPx - (stagingCollapsed ? 48 : 188)) * 0.5;
          const centerScrY = h * 0.52;
          ctx.save();
          if (isSph) {
            ctx.translate(centerScrX, centerScrY);
            ctx.rotate(Math.PI / 2);
            ctx.translate(-cam.cx * cam.scale, cam.cy * cam.scale);
            ctx.scale(cam.scale, cam.scale);
          } else {
            ctx.translate(centerScrX - cam.cx * cam.scale, centerScrY + cam.cy * cam.scale);
            ctx.scale(cam.scale, cam.scale);
          }
          renderSceneParts(ctx, cam.scale, nowSec);
          ctx.restore();

          // 3. 接合成功 120ms 绿色闪光环
          if (snapFlashRef.current) {
            const rem = snapFlashRef.current.untilMs - nowMs;
            if (rem <= 0) {
              snapFlashRef.current = null;
            } else {
              const u = 1 - rem / 180;
              const fScr = worldToScreen(snapFlashRef.current.x, snapFlashRef.current.y, w, h, cam);
              ctx.save();
              ctx.strokeStyle = `rgba(76, 216, 132, ${1 - u})`;
              ctx.lineWidth = 3;
              ctx.beginPath();
              ctx.arc(fScr.sx, fScr.sy, 10 + u * 26, 0, Math.PI * 2);
              ctx.stroke();
              ctx.restore();
            }
          }

          // 4. 三大工程中心标记（CoM 黄黑靶标 / CoT 品红推力标 / CoL 天蓝升力标）
          if (showCenters && bp.parts.length > 0) {
            const comS = worldToScreen(stats.comX, stats.comY, w, h, cam);
            // CoM
            ctx.save();
            ctx.translate(comS.sx, comS.sy);
            ctx.fillStyle = '#F5C443';
            ctx.beginPath();
            ctx.arc(0, 0, 9, 0, Math.PI * 2);
            ctx.fill();
            ctx.fillStyle = '#141A24';
            ctx.beginPath();
            ctx.moveTo(0, 0);
            ctx.arc(0, 0, 9, 0, Math.PI / 2);
            ctx.closePath();
            ctx.fill();
            ctx.beginPath();
            ctx.moveTo(0, 0);
            ctx.arc(0, 0, 9, Math.PI, Math.PI * 1.5);
            ctx.closePath();
            ctx.fill();
            ctx.strokeStyle = '#FFFFFF';
            ctx.lineWidth = 1.5;
            ctx.beginPath();
            ctx.arc(0, 0, 9, 0, Math.PI * 2);
            ctx.stroke();
            ctx.restore();

            // CoT
            if (stats.hasThrust) {
              const cotS = worldToScreen(stats.cotX, stats.cotY, w, h, cam);
              ctx.save();
              ctx.translate(cotS.sx, cotS.sy);
              ctx.fillStyle = '#E066FF';
              ctx.strokeStyle = '#FFFFFF';
              ctx.lineWidth = 1.4;
              ctx.beginPath();
              ctx.arc(0, 0, 8, 0, Math.PI * 2);
              ctx.fill();
              ctx.stroke();
              ctx.beginPath();
              ctx.moveTo(0, -18);
              ctx.lineTo(-5, -9);
              ctx.lineTo(5, -9);
              ctx.closePath();
              ctx.fill();
              ctx.restore();
            }

            // CoL
            if (stats.hasLift) {
              const colS = worldToScreen(stats.colX, stats.colY, w, h, cam);
              ctx.save();
              ctx.translate(colS.sx, colS.sy);
              ctx.fillStyle = '#38C8FF';
              ctx.strokeStyle = '#FFFFFF';
              ctx.lineWidth = 1.4;
              ctx.beginPath();
              ctx.arc(0, 0, 8, 0, Math.PI * 2);
              ctx.fill();
              ctx.stroke();
              ctx.fillRect(-15, -2, 30, 4);
              ctx.restore();
            }
          }

          // 5. 选中可调零件的画布直接拉伸/变径手柄
          if (!dragSessionRef.current) {
            const handles = getSelectedPartHandles(w, h);
            for (const hd of handles) {
              ctx.save();
              ctx.translate(hd.sx, hd.sy);
              ctx.fillStyle = 'rgba(13, 22, 38, 0.92)';
              ctx.strokeStyle = hd.color;
              ctx.lineWidth = 2;
              ctx.beginPath();
              ctx.arc(0, 0, 14, 0, Math.PI * 2);
              ctx.fill();
              ctx.stroke();
              ctx.fillStyle = hd.color;
              ctx.font = '700 13px "Inter", sans-serif';
              ctx.textAlign = 'center';
              ctx.textBaseline = 'middle';
              ctx.fillText(hd.label, 0, 0.5);
              ctx.restore();
            }
          }

          // 6. iPad 触控拖拽防遮挡准星圆点 + 左上角 140px 2.5x 节点对齐放大镜（05 文档 3.2 & 3.3 节）
          const drag = dragSessionRef.current;
          if (drag && !drag.overTrash) {
            if (drag.pointerType === 'touch') {
              const partScr = worldToScreen(drag.worldX, drag.worldY, w, h, cam);
              ctx.save();
              ctx.strokeStyle = 'rgba(61, 165, 255, 0.55)';
              ctx.setLineDash([4, 4]);
              ctx.beginPath();
              ctx.moveTo(drag.screenX, drag.screenY);
              ctx.lineTo(partScr.sx, partScr.sy);
              ctx.stroke();
              ctx.setLineDash([]);
              ctx.fillStyle = UI_COLORS.accentBlue;
              ctx.beginPath();
              ctx.arc(drag.screenX, drag.screenY, 5, 0, Math.PI * 2);
              ctx.fill();
              ctx.restore();
            }

            // 靠近节点时在画布左上角渲染 140px 2.5× 局部放大镜
            const focusWX = drag.snap ? drag.snap.targetNodeWorldX : drag.worldX;
            const focusWY = drag.snap ? drag.snap.targetNodeWorldY : drag.worldY;
            const magR = 68;
            const magCX = drawerWidthPx + 88;
            const magCY = 136;
            const magScale = cam.scale * 2.5;

            ctx.save();
            ctx.beginPath();
            ctx.arc(magCX, magCY, magR, 0, Math.PI * 2);
            ctx.clip();
            ctx.fillStyle = '#0A1322';
            ctx.fillRect(magCX - magR, magCY - magR, magR * 2, magR * 2);

            ctx.save();
            if (isSph) {
              ctx.translate(magCX, magCY);
              ctx.rotate(Math.PI / 2);
              ctx.translate(-focusWX * magScale, focusWY * magScale);
              ctx.scale(magScale, magScale);
            } else {
              ctx.translate(magCX - focusWX * magScale, magCY + focusWY * magScale);
              ctx.scale(magScale, magScale);
            }
            renderSceneParts(ctx, magScale, nowSec);
            ctx.restore();

            // 放大镜十字准星与圆框
            ctx.strokeStyle = 'rgba(61, 165, 255, 0.35)';
            ctx.lineWidth = 1;
            ctx.beginPath();
            ctx.moveTo(magCX - magR, magCY);
            ctx.lineTo(magCX + magR, magCY);
            ctx.moveTo(magCX, magCY - magR);
            ctx.lineTo(magCX, magCY + magR);
            ctx.stroke();
            ctx.restore();

            ctx.save();
            ctx.strokeStyle = drag.snap ? UI_COLORS.success : UI_COLORS.accentBlue;
            ctx.lineWidth = 2.5;
            ctx.beginPath();
            ctx.arc(magCX, magCY, magR, 0, Math.PI * 2);
            ctx.stroke();
            ctx.fillStyle = 'rgba(13, 22, 38, 0.85)';
            ctx.fillRect(magCX - 28, magCY + magR - 18, 56, 16);
            ctx.fillStyle = '#E8EEF7';
            ctx.font = '700 10px "JetBrains Mono", monospace';
            ctx.textAlign = 'center';
            ctx.fillText('2.5× SNAP', magCX, magCY + magR - 6);
            ctx.restore();
          }

          ctx.restore();
        }
      }
      rafId = requestAnimationFrame(loop);
    };

    rafId = requestAnimationFrame(loop);
    return () => cancelAnimationFrame(rafId);
  }, [
    bp,
    selectedId,
    showNodes,
    showCenters,
    symmetryEnabled,
    stats,
    save.settings.vabBackgroundMode,
    drawerWidthPx,
    stagingCollapsed,
  ]);

  // 画布交互：点选已放置零件 / 拖动手柄 / 拖动子树 / 双指捏合缩放与双指撤销
  const handleCanvasPointerDown = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const canvas = e.currentTarget;
    const rect = canvas.getBoundingClientRect();
    const sx = e.clientX - rect.left;
    const sy = e.clientY - rect.top;
    const w = canvas.clientWidth || window.innerWidth;
    const h = canvas.clientHeight || window.innerHeight;

    pointersRef.current.set(e.pointerId, { x: sx, y: sy });

    if (pointersRef.current.size >= 2) {
      const pts = Array.from(pointersRef.current.values());
      const dist = Math.hypot(pts[0].x - pts[1].x, pts[0].y - pts[1].y);
      panGestureRef.current = {
        active: true,
        lastX: (pts[0].x + pts[1].x) / 2,
        lastY: (pts[0].y + pts[1].y) / 2,
        pinchDist: dist,
        tapCount: pointersRef.current.size,
        downAtMs: performance.now(),
        moved: false,
      };
      return;
    }

    // 1. 优先命中当前选中零件的画布尺寸/变径手柄（44px 触控半径 = 22px）
    const handles = getSelectedPartHandles(w, h);
    const hitHandle = handles.find((hd) => Math.hypot(sx - hd.sx, sy - hd.sy) <= 22);
    if (hitHandle && selectedPart) {
      audioEngine.playUiClick();
      handleDragRef.current = {
        instanceId: selectedPart.instanceId,
        kind: hitHandle.kind,
        startScreenX: e.clientX,
        startScreenY: e.clientY,
        initialVariant: { ...selectedPart.variant },
        initialY: selectedPart.y,
        pushedUndo: false,
      };
      return;
    }

    // 2. 命中检测已放置零件（从上层覆盖物到主体逆序）
    const { wx, wy } = screenToWorld(sx, sy, w, h);
    let hitPart: PlacedPart | null = null;
    for (let i = bp.parts.length - 1; i >= 0; i--) {
      const p = bp.parts[i];
      const def = PART_CATALOG[p.partId];
      if (!def) continue;
      const geo = def.resolve(p.variant);
      const local = rotateVec2(wx - p.x, wy - p.y, -p.rotation);
      if (
        Math.abs(local.x) <= geo.width / 2 + 0.12 &&
        Math.abs(local.y) <= geo.height / 2 + 0.12
      ) {
        hitPart = p;
        break;
      }
    }

    if (hitPart && e.button !== 2) {
      // 若当前正处于 DEC-10 / DEC-11 二段管路/撑杆终点选择态
      if (linkingSourceId && hitPart.instanceId !== linkingSourceId) {
        const src = bp.parts.find((p) => p.instanceId === linkingSourceId);
        if (src) {
          const dstPartner = hitPart.symmetryPartnerId;
          const nextParts = bp.parts.map((p) => {
            if (p.instanceId === linkingSourceId) {
              return { ...p, targetInstanceId: hitPart!.instanceId };
            }
            if (src.symmetryPartnerId && p.instanceId === src.symmetryPartnerId) {
              return { ...p, targetInstanceId: dstPartner ?? hitPart!.instanceId };
            }
            return p;
          });
          audioEngine.playPartSnap();
          setEditorBlueprint({ ...bp, parts: nextParts }, true);
          setLinkingSourceId(null);
          pushToast(
            lang === 'zh' ? '跨舱段管路/撑杆连接完成！' : 'Strut / Fuel Line Connected!',
            'success'
          );
          return;
        }
        setLinkingSourceId(null);
      }

      audioEngine.playUiClick();
      setSelectedId(hitPart.instanceId);

      // 按下后稍微移动才启动拆下拖拽，以免只是想点选调参数时误拆下零件
      const capturedPart = hitPart;
      const startX = e.clientX;
      const startY = e.clientY;
      const pType = e.pointerType;

      const onMoveCheck = (mv: PointerEvent) => {
        if (Math.hypot(mv.clientX - startX, mv.clientY - startY) > 9) {
          cleanupCheck();
          setDragSession({
            mode: 'move',
            partId: capturedPart.partId,
            variant: { ...capturedPart.variant },
            rotation: capturedPart.rotation,
            movingRootInstanceId: capturedPart.instanceId,
            pointerType: pType,
            screenX: mv.clientX,
            screenY: mv.clientY,
            worldX: capturedPart.x,
            worldY: capturedPart.y,
            snap: null,
            overTrash: false,
          });
        }
      };
      const cleanupCheck = () => {
        window.removeEventListener('pointermove', onMoveCheck);
        window.removeEventListener('pointerup', cleanupCheck);
        window.removeEventListener('pointercancel', cleanupCheck);
      };
      window.addEventListener('pointermove', onMoveCheck);
      window.addEventListener('pointerup', cleanupCheck);
      window.addEventListener('pointercancel', cleanupCheck);
      return;
    }

    // 3. 点击空白处：取消选中 / 双击居中 / 拖动平移画布
    const now = performance.now();
    if (now - lastBlankTapMsRef.current < 280) {
      recenterCameraOnRocket();
      lastBlankTapMsRef.current = 0;
      return;
    }
    lastBlankTapMsRef.current = now;
    setSelectedId(null);

    panGestureRef.current = {
      active: true,
      lastX: sx,
      lastY: sy,
      pinchDist: 0,
      tapCount: 1,
      downAtMs: now,
      moved: false,
    };
  };

  const handleCanvasPointerMove = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const rect = e.currentTarget.getBoundingClientRect();
    const sx = e.clientX - rect.left;
    const sy = e.clientY - rect.top;
    if (pointersRef.current.has(e.pointerId)) {
      pointersRef.current.set(e.pointerId, { x: sx, y: sy });
    }

    if (!panGestureRef.current.active || dragSessionRef.current || handleDragRef.current) return;

    if (pointersRef.current.size >= 2) {
      const pts = Array.from(pointersRef.current.values());
      const midX = (pts[0].x + pts[1].x) / 2;
      const midY = (pts[0].y + pts[1].y) / 2;
      const dist = Math.hypot(pts[0].x - pts[1].x, pts[0].y - pts[1].y);

      const dx = midX - panGestureRef.current.lastX;
      const dy = midY - panGestureRef.current.lastY;
      if (Math.hypot(dx, dy) > 6 || Math.abs(dist - panGestureRef.current.pinchDist) > 8) {
        panGestureRef.current.moved = true;
      }

      const ratio =
        panGestureRef.current.pinchDist > 10 ? dist / panGestureRef.current.pinchDist : 1;
      setCamera((prev) => {
        const nextScale = Math.max(8, Math.min(140, prev.scale * ratio));
        const dWorld = screenDeltaToWorldDelta(dx, dy, nextScale, isSph);
        return {
          cx: prev.cx - dWorld.dwx,
          cy: prev.cy - dWorld.dwy,
          scale: nextScale,
        };
      });
      panGestureRef.current.lastX = midX;
      panGestureRef.current.lastY = midY;
      panGestureRef.current.pinchDist = dist;
    } else if (pointersRef.current.size === 1) {
      const dx = sx - panGestureRef.current.lastX;
      const dy = sy - panGestureRef.current.lastY;
      if (Math.hypot(dx, dy) > 4) panGestureRef.current.moved = true;
      panGestureRef.current.lastX = sx;
      panGestureRef.current.lastY = sy;
      setCamera((prev) => {
        const dWorld = screenDeltaToWorldDelta(dx, dy, prev.scale, isSph);
        return {
          ...prev,
          cx: prev.cx - dWorld.dwx,
          cy: prev.cy - dWorld.dwy,
        };
      });
    }
  };

  const handleCanvasPointerUp = (e: React.PointerEvent<HTMLCanvasElement>) => {
    pointersRef.current.delete(e.pointerId);
    if (pointersRef.current.size === 0 && panGestureRef.current.active) {
      const elapsed = performance.now() - panGestureRef.current.downAtMs;
      // 05 文档 3.1 节：双指轻点撤销，三指轻点重做
      if (!panGestureRef.current.moved && elapsed < 280) {
        if (panGestureRef.current.tapCount === 2) undoEditor();
        else if (panGestureRef.current.tapCount >= 3) redoEditor();
      }
      panGestureRef.current.active = false;
    }
  };

  const handleWheel = (e: React.WheelEvent<HTMLCanvasElement>) => {
    const factor = e.deltaY < 0 ? 1.12 : 0.89;
    setCamera((prev) => ({
      ...prev,
      scale: Math.max(8, Math.min(140, prev.scale * factor)),
    }));
  };

  // 建筑限制检查（生涯模式）
  const facilityKey = bp.facility === 'sph' ? 'sph' : 'vab';
  const padKey = bp.facility === 'sph' ? 'runway' : 'launchpad';
  const maxPartsAllowed = isCareer
    ? BUILDING_SPECS[facilityKey].levels[save.buildings[facilityKey]].maxPartCount ?? Infinity
    : Infinity;
  const maxMassTonsAllowed = isCareer
    ? BUILDING_SPECS[padKey].levels[save.buildings[padKey]].maxMassTons ?? Infinity
    : Infinity;

  const massTons = stats.totalMassKg / 1000;
  const overMass = massTons > maxMassTonsAllowed;
  const overParts = stats.partCount > maxPartsAllowed;
  const overCost = isCareer && stats.totalCost > save.funds;

  return (
    <div
      style={{
        position: 'relative',
        width: '100%',
        height: '100%',
        overflow: 'hidden',
        backgroundColor: '#0B1320',
        userSelect: 'none',
      }}
    >
      {/* 中央主交互 Canvas */}
      <canvas
        ref={canvasRef}
        onPointerDown={handleCanvasPointerDown}
        onPointerMove={handleCanvasPointerMove}
        onPointerUp={handleCanvasPointerUp}
        onPointerCancel={handleCanvasPointerUp}
        onWheel={handleWheel}
        onContextMenu={(e) => e.preventDefault()}
        style={{
          width: '100%',
          height: '100%',
          display: 'block',
          touchAction: 'none',
        }}
      />

      {/* 顶部 52px 工程统计与蓝图命名栏 */}
      <header
        className="sw-glass-panel"
        style={{
          position: 'absolute',
          top: 'var(--safe-top)',
          left: 0,
          right: 0,
          minHeight: 52,
          padding: '6px 14px',
          borderRadius: 0,
          borderLeft: 'none',
          borderRight: 'none',
          borderTop: 'none',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          gap: 10,
          zIndex: 30,
        }}
      >
        {/* 左侧：蓝图名称 + VAB/SPH 切换 */}
        <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
          <input
            type="text"
            value={bp.name}
            onChange={(e) =>
              setEditorBlueprint({ ...bp, name: e.target.value }, false)
            }
            aria-label="Vessel Name"
            style={{
              height: 44,
              width: 170,
              padding: '0 10px',
              borderRadius: 8,
              border: `1px solid ${UI_COLORS.border}`,
              backgroundColor: UI_COLORS.panelInput,
              color: UI_COLORS.textPrimary,
              fontSize: 14,
              fontWeight: 700,
            }}
          />
          <button
            type="button"
            className="sw-btn"
            onClick={() => {
              audioEngine.playUiClick();
              setEditorBlueprint(
                { ...bp, facility: bp.facility === 'vab' ? 'sph' : 'vab' },
                false
              );
            }}
            style={{ minHeight: 44, padding: '0 12px', fontSize: 12.5 }}
            title={lang === 'zh' ? '切换垂直火箭车间 (VAB) / 水平飞机机库 (SPH)' : 'Toggle VAB / SPH'}
          >
            <ActionIcon name="hangar" size={16} />
            <span>{bp.facility === 'vab' ? (lang === 'zh' ? '组装车间' : 'VAB') : (lang === 'zh' ? '机库 SPH' : 'SPH')}</span>
          </button>
        </div>

        {/* 中部核心航天指标 */}
        <div
          style={{
            display: 'flex',
            alignItems: 'center',
            gap: 14,
            flexWrap: 'wrap',
            fontSize: 12.5,
          }}
        >
          <div>
            <span style={{ color: UI_COLORS.textSecondary }}>{lang === 'zh' ? '总重 ' : 'Mass '}</span>
            <strong
              className="sw-tabular"
              style={{ color: overMass ? UI_COLORS.danger : UI_COLORS.textPrimary }}
            >
              {massTons.toFixed(2)} t
              {Number.isFinite(maxMassTonsAllowed) ? ` / ${maxMassTonsAllowed}t` : ''}
            </strong>
          </div>
          <div>
            <span style={{ color: UI_COLORS.textSecondary }}>{lang === 'zh' ? '零件 ' : 'Parts '}</span>
            <strong
              className="sw-tabular"
              style={{ color: overParts ? UI_COLORS.danger : UI_COLORS.textPrimary }}
            >
              {stats.partCount}
              {Number.isFinite(maxPartsAllowed) ? `/${maxPartsAllowed}` : ''}
            </strong>
          </div>
          <div>
            <span style={{ color: UI_COLORS.textSecondary }}>TWR </span>
            <strong
              className="sw-tabular"
              style={{
                color:
                  stats.twrSeaLevel >= 1.15
                    ? UI_COLORS.success
                    : stats.twrSeaLevel > 0
                      ? UI_COLORS.warning
                      : UI_COLORS.textSecondary,
              }}
            >
              {stats.twrSeaLevel.toFixed(2)}
            </strong>
            <span className="sw-tabular" style={{ color: UI_COLORS.textSecondary, fontSize: 11.5 }}>
              {' '}({stats.twrVacuum.toFixed(2)} vac)
            </span>
          </div>
          <div>
            <span style={{ color: UI_COLORS.textSecondary }}>Δv </span>
            <strong className="sw-tabular" style={{ color: UI_COLORS.accentBlue }}>
              {stats.totalDeltaVVacuum < 1 && stats.totalDeltaVSeaLevel > 0
                ? `${Math.round(stats.totalDeltaVSeaLevel).toLocaleString()} m/s (atm)`
                : `${Math.round(stats.totalDeltaVVacuum).toLocaleString()} m/s`}
            </strong>
          </div>
          <div style={{ display: 'inline-flex', alignItems: 'center', gap: 4 }}>
            <CurrencyIcon kind="funds" size={15} />
            <strong
              className="sw-tabular"
              style={{ color: overCost ? UI_COLORS.danger : UI_COLORS.milestoneGold }}
            >
              {stats.totalCost.toLocaleString()}
            </strong>
          </div>
        </div>

        {/* 右侧：背景切换 + 设置 + 返回星港 */}
        <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
          <button
            type="button"
            className="sw-btn"
            onClick={() => {
              audioEngine.playUiClick();
              updateSettings({
                vabBackgroundMode:
                  save.settings.vabBackgroundMode === 'blueprint' ? 'hangar' : 'blueprint',
              });
            }}
            style={{ minHeight: 44, padding: '0 12px', fontSize: 12.5 }}
          >
            {save.settings.vabBackgroundMode === 'blueprint'
              ? lang === 'zh'
                ? '蓝图底色'
                : 'Blueprint'
              : lang === 'zh'
                ? '机库实景'
                : 'Hangar'}
          </button>
          <button
            type="button"
            className="sw-btn sw-btn-icon"
            onClick={() => setSettingsOpen(true)}
            aria-label="Settings"
          >
            <ActionIcon name="settings" size={18} />
          </button>
          <button
            type="button"
            className="sw-btn"
            onClick={() => {
              audioEngine.playUiClick();
              setScreen('spaceCenter');
            }}
            style={{ minHeight: 44, padding: '0 14px', fontSize: 13 }}
          >
            {lang === 'zh' ? '星港' : 'Exit'}
          </button>
        </div>
      </header>

      {/* 左侧 18 分类零件库（支持再次点选收起 + 拖回变红垃圾桶删除） */}
      <aside
        className="sw-glass-panel"
        data-tutorial="part-catalog"
        style={{
          position: 'absolute',
          top: 'calc(var(--safe-top) + 59px)',
          bottom: 'calc(var(--safe-bottom) + 66px)',
          left: 'var(--safe-left)',
          width: drawerWidthPx,
          borderRadius: 0,
          borderLeft: 'none',
          borderTop: 'none',
          borderBottom: 'none',
          display: 'flex',
          zIndex: 25,
          overflow: 'hidden',
        }}
      >
        {/* 18 个分类图标竖栏 */}
        <div
          style={{
            width: 54,
            display: 'flex',
            flexDirection: 'column',
            alignItems: 'center',
            padding: '6px 0',
            gap: 2,
            overflowY: 'auto',
            backgroundColor: 'rgba(8, 13, 24, 0.72)',
            borderRight: drawerCollapsed ? 'none' : `1px solid ${UI_COLORS.border}`,
            flexShrink: 0,
          }}
        >
          {PART_UI_CATEGORIES.map((cat) => {
            const active = !drawerCollapsed && activeCat === cat.id && !searchQuery.trim();
            return (
              <button
                key={cat.id}
                type="button"
                title={lang === 'zh' ? cat.nameZh : cat.nameEn}
                onClick={() => {
                  audioEngine.playUiClick();
                  setSearchQuery('');
                  if (activeCat === cat.id && !drawerCollapsed) {
                    setDrawerCollapsed(true);
                  } else {
                    setActiveCat(cat.id);
                    setDrawerCollapsed(false);
                  }
                }}
                style={{
                  width: 44,
                  minHeight: 44,
                  borderRadius: 9,
                  border: active ? `1px solid ${UI_COLORS.accentBlue}` : '1px solid transparent',
                  backgroundColor: active ? 'rgba(61, 165, 255, 0.22)' : 'transparent',
                  color: active ? UI_COLORS.accentBlue : UI_COLORS.textSecondary,
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  cursor: 'pointer',
                  flexShrink: 0,
                }}
              >
                <PartCategoryIcon category={cat.id} size={22} active={active} />
              </button>
            );
          })}
        </div>

        {/* 展开的零件网格区 */}
        {!drawerCollapsed && (
          <div
            style={{
              flex: 1,
              display: 'flex',
              flexDirection: 'column',
              overflow: 'hidden',
              position: 'relative',
            }}
          >
            {/* 搜索与尺寸筛选 */}
            <div
              style={{
                padding: '8px 10px',
                borderBottom: `1px solid ${UI_COLORS.border}`,
                display: 'flex',
                flexDirection: 'column',
                gap: 6,
              }}
            >
              <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
                <span style={{ fontSize: 13.5, fontWeight: 700, color: UI_COLORS.accentBlue }}>
                  {searchQuery.trim()
                    ? lang === 'zh'
                      ? '搜索结果'
                      : 'Search Results'
                    : lang === 'zh'
                      ? PART_UI_CATEGORIES.find((c) => c.id === activeCat)?.nameZh
                      : PART_UI_CATEGORIES.find((c) => c.id === activeCat)?.nameEn}
                </span>
                <span style={{ fontSize: 11.5, color: UI_COLORS.textSecondary }}>
                  {filteredCatalogParts.length} {lang === 'zh' ? '件' : 'parts'}
                </span>
              </div>

              <div style={{ position: 'relative' }}>
                <input
                  type="text"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder={lang === 'zh' ? '搜索全部 195 零件...' : 'Search 195 parts...'}
                  style={{
                    width: '100%',
                    height: 44,
                    padding: '0 10px 0 32px',
                    borderRadius: 8,
                    border: `1px solid ${UI_COLORS.border}`,
                    backgroundColor: UI_COLORS.panelInput,
                    color: UI_COLORS.textPrimary,
                    fontSize: 13,
                  }}
                />
                <span
                  style={{
                    position: 'absolute',
                    left: 9,
                    top: 13,
                    color: UI_COLORS.textSecondary,
                    pointerEvents: 'none',
                  }}
                >
                  <ActionIcon name="search" size={17} />
                </span>
              </div>

              {/* 尺寸档位过滤行（满足 >= 44x44 触控热区） */}
              <div style={{ display: 'flex', gap: 4, overflowX: 'auto', paddingBottom: 2 }}>
                {(['all', 'XS', 'S', 'M', 'L', 'XL', 'XXL'] as const).map((tf) => {
                  const act = tierFilter === tf;
                  return (
                    <button
                      key={tf}
                      type="button"
                      onClick={() => setTierFilter(tf)}
                      style={{
                        padding: '0 8px',
                        minWidth: 44,
                        minHeight: 44,
                        borderRadius: 8,
                        border: `1px solid ${act ? UI_COLORS.accentBlue : UI_COLORS.border}`,
                        backgroundColor: act ? 'rgba(61,165,255,0.22)' : 'transparent',
                        color: act ? '#FFFFFF' : UI_COLORS.textSecondary,
                        fontSize: 11,
                        fontWeight: 600,
                        cursor: 'pointer',
                      }}
                    >
                      {tf === 'all' ? (lang === 'zh' ? '全档' : 'All') : tf}
                    </button>
                  );
                })}
              </div>
            </div>

            {/* 2 列大触控零件卡片列表 */}
            <div
              style={{
                flex: 1,
                overflowY: 'auto',
                padding: 8,
                display: 'grid',
                gridTemplateColumns: 'repeat(2, minmax(0, 1fr))',
                gap: 8,
                alignContent: 'start',
              }}
            >
              {filteredCatalogParts.map((part) => {
                const unlocked = !isCareer || unlockedPartIds.has(part.id);
                const thumb = getPartThumbnailDataUrl(part, undefined, 128);
                return (
                  <div
                    key={part.id}
                    onPointerDown={(e) => {
                      if ((e.target as HTMLElement).closest('[data-info-btn]')) return;
                      if (e.pointerType === 'touch') {
                        // 触控支持：长按 420ms 查看详情，横向拖出 > 10px 立即拖入画布！
                        const startX = e.clientX;
                        const startY = e.clientY;
                        if (longPressTimerRef.current) clearTimeout(longPressTimerRef.current);
                        longPressTimerRef.current = window.setTimeout(() => {
                          audioEngine.playUiClick();
                          setInspectedPart({ part });
                        }, 420);

                        const onTouchMove = (mv: PointerEvent) => {
                          const dx = mv.clientX - startX;
                          const dy = mv.clientY - startY;
                          if (Math.hypot(dx, dy) > 9) {
                            if (longPressTimerRef.current) {
                              clearTimeout(longPressTimerRef.current);
                              longPressTimerRef.current = null;
                            }
                            cleanTouch();
                            if (dx > Math.abs(dy) * 0.55 || dx > 12) {
                              startDraggingNewPart(part, mv.clientX, mv.clientY, 'touch');
                            }
                          }
                        };
                        const cleanTouch = () => {
                          if (longPressTimerRef.current) {
                            clearTimeout(longPressTimerRef.current);
                            longPressTimerRef.current = null;
                          }
                          window.removeEventListener('pointermove', onTouchMove);
                          window.removeEventListener('pointerup', cleanTouch);
                          window.removeEventListener('pointercancel', cleanTouch);
                        };
                        window.addEventListener('pointermove', onTouchMove);
                        window.addEventListener('pointerup', cleanTouch);
                        window.addEventListener('pointercancel', cleanTouch);
                      } else if (e.button === 0) {
                        startDraggingNewPart(part, e.clientX, e.clientY, e.pointerType);
                      }
                    }}
                    style={{
                      position: 'relative',
                      height: 122,
                      padding: '6px 6px 8px',
                      borderRadius: 11,
                      backgroundColor: 'rgba(11, 18, 32, 0.82)',
                      border: `1px solid ${UI_COLORS.border}`,
                      display: 'flex',
                      flexDirection: 'column',
                      alignItems: 'center',
                      justifyContent: 'space-between',
                      cursor: unlocked ? 'grab' : 'not-allowed',
                      opacity: unlocked ? 1 : 0.48,
                    }}
                  >
                    {/* 左上尺寸档位与可调徽章 */}
                    <div
                      style={{
                        width: '100%',
                        display: 'flex',
                        justifyContent: 'space-between',
                        alignItems: 'center',
                      }}
                    >
                      <SizeTierBadge tier={part.defaultVariant.tier} />
                      <button
                        type="button"
                        data-info-btn="1"
                        onClick={(e) => {
                          e.stopPropagation();
                          audioEngine.playUiClick();
                          setInspectedPart({ part });
                        }}
                        title={lang === 'zh' ? '查看工程规格参数与介绍' : 'Part Specifications'}
                        style={{
                          width: 44,
                          height: 44,
                          margin: '-8px -8px -8px 0',
                          borderRadius: 9,
                          border: 'none',
                          backgroundColor: 'transparent',
                          color: UI_COLORS.accentBlue,
                          display: 'inline-flex',
                          alignItems: 'center',
                          justifyContent: 'center',
                          cursor: 'pointer',
                        }}
                      >
                        <span
                          style={{
                            width: 30,
                            height: 30,
                            borderRadius: 7,
                            backgroundColor: 'rgba(61, 165, 255, 0.16)',
                            display: 'inline-flex',
                            alignItems: 'center',
                            justifyContent: 'center',
                          }}
                        >
                          <ActionIcon name={unlocked ? 'info' : 'lock'} size={15} />
                        </span>
                      </button>
                    </div>

                    {thumb && (
                      <img
                        src={thumb}
                        alt={part.nameZh}
                        draggable={false}
                        style={{
                          width: 58,
                          height: 58,
                          objectFit: 'contain',
                          pointerEvents: 'none',
                        }}
                      />
                    )}

                    <div
                      style={{
                        width: '100%',
                        fontSize: 11.5,
                        fontWeight: 600,
                        textAlign: 'center',
                        whiteSpace: 'nowrap',
                        overflow: 'hidden',
                        textOverflow: 'ellipsis',
                        color: UI_COLORS.textPrimary,
                      }}
                    >
                      {lang === 'zh' ? part.nameZh : part.nameEn}
                    </div>
                  </div>
                );
              })}
            </div>

            {/* 拖回零件库时的红色垃圾桶删除遮罩 */}
            {dragSession?.overTrash && (
              <div
                style={{
                  position: 'absolute',
                  inset: 0,
                  backgroundColor: 'rgba(220, 48, 60, 0.82)',
                  backdropFilter: 'blur(4px)',
                  display: 'flex',
                  flexDirection: 'column',
                  alignItems: 'center',
                  justifyContent: 'center',
                  gap: 10,
                  color: '#FFFFFF',
                  fontWeight: 700,
                  pointerEvents: 'none',
                }}
              >
                <ActionIcon name="trash" size={42} color="#FFFFFF" />
                <span>{lang === 'zh' ? '松手移除零件' : 'Release to Delete'}</span>
              </div>
            )}
          </div>
        )}
      </aside>

      {/* 手柄拖拽实时尺寸质量规格浮签 (P2-3) */}
      {activeHandleLabel && (
        <div
          className="sw-glass-panel sw-tabular"
          style={{
            position: 'fixed',
            left: activeHandleLabel.sx,
            top: activeHandleLabel.sy,
            padding: '5px 10px',
            borderRadius: 8,
            fontSize: 12,
            fontWeight: 700,
            color: UI_COLORS.milestoneGold,
            pointerEvents: 'none',
            zIndex: 60,
          }}
        >
          {activeHandleLabel.text}
        </div>
      )}

      {/* 二段连线提示横幅 (DEC-10 / DEC-11) */}
      {linkingSourceId && (
        <div
          className="sw-glass-panel"
          style={{
            position: 'absolute',
            top: 'calc(var(--safe-top) + 64px)',
            left: '50%',
            transform: 'translateX(-50%)',
            padding: '8px 16px',
            borderRadius: 999,
            border: `1.5px solid ${UI_COLORS.milestoneGold}`,
            display: 'flex',
            alignItems: 'center',
            gap: 10,
            zIndex: 46,
          }}
        >
          <ActionIcon name="link" size={16} color={UI_COLORS.milestoneGold} />
          <span style={{ fontSize: 13, fontWeight: 700, color: UI_COLORS.milestoneGold }}>
            {lang === 'zh'
              ? '请点击画布上另一个目标舱段以连接管路 / 撑杆'
              : 'Tap target part on canvas to connect fuel line / strut'}
          </span>
          <button
            type="button"
            className="sw-btn"
            style={{ minHeight: 44, padding: '0 12px', fontSize: 12 }}
            onClick={() => setLinkingSourceId(null)}
          >
            {lang === 'zh' ? '取消' : 'Cancel'}
          </button>
        </div>
      )}

      {/* 零件详尽工程规格参数与介绍悬浮弹窗（停靠在画布右上侧，与左下定制面板彻底错开零叠压！） */}
      {inspectedPart && (
        <div
          style={{
            position: 'absolute',
            top: 'calc(var(--safe-top) + 62px)',
            right: stagingCollapsed ? 70 : 202,
            width: 'min(390px, calc(100vw - 404px))',
            zIndex: 45,
          }}
        >
          <PartInspectorCard
            part={inspectedPart.part}
            variantOverride={inspectedPart.variant}
            lang={lang}
            onClose={() => setInspectedPart(null)}
          />
        </div>
      )}

      {/* SFS 级选中零件深度自定义调参面板（长度/顶底独立直径/锥面轮廓/8种航天皮肤/油量/旋转/删除） */}
      {selectedPart && selectedDef && !dragSession && (
        <div
          className="sw-glass-panel sw-dialog-anim"
          style={{
            position: 'absolute',
            bottom: 'calc(var(--safe-bottom) + 74px)',
            left: drawerWidthPx + 14,
            width: 'min(430px, calc(100vw - 360px))',
            minWidth: 300,
            maxHeight: '56vh',
            overflowY: 'auto',
            borderRadius: 14,
            padding: '12px 14px',
            display: 'flex',
            flexDirection: 'column',
            gap: 10,
            zIndex: 35,
          }}
        >
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8 }}>
            <div>
              <div style={{ fontSize: 15, fontWeight: 700 }}>
                {lang === 'zh' ? selectedDef.nameZh : selectedDef.nameEn}
              </div>
              <div style={{ fontSize: 11.5, color: UI_COLORS.accentBlue }}>
                {selectedDef.id} ·{' '}
                {selectedPart.symmetryPartnerId
                  ? lang === 'zh'
                    ? '镜像联动中 (2×)'
                    : 'Symmetry Linked (2×)'
                  : lang === 'zh'
                    ? '单件选中'
                    : 'Single Part'}
              </div>
            </div>

            <div style={{ display: 'flex', gap: 6 }}>
              {selectedDef.capabilities.isStrutOrFuelLine && (
                <button
                  type="button"
                  className="sw-btn sw-btn-icon"
                  title={lang === 'zh' ? '选择连接终点舱段' : 'Link Target Part'}
                  onClick={() => setLinkingSourceId(selectedPart.instanceId)}
                >
                  <ActionIcon name="link" size={17} color={UI_COLORS.milestoneGold} />
                </button>
              )}
              <button
                type="button"
                className="sw-btn sw-btn-icon"
                title={lang === 'zh' ? '查看详细工程参数' : 'Inspect Specs'}
                onClick={() =>
                  setInspectedPart({ part: selectedDef, variant: selectedPart.variant })
                }
              >
                <ActionIcon name="info" size={17} />
              </button>
              <button
                type="button"
                className="sw-btn sw-btn-icon"
                title={lang === 'zh' ? '逆时针旋转' : 'Rotate Left'}
                onClick={() => {
                  const step = angleSnapEnabled ? Math.PI / 12 : Math.PI / 36;
                  const nextParts = bp.parts.map((p) =>
                    p.instanceId === selectedPart.instanceId
                      ? { ...p, rotation: p.rotation + step }
                      : p
                  );
                  setEditorBlueprint({ ...bp, parts: nextParts }, true);
                }}
              >
                <ActionIcon name="rotateLeft" size={17} />
              </button>
              <button
                type="button"
                className="sw-btn sw-btn-icon"
                title={lang === 'zh' ? '顺时针旋转' : 'Rotate Right'}
                onClick={() => {
                  const step = angleSnapEnabled ? Math.PI / 12 : Math.PI / 36;
                  const nextParts = bp.parts.map((p) =>
                    p.instanceId === selectedPart.instanceId
                      ? { ...p, rotation: p.rotation - step }
                      : p
                  );
                  setEditorBlueprint({ ...bp, parts: nextParts }, true);
                }}
              >
                <ActionIcon name="rotateRight" size={17} />
              </button>
              <button
                type="button"
                className="sw-btn sw-btn-danger sw-btn-icon"
                title={lang === 'zh' ? '移除该零件' : 'Delete Part'}
                onClick={() => deletePlacedPartSubtree(selectedPart.instanceId)}
              >
                <ActionIcon name="trash" size={17} />
              </button>
            </div>
          </div>

          {/* 1. 基础尺寸档位选择器（多档位通用零件） */}
          {selectedDef.availableTiers.length > 1 && (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
              <span style={{ fontSize: 12, color: UI_COLORS.textSecondary }}>
                {lang === 'zh' ? '主接口直径档位' : 'Primary Diameter Tier'}
              </span>
              <div style={{ display: 'flex', flexWrap: 'wrap', gap: 5 }}>
                {selectedDef.availableTiers.map((t) => {
                  const locked = isCareer && !unlockedSizeTiers.has(t);
                  const active = selectedPart.variant.tier === t;
                  return (
                    <button
                      key={t}
                      type="button"
                      disabled={locked}
                      onClick={() => {
                        audioEngine.playUiClick();
                        updatePlacedPartVariant(selectedPart.instanceId, (prev) => ({
                          ...prev,
                          tier: t,
                          topTier: selectedDef.adjustableTopBottomTiers ? t : prev.topTier,
                          bottomTier: selectedDef.adjustableTopBottomTiers ? t : prev.bottomTier,
                        }));
                      }}
                      style={{
                        minHeight: 44,
                        minWidth: 52,
                        padding: '0 10px',
                        borderRadius: 8,
                        border: `1px solid ${active ? UI_COLORS.accentBlue : UI_COLORS.border}`,
                        backgroundColor: active ? 'rgba(61,165,255,0.24)' : 'rgba(9,15,26,0.7)',
                        color: locked ? UI_COLORS.textDisabled : UI_COLORS.textPrimary,
                        fontSize: 12,
                        fontWeight: 700,
                        display: 'inline-flex',
                        alignItems: 'center',
                        justifyContent: 'center',
                        gap: 4,
                        cursor: locked ? 'not-allowed' : 'pointer',
                      }}
                    >
                      {locked && <ActionIcon name="lock" size={13} />}
                      <span>{locked ? t : `${t} (${SIZE_TIERS[t].diameter}m)`}</span>
                    </button>
                  );
                })}
              </div>
            </div>
          )}

          {/* 2. SFS 式顶部 / 底部独立直径变径选择器（锥形燃料箱 & 转接器） */}
          {selectedDef.adjustableTopBottomTiers &&
            selectedDef.adjustableTopBottomTiers.length > 1 && (
              <div
                style={{
                  display: 'grid',
                  gridTemplateColumns: '1fr 1fr',
                  gap: 8,
                  padding: 8,
                  borderRadius: 10,
                  backgroundColor: 'rgba(9, 15, 26, 0.55)',
                  border: `1px solid ${UI_COLORS.border}`,
                }}
              >
                <div>
                  <div style={{ fontSize: 11.5, color: UI_COLORS.milestoneGold, marginBottom: 4 }}>
                    {lang === 'zh' ? '▲ 顶部上口档位' : '▲ Top Diameter'}
                  </div>
                  <div style={{ display: 'flex', flexWrap: 'wrap', gap: 4 }}>
                    {selectedDef.adjustableTopBottomTiers.map((t) => {
                      const locked = isCareer && !unlockedSizeTiers.has(t);
                      const curTop = selectedPart.variant.topTier ?? selectedPart.variant.tier;
                      const active = curTop === t;
                      return (
                        <button
                          key={t}
                          type="button"
                          disabled={locked}
                          onClick={() =>
                            updatePlacedPartVariant(selectedPart.instanceId, (prev) => ({
                              ...prev,
                              topTier: t,
                              bottomTier: prev.bottomTier ?? prev.tier,
                            }))
                          }
                          style={{
                            minWidth: 44,
                            minHeight: 44,
                            padding: '0 8px',
                            borderRadius: 7,
                            border: `1px solid ${active ? UI_COLORS.milestoneGold : UI_COLORS.border}`,
                            backgroundColor: active ? 'rgba(232,198,106,0.22)' : 'transparent',
                            color: locked ? UI_COLORS.textDisabled : UI_COLORS.textPrimary,
                            fontSize: 11.5,
                            fontWeight: 700,
                            cursor: locked ? 'not-allowed' : 'pointer',
                          }}
                        >
                          {t}
                        </button>
                      );
                    })}
                  </div>
                </div>

                <div>
                  <div style={{ fontSize: 11.5, color: UI_COLORS.milestoneGold, marginBottom: 4 }}>
                    {lang === 'zh' ? '▼ 底部下口档位' : '▼ Bottom Diameter'}
                  </div>
                  <div style={{ display: 'flex', flexWrap: 'wrap', gap: 4 }}>
                    {selectedDef.adjustableTopBottomTiers.map((t) => {
                      const locked = isCareer && !unlockedSizeTiers.has(t);
                      const curBot = selectedPart.variant.bottomTier ?? selectedPart.variant.tier;
                      const active = curBot === t;
                      return (
                        <button
                          key={t}
                          type="button"
                          disabled={locked}
                          onClick={() =>
                            updatePlacedPartVariant(selectedPart.instanceId, (prev) => ({
                              ...prev,
                              bottomTier: t,
                              topTier: prev.topTier ?? prev.tier,
                            }))
                          }
                          style={{
                            minWidth: 44,
                            minHeight: 44,
                            padding: '0 8px',
                            borderRadius: 7,
                            border: `1px solid ${active ? UI_COLORS.milestoneGold : UI_COLORS.border}`,
                            backgroundColor: active ? 'rgba(232,198,106,0.22)' : 'transparent',
                            color: locked ? UI_COLORS.textDisabled : UI_COLORS.textPrimary,
                            fontSize: 11.5,
                            fontWeight: 700,
                            cursor: locked ? 'not-allowed' : 'pointer',
                          }}
                        >
                          {t}
                        </button>
                      );
                    })}
                  </div>
                </div>
              </div>
            )}

          {/* 3. 无级长度滑块 (0.5m ~ 24m) */}
          {selectedDef.adjustableLength && (
            <SliderControl
              label={lang === 'zh' ? '罐体 / 构件长度 (亦可拖动画布 ↕ 手柄)' : 'Part Length'}
              min={selectedDef.adjustableLength.min}
              max={selectedDef.adjustableLength.max}
              step={selectedDef.adjustableLength.step}
              value={
                selectedPart.variant.length ??
                selectedDef.defaultVariant.length ??
                selectedDef.adjustableLength.min
              }
              formatValue={(v) => `${v.toFixed(2)} m`}
              onChange={(val) =>
                updatePlacedPartVariant(selectedPart.instanceId, (prev) => ({
                  ...prev,
                  length: val,
                }))
              }
            />
          )}

          {/* 4. 锥形/鼻锥母线轮廓切换 */}
          {selectedDef.availableProfiles && selectedDef.availableProfiles.length > 1 && (
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8 }}>
              <span style={{ fontSize: 12, color: UI_COLORS.textSecondary }}>
                {lang === 'zh' ? '气动轮廓曲线' : 'Cone Profile'}
              </span>
              <div style={{ display: 'flex', gap: 4 }}>
                {selectedDef.availableProfiles.map((prof) => {
                  const cur = selectedPart.variant.coneProfile ?? selectedDef.defaultVariant.coneProfile;
                  const act = cur === prof;
                  const labelMap: Record<string, string> = {
                    straight: lang === 'zh' ? '直锥' : 'Linear',
                    smooth: lang === 'zh' ? 'S流线' : 'Smooth',
                    ogive: lang === 'zh' ? '冯卡门尖拱' : 'Ogive',
                    blunt: lang === 'zh' ? '钝锥' : 'Blunt',
                    hemisphere: lang === 'zh' ? '穹顶' : 'Dome',
                  };
                  return (
                    <button
                      key={prof}
                      type="button"
                      onClick={() =>
                        updatePlacedPartVariant(selectedPart.instanceId, (prev) => ({
                          ...prev,
                          coneProfile: prof,
                        }))
                      }
                      style={{
                        minHeight: 44,
                        minWidth: 44,
                        padding: '0 10px',
                        borderRadius: 7,
                        border: `1px solid ${act ? UI_COLORS.accentBlue : UI_COLORS.border}`,
                        backgroundColor: act ? 'rgba(61,165,255,0.22)' : 'transparent',
                        color: UI_COLORS.textPrimary,
                        fontSize: 11.5,
                        cursor: 'pointer',
                      }}
                    >
                      {labelMap[prof] ?? prof}
                    </button>
                  );
                })}
              </div>
            </div>
          )}

          {/* 5. 8 种航天器涂装皮肤切换器 */}
          {selectedDef.availableSkins && selectedDef.availableSkins.length > 1 && (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
              <span style={{ fontSize: 12, color: UI_COLORS.textSecondary }}>
                {lang === 'zh' ? '航天表面涂装与热控材质' : 'Aerospace Livery'}
              </span>
              <div style={{ display: 'flex', flexWrap: 'wrap', gap: 5 }}>
                {selectedDef.availableSkins.map((sk: TankSkinId) => {
                  const spec = TANK_SKINS.find((s) => s.id === sk);
                  const cur = selectedPart.variant.skin ?? selectedDef.defaultVariant.skin ?? 'thermalWhite';
                  const act = cur === sk;
                  const swatch: Record<TankSkinId, string> = {
                    thermalWhite: '#EEF2F7',
                    aluminum: '#C0C7D1',
                    orangeFoam: '#D67229',
                    rollPattern: '#242A33',
                    stainless: '#D8E0EA',
                    carbonBlack: '#1E232B',
                    goldFoil: '#D9A738',
                    silverFoil: '#CFD8E3',
                  };
                  return (
                    <button
                      key={sk}
                      type="button"
                      onClick={() =>
                        updatePlacedPartVariant(selectedPart.instanceId, (prev) => ({
                          ...prev,
                          skin: sk,
                        }))
                      }
                      style={{
                        minHeight: 44,
                        minWidth: 44,
                        padding: '0 10px',
                        borderRadius: 7,
                        border: `1px solid ${act ? UI_COLORS.accentBlue : UI_COLORS.border}`,
                        backgroundColor: act ? 'rgba(61,165,255,0.22)' : 'rgba(9,15,26,0.65)',
                        color: UI_COLORS.textPrimary,
                        fontSize: 11.5,
                        display: 'inline-flex',
                        alignItems: 'center',
                        gap: 5,
                        cursor: 'pointer',
                      }}
                    >
                      <span
                        style={{
                          width: 11,
                          height: 11,
                          borderRadius: '50%',
                          backgroundColor: swatch[sk],
                          border: '1px solid rgba(255,255,255,0.5)',
                        }}
                      />
                      <span>{spec ? (lang === 'zh' ? spec.nameZh : spec.nameEn) : sk}</span>
                    </button>
                  );
                })}
              </div>
            </div>
          )}

          {/* 6. 整流罩一键自动包络与尺寸调节 */}
          {selectedDef.capabilities.isFairing && (
            <button
              type="button"
              className="sw-btn sw-btn-primary"
              onClick={() => {
                const baseD = SIZE_TIERS[selectedPart.variant.tier].diameter;
                const auto = computeAutoFairingDimensions(
                  bp,
                  PART_CATALOG,
                  baseD,
                  selectedPart.y - selectedDef.resolve(selectedPart.variant).height / 2
                );
                updatePlacedPartVariant(selectedPart.instanceId, (prev) => ({
                  ...prev,
                  fairingRadius: auto.radiusM,
                  fairingHeight: auto.heightM,
                }));
              }}
              style={{ minHeight: 44 }}
            >
              {lang === 'zh' ? '自动贴合包络上方载荷' : 'Auto-Fit Payload Envelope'}
            </button>
          )}

          {/* 7. 推进剂初始装载比例滑块 */}
          {Object.keys(selectedDef.resolve(selectedPart.variant).resources).some(
            (k) => k !== 'electric' && k !== 'ablator'
          ) && (
            <SliderControl
              label={lang === 'zh' ? '推进剂加注比例' : 'Propellant Fill'}
              min={0}
              max={1}
              step={0.05}
              value={selectedPart.variant.fuelFillRatio ?? 1}
              formatValue={(v) => `${Math.round(v * 100)}%`}
              onChange={(val) =>
                updatePlacedPartVariant(selectedPart.instanceId, (prev) => ({
                  ...prev,
                  fuelFillRatio: val,
                }))
              }
            />
          )}

          {/* 8. 可展开机构初始展开预览开关 */}
          {selectedDef.capabilities.isDeployable && (
            <ToggleSwitch
              label={
                lang === 'zh'
                  ? `车间预览：${selectedDef.capabilities.deployLabelZh ?? '展开机构'}`
                  : 'Deploy in VAB'
              }
              checked={Boolean(selectedPart.initialDeployed)}
              onChange={(next) => {
                const partnerId = selectedPart.symmetryPartnerId;
                const nextParts = bp.parts.map((p) =>
                  p.instanceId === selectedPart.instanceId || (partnerId && p.instanceId === partnerId)
                    ? { ...p, initialDeployed: next }
                    : p
                );
                setEditorBlueprint({ ...bp, parts: nextParts }, true);
              }}
            />
          )}
        </div>
      )}

      {/* 右侧可收起分级序列栈（Staging Stack） */}
      <aside
        className="sw-glass-panel"
        style={{
          position: 'absolute',
          top: 'calc(var(--safe-top) + 62px)',
          bottom: 'calc(var(--safe-bottom) + 70px)',
          right: 'calc(var(--safe-right) + 8px)',
          width: stagingCollapsed ? 56 : 186,
          borderRadius: 12,
          display: 'flex',
          flexDirection: 'column',
          overflow: 'hidden',
          zIndex: 25,
        }}
      >
        <div
          style={{
            padding: '4px 4px',
            borderBottom: `1px solid ${UI_COLORS.border}`,
            display: 'flex',
            alignItems: 'center',
            justifyContent: stagingCollapsed ? 'center' : 'space-between',
          }}
        >
          {!stagingCollapsed && (
            <span style={{ fontSize: 12.5, fontWeight: 700, color: UI_COLORS.accentBlue, paddingLeft: 6 }}>
              {lang === 'zh' ? '分级点火序列' : 'Staging'}
            </span>
          )}
          <button
            type="button"
            onClick={() => setStagingCollapsed(!stagingCollapsed)}
            title={stagingCollapsed ? (lang === 'zh' ? '展开分级序列' : 'Expand Staging') : (lang === 'zh' ? '收起分级序列' : 'Collapse Staging')}
            style={{
              width: 46,
              minWidth: 46,
              height: 44,
              minHeight: 44,
              borderRadius: 8,
              border: 'none',
              background: 'transparent',
              color: UI_COLORS.textSecondary,
              cursor: 'pointer',
              display: 'inline-flex',
              alignItems: 'center',
              justifyContent: 'center',
            }}
          >
            <ActionIcon name={stagingCollapsed ? 'chevronLeft' : 'chevronRight'} size={17} />
          </button>
        </div>

        {stagingCollapsed && (
          <button
            type="button"
            onClick={() => setStagingCollapsed(false)}
            className="sw-tabular"
            style={{
              margin: '8px auto',
              width: 46,
              minWidth: 46,
              minHeight: 54,
              borderRadius: 8,
              border: `1px solid ${UI_COLORS.border}`,
              backgroundColor: 'rgba(13, 22, 38, 0.85)',
              color: UI_COLORS.warning,
              fontSize: 11.5,
              fontWeight: 700,
              cursor: 'pointer',
            }}
          >
            {stats.stages.length}
            <br />
            {lang === 'zh' ? '级' : 'STG'}
          </button>
        )}

        {!stagingCollapsed && (
          <>
            <div
              style={{
                flex: 1,
                overflowY: 'auto',
                padding: 8,
                display: 'flex',
                flexDirection: 'column-reverse', // Stage 0 (最先触发) 在最下方，符合火箭底部先点火直觉
                justifyContent: 'flex-start',
                gap: 8,
              }}
            >
              {stats.stages.map((st) => (
                <div
                  key={st.stageIndex}
                  style={{
                    padding: '8px 9px',
                    borderRadius: 10,
                    backgroundColor: 'rgba(10, 17, 30, 0.85)',
                    border: `1px solid ${UI_COLORS.border}`,
                    display: 'flex',
                    flexDirection: 'column',
                    gap: 4,
                  }}
                >
                  <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 11.5 }}>
                    <strong style={{ color: UI_COLORS.warning }}>
                      S{st.stageIndex + 1}
                    </strong>
                    <span className="sw-tabular" style={{ color: UI_COLORS.accentBlue, fontWeight: 700 }}>
                      {Math.round(st.deltaVVacuum)} m/s
                    </span>
                  </div>
                  <div
                    className="sw-tabular"
                    style={{
                      display: 'flex',
                      justifyContent: 'space-between',
                      fontSize: 10.5,
                      color: UI_COLORS.textSecondary,
                    }}
                  >
                    <span>TWR {st.twrSeaLevel > 0 ? st.twrSeaLevel.toFixed(2) : st.twrVacuum.toFixed(2)}</span>
                    <span>{st.burnTimeSec > 0 ? `${Math.round(st.burnTimeSec)}s` : '-'}</span>
                  </div>
                  <div style={{ display: 'flex', flexWrap: 'wrap', gap: 4, marginTop: 2 }}>
                    {st.partIds.map((instId) => {
                      const placed = bp.parts.find((p) => p.instanceId === instId);
                      const pDef = placed ? PART_CATALOG[placed.partId] : null;
                      if (!placed || !pDef) return null;
                      const moveStage = () => {
                        audioEngine.playUiClick();
                        const nextStages = bp.stages.map((arr) => arr.filter((x) => x !== instId));
                        const targetIdx = (st.stageIndex + 1) % Math.max(2, bp.stages.length + 1);
                        while (nextStages.length <= targetIdx) nextStages.push([]);
                        nextStages[targetIdx].push(instId);
                        setEditorBlueprint(
                          { ...bp, stages: nextStages.filter((s) => s.length > 0) },
                          true
                        );
                      };
                      return (
                        <button
                          key={instId}
                          type="button"
                          onClick={() => {
                            if (selectedId === instId) {
                              // 触屏友好：已选中时再次点击直接移入下一分级！
                              moveStage();
                            } else {
                              setSelectedId(instId);
                            }
                          }}
                          title={
                            lang === 'zh'
                              ? `${pDef.nameZh} (点选定位，再点移至下一级)`
                              : `${pDef.nameEn} (Tap to select, tap again to move stage)`
                          }
                          onContextMenu={(e) => {
                            e.preventDefault();
                            moveStage();
                          }}
                          style={{
                            minHeight: 44,
                            minWidth: 52,
                            padding: '0 7px',
                            borderRadius: 7,
                            border: `1px solid ${
                              selectedId === instId ? UI_COLORS.accentBlue : UI_COLORS.border
                            }`,
                            backgroundColor: 'rgba(22, 36, 58, 0.85)',
                            color: UI_COLORS.textPrimary,
                            fontSize: 11,
                            fontWeight: 600,
                            cursor: 'pointer',
                          }}
                        >
                          {pDef.id}
                        </button>
                      );
                    })}
                  </div>
                </div>
              ))}
            </div>

            <div style={{ padding: 8, borderTop: `1px solid ${UI_COLORS.border}` }}>
              <button
                type="button"
                className="sw-btn"
                onClick={() => {
                  audioEngine.playUiClick();
                  setEditorBlueprint(
                    { ...bp, stages: autoBuildStages(bp.parts, PART_CATALOG) },
                    true
                  );
                }}
                style={{ width: '100%', minHeight: 44, fontSize: 12.5 }}
              >
                {lang === 'zh' ? '自动重排分级' : 'Auto-Stage'}
              </button>
            </div>
          </>
        )}
      </aside>

      {/* 底部 64px 主工具栏 + 绿色大发射按钮 */}
      <footer
        className="sw-glass-panel"
        style={{
          position: 'absolute',
          bottom: 'var(--safe-bottom)',
          left: 0,
          right: 0,
          minHeight: 64,
          padding: '8px 14px',
          borderRadius: 0,
          borderLeft: 'none',
          borderRight: 'none',
          borderBottom: 'none',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          gap: 10,
          zIndex: 30,
        }}
      >
        <div style={{ display: 'flex', alignItems: 'center', gap: 6, flexWrap: 'wrap' }}>
          <button
            type="button"
            className="sw-btn sw-btn-icon"
            disabled={undoCount === 0}
            onClick={undoEditor}
            title={lang === 'zh' ? '撤销 (Ctrl+Z / 双指轻点)' : 'Undo'}
            style={{ opacity: undoCount > 0 ? 1 : 0.4 }}
          >
            <ActionIcon name="undo" size={19} />
          </button>
          <button
            type="button"
            className="sw-btn sw-btn-icon"
            disabled={redoCount === 0}
            onClick={redoEditor}
            title={lang === 'zh' ? '重做 (Ctrl+Y / 三指轻点)' : 'Redo'}
            style={{ opacity: redoCount > 0 ? 1 : 0.4 }}
          >
            <ActionIcon name="redo" size={19} />
          </button>

          <button
            type="button"
            className={`sw-btn ${symmetryEnabled ? 'sw-btn-primary' : ''}`}
            onClick={() => {
              audioEngine.playUiClick();
              toggleSymmetry();
            }}
            title={lang === 'zh' ? '切换左右镜像对称放置' : 'Mirror Symmetry'}
          >
            <ActionIcon name="symmetry" size={18} />
            <span>{symmetryEnabled ? '2×' : '1×'}</span>
          </button>

          <button
            type="button"
            className={`sw-btn ${angleSnapEnabled ? 'sw-btn-primary' : ''}`}
            onClick={() => {
              audioEngine.playUiClick();
              toggleAngleSnap();
            }}
            title={lang === 'zh' ? '15° 角度吸附' : 'Angle Snap'}
          >
            <ActionIcon name="angleSnap" size={18} />
            <span>{angleSnapEnabled ? '15°' : 'Free'}</span>
          </button>

          <button
            type="button"
            className={`sw-btn ${showCenters ? 'sw-btn-primary' : ''}`}
            onClick={() => {
              audioEngine.playUiClick();
              toggleShowCenters();
            }}
            title={lang === 'zh' ? '显示重心 (CoM)、推力中心 (CoT) 与升力中心 (CoL)' : 'CoM / CoT / CoL'}
          >
            <ActionIcon name="centers" size={18} />
            <span style={{ fontSize: 12.5 }}>{lang === 'zh' ? '三中心' : 'CoM'}</span>
          </button>

          <button
            type="button"
            className={`sw-btn ${showNodes ? 'sw-btn-primary' : ''}`}
            onClick={() => {
              audioEngine.playUiClick();
              toggleShowNodes();
            }}
            title={lang === 'zh' ? '显示接口吸附节点' : 'Show Nodes'}
          >
            <ActionIcon name="nodes" size={18} />
          </button>

          <button
            type="button"
            className="sw-btn"
            onClick={() => {
              audioEngine.playUiClick();
              saveCurrentBlueprintToLibrary();
            }}
          >
            <ActionIcon name="save" size={17} />
            <span>{lang === 'zh' ? '保存' : 'Save'}</span>
          </button>

          <button
            type="button"
            className="sw-btn"
            onClick={() => {
              audioEngine.playUiClick();
              setLibraryModalOpen(true);
            }}
          >
            <ActionIcon name="load" size={17} />
            <span>{lang === 'zh' ? '蓝图库 (12款预设)' : 'Blueprints'}</span>
          </button>

          <button
            type="button"
            className="sw-btn"
            onClick={() => {
              audioEngine.playUiClick();
              setEditorBlueprint(
                {
                  id: `bp_new_${Date.now()}`,
                  name: lang === 'zh' ? '未命名火箭' : 'Untitled Craft',
                  facility: bp.facility,
                  rootInstanceId: null,
                  parts: [],
                  stages: [[]],
                  createdAt: Date.now(),
                  updatedAt: Date.now(),
                },
                true
              );
              setSelectedId(null);
            }}
          >
            {lang === 'zh' ? '清空' : 'New'}
          </button>
        </div>

        <button
          type="button"
          className="sw-btn sw-btn-launch"
          data-tutorial="vab-launch"
          onClick={() => {
            audioEngine.playUiClick();
            launchFromEditor();
          }}
          style={{
            minHeight: 48,
            padding: '0 26px',
            fontSize: 16,
            borderRadius: 12,
          }}
        >
          <ActionIcon name="launch" size={20} color="#06150D" />
          <span>{lang === 'zh' ? '送上发射台' : 'LAUNCH'}</span>
        </button>
      </footer>

      {/* 蓝图库模态窗（12 款官方精选预设名箭 + 玩家自定义蓝图 + JSON 导入导出） */}
      <ModalDialog
        open={libraryModalOpen}
        title={lang === 'zh' ? '星途航天器蓝图档案库' : 'Spacecraft Blueprint Library'}
        width={820}
        onClose={() => setLibraryModalOpen(false)}
      >
        <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
          {save.savedBlueprints.length > 0 && (
            <div>
              <div style={{ fontSize: 13.5, fontWeight: 700, color: UI_COLORS.success, marginBottom: 8 }}>
                {lang === 'zh' ? '我的自定义存档蓝图' : 'Saved User Blueprints'}
              </div>
              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(230px, 1fr))', gap: 10 }}>
                {save.savedBlueprints.map((ub) => (
                  <div
                    key={ub.id}
                    style={{
                      padding: 12,
                      borderRadius: 11,
                      backgroundColor: 'rgba(13, 22, 38, 0.85)',
                      border: `1px solid ${UI_COLORS.border}`,
                      display: 'flex',
                      flexDirection: 'column',
                      gap: 8,
                    }}
                  >
                    <div style={{ fontWeight: 700, fontSize: 14.5 }}>{ub.name}</div>
                    <div style={{ fontSize: 12, color: UI_COLORS.textSecondary }}>
                      {ub.parts.length} {lang === 'zh' ? '个零件' : 'parts'} · {ub.facility.toUpperCase()}
                    </div>
                    <div style={{ display: 'flex', gap: 6 }}>
                      <button
                        type="button"
                        className="sw-btn sw-btn-primary"
                        style={{ flex: 1, minHeight: 44 }}
                        onClick={() => {
                          loadBlueprintIntoEditor(ub);
                          setLibraryModalOpen(false);
                          setTimeout(recenterCameraOnRocket, 40);
                        }}
                      >
                        {lang === 'zh' ? '载入' : 'Load'}
                      </button>
                      <button
                        type="button"
                        className="sw-btn sw-btn-danger sw-btn-icon"
                        onClick={() => deleteSavedBlueprint(ub.id)}
                      >
                        <ActionIcon name="trash" size={16} />
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}

          <div>
            <div style={{ fontSize: 13.5, fontWeight: 700, color: UI_COLORS.accentBlue, marginBottom: 8 }}>
              {lang === 'zh' ? '星途官方工程示范蓝图 (12 款涵盖入轨、登月、火星、飞机与星际探测)' : 'Official Starter Blueprints (12)'}
            </div>
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(240px, 1fr))', gap: 10 }}>
              {STARTER_BLUEPRINTS.map((pb) => {
                const pStats = computeBlueprintStats(pb, PART_CATALOG);
                return (
                  <div
                    key={pb.id}
                    style={{
                      padding: 12,
                      borderRadius: 11,
                      backgroundColor: 'rgba(13, 22, 38, 0.82)',
                      border: `1px solid ${UI_COLORS.border}`,
                      display: 'flex',
                      flexDirection: 'column',
                      justifyContent: 'space-between',
                      gap: 8,
                    }}
                  >
                    <div>
                      <div style={{ fontWeight: 700, fontSize: 14.5, color: UI_COLORS.milestoneGold }}>
                        {pb.name}
                      </div>
                      <div style={{ fontSize: 12, color: UI_COLORS.textSecondary, marginTop: 3, lineHeight: 1.4 }}>
                        {pb.description}
                      </div>
                    </div>
                    <div>
                      <div className="sw-tabular" style={{ fontSize: 11.5, color: UI_COLORS.accentBlue, marginBottom: 6 }}>
                        {(pStats.totalMassKg / 1000).toFixed(1)} t · Δv{' '}
                        {pStats.totalDeltaVVacuum < 1 && pStats.totalDeltaVSeaLevel > 0
                          ? `${Math.round(pStats.totalDeltaVSeaLevel)} m/s (atm)`
                          : `${Math.round(pStats.totalDeltaVVacuum)} m/s`}{' '}
                        · {pStats.partCount} 件
                      </div>
                      <button
                        type="button"
                        className="sw-btn sw-btn-primary"
                        style={{ width: '100%', minHeight: 44 }}
                        onClick={() => {
                          loadBlueprintIntoEditor(pb);
                          setLibraryModalOpen(false);
                          setTimeout(recenterCameraOnRocket, 40);
                        }}
                      >
                        {lang === 'zh' ? '载入车间' : 'Load Blueprint'}
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>

          {/* JSON 导出与导入 */}
          <div
            style={{
              padding: 12,
              borderRadius: 11,
              backgroundColor: 'rgba(9, 15, 26, 0.65)',
              border: `1px solid ${UI_COLORS.border}`,
              display: 'flex',
              flexDirection: 'column',
              gap: 8,
            }}
          >
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
              <span style={{ fontSize: 12.5, fontWeight: 700 }}>
                {lang === 'zh' ? '蓝图 JSON 分享代码导入 / 导出' : 'JSON Import / Export'}
              </span>
              <button
                type="button"
                className="sw-btn"
                style={{ minHeight: 44, fontSize: 12.5 }}
                onClick={() => {
                  const json = JSON.stringify(bp);
                  setImportJsonText(json);
                  navigator.clipboard?.writeText(json).catch(() => {});
                  pushToast(lang === 'zh' ? '当前蓝图 JSON 已生成并复制到剪贴板' : 'Copied JSON', 'success');
                }}
              >
                {lang === 'zh' ? '导出当前蓝图 JSON' : 'Export Current'}
              </button>
            </div>
            <div style={{ display: 'flex', gap: 8 }}>
              <input
                type="text"
                value={importJsonText}
                onChange={(e) => setImportJsonText(e.target.value)}
                placeholder={lang === 'zh' ? '在此粘贴蓝图 JSON 字符串...' : 'Paste blueprint JSON...'}
                style={{
                  flex: 1,
                  height: 44,
                  padding: '0 10px',
                  borderRadius: 8,
                  border: `1px solid ${UI_COLORS.border}`,
                  backgroundColor: UI_COLORS.panelInput,
                  color: UI_COLORS.textPrimary,
                  fontSize: 12.5,
                }}
              />
              <button
                type="button"
                className="sw-btn sw-btn-primary"
                style={{ minHeight: 44 }}
                onClick={() => {
                  try {
                    const parsed = JSON.parse(importJsonText) as Blueprint;
                    if (!parsed || !Array.isArray(parsed.parts)) throw new Error('bad');
                    loadBlueprintIntoEditor(parsed);
                    setLibraryModalOpen(false);
                    pushToast(lang === 'zh' ? '外部蓝图导入成功！' : 'Imported!', 'success');
                  } catch {
                    pushToast(lang === 'zh' ? '无效的蓝图 JSON 格式' : 'Invalid JSON', 'danger');
                  }
                }}
              >
                {lang === 'zh' ? '导入' : 'Import'}
              </button>
            </div>
          </div>
        </div>
      </ModalDialog>
    </div>
  );
};
