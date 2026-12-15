import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  AstronautProfile,
  BIOME_CATEGORY_SPEC,
  BuildingId,
  CelestialBody,
  UI_COLORS,
} from '../types';
import { useGameStore } from '../store/gameStore';
import {
  BUILDING_LAYOUT_ORDER,
  BUILDING_SPECS,
  TECH_NODE_MAP,
  TECH_TREE_NODES,
  canUnlockTechNode,
} from '../data/career/techTree';
import { AGENCY_MAP, MILESTONE_MEDALS } from '../data/career/contractsAndScience';
import { STARTER_BLUEPRINTS } from '../data/career/starterBlueprints';
import { PART_CATALOG } from '../data/parts';
import {
  ALL_CELESTIAL_BODIES,
  CELESTIAL_MAP,
  EASTER_EGGS,
  sampleTerrainElevationM,
} from '../data/celestials';
import {
  SpaceCenterBuildingHitBox,
  renderSpaceCenterPanorama,
} from '../renderer/spaceCenterRenderer';
import { getPartThumbnailDataUrl } from '../renderer/partRenderer';
import { formatDistance, formatGameDate } from '../utils/format';
import { audioEngine } from '../engine/audio';
import {
  ActionIcon,
  AgencyLogo,
  CurrencyIcon,
  StarwardLogo,
} from './icons/StarwardIcons';
import { ModalDialog, SegmentedSelect, SizeTierBadge } from './ui/Widgets';
import { PartInspectorCard } from './PartInspectorCard';

export const SpaceCenterView: React.FC = () => {
  const save = useGameStore((s) => s.save);
  const setScreen = useGameStore((s) => s.setScreen);
  const setSettingsOpen = useGameStore((s) => s.setSettingsOpen);
  const activeModal = useGameStore((s) => s.activeSpaceCenterModal);
  const setSpaceCenterModal = useGameStore((s) => s.setSpaceCenterModal);
  const loadBlueprintIntoEditor = useGameStore((s) => s.loadBlueprintIntoEditor);
  const editorBlueprint = useGameStore((s) => s.editorBlueprint);
  const upgradeBuilding = useGameStore((s) => s.upgradeBuilding);
  const launchPadBlueprintDirectly = useGameStore((s) => s.launchPadBlueprintDirectly);
  const currencyFloats = useGameStore((s) => s.currencyFloats);

  const lang = save.settings.language;
  const isCareer = save.mode === 'career';

  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const hitBoxesRef = useRef<SpaceCenterBuildingHitBox[]>([]);
  const scrollXRef = useRef<number>(-1);
  const velXRef = useRef<number>(0);
  const targetScrollXRef = useRef<number | null>(null);
  const dragStateRef = useRef<{
    active: boolean;
    pointerId: number | null;
    startX: number;
    startY: number;
    lastX: number;
    moved: boolean;
  }>({ active: false, pointerId: null, startX: 0, startY: 0, lastX: 0, moved: false });

  const [selectedBuilding, setSelectedBuilding] = useState<BuildingId | null>(null);
  const [hoveredBuilding, setHoveredBuilding] = useState<BuildingId | null>(null);
  const [upgradingAnim, setUpgradingAnim] = useState<{
    id: BuildingId;
    startedAt: number;
  } | null>(null);
  const [timeOffsetSec, setTimeOffsetSec] = useState<number>(0);
  const [weather, setWeather] = useState<'clear' | 'partlyCloudy' | 'overcast'>('partlyCloudy');
  const [facilityOverviewOpen, setFacilityOverviewOpen] = useState<boolean>(false);

  // 获取发射台上展示的待发火箭蓝图（06 §10：新开生涯存档未保存/发射前发射台空无一物）
  const padBlueprint = useMemo(() => {
    if (!save.lastPadBlueprintId) return null;
    return (
      save.savedBlueprints.find((b) => b.id === save.lastPadBlueprintId) ??
      STARTER_BLUEPRINTS.find((b) => b.id === save.lastPadBlueprintId) ??
      editorBlueprint
    );
  }, [save.savedBlueprints, save.lastPadBlueprintId, editorBlueprint]);

  // 获取跑道对应的 SPH 飞机蓝图（与 enterBuilding('runway') 保持 100% 一致）
  const runwayBlueprint = useMemo(() => {
    return (
      save.savedBlueprints.find(
        (b) => b.id === save.lastPadBlueprintId && b.facility === 'sph'
      ) ??
      save.savedBlueprints.find((b) => b.facility === 'sph') ??
      (editorBlueprint.facility === 'sph' ? editorBlueprint : null) ??
      STARTER_BLUEPRINTS.find((b) => b.facility === 'sph') ??
      null
    );
  }, [save.savedBlueprints, save.lastPadBlueprintId, editorBlueprint]);

  // 渲染 3 屏宽赤道星港视差全景
  useEffect(() => {
    let rafId = 0;
    const startPerf = performance.now();

    const loop = (now: number) => {
      const canvas = canvasRef.current;
      if (canvas) {
        const dpr = Math.min(2, window.devicePixelRatio || 1);
        const w = canvas.clientWidth || window.innerWidth;
        const h = canvas.clientHeight || window.innerHeight;
        if (canvas.width !== Math.round(w * dpr) || canvas.height !== Math.round(h * dpr)) {
          canvas.width = Math.round(w * dpr);
          canvas.height = Math.round(h * dpr);
        }

        const worldWidth = Math.max(2550, w * 2.45);
        const maxScroll = Math.max(0, worldWidth - w);

        // 首次居中到组装车间与研发中心附近
        if (scrollXRef.current < 0) {
          scrollXRef.current = Math.min(maxScroll, worldWidth * 0.36 - w * 0.45);
        }

        if (targetScrollXRef.current !== null) {
          const diff = targetScrollXRef.current - scrollXRef.current;
          if (Math.abs(diff) < 1.5) {
            scrollXRef.current = targetScrollXRef.current;
            targetScrollXRef.current = null;
          } else {
            scrollXRef.current += diff * 0.14;
          }
        } else if (!dragStateRef.current.active && Math.abs(velXRef.current) > 0.2) {
          scrollXRef.current += velXRef.current;
          velXRef.current *= 0.92;
        }
        scrollXRef.current = Math.max(0, Math.min(maxScroll, scrollXRef.current));

        let upgState: { id: BuildingId; progress: number } | null = null;
        if (upgradingAnim) {
          const p = (now - upgradingAnim.startedAt) / 2200;
          if (p >= 1) {
            setUpgradingAnim(null);
          } else {
            upgState = { id: upgradingAnim.id, progress: p };
          }
        }

        const ctx = canvas.getContext('2d');
        if (ctx) {
          ctx.save();
          ctx.scale(dpr, dpr);
          hitBoxesRef.current = renderSpaceCenterPanorama(ctx, {
            canvasW: w,
            canvasH: h,
            scrollX: scrollXRef.current,
            worldWidth,
            buildings: save.buildings,
            hoveredOrSelectedId: selectedBuilding ?? hoveredBuilding,
            upgradingBuilding: upgState,
            padBlueprint,
            partCatalog: PART_CATALOG,
            utSec: save.utSec + timeOffsetSec + (now - startPerf) * 0.08,
            realTimeSec: (now - startPerf) / 1000,
            weather,
          });
          ctx.restore();
        }
      }
      rafId = requestAnimationFrame(loop);
    };

    rafId = requestAnimationFrame(loop);
    return () => cancelAnimationFrame(rafId);
  }, [
    save.buildings,
    save.utSec,
    selectedBuilding,
    hoveredBuilding,
    upgradingAnim,
    padBlueprint,
    timeOffsetSec,
    weather,
  ]);

  const enterBuilding = (id: BuildingId) => {
    audioEngine.playUiClick();
    if (id === 'vab') {
      const nextBp =
        editorBlueprint.facility === 'sph'
          ? STARTER_BLUEPRINTS[save.mode === 'sandbox' ? 1 : 0]
          : editorBlueprint;
      loadBlueprintIntoEditor(nextBp, 'vab');
      setScreen('vab');
      return;
    }
    if (id === 'sph') {
      const planePreset =
        STARTER_BLUEPRINTS.find((b) => b.facility === 'sph') ?? STARTER_BLUEPRINTS[0];
      const nextBp = editorBlueprint.facility === 'sph' ? editorBlueprint : planePreset;
      loadBlueprintIntoEditor(nextBp, 'sph');
      setScreen('vab');
      return;
    }
    if (id === 'launchpad') {
      launchPadBlueprintDirectly();
      return;
    }
    if (id === 'runway') {
      const userSph =
        save.savedBlueprints.find(
          (b) => b.id === save.lastPadBlueprintId && b.facility === 'sph'
        ) ??
        save.savedBlueprints.find((b) => b.facility === 'sph') ??
        (editorBlueprint.facility === 'sph' ? editorBlueprint : null) ??
        STARTER_BLUEPRINTS.find((b) => b.facility === 'sph') ??
        editorBlueprint;
      loadBlueprintIntoEditor(userSph, 'sph');
      useGameStore.getState().launchFromEditor();
      return;
    }
    setSpaceCenterModal(id);
  };

  const focusBuildingOnPanorama = (id: BuildingId) => {
    audioEngine.playUiClick();
    setSelectedBuilding(id);
    const canvas = canvasRef.current;
    if (!canvas) return;
    const w = canvas.clientWidth || window.innerWidth;
    const hit = hitBoxesRef.current.find((b) => b.id === id);
    if (hit) {
      const worldWidth = Math.max(2550, w * 2.45);
      const maxScroll = Math.max(0, worldWidth - w);
      targetScrollXRef.current = Math.max(0, Math.min(maxScroll, hit.centerWorldX - w * 0.5));
    }
  };

  const handlePointerDown = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (dragStateRef.current.active && dragStateRef.current.pointerId !== null) return;
    targetScrollXRef.current = null;
    velXRef.current = 0;
    dragStateRef.current = {
      active: true,
      pointerId: e.pointerId,
      startX: e.clientX,
      startY: e.clientY,
      lastX: e.clientX,
      moved: false,
    };
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const rect = e.currentTarget.getBoundingClientRect();
    const lx = e.clientX - rect.left;
    const ly = e.clientY - rect.top;

    if (dragStateRef.current.active) {
      if (dragStateRef.current.pointerId !== e.pointerId) return;
      const dx = e.clientX - dragStateRef.current.lastX;
      dragStateRef.current.lastX = e.clientX;
      if (
        Math.hypot(
          e.clientX - dragStateRef.current.startX,
          e.clientY - dragStateRef.current.startY
        ) > 14
      ) {
        dragStateRef.current.moved = true;
      }
      if (dragStateRef.current.moved) {
        scrollXRef.current -= dx;
        velXRef.current = -dx * 0.85;
      }
      return;
    }

    const hit = hitBoxesRef.current.find(
      (b) =>
        lx >= b.screenX - 10 &&
        lx <= b.screenX + b.widthPx + 10 &&
        ly >= b.screenY - 12 &&
        ly <= b.screenY + b.heightPx + 12
    );
    setHoveredBuilding(hit ? hit.id : null);
  };

  const handlePointerUp = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (dragStateRef.current.pointerId !== null && dragStateRef.current.pointerId !== e.pointerId) {
      return;
    }
    const wasMoved = dragStateRef.current.moved;
    dragStateRef.current.active = false;
    dragStateRef.current.pointerId = null;
    if (wasMoved) return;

    const rect = e.currentTarget.getBoundingClientRect();
    const lx = e.clientX - rect.left;
    const ly = e.clientY - rect.top;
    const hit = hitBoxesRef.current.find(
      (b) =>
        lx >= b.screenX - 14 &&
        lx <= b.screenX + b.widthPx + 14 &&
        ly >= b.screenY - 16 &&
        ly <= b.screenY + b.heightPx + 16
    );
    if (hit) {
      audioEngine.playUiClick();
      setSelectedBuilding(hit.id);
      // 发射台与跑道点击先弹详情/升级确认卡防误触扣费发射；其余 7 座建筑单击画布直接一步进入（同时保留底部升级卡）！
      if (hit.id !== 'launchpad' && hit.id !== 'runway') {
        enterBuilding(hit.id);
      }
    } else {
      setSelectedBuilding(null);
    }
  };

  const selSpec = selectedBuilding ? BUILDING_SPECS[selectedBuilding] : null;
  const selLvl = selectedBuilding ? save.buildings[selectedBuilding] : 1;
  const selLvlSpec = selSpec ? selSpec.levels[selLvl] : null;
  const nextLvlSpec =
    selSpec && selLvl < 3 ? selSpec.levels[(selLvl + 1) as 2 | 3] : null;

  return (
    <div
      style={{
        position: 'relative',
        width: '100%',
        height: '100%',
        overflow: 'hidden',
        backgroundColor: '#070E1B',
      }}
    >
      {/* 全景画布 */}
      <canvas
        ref={canvasRef}
        onPointerDown={handlePointerDown}
        onPointerMove={handlePointerMove}
        onPointerUp={handlePointerUp}
        onPointerCancel={() => {
          dragStateRef.current.active = false;
        }}
        style={{
          width: '100%',
          height: '100%',
          display: 'block',
          cursor: dragStateRef.current.active
            ? 'grabbing'
            : hoveredBuilding
              ? 'pointer'
              : 'grab',
          touchAction: 'none',
        }}
      />

      {/* 顶部全局状态与货币栏（在 1080x810 iPad 最窄横屏下严格保持单行不折行 + >=44px 热区） */}
      <header
        className="sw-glass-panel"
        style={{
          position: 'absolute',
          top: 'calc(var(--safe-top) + 10px)',
          left: 'calc(var(--safe-left) + 12px)',
          right: 'calc(var(--safe-right) + 12px)',
          minHeight: 56,
          borderRadius: 14,
          padding: '6px 12px',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          gap: 8,
          zIndex: 20,
        }}
      >
        <div style={{ display: 'flex', alignItems: 'center', gap: 8, minWidth: 0 }}>
          <StarwardLogo size={32} showText />
          <span
            style={{
              padding: '3px 9px',
              borderRadius: 999,
              fontSize: 11.5,
              fontWeight: 700,
              whiteSpace: 'nowrap',
              backgroundColor: isCareer
                ? 'rgba(61, 165, 255, 0.2)'
                : 'rgba(232, 198, 106, 0.2)',
              color: isCareer ? UI_COLORS.accentBlue : UI_COLORS.milestoneGold,
              border: `1px solid ${isCareer ? UI_COLORS.accentBlue : UI_COLORS.milestoneGold}66`,
            }}
          >
            {isCareer
              ? lang === 'zh'
                ? '生涯'
                : 'CAREER'
              : lang === 'zh'
                ? '沙盒'
                : 'SANDBOX'}
          </span>
          <span
            className="sw-tabular"
            style={{ fontSize: 12, color: UI_COLORS.textSecondary, whiteSpace: 'nowrap' }}
          >
            {formatGameDate(save.utSec + timeOffsetSec, lang)}
          </span>
          <button
            type="button"
            className="sw-btn"
            onClick={() => {
              audioEngine.playUiClick();
              setTimeOffsetSec((t) => t + 5400);
            }}
            style={{ minHeight: 44, padding: '0 10px', fontSize: 12.5 }}
            title={lang === 'zh' ? '快进 1.5 小时切换星港昼夜晨昏' : 'Advance time of day'}
          >
            {lang === 'zh' ? '昼夜' : 'Time'}
          </button>
          <button
            type="button"
            className="sw-btn"
            onClick={() => {
              audioEngine.playUiClick();
              setWeather((w) =>
                w === 'clear' ? 'partlyCloudy' : w === 'partlyCloudy' ? 'overcast' : 'clear'
              );
            }}
            style={{ minHeight: 44, padding: '0 10px', fontSize: 12.5 }}
          >
            {weather === 'clear'
              ? lang === 'zh'
                ? '晴朗'
                : 'Clear'
              : weather === 'partlyCloudy'
                ? lang === 'zh'
                  ? '少云'
                  : 'Clouds'
                : lang === 'zh'
                  ? '阴天'
                  : 'Overcast'}
          </button>
        </div>

        {/* 右侧生涯三货币 + 快捷按钮 */}
        <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
          {isCareer && (
            <div
              style={{
                display: 'flex',
                alignItems: 'center',
                gap: 11,
                minHeight: 44,
                padding: '4px 12px',
                borderRadius: 10,
                backgroundColor: 'rgba(9, 15, 26, 0.72)',
                border: `1px solid ${UI_COLORS.border}`,
                position: 'relative',
                whiteSpace: 'nowrap',
              }}
            >
              <div style={{ display: 'flex', alignItems: 'center', gap: 5 }}>
                <CurrencyIcon kind="funds" size={17} />
                <span
                  className="sw-tabular"
                  style={{ fontWeight: 700, fontSize: 13.5, color: UI_COLORS.milestoneGold }}
                >
                  {Math.round(save.funds).toLocaleString()}
                </span>
              </div>
              <div style={{ display: 'flex', alignItems: 'center', gap: 5 }}>
                <CurrencyIcon kind="science" size={17} />
                <span
                  className="sw-tabular"
                  style={{ fontWeight: 700, fontSize: 13.5, color: UI_COLORS.scienceBlue }}
                >
                  {save.science.toFixed(1)}
                </span>
              </div>
              <div style={{ display: 'flex', alignItems: 'center', gap: 5 }}>
                <CurrencyIcon kind="reputation" size={17} />
                <span
                  className="sw-tabular"
                  style={{ fontWeight: 700, fontSize: 13.5, color: UI_COLORS.reputationPurple }}
                >
                  {Math.round(save.reputation)}
                </span>
              </div>

              {/* 货币增减飘字动画 */}
              {currencyFloats.map((cf, idx) => (
                <div
                  key={cf.id}
                  style={{
                    position: 'absolute',
                    top: 38 + idx * 18,
                    right: 14,
                    fontSize: 13,
                    fontWeight: 700,
                    color: cf.positive ? UI_COLORS.success : UI_COLORS.danger,
                    textShadow: '0 2px 8px rgba(0,0,0,0.85)',
                    pointerEvents: 'none',
                  }}
                >
                  {cf.deltaText}
                </div>
              ))}
            </div>
          )}

          {isCareer && (
            <button
              type="button"
              className="sw-btn"
              onClick={() => {
                audioEngine.playUiClick();
                setFacilityOverviewOpen(true);
              }}
              style={{
                minHeight: 44,
                padding: '0 10px',
                borderColor: 'rgba(232, 198, 106, 0.55)',
                color: UI_COLORS.milestoneGold,
                fontSize: 12.5,
                whiteSpace: 'nowrap',
              }}
            >
              <span>{lang === 'zh' ? '设施升级' : 'Facilities'}</span>
            </button>
          )}

          <button
            type="button"
            className="sw-btn sw-btn-primary"
            onClick={() => enterBuilding('vab')}
            data-tutorial="enter-vab"
          >
            <ActionIcon name="launch" size={17} />
            <span>{lang === 'zh' ? '进入组装车间' : 'Enter VAB'}</span>
          </button>

          <button
            type="button"
            className="sw-btn sw-btn-icon"
            onClick={() => setSettingsOpen(true)}
            aria-label="Settings"
          >
            <ActionIcon name="settings" size={19} />
          </button>
          <button
            type="button"
            className="sw-btn"
            onClick={() => setScreen('mainMenu')}
            style={{ minHeight: 44, padding: '0 12px' }}
          >
            {lang === 'zh' ? '主菜单' : 'Menu'}
          </button>
        </div>
      </header>

      {/* 选中建筑悬浮详情与升级卡（打开模态大厅时自动收起防止毛玻璃重影） */}
      {selectedBuilding && selSpec && selLvlSpec && !activeModal && !facilityOverviewOpen && (
        <div
          className="sw-glass-panel sw-dialog-anim"
          style={{
            position: 'absolute',
            bottom: 'calc(var(--safe-bottom) + 84px)',
            left: '50%',
            transform: 'translateX(-50%)',
            width: 'min(480px, 92vw)',
            borderRadius: 16,
            padding: '16px 20px',
            zIndex: 25,
            display: 'flex',
            flexDirection: 'column',
            gap: 10,
          }}
        >
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
            <div>
              <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                <span style={{ fontSize: 19, fontWeight: 700 }}>
                  {lang === 'zh' ? selSpec.nameZh : selSpec.nameEn}
                </span>
                <span style={{ display: 'inline-flex', gap: 2 }}>
                  {[1, 2, 3].map((st) => (
                    <ActionIcon
                      key={st}
                      name="star"
                      size={14}
                      color={st <= selLvl ? UI_COLORS.milestoneGold : UI_COLORS.border}
                    />
                  ))}
                </span>
              </div>
              <div style={{ fontSize: 12.5, color: UI_COLORS.accentBlue, marginTop: 2 }}>
                {lang === 'zh' ? selLvlSpec.titleZh : selLvlSpec.titleEn}
              </div>
            </div>
            <button
              type="button"
              className="sw-btn sw-btn-icon"
              onClick={() => setSelectedBuilding(null)}
              aria-label="Close card"
            >
              <ActionIcon name="close" size={16} />
            </button>
          </div>

          <div style={{ fontSize: 13, color: UI_COLORS.textSecondary, lineHeight: 1.45 }}>
            {lang === 'zh' ? selSpec.functionZh : selSpec.functionEn} ·{' '}
            <span style={{ color: UI_COLORS.textPrimary }}>
              {lang === 'zh' ? selLvlSpec.limitSummaryZh : selLvlSpec.limitSummaryEn}
            </span>
          </div>

          <div style={{ display: 'flex', gap: 10, marginTop: 4, flexWrap: 'wrap' }}>
            <button
              type="button"
              className="sw-btn sw-btn-primary"
              style={{ flex: 1 }}
              onClick={() => enterBuilding(selectedBuilding)}
            >
              <span>
                {selectedBuilding === 'launchpad'
                  ? padBlueprint
                    ? lang === 'zh'
                      ? `立即发射 (${padBlueprint.name})`
                      : `Launch (${padBlueprint.name})`
                    : lang === 'zh'
                      ? '部署并立即发射'
                      : 'Deploy & Launch'
                  : selectedBuilding === 'runway'
                    ? runwayBlueprint
                      ? lang === 'zh'
                        ? `跑道起飞 (${runwayBlueprint.name})`
                        : `Takeoff (${runwayBlueprint.name})`
                      : lang === 'zh'
                        ? '部署并跑道起飞'
                        : 'Deploy & Takeoff'
                    : lang === 'zh'
                      ? `进入${selSpec.nameZh}`
                      : `Open ${selSpec.nameEn}`}
              </span>
            </button>

            {isCareer && nextLvlSpec && (
              <button
                type="button"
                className="sw-btn"
                onClick={() => {
                  const ok = upgradeBuilding(selectedBuilding);
                  if (ok) {
                    setUpgradingAnim({ id: selectedBuilding, startedAt: performance.now() });
                  }
                }}
                style={{
                  borderColor: UI_COLORS.milestoneGold,
                  color: UI_COLORS.milestoneGold,
                  backgroundColor: 'rgba(232, 198, 106, 0.14)',
                }}
              >
                <CurrencyIcon kind="funds" size={16} />
                <span>
                  {lang === 'zh'
                    ? `升级 Lv.${selLvl + 1} (${nextLvlSpec.upgradeCostFunds.toLocaleString()})`
                    : `Upgrade (${nextLvlSpec.upgradeCostFunds.toLocaleString()})`}
                </span>
              </button>
            )}
          </div>
        </div>
      )}

      {/* 底部 9 座设施一指快捷导航坞（完美适配 iPad 横屏） */}
      <nav
        className="sw-glass-panel"
        style={{
          position: 'absolute',
          bottom: 'calc(var(--safe-bottom) + 10px)',
          left: 'calc(var(--safe-left) + 12px)',
          right: 'calc(var(--safe-right) + 12px)',
          minHeight: 60,
          borderRadius: 14,
          padding: '6px 10px',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          gap: 6,
          overflowX: 'auto',
          zIndex: 20,
        }}
      >
        {BUILDING_LAYOUT_ORDER.map((bId) => {
          const spec = BUILDING_SPECS[bId];
          const lvl = save.buildings[bId];
          const isSel = selectedBuilding === bId;
          const activeContractBadge =
            bId === 'missionControl'
              ? save.contracts.filter((c) => c.status === 'active').length
              : bId === 'trackingStation'
                ? save.vessels.length
                : 0;

          return (
            <button
              key={bId}
              type="button"
              onClick={() => {
                focusBuildingOnPanorama(bId);
                if (bId === 'launchpad' || bId === 'runway') {
                  if (selectedBuilding === bId) enterBuilding(bId);
                } else {
                  enterBuilding(bId);
                }
              }}
              style={{
                flex: '1 0 auto',
                minHeight: 46,
                minWidth: 94,
                padding: '4px 10px',
                borderRadius: 10,
                border: `1px solid ${isSel ? UI_COLORS.accentBlue : 'rgba(61,165,255,0.18)'}`,
                backgroundColor: isSel
                  ? 'rgba(61, 165, 255, 0.24)'
                  : 'rgba(15, 25, 42, 0.65)',
                color: UI_COLORS.textPrimary,
                cursor: 'pointer',
                display: 'flex',
                flexDirection: 'column',
                alignItems: 'center',
                justifyContent: 'center',
                gap: 2,
                position: 'relative',
              }}
            >
              <span style={{ fontSize: 13, fontWeight: 700, whiteSpace: 'nowrap' }}>
                {lang === 'zh' ? spec.nameZh : spec.nameEn.split(' ')[0]}
              </span>
              <span style={{ fontSize: 10.5, color: UI_COLORS.milestoneGold }}>
                Lv.{lvl}
              </span>
              {activeContractBadge > 0 && (
                <span
                  className="sw-tabular"
                  style={{
                    position: 'absolute',
                    top: 3,
                    right: 5,
                    minWidth: 18,
                    height: 18,
                    padding: '0 5px',
                    borderRadius: 9,
                    backgroundColor: UI_COLORS.accentBlue,
                    color: '#FFFFFF',
                    fontSize: 11,
                    fontWeight: 700,
                    display: 'inline-flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                  }}
                >
                  {activeContractBadge}
                </span>
              )}
            </button>
          );
        })}
      </nav>

      {/* 五大生涯建筑模态大厅 */}
      {activeModal === 'rnd' && (
        <RndTechTreeModal lang={lang} onClose={() => setSpaceCenterModal(null)} />
      )}
      {activeModal === 'missionControl' && (
        <MissionControlModal lang={lang} onClose={() => setSpaceCenterModal(null)} />
      )}
      {activeModal === 'astronautComplex' && (
        <AstronautComplexModal lang={lang} onClose={() => setSpaceCenterModal(null)} />
      )}
      {activeModal === 'archives' && (
        <ArchivesCodexModal lang={lang} onClose={() => setSpaceCenterModal(null)} />
      )}
      {activeModal === 'trackingStation' && (
        <TrackingStationModal lang={lang} onClose={() => setSpaceCenterModal(null)} />
      )}

      {/* 生涯 9 大设施等级与一键升级总览模态窗 */}
      {isCareer && facilityOverviewOpen && (
        <ModalDialog
          open
          title={
            lang === 'zh'
              ? `赤道星港 · 9 大设施等级与扩建总览 (可用资金: ${Math.round(save.funds).toLocaleString()})`
              : `Spaceport Facilities Upgrade (Funds: ${Math.round(save.funds).toLocaleString()})`
          }
          width={880}
          onClose={() => setFacilityOverviewOpen(false)}
        >
          <div
            style={{
              display: 'grid',
              gridTemplateColumns: 'repeat(auto-fill, minmax(256px, 1fr))',
              gap: 12,
            }}
          >
            {BUILDING_LAYOUT_ORDER.map((bId) => {
              const spec = BUILDING_SPECS[bId];
              const lvl = save.buildings[bId];
              const curSpec = spec.levels[lvl];
              const nxtSpec = lvl < 3 ? spec.levels[(lvl + 1) as 2 | 3] : null;
              const canAfford = nxtSpec ? save.funds >= nxtSpec.upgradeCostFunds : false;
              return (
                <div
                  key={bId}
                  style={{
                    padding: 14,
                    borderRadius: 12,
                    backgroundColor: 'rgba(13, 22, 38, 0.86)',
                    border: `1px solid ${lvl >= 3 ? UI_COLORS.milestoneGold : UI_COLORS.border}`,
                    display: 'flex',
                    flexDirection: 'column',
                    justifyContent: 'space-between',
                    gap: 8,
                  }}
                >
                  <div>
                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                      <strong style={{ fontSize: 15.5 }}>
                        {lang === 'zh' ? spec.nameZh : spec.nameEn}
                      </strong>
                      <span style={{ fontSize: 12, fontWeight: 700, color: UI_COLORS.milestoneGold }}>
                        Lv.{lvl} / 3
                      </span>
                    </div>
                    <div style={{ fontSize: 12, color: UI_COLORS.accentBlue, marginTop: 3 }}>
                      {lang === 'zh' ? curSpec.limitSummaryZh : curSpec.limitSummaryEn}
                    </div>
                    {nxtSpec && (
                      <div style={{ fontSize: 11.5, color: UI_COLORS.textSecondary, marginTop: 6 }}>
                        {lang === 'zh' ? `下一级: ${nxtSpec.limitSummaryZh}` : `Next: ${nxtSpec.limitSummaryEn}`}
                      </div>
                    )}
                  </div>
                  {nxtSpec ? (
                    <button
                      type="button"
                      className="sw-btn"
                      disabled={!canAfford}
                      onClick={() => {
                        const ok = upgradeBuilding(bId);
                        if (ok) {
                          setUpgradingAnim({ id: bId, startedAt: performance.now() });
                        }
                      }}
                      style={{
                        width: '100%',
                        minHeight: 44,
                        borderColor: UI_COLORS.milestoneGold,
                        color: UI_COLORS.milestoneGold,
                        backgroundColor: 'rgba(232, 198, 106, 0.14)',
                        opacity: canAfford ? 1 : 0.5,
                      }}
                    >
                      <CurrencyIcon kind="funds" size={15} />
                      <span>
                        {lang === 'zh'
                          ? `扩建至 Lv.${lvl + 1} (${nxtSpec.upgradeCostFunds.toLocaleString()})`
                          : `Upgrade Lv.${lvl + 1} (${nxtSpec.upgradeCostFunds.toLocaleString()})`}
                      </span>
                    </button>
                  ) : (
                    <div
                      style={{
                        minHeight: 40,
                        borderRadius: 8,
                        backgroundColor: 'rgba(232, 198, 106, 0.12)',
                        color: UI_COLORS.milestoneGold,
                        fontSize: 12,
                        fontWeight: 700,
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'center',
                      }}
                    >
                      {lang === 'zh' ? '已达最高等级 Lv.3' : 'Max Level Reached'}
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        </ModalDialog>
      )}
    </div>
  );
};

/** 设施模态大厅底部的生涯建筑等级状态与快捷升级栏 */
const FacilityUpgradeFooterButton: React.FC<{
  buildingId: BuildingId;
  lang: 'zh' | 'en';
}> = ({ buildingId, lang }) => {
  const save = useGameStore((s) => s.save);
  const upgradeBuilding = useGameStore((s) => s.upgradeBuilding);
  if (save.mode !== 'career') return null;

  const spec = BUILDING_SPECS[buildingId];
  const lvl = save.buildings[buildingId];
  const curSpec = spec.levels[lvl];
  const nextSpec = lvl < 3 ? spec.levels[(lvl + 1) as 2 | 3] : null;
  const canAfford = nextSpec ? save.funds >= nextSpec.upgradeCostFunds : false;

  return (
    <div
      style={{
        width: '100%',
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'space-between',
        gap: 12,
        flexWrap: 'wrap',
        borderTop: `1px solid ${UI_COLORS.border}`,
        paddingTop: 10,
      }}
    >
      <div style={{ fontSize: 12.5, color: UI_COLORS.textSecondary }}>
        <strong style={{ color: UI_COLORS.milestoneGold }}>
          {lang === 'zh' ? `${spec.nameZh} Lv.${lvl}` : `${spec.nameEn} Lv.${lvl}`}
        </strong>
        {' · '}
        <span>{lang === 'zh' ? curSpec.limitSummaryZh : curSpec.limitSummaryEn}</span>
        {nextSpec && (
          <span style={{ color: UI_COLORS.accentBlue }}>
            {lang === 'zh'
              ? `  →  下一级: ${nextSpec.limitSummaryZh}`
              : `  →  Next: ${nextSpec.limitSummaryEn}`}
          </span>
        )}
      </div>

      {nextSpec ? (
        <button
          type="button"
          className="sw-btn"
          disabled={!canAfford}
          onClick={() => upgradeBuilding(buildingId)}
          style={{
            minHeight: 44,
            borderColor: UI_COLORS.milestoneGold,
            color: UI_COLORS.milestoneGold,
            backgroundColor: 'rgba(232, 198, 106, 0.14)',
            opacity: canAfford ? 1 : 0.55,
          }}
        >
          <CurrencyIcon kind="funds" size={16} />
          <span>
            {lang === 'zh'
              ? `升级至 Lv.${lvl + 1} (${nextSpec.upgradeCostFunds.toLocaleString()})`
              : `Upgrade Lv.${lvl + 1} (${nextSpec.upgradeCostFunds.toLocaleString()})`}
          </span>
        </button>
      ) : (
        <span style={{ fontSize: 12, fontWeight: 700, color: UI_COLORS.milestoneGold }}>
          {lang === 'zh' ? '★ 已达最高等级 Lv.3' : '★ Max Level Lv.3'}
        </span>
      )}
    </div>
  );
};

// ============================================================================
// 1. 研发中心（9 层 46 节点科技树 + 零件规格预览）
// ============================================================================
const RndTechTreeModal: React.FC<{ lang: 'zh' | 'en'; onClose: () => void }> = ({
  lang,
  onClose,
}) => {
  const save = useGameStore((s) => s.save);
  const unlockTechNode = useGameStore((s) => s.unlockTechNode);
  const [selectedNodeId, setSelectedNodeId] = useState<string>('start');
  const [inspectedPartId, setInspectedPartId] = useState<string | null>(null);

  const selectedNode = TECH_NODE_MAP[selectedNodeId] ?? TECH_TREE_NODES[0];
  const unlockStatus = canUnlockTechNode(
    selectedNode.id,
    save.unlockedTechIds,
    save.science,
    save.buildings.rnd
  );
  const isUnlocked = save.unlockedTechIds.includes(selectedNode.id);

  const COL_W = 158;
  const ROW_H = 98;
  const PAD_X = 48;
  const PAD_Y = 42;
  const treeW = 9 * COL_W + PAD_X * 2;
  const treeH = 7 * ROW_H + PAD_Y * 2;

  const getNodeCenter = (n: (typeof TECH_TREE_NODES)[number]) => ({
    x: PAD_X + n.tier * COL_W + 38,
    y: PAD_Y + n.row * ROW_H + 38,
  });

  return (
    <ModalDialog
      open
      title={
        lang === 'zh'
          ? `研发中心 · 航天科技树 (可用科学点: ${save.science.toFixed(1)})`
          : `R&D Center · Tech Tree (Science: ${save.science.toFixed(1)})`
      }
      width={1140}
      onClose={onClose}
      footer={<FacilityUpgradeFooterButton buildingId="rnd" lang={lang} />}
    >
      <div
        style={{
          display: 'grid',
          gridTemplateColumns: 'minmax(0, 1fr) 330px',
          gap: 16,
          minHeight: 520,
          maxHeight: '72vh',
        }}
      >
        {/* 左侧横向可滚动 9 层科技树 */}
        <div
          style={{
            overflow: 'auto',
            borderRadius: 12,
            backgroundColor: '#0A1322',
            border: `1px solid ${UI_COLORS.border}`,
            position: 'relative',
          }}
        >
          <div style={{ position: 'relative', width: treeW, height: treeH }}>
            {/* 层级列背景标头 */}
            {[0, 1, 2, 3, 4, 5, 6, 7, 8].map((tier) => (
              <div
                key={tier}
                style={{
                  position: 'absolute',
                  left: PAD_X + tier * COL_W - 10,
                  top: 8,
                  width: 96,
                  textAlign: 'center',
                  fontSize: 11,
                  color: UI_COLORS.textSecondary,
                  fontWeight: 600,
                }}
              >
                Tier {tier}
              </div>
            ))}

            {/* 贝塞尔前置连接线 */}
            <svg
              width={treeW}
              height={treeH}
              style={{ position: 'absolute', inset: 0, pointerEvents: 'none' }}
            >
              {TECH_TREE_NODES.map((node) => {
                const dst = getNodeCenter(node);
                const nodeUnlocked = save.unlockedTechIds.includes(node.id);
                return node.prerequisites.map((preId) => {
                  const pre = TECH_NODE_MAP[preId];
                  if (!pre) return null;
                  const src = getNodeCenter(pre);
                  const preUnlocked = save.unlockedTechIds.includes(preId);
                  const midX = (src.x + dst.x) / 2;
                  return (
                    <path
                      key={`${preId}->${node.id}`}
                      d={`M ${src.x + 36} ${src.y} C ${midX} ${src.y}, ${midX} ${dst.y}, ${dst.x - 36} ${dst.y}`}
                      fill="none"
                      stroke={
                        nodeUnlocked
                          ? UI_COLORS.accentBlue
                          : preUnlocked
                            ? 'rgba(61, 165, 255, 0.55)'
                            : UI_COLORS.border
                      }
                      strokeWidth={nodeUnlocked ? 2.4 : 1.6}
                      strokeDasharray={!nodeUnlocked && preUnlocked ? '5 4' : undefined}
                    />
                  );
                });
              })}
            </svg>

            {/* 46 个科技节点 */}
            {TECH_TREE_NODES.map((node) => {
              const pos = getNodeCenter(node);
              const unlocked = save.unlockedTechIds.includes(node.id);
              const canBuy = canUnlockTechNode(
                node.id,
                save.unlockedTechIds,
                save.science,
                save.buildings.rnd
              ).canUnlock;
              const isSel = selectedNode.id === node.id;
              const iconPart = PART_CATALOG[node.iconPartId];
              const thumb = iconPart ? getPartThumbnailDataUrl(iconPart, undefined, 96) : '';

              return (
                <button
                  key={node.id}
                  type="button"
                  onClick={() => {
                    audioEngine.playUiClick();
                    setSelectedNodeId(node.id);
                    setInspectedPartId(null);
                  }}
                  style={{
                    position: 'absolute',
                    left: pos.x - 38,
                    top: pos.y - 38,
                    width: 76,
                    height: 76,
                    borderRadius: 12,
                    padding: 4,
                    cursor: 'pointer',
                    backgroundColor: unlocked
                      ? 'rgba(25, 48, 82, 0.9)'
                      : canBuy
                        ? 'rgba(20, 36, 62, 0.92)'
                        : 'rgba(13, 20, 34, 0.88)',
                    border: `${isSel ? 2.5 : 1.5}px solid ${
                      isSel
                        ? '#FFFFFF'
                        : unlocked
                          ? UI_COLORS.success
                          : canBuy
                            ? UI_COLORS.accentBlue
                            : UI_COLORS.border
                    }`,
                    boxShadow: isSel
                      ? '0 0 16px rgba(61,165,255,0.55)'
                      : canBuy
                        ? '0 0 10px rgba(61,165,255,0.28)'
                        : 'none',
                    display: 'flex',
                    flexDirection: 'column',
                    alignItems: 'center',
                    justifyContent: 'space-between',
                    opacity: unlocked || canBuy ? 1 : 0.62,
                  }}
                >
                  {thumb && (
                    <img
                      src={thumb}
                      alt={node.nameZh}
                      style={{ width: 40, height: 40, objectFit: 'contain' }}
                    />
                  )}
                  <span
                    style={{
                      fontSize: 10.5,
                      fontWeight: 600,
                      color: UI_COLORS.textPrimary,
                      whiteSpace: 'nowrap',
                      overflow: 'hidden',
                      textOverflow: 'ellipsis',
                      maxWidth: 68,
                    }}
                  >
                    {lang === 'zh' ? node.nameZh : node.nameEn}
                  </span>
                  <span
                    className="sw-tabular"
                    style={{
                      position: 'absolute',
                      top: -7,
                      right: -7,
                      padding: '1px 6px',
                      borderRadius: 8,
                      fontSize: 10,
                      fontWeight: 700,
                      backgroundColor: unlocked ? UI_COLORS.success : '#132238',
                      color: unlocked ? '#081510' : UI_COLORS.scienceBlue,
                      border: `1px solid ${unlocked ? UI_COLORS.success : UI_COLORS.scienceBlue}77`,
                    }}
                  >
                    {unlocked ? <ActionIcon name="check" size={11} color="#081510" /> : node.costScience}
                  </span>
                </button>
              );
            })}
          </div>
        </div>

        {/* 右侧节点详情与解锁零件列表 */}
        <div
          style={{
            display: 'flex',
            flexDirection: 'column',
            gap: 12,
            overflowY: 'auto',
            paddingRight: 4,
          }}
        >
          <div
            style={{
              padding: 14,
              borderRadius: 12,
              backgroundColor: 'rgba(13, 22, 38, 0.85)',
              border: `1px solid ${UI_COLORS.border}`,
              display: 'flex',
              flexDirection: 'column',
              gap: 8,
            }}
          >
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
              <span style={{ fontSize: 17, fontWeight: 700 }}>
                {lang === 'zh' ? selectedNode.nameZh : selectedNode.nameEn}
              </span>
              {selectedNode.unlocksSizeTier && (
                <SizeTierBadge tier={selectedNode.unlocksSizeTier} />
              )}
            </div>
            <div style={{ fontSize: 12.5, color: UI_COLORS.textSecondary, lineHeight: 1.5 }}>
              {lang === 'zh' ? selectedNode.descriptionZh : selectedNode.descriptionEn}
            </div>

            {isUnlocked ? (
              <div
                style={{
                  padding: '8px 12px',
                  borderRadius: 8,
                  backgroundColor: 'rgba(76, 216, 132, 0.16)',
                  color: UI_COLORS.success,
                  fontSize: 13,
                  fontWeight: 700,
                  textAlign: 'center',
                }}
              >
                <span style={{ display: 'inline-flex', alignItems: 'center', gap: 6, justifyContent: 'center' }}>
                  <ActionIcon name="check" size={15} color={UI_COLORS.success} />
                  <span>{lang === 'zh' ? '已掌握该项航天技术' : 'Technology Researched'}</span>
                </span>
              </div>
            ) : (
              <button
                type="button"
                className="sw-btn sw-btn-primary"
                disabled={!unlockStatus.canUnlock}
                onClick={() => unlockTechNode(selectedNode.id)}
                style={{
                  width: '100%',
                  opacity: unlockStatus.canUnlock ? 1 : 0.55,
                }}
              >
                <CurrencyIcon kind="science" size={18} />
                <span>
                  {unlockStatus.canUnlock
                    ? lang === 'zh'
                      ? `研发解锁 (${selectedNode.costScience} 科学点)`
                      : `Research (${selectedNode.costScience} Sci)`
                    : lang === 'zh'
                      ? unlockStatus.reasonZh
                      : unlockStatus.reasonEn}
                </span>
              </button>
            )}
          </div>

          <div style={{ fontSize: 13, fontWeight: 700, color: UI_COLORS.textSecondary }}>
            {lang === 'zh'
              ? `包含工程零件 (${selectedNode.partIds.length} 件 · 点击查看详细规格)`
              : `Included Parts (${selectedNode.partIds.length} · Click to inspect)`}
          </div>

          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)', gap: 8 }}>
            {selectedNode.partIds.map((pid) => {
              const pDef = PART_CATALOG[pid];
              if (!pDef) return null;
              const thumb = getPartThumbnailDataUrl(pDef, undefined, 96);
              const active = inspectedPartId === pid;
              return (
                <button
                  key={pid}
                  type="button"
                  onClick={() => {
                    audioEngine.playUiClick();
                    setInspectedPartId(active ? null : pid);
                  }}
                  style={{
                    padding: 6,
                    borderRadius: 10,
                    backgroundColor: active ? 'rgba(61,165,255,0.2)' : 'rgba(13,22,38,0.75)',
                    border: `1px solid ${active ? UI_COLORS.accentBlue : UI_COLORS.border}`,
                    color: UI_COLORS.textPrimary,
                    cursor: 'pointer',
                    display: 'flex',
                    flexDirection: 'column',
                    alignItems: 'center',
                    gap: 4,
                  }}
                >
                  <img
                    src={thumb}
                    alt={pDef.nameZh}
                    style={{ width: 48, height: 48, objectFit: 'contain' }}
                  />
                  <span
                    style={{
                      fontSize: 11,
                      textAlign: 'center',
                      lineHeight: 1.2,
                      display: '-webkit-box',
                      WebkitLineClamp: 2,
                      WebkitBoxOrient: 'vertical',
                      overflow: 'hidden',
                    }}
                  >
                    {lang === 'zh' ? pDef.nameZh : pDef.nameEn}
                  </span>
                </button>
              );
            })}
          </div>

          {inspectedPartId && PART_CATALOG[inspectedPartId] && (
            <PartInspectorCard
              part={PART_CATALOG[inspectedPartId]}
              lang={lang}
              compact
              onClose={() => setInspectedPartId(null)}
            />
          )}
        </div>
      </div>
    </ModalDialog>
  );
};

// ============================================================================
// 2. 任务中心（7 家机构动态合同大厅）
// ============================================================================
const MissionControlModal: React.FC<{ lang: 'zh' | 'en'; onClose: () => void }> = ({
  lang,
  onClose,
}) => {
  const save = useGameStore((s) => s.save);
  const acceptContract = useGameStore((s) => s.acceptContract);
  const cancelContract = useGameStore((s) => s.cancelContract);
  const refreshOfferedContracts = useGameStore((s) => s.refreshOfferedContracts);

  const [tab, setTab] = useState<'offered' | 'active' | 'completed'>('offered');

  const maxActive =
    BUILDING_SPECS.missionControl.levels[save.buildings.missionControl].maxActiveContracts ?? 2;
  const activeCount = save.contracts.filter((c) => c.status === 'active').length;
  const filtered = save.contracts.filter((c) => c.status === tab);

  return (
    <ModalDialog
      open
      title={
        lang === 'zh'
          ? `任务控制中心 · 进行中合同 ${activeCount} / ${maxActive}`
          : `Mission Control · Active ${activeCount} / ${maxActive}`
      }
      width={880}
      onClose={onClose}
      footer={<FacilityUpgradeFooterButton buildingId="missionControl" lang={lang} />}
    >
      <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 10 }}>
          <SegmentedSelect
            value={tab}
            onChange={setTab}
            options={[
              {
                value: 'offered',
                label:
                  lang === 'zh'
                    ? `待承接 (${save.contracts.filter((c) => c.status === 'offered').length})`
                    : 'Available',
              },
              {
                value: 'active',
                label: lang === 'zh' ? `执行中 (${activeCount})` : 'Active',
              },
              {
                value: 'completed',
                label:
                  lang === 'zh'
                    ? `已完成 (${save.contracts.filter((c) => c.status === 'completed').length})`
                    : 'Completed',
              },
            ]}
          />

          {save.mode === 'career' && tab === 'offered' && (
            <button
              type="button"
              className="sw-btn"
              onClick={() => {
                audioEngine.playUiClick();
                refreshOfferedContracts();
              }}
            >
              {lang === 'zh' ? '刷新委托池' : 'Refresh Contracts'}
            </button>
          )}
        </div>

        {save.mode === 'sandbox' ? (
          <div style={{ padding: 28, textAlign: 'center', color: UI_COLORS.textSecondary }}>
            {lang === 'zh'
              ? '当前为沙盒自由探索模式，无限资金与全部科技均已开放，无需承接商业合同。'
              : 'Contracts are disabled in Sandbox mode; all funds and technologies are unlocked.'}
          </div>
        ) : filtered.length === 0 ? (
          <div style={{ padding: 28, textAlign: 'center', color: UI_COLORS.textSecondary }}>
            {lang === 'zh' ? '当前列表暂无合同记录' : 'No contracts in this category.'}
          </div>
        ) : (
          <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
            {filtered.map((c) => {
              const agency = AGENCY_MAP[c.agencyId];
              const barColor = agency?.color ?? UI_COLORS.accentBlue;
              return (
                <div
                  key={c.id}
                  style={{
                    position: 'relative',
                    borderRadius: 12,
                    padding: '14px 16px 14px 20px',
                    backgroundColor: 'rgba(13, 22, 38, 0.85)',
                    border: `1px solid ${UI_COLORS.border}`,
                    overflow: 'hidden',
                    display: 'flex',
                    gap: 14,
                    alignItems: 'flex-start',
                  }}
                >
                  <div
                    style={{
                      position: 'absolute',
                      left: 0,
                      top: 0,
                      bottom: 0,
                      width: 5,
                      backgroundColor: barColor,
                    }}
                  />
                  <AgencyLogo agencyId={c.agencyId} size={46} color={barColor} />
                  <div style={{ flex: 1, display: 'flex', flexDirection: 'column', gap: 6 }}>
                    <div style={{ display: 'flex', justifyContent: 'space-between', gap: 10 }}>
                      <div>
                        <div style={{ fontSize: 16, fontWeight: 700 }}>
                          {lang === 'zh' ? c.titleZh : c.titleEn}
                        </div>
                        <div style={{ fontSize: 12, color: barColor, fontWeight: 600 }}>
                          {agency ? (lang === 'zh' ? agency.nameZh : agency.nameEn) : c.agencyId}
                        </div>
                      </div>
                      {c.status === 'offered' && (
                        <button
                          type="button"
                          className="sw-btn sw-btn-launch"
                          onClick={() => acceptContract(c.id)}
                          style={{ minHeight: 44, padding: '0 16px' }}
                        >
                          {lang === 'zh' ? '承接任务' : 'Accept'}
                        </button>
                      )}
                      {c.status === 'active' && (
                        <button
                          type="button"
                          className="sw-btn sw-btn-danger"
                          onClick={() => cancelContract(c.id)}
                          style={{ minHeight: 44, padding: '0 14px' }}
                        >
                          {lang === 'zh' ? '终止' : 'Cancel'}
                        </button>
                      )}
                    </div>

                    <div style={{ fontSize: 12.5, color: UI_COLORS.textSecondary, lineHeight: 1.45 }}>
                      {lang === 'zh' ? c.briefingZh : c.briefingEn}
                    </div>

                    {/* 目标清单 */}
                    <div style={{ display: 'flex', flexDirection: 'column', gap: 3, marginTop: 2 }}>
                      {c.objectives.map((obj) => (
                        <div
                          key={obj.id}
                          style={{
                            display: 'flex',
                            alignItems: 'center',
                            gap: 6,
                            fontSize: 12.5,
                            color: obj.completed ? UI_COLORS.success : UI_COLORS.textPrimary,
                          }}
                        >
                          {obj.completed ? (
                            <ActionIcon name="check" size={14} color={UI_COLORS.success} />
                          ) : (
                            <span style={{ width: 10, height: 10, borderRadius: '50%', border: `1.5px solid ${UI_COLORS.textSecondary}`, display: 'inline-block' }} />
                          )}
                          <span>{lang === 'zh' ? obj.textZh : obj.textEn}</span>
                        </div>
                      ))}
                    </div>

                    {/* 报酬行 */}
                    <div
                      style={{
                        display: 'flex',
                        flexWrap: 'wrap',
                        gap: 14,
                        marginTop: 4,
                        fontSize: 12.5,
                      }}
                    >
                      {c.advanceFunds > 0 && (
                        <span style={{ color: UI_COLORS.textSecondary }}>
                          {lang === 'zh' ? '预付: ' : 'Advance: '}
                          <strong className="sw-tabular" style={{ color: UI_COLORS.milestoneGold }}>
                            +{c.advanceFunds.toLocaleString()}
                          </strong>
                        </span>
                      )}
                      <span style={{ display: 'inline-flex', alignItems: 'center', gap: 4 }}>
                        <CurrencyIcon kind="funds" size={15} />
                        <strong className="sw-tabular" style={{ color: UI_COLORS.milestoneGold }}>
                          +{c.rewardFunds.toLocaleString()}
                        </strong>
                      </span>
                      {c.rewardScience > 0 && (
                        <span style={{ display: 'inline-flex', alignItems: 'center', gap: 4 }}>
                          <CurrencyIcon kind="science" size={15} />
                          <strong className="sw-tabular" style={{ color: UI_COLORS.scienceBlue }}>
                            +{c.rewardScience}
                          </strong>
                        </span>
                      )}
                      {c.rewardReputation > 0 && (
                        <span style={{ display: 'inline-flex', alignItems: 'center', gap: 4 }}>
                          <CurrencyIcon kind="reputation" size={15} />
                          <strong
                            className="sw-tabular"
                            style={{ color: UI_COLORS.reputationPurple }}
                          >
                            +{c.rewardReputation}
                          </strong>
                        </span>
                      )}
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>
    </ModalDialog>
  );
};

// ============================================================================
// 3. 宇航员中心（06 文档 7.1 节：纯 SVG 程序化宇航员肖像 + 招募大厅）
// ============================================================================
export const AstronautPortraitSvg: React.FC<{
  profile: AstronautProfile;
  size?: number;
  expression?: 'calm' | 'focused' | 'excited' | 'scared';
}> = ({ profile, size = 120, expression = 'calm' }) => {
  const { faceShape, skinColor, hairStyle, hairColor, glasses } = profile.appearance;
  const collarColor =
    profile.role === 'pilot'
      ? '#E5853B'
      : profile.role === 'engineer'
        ? '#3DA5FF'
        : '#4CD884';

  const rx = faceShape === 0 ? 22 : faceShape === 1 ? 24 : faceShape === 2 ? 20 : 23;
  const ry = faceShape === 0 ? 26 : faceShape === 1 ? 24 : faceShape === 2 ? 28 : 25;

  return (
    <svg
      width={size}
      height={Math.round(size * 1.18)}
      viewBox="0 0 120 140"
      fill="none"
      style={{ borderRadius: 10, backgroundColor: '#0C1728', flexShrink: 0 }}
    >
      {/* 背景微光环 */}
      <circle cx="60" cy="60" r="44" fill={collarColor} fillOpacity="0.1" />
      {/* 宇航服肩部与金属生命维持领环 */}
      <path
        d="M16 140 C18 106, 40 98, 60 98 C80 98, 102 106, 104 140 Z"
        fill="#E5ECF5"
        stroke="#8A99AD"
        strokeWidth="2"
      />
      <path d="M36 102 C44 114, 76 114, 84 102" stroke={collarColor} strokeWidth="6" strokeLinecap="round" />
      <rect x="48" y="118" width="24" height="12" rx="3" fill={collarColor} fillOpacity="0.85" />

      {/* 脖颈与双耳 */}
      <rect x="51" y="80" width="18" height="20" rx="6" fill={skinColor} />
      <circle cx={60 - rx} cy="58" r="5" fill={skinColor} />
      <circle cx={60 + rx} cy="58" r="5" fill={skinColor} />

      {/* 脸型轮廓 */}
      <ellipse cx="60" cy="56" rx={rx} ry={ry} fill={skinColor} />

      {/* 发型 (12 种变体映射) */}
      {hairStyle % 4 === 0 && (
        <path
          d={`M${60 - rx - 2} 52 C${60 - rx} 24, ${60 + rx} 24, ${60 + rx + 2} 52 C${60 + rx - 5} 36, ${60 - rx + 5} 36, ${60 - rx - 2} 52 Z`}
          fill={hairColor}
        />
      )}
      {hairStyle % 4 === 1 && (
        <path
          d={`M${60 - rx - 3} 56 C${60 - rx - 4} 20, ${60 + rx + 4} 20, ${60 + rx + 3} 56 L${60 + rx} 42 L60 36 L${60 - rx} 44 Z`}
          fill={hairColor}
        />
      )}
      {hairStyle % 4 === 2 && (
        <>
          <circle cx="60" cy="24" r="9" fill={hairColor} />
          <path
            d={`M${60 - rx - 2} 54 C${60 - rx} 25, ${60 + rx} 25, ${60 + rx + 2} 54 C${60 + 8} 38, ${60 - 8} 38, ${60 - rx - 2} 54 Z`}
            fill={hairColor}
          />
        </>
      )}
      {hairStyle % 4 === 3 && (
        <path
          d={`M${60 - rx} 48 C${60 - rx + 4} 26, ${60 + rx - 4} 26, ${60 + rx} 48 Z`}
          fill={hairColor}
        />
      )}

      {/* 眼睛与眉毛 */}
      <circle cx="51" cy="54" r={expression === 'scared' ? 3.3 : 2.5} fill="#182232" />
      <circle cx="69" cy="54" r={expression === 'scared' ? 3.3 : 2.5} fill="#182232" />
      <circle cx="51.8" cy="53.2" r="0.9" fill="#FFFFFF" />
      <circle cx="69.8" cy="53.2" r="0.9" fill="#FFFFFF" />

      {/* 可选眼镜 */}
      {glasses && (
        <g stroke="#2B394F" strokeWidth="1.8">
          <rect x="44" y="49" width="13" height="10" rx="3" />
          <rect x="63" y="49" width="13" height="10" rx="3" />
          <line x1="57" y1="54" x2="63" y2="54" />
        </g>
      )}

      {/* 实时表情嘴巴 */}
      {expression === 'calm' && (
        <path d="M54 68 Q60 73 66 68" stroke="#6E3B2B" strokeWidth="2.2" strokeLinecap="round" />
      )}
      {expression === 'focused' && (
        <line x1="54" y1="69" x2="66" y2="69" stroke="#6E3B2B" strokeWidth="2.2" strokeLinecap="round" />
      )}
      {expression === 'excited' && (
        <path d="M52 66 Q60 77 68 66 Z" fill="#8C3B32" />
      )}
      {expression === 'scared' && (
        <ellipse cx="60" cy="70" rx="4.5" ry="5.5" fill="#6E2B2B" />
      )}
    </svg>
  );
};

const AstronautComplexModal: React.FC<{ lang: 'zh' | 'en'; onClose: () => void }> = ({
  lang,
  onClose,
}) => {
  const save = useGameStore((s) => s.save);
  const candidatePool = useGameStore((s) => s.candidatePool);
  const hireAstronaut = useGameStore((s) => s.hireAstronaut);

  const maxCrew =
    BUILDING_SPECS.astronautComplex.levels[save.buildings.astronautComplex].maxAstronauts ?? 5;

  const roleLabel = (r: AstronautProfile['role']) =>
    r === 'pilot'
      ? lang === 'zh'
        ? '飞行员 (SAS辅助)'
        : 'Pilot'
      : r === 'engineer'
        ? lang === 'zh'
          ? '工程师 (在轨维修)'
          : 'Engineer'
        : lang === 'zh'
          ? '科学家 (科研加成)'
          : 'Scientist';

  return (
    <ModalDialog
      open
      title={
        lang === 'zh'
          ? `宇航员中心 · 在编乘员 ${save.astronauts.length} / ${maxCrew}`
          : `Astronaut Complex · Active Roster ${save.astronauts.length} / ${maxCrew}`
      }
      width={940}
      onClose={onClose}
      footer={<FacilityUpgradeFooterButton buildingId="astronautComplex" lang={lang} />}
    >
      <div style={{ display: 'flex', flexDirection: 'column', gap: 18 }}>
        <div>
          <div style={{ fontSize: 14, fontWeight: 700, marginBottom: 10, color: UI_COLORS.accentBlue }}>
            {lang === 'zh' ? '现役宇航员大队' : 'Active Astronaut Corps'}
          </div>
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(200px, 1fr))', gap: 12 }}>
            {save.astronauts.map((a) => (
              <div
                key={a.id}
                style={{
                  padding: 12,
                  borderRadius: 12,
                  backgroundColor: 'rgba(13, 22, 38, 0.85)',
                  border: `1px solid ${UI_COLORS.border}`,
                  display: 'flex',
                  flexDirection: 'column',
                  alignItems: 'center',
                  gap: 6,
                }}
              >
                <AstronautPortraitSvg profile={a} size={104} />
                <div style={{ fontWeight: 700, fontSize: 15 }}>{a.name}</div>
                <div style={{ fontSize: 12, color: UI_COLORS.textSecondary }}>{roleLabel(a.role)}</div>
                <div style={{ display: 'inline-flex', gap: 2 }}>
                  {[1, 2, 3, 4, 5].map((st) => (
                    <ActionIcon
                      key={st}
                      name="star"
                      size={13}
                      color={st <= Math.max(1, a.level) ? UI_COLORS.milestoneGold : UI_COLORS.border}
                    />
                  ))}
                </div>
                <span
                  style={{
                    fontSize: 11.5,
                    padding: '2px 9px',
                    borderRadius: 999,
                    backgroundColor:
                      a.status === 'available'
                        ? 'rgba(76, 216, 132, 0.16)'
                        : 'rgba(61, 165, 255, 0.2)',
                    color: a.status === 'available' ? UI_COLORS.success : UI_COLORS.accentBlue,
                  }}
                >
                  {a.status === 'available'
                    ? lang === 'zh'
                      ? '地面待命'
                      : 'Ready'
                    : lang === 'zh'
                      ? '执行太空任务中'
                      : 'On Mission'}
                </span>
              </div>
            ))}
          </div>
        </div>

        <div>
          <div style={{ fontSize: 14, fontWeight: 700, marginBottom: 10, color: UI_COLORS.milestoneGold }}>
            {lang === 'zh' ? '候选宇航员选拔池 (招募费用: 10,000)' : 'Applicant Pool (Hire: 10,000)'}
          </div>
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(200px, 1fr))', gap: 12 }}>
            {candidatePool.map((c) => (
              <div
                key={c.id}
                style={{
                  padding: 12,
                  borderRadius: 12,
                  backgroundColor: 'rgba(13, 22, 38, 0.65)',
                  border: `1px solid ${UI_COLORS.border}`,
                  display: 'flex',
                  flexDirection: 'column',
                  alignItems: 'center',
                  gap: 6,
                }}
              >
                <AstronautPortraitSvg profile={c} size={92} />
                <div style={{ fontWeight: 700, fontSize: 14.5 }}>{c.name}</div>
                <div style={{ fontSize: 12, color: UI_COLORS.textSecondary }}>{roleLabel(c.role)}</div>
                <div style={{ width: '100%', fontSize: 11, color: UI_COLORS.textSecondary }}>
                  {lang === 'zh' ? '胆识' : 'Courage'}: {Math.round(c.courage * 100)}% ·{' '}
                  {lang === 'zh' ? '沉着' : 'Calm'}: {Math.round((1 - c.stupidity) * 100)}%
                </div>
                <button
                  type="button"
                  className="sw-btn sw-btn-primary"
                  onClick={() => hireAstronaut(c.id)}
                  style={{ width: '100%', minHeight: 44, marginTop: 4 }}
                >
                  {lang === 'zh' ? '招募入列' : 'Hire'}
                </button>
              </div>
            ))}
          </div>
        </div>
      </div>
    </ModalDialog>
  );
};

// ============================================================================
// 4. 档案馆（太阳系探索地形剪影图鉴 + 8 大彩蛋秘闻录 + 29 枚六边形金色奖章墙）
// ============================================================================
const TerrainSilhouetteCardCanvas: React.FC<{
  body: CelestialBody;
  startDeg: number;
  endDeg: number;
  discovered: boolean;
  accentColor: string;
}> = ({ body, startDeg, endDeg, discovered, accentColor }) => {
  const ref = useRef<HTMLCanvasElement | null>(null);

  useEffect(() => {
    const cv = ref.current;
    if (!cv) return;
    const ctx = cv.getContext('2d');
    if (!ctx) return;
    const w = cv.width;
    const h = cv.height;
    ctx.clearRect(0, 0, w, h);

    // 星空/天体背景
    const bg = ctx.createLinearGradient(0, 0, 0, h);
    bg.addColorStop(0, '#070E1C');
    bg.addColorStop(1, discovered ? `${accentColor}33` : '#0E192D');
    ctx.fillStyle = bg;
    ctx.fillRect(0, 0, w, h);

    // 真实地形高度剖面采样
    const samples = 48;
    const elevs: number[] = [];
    let minE = Infinity;
    let maxE = -Infinity;
    for (let i = 0; i <= samples; i++) {
      const deg = startDeg + ((endDeg - startDeg) * i) / samples;
      const e = sampleTerrainElevationM(body, (deg * Math.PI) / 180);
      elevs.push(e);
      if (e < minE) minE = e;
      if (e > maxE) maxE = e;
    }
    const span = Math.max(200, maxE - minE);

    ctx.beginPath();
    ctx.moveTo(0, h);
    for (let i = 0; i <= samples; i++) {
      const x = (i / samples) * w;
      const norm = (elevs[i] - minE) / span;
      const y = h - 14 - norm * (h * 0.58);
      ctx.lineTo(x, y);
    }
    ctx.lineTo(w, h);
    ctx.closePath();
    ctx.fillStyle = discovered ? accentColor : '#152238';
    ctx.fill();
    ctx.strokeStyle = discovered ? '#FFFFFF88' : '#2A3A52';
    ctx.lineWidth = 1.4;
    ctx.stroke();
  }, [body, startDeg, endDeg, discovered, accentColor]);

  return (
    <canvas
      ref={ref}
      width={190}
      height={92}
      style={{ width: '100%', height: 92, borderRadius: 8, display: 'block' }}
    />
  );
};

const ArchivesCodexModal: React.FC<{ lang: 'zh' | 'en'; onClose: () => void }> = ({
  lang,
  onClose,
}) => {
  const save = useGameStore((s) => s.save);
  const [section, setSection] = useState<'codex' | 'science' | 'secrets' | 'medals'>('codex');
  const [bodyId, setBodyId] = useState<string>('earth');

  const body = CELESTIAL_MAP[bodyId] ?? ALL_CELESTIAL_BODIES[3];
  const totalDiscCount = Object.keys(save.discoveries).length;

  return (
    <ModalDialog
      open
      title={
        lang === 'zh'
          ? `星途档案馆 · 已收录太阳系发现 ${totalDiscCount} 处`
          : `Archives & Codex · ${totalDiscCount} Discoveries`
      }
      width={1020}
      onClose={onClose}
      footer={<FacilityUpgradeFooterButton buildingId="archives" lang={lang} />}
    >
      <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
        <SegmentedSelect
          value={section}
          onChange={setSection}
          options={[
            { value: 'codex', label: lang === 'zh' ? '26 天体地理与地标图鉴' : 'Planetary Atlas' },
            {
              value: 'science',
              label:
                lang === 'zh'
                  ? `科研采样矩阵 (${Object.keys(save.completedScienceKeys).length})`
                  : 'Science Matrix',
            },
            {
              value: 'secrets',
              label:
                lang === 'zh'
                  ? `深空秘闻录 (${EASTER_EGGS.filter((e) => save.discoveries[`egg:${e.id}`]).length}/${EASTER_EGGS.length})`
                  : 'Secret Anomalies',
            },
            {
              value: 'medals',
              label:
                lang === 'zh'
                  ? `里程碑勋章 (${Object.keys(save.unlockedMedals).length}/${MILESTONE_MEDALS.length})`
                  : 'Milestone Medals',
            },
          ]}
        />

        {section === 'codex' && (
          <>
            {/* 26 天体横向选择器 */}
            <div style={{ display: 'flex', gap: 6, overflowX: 'auto', paddingBottom: 6 }}>
              {ALL_CELESTIAL_BODIES.map((b) => {
                const active = b.id === body.id;
                return (
                  <button
                    key={b.id}
                    type="button"
                    onClick={() => {
                      audioEngine.playUiClick();
                      setBodyId(b.id);
                    }}
                    style={{
                      padding: '6px 14px',
                      minHeight: 44,
                      borderRadius: 999,
                      border: `1px solid ${active ? b.themeColor : UI_COLORS.border}`,
                      backgroundColor: active ? `${b.themeColor}33` : 'rgba(13,22,38,0.75)',
                      color: UI_COLORS.textPrimary,
                      fontSize: 12.5,
                      fontWeight: active ? 700 : 500,
                      whiteSpace: 'nowrap',
                      cursor: 'pointer',
                    }}
                  >
                    {lang === 'zh' ? b.nameZh : b.nameEn}
                  </button>
                );
              })}
            </div>

            {/* 知名地标卡片网格 */}
            <div style={{ fontSize: 13.5, fontWeight: 700, color: UI_COLORS.milestoneGold }}>
              {lang === 'zh'
                ? `${body.nameZh} · 知名自然与行星地标 (${body.landmarks.length})`
                : `${body.nameEn} · Named Landmarks (${body.landmarks.length})`}
            </div>
            <div
              style={{
                display: 'grid',
                gridTemplateColumns: 'repeat(auto-fill, minmax(195px, 1fr))',
                gap: 10,
              }}
            >
              {body.landmarks.map((lm) => {
                const disc = save.discoveries[`landmark:${lm.id}`];
                const isFound = Boolean(disc) || save.mode === 'sandbox';
                return (
                  <div
                    key={lm.id}
                    style={{
                      padding: 10,
                      borderRadius: 12,
                      backgroundColor: 'rgba(13, 22, 38, 0.85)',
                      border: `1px solid ${disc ? UI_COLORS.milestoneGold : UI_COLORS.border}`,
                      display: 'flex',
                      flexDirection: 'column',
                      gap: 6,
                    }}
                  >
                    <TerrainSilhouetteCardCanvas
                      body={body}
                      startDeg={lm.startDeg - 0.15}
                      endDeg={lm.endDeg + 0.15}
                      discovered={isFound}
                      accentColor={BIOME_CATEGORY_SPEC[lm.category]?.color ?? body.themeColor}
                    />
                    <div style={{ fontWeight: 700, fontSize: 14, color: isFound ? UI_COLORS.milestoneGold : UI_COLORS.textSecondary }}>
                      {isFound ? (lang === 'zh' ? lm.nameZh : lm.nameEn) : '？？？'}
                    </div>
                    <div style={{ fontSize: 11.5, color: UI_COLORS.textSecondary, lineHeight: 1.4 }}>
                      {isFound
                        ? lang === 'zh'
                          ? lm.taglineZh
                          : lm.taglineEn
                        : lang === 'zh'
                          ? `位于 ${body.nameZh} 方位 ${Math.round((lm.startDeg + lm.endDeg) / 2)}° 附近，飞越即可解锁`
                          : `Near ${Math.round((lm.startDeg + lm.endDeg) / 2)}° on ${body.nameEn}`}
                    </div>
                    {isFound && (
                      <div style={{ fontSize: 11, color: '#B7C6DC', lineHeight: 1.35 }}>
                        {lang === 'zh' ? lm.loreZh : lm.loreEn}
                      </div>
                    )}
                  </div>
                );
              })}
            </div>

            {/* 常规地貌分区卡片网格 */}
            {body.biomes.length > 0 && (
              <>
                <div style={{ fontSize: 13.5, fontWeight: 700, color: UI_COLORS.accentBlue, marginTop: 8 }}>
                  {lang === 'zh'
                    ? `${body.nameZh} · 自然地貌区 (${body.biomes.length})`
                    : `${body.nameEn} · Biome Regions (${body.biomes.length})`}
                </div>
                <div
                  style={{
                    display: 'grid',
                    gridTemplateColumns: 'repeat(auto-fill, minmax(185px, 1fr))',
                    gap: 10,
                  }}
                >
                  {body.biomes.map((bm) => {
                    const disc = save.discoveries[`biome:${body.id}:${bm.id}`];
                    const isFound = Boolean(disc) || save.mode === 'sandbox';
                    return (
                      <div
                        key={bm.id}
                        style={{
                          padding: 9,
                          borderRadius: 11,
                          backgroundColor: 'rgba(13, 22, 38, 0.72)',
                          border: `1px solid ${disc ? UI_COLORS.accentBlue : UI_COLORS.border}`,
                          display: 'flex',
                          flexDirection: 'column',
                          gap: 5,
                        }}
                      >
                        <TerrainSilhouetteCardCanvas
                          body={body}
                          startDeg={bm.startDeg}
                          endDeg={bm.endDeg}
                          discovered={isFound}
                          accentColor={bm.surfacePalette.base}
                        />
                        <div style={{ fontWeight: 700, fontSize: 13 }}>
                          {isFound ? (lang === 'zh' ? bm.nameZh : bm.nameEn) : '？？？'}
                        </div>
                        <div style={{ fontSize: 11, color: UI_COLORS.textSecondary }}>
                          {BIOME_CATEGORY_SPEC[bm.category]
                            ? lang === 'zh'
                              ? BIOME_CATEGORY_SPEC[bm.category].nameZh
                              : BIOME_CATEGORY_SPEC[bm.category].nameEn
                            : bm.category}
                        </div>
                      </div>
                    );
                  })}
                </div>
              </>
            )}
          </>
        )}

        {section === 'science' && (
          <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
            <div style={{ display: 'flex', gap: 6, overflowX: 'auto', paddingBottom: 6 }}>
              {ALL_CELESTIAL_BODIES.map((b) => {
                const active = b.id === body.id;
                return (
                  <button
                    key={b.id}
                    type="button"
                    onClick={() => {
                      audioEngine.playUiClick();
                      setBodyId(b.id);
                    }}
                    style={{
                      padding: '6px 14px',
                      minHeight: 44,
                      borderRadius: 999,
                      border: `1px solid ${active ? b.themeColor : UI_COLORS.border}`,
                      backgroundColor: active ? `${b.themeColor}33` : 'rgba(13,22,38,0.75)',
                      color: UI_COLORS.textPrimary,
                      fontSize: 12.5,
                      fontWeight: active ? 700 : 500,
                      whiteSpace: 'nowrap',
                      cursor: 'pointer',
                    }}
                  >
                    {lang === 'zh' ? b.nameZh : b.nameEn}
                  </button>
                );
              })}
            </div>

            <div
              style={{
                borderRadius: 12,
                border: `1px solid ${UI_COLORS.border}`,
                overflow: 'hidden',
                backgroundColor: 'rgba(11, 18, 32, 0.82)',
              }}
            >
              <div
                style={{
                  display: 'grid',
                  gridTemplateColumns: '180px repeat(6, 1fr)',
                  padding: '10px 12px',
                  borderBottom: `1px solid ${UI_COLORS.border}`,
                  fontSize: 12,
                  fontWeight: 700,
                  color: UI_COLORS.scienceBlue,
                }}
              >
                <span>{lang === 'zh' ? '地貌分区' : 'Biome'}</span>
                <span>{lang === 'zh' ? '地表' : 'Landed'}</span>
                <span>{lang === 'zh' ? '溅落' : 'Splash'}</span>
                <span>{lang === 'zh' ? '低空' : 'Fly Low'}</span>
                <span>{lang === 'zh' ? '高空' : 'Fly High'}</span>
                <span>{lang === 'zh' ? '低轨' : 'Space Low'}</span>
                <span>{lang === 'zh' ? '高轨' : 'Space High'}</span>
              </div>
              {body.biomes.map((bm) => {
                const sits = ['landed', 'splashed', 'flyingLow', 'flyingHigh', 'inSpaceLow', 'inSpaceHigh'] as const;
                return (
                  <div
                    key={bm.id}
                    style={{
                      display: 'grid',
                      gridTemplateColumns: '180px repeat(6, 1fr)',
                      padding: '8px 12px',
                      borderBottom: '1px solid rgba(42, 58, 82, 0.35)',
                      fontSize: 12,
                      alignItems: 'center',
                    }}
                  >
                    <span style={{ fontWeight: 600 }}>{lang === 'zh' ? bm.nameZh : bm.nameEn}</span>
                    {sits.map((sit) => {
                      const count = Object.entries(save.completedScienceKeys).filter(
                        ([k, ratio]) => ratio > 0 && k.endsWith(`:${body.id}:${sit}:${bm.id}`)
                      ).length;
                      return (
                        <span
                          key={sit}
                          className="sw-tabular"
                          style={{
                            color: count > 0 ? UI_COLORS.success : UI_COLORS.textDisabled,
                            fontWeight: count > 0 ? 700 : 400,
                          }}
                        >
                          {count > 0 ? `${count} 项` : '—'}
                        </span>
                      );
                    })}
                  </div>
                );
              })}
            </div>
          </div>
        )}

        {section === 'secrets' && (
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(280px, 1fr))', gap: 12 }}>
            {EASTER_EGGS.map((egg) => {
              const found = Boolean(save.discoveries[`egg:${egg.id}`]);
              const b = CELESTIAL_MAP[egg.bodyId];
              return (
                <div
                  key={egg.id}
                  style={{
                    padding: 14,
                    borderRadius: 12,
                    backgroundColor: 'rgba(13, 22, 38, 0.88)',
                    border: `1px solid ${found ? UI_COLORS.milestoneGold : UI_COLORS.border}`,
                    display: 'flex',
                    flexDirection: 'column',
                    gap: 6,
                  }}
                >
                  <div style={{ fontSize: 15, fontWeight: 700, color: found ? UI_COLORS.milestoneGold : UI_COLORS.textSecondary }}>
                    {found ? (lang === 'zh' ? egg.nameZh : egg.nameEn) : (lang === 'zh' ? '未知深空异常信号' : 'Unknown Deep-Space Anomaly')}
                  </div>
                  <div style={{ fontSize: 12.5, color: UI_COLORS.textSecondary, lineHeight: 1.5 }}>
                    {found
                      ? lang === 'zh'
                        ? `${egg.taglineZh} — ${egg.secretStoryZh}`
                        : `${egg.taglineEn} — ${egg.secretStoryEn}`
                      : lang === 'zh'
                        ? `深空遥测在【${b?.nameZh ?? egg.bodyId}】捕捉到微弱反射回波……亲自靠近勘探即可揭晓真相。`
                        : `Faint telemetry anomaly detected near ${b?.nameEn ?? egg.bodyId}...`}
                  </div>
                </div>
              );
            })}
          </div>
        )}

        {section === 'medals' && (
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(210px, 1fr))', gap: 12 }}>
            {MILESTONE_MEDALS.map((m) => {
              const unlocked = save.unlockedMedals[m.id];
              return (
                <div
                  key={m.id}
                  style={{
                    padding: 14,
                    borderRadius: 12,
                    backgroundColor: 'rgba(13, 22, 38, 0.85)',
                    border: `1px solid ${unlocked ? UI_COLORS.milestoneGold : UI_COLORS.border}`,
                    display: 'flex',
                    alignItems: 'center',
                    gap: 12,
                    opacity: unlocked ? 1 : 0.58,
                  }}
                >
                  <svg width={46} height={50} viewBox="0 0 48 52" fill="none" style={{ flexShrink: 0 }}>
                    <polygon
                      points="24,2 45,14 45,38 24,50 3,38 3,14"
                      fill={unlocked ? 'rgba(232,198,106,0.24)' : 'rgba(42,58,82,0.3)'}
                      stroke={unlocked ? UI_COLORS.milestoneGold : '#4B5E78'}
                      strokeWidth="2.4"
                    />
                    <polygon
                      points="24,8 39,17 39,35 24,44 9,35 9,17"
                      stroke={unlocked ? '#FFF0B8' : '#33455E'}
                      strokeWidth="1.2"
                    />
                    <path
                      d="M24 16l2.4 5 5.6.8-4 3.9.9 5.5L24 28.6l-4.9 2.6.9-5.5-4-3.9 5.6-.8L24 16Z"
                      fill={unlocked ? UI_COLORS.milestoneGold : '#5E7290'}
                    />
                  </svg>
                  <div>
                    <div style={{ fontWeight: 700, fontSize: 14, color: unlocked ? UI_COLORS.milestoneGold : UI_COLORS.textPrimary }}>
                      {lang === 'zh' ? m.nameZh : m.nameEn}
                    </div>
                    <div style={{ fontSize: 11.5, color: UI_COLORS.textSecondary, marginTop: 2, lineHeight: 1.35 }}>
                      {lang === 'zh' ? m.descriptionZh : m.descriptionEn}
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>
    </ModalDialog>
  );
};

// ============================================================================
// 5. 追踪站（在轨飞船接管/回收 + 宇航员插旗纪念名录）
// ============================================================================
const TrackingStationModal: React.FC<{ lang: 'zh' | 'en'; onClose: () => void }> = ({
  lang,
  onClose,
}) => {
  const save = useGameStore((s) => s.save);
  const switchToExistingVessel = useGameStore((s) => s.switchToExistingVessel);
  const recoverActiveVessel = useGameStore((s) => s.recoverActiveVessel);

  return (
    <ModalDialog
      open
      title={
        lang === 'zh'
          ? `深空追踪站 · 在册航天器 (${save.vessels.length}) 与纪念旗帜 (${save.surfaceObjects.length})`
          : `Tracking Station · Active Vessels (${save.vessels.length})`
      }
      width={780}
      onClose={onClose}
      footer={<FacilityUpgradeFooterButton buildingId="trackingStation" lang={lang} />}
    >
      <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
        {save.vessels.length === 0 ? (
          <div style={{ padding: 24, textAlign: 'center', color: UI_COLORS.textSecondary }}>
            {lang === 'zh'
              ? '当前尚无正在太空或外星球执行任务的航天器。请前往组装车间建造并发射！'
              : 'No active vessels in flight. Build and launch a spacecraft from the VAB!'}
          </div>
        ) : (
          save.vessels.map((v) => {
            const body = CELESTIAL_MAP[v.soiBodyId];
            const canRecover =
              v.soiBodyId === 'earth' &&
              (v.situation === 'landed' || v.situation === 'splashed' || v.situation === 'prelaunch');
            return (
              <div
                key={v.id}
                style={{
                  padding: 14,
                  borderRadius: 12,
                  backgroundColor: 'rgba(13, 22, 38, 0.85)',
                  border: `1px solid ${UI_COLORS.border}`,
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'space-between',
                  gap: 12,
                }}
              >
                <div>
                  <div style={{ fontSize: 16, fontWeight: 700 }}>{v.name}</div>
                  <div style={{ fontSize: 12.5, color: UI_COLORS.textSecondary, marginTop: 3 }}>
                    {body ? (lang === 'zh' ? body.nameZh : body.nameEn) : v.soiBodyId} ·{' '}
                    {v.situation.toUpperCase()} · {lang === 'zh' ? '海拔 ' : 'Alt '}
                    <span className="sw-tabular">{formatDistance(v.altitudeSeaLevelM)}</span>
                  </div>
                </div>
                <div style={{ display: 'flex', gap: 8 }}>
                  <button
                    type="button"
                    className="sw-btn sw-btn-primary"
                    onClick={() => switchToExistingVessel(v.id)}
                  >
                    {lang === 'zh' ? '接管飞行' : 'Fly'}
                  </button>
                  {canRecover && (
                    <button
                      type="button"
                      className="sw-btn sw-btn-launch"
                      onClick={() => {
                        useGameStore.setState((st) => ({
                          save: { ...st.save, activeVesselId: v.id },
                        }));
                        recoverActiveVessel();
                        onClose();
                      }}
                    >
                      {lang === 'zh' ? '回收结算' : 'Recover'}
                    </button>
                  )}
                </div>
              </div>
            );
          })
        )}

        {save.surfaceObjects.length > 0 && (
          <>
            <div style={{ fontSize: 13.5, fontWeight: 700, color: UI_COLORS.milestoneGold, marginTop: 6 }}>
              {lang === 'zh' ? '已部署异星旗帜与地表科学站' : 'Planted Flags & Surface Stations'}
            </div>
            {save.surfaceObjects.map((so) => {
              const b = CELESTIAL_MAP[so.bodyId];
              return (
                <div
                  key={so.id}
                  style={{
                    padding: '10px 14px',
                    borderRadius: 10,
                    backgroundColor: 'rgba(13, 22, 38, 0.65)',
                    border: `1px solid ${UI_COLORS.border}`,
                    fontSize: 13,
                  }}
                >
                  <strong style={{ color: UI_COLORS.milestoneGold }}>{so.title}</strong> ·{' '}
                  <span style={{ color: UI_COLORS.textSecondary }}>
                    {b ? (lang === 'zh' ? b.nameZh : b.nameEn) : so.bodyId} ({so.plantedBy})
                  </span>
                  {so.plaqueText && (
                    <div style={{ fontSize: 12, color: '#CBD6E6', marginTop: 3 }}>
                      “{so.plaqueText}”
                    </div>
                  )}
                </div>
              );
            })}
          </>
        )}
      </div>
    </ModalDialog>
  );
};
