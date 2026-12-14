import {
  AttachNode,
  Blueprint,
  BlueprintSummaryStats,
  G0,
  PartDefinition,
  PartVariantConfig,
  PlacedPart,
  RESOURCES,
  ResourceType,
  SIZE_TIERS,
  StageStats,
} from '../types';
import { measureOutlineWidthAtY } from '../data/parts/geometryBuilder';

export function rotateVec2(x: number, y: number, rad: number): { x: number; y: number } {
  const c = Math.cos(rad);
  const s = Math.sin(rad);
  return { x: x * c - y * s, y: x * s + y * c };
}

export function getPartResourceMassAndCost(
  maxResources: Partial<Record<ResourceType, number>>,
  fillRatio = 1.0
): { fuelMassKg: number; fuelCost: number; filled: Partial<Record<ResourceType, number>> } {
  let fuelMassKg = 0;
  let fuelCost = 0;
  const filled: Partial<Record<ResourceType, number>> = {};
  for (const [k, cap] of Object.entries(maxResources)) {
    if (!cap || cap <= 0) continue;
    const rType = k as ResourceType;
    const spec = RESOURCES[rType];
    const ratio = rType === 'electric' || rType === 'ablator' ? 1.0 : Math.max(0, Math.min(1, fillRatio));
    const amt = cap * ratio;
    filled[rType] = amt;
    fuelMassKg += amt * spec.densityKgPerUnit;
    fuelCost += amt * spec.costPerUnit;
  }
  return { fuelMassKg, fuelCost, filled };
}

export interface SnapCandidate {
  snapType: 'stack' | 'radial' | 'surface';
  x: number;
  y: number;
  rotation: number;
  mirrored: boolean;
  parentInstanceId: string;
  parentNodeId?: string;
  attachedNodeId?: string;
  targetNodeWorldX: number;
  targetNodeWorldY: number;
}

/** 获取以 rootId 为根的子树所有 instanceId（防止拖拽父零件吸附到自己的子零件上） */
export function collectSubtreeIds(parts: PlacedPart[], rootId: string): Set<string> {
  const set = new Set<string>([rootId]);
  let added = true;
  while (added) {
    added = false;
    for (const p of parts) {
      if (p.parentInstanceId && set.has(p.parentInstanceId) && !set.has(p.instanceId)) {
        set.add(p.instanceId);
        added = true;
      }
    }
  }
  return set;
}

/** 查找最佳堆叠或径向吸附位置 */
export function findBestAttachmentSnap(opts: {
  blueprint: Blueprint;
  partCatalog: Record<string, PartDefinition>;
  draggingPartId: string;
  draggingVariant: PartVariantConfig;
  draggingRotation?: number;
  excludedInstanceIds?: Set<string>;
  cursorX: number;
  cursorY: number;
  maxSnapDistM: number;
}): SnapCandidate | null {
  const dragDef = opts.partCatalog[opts.draggingPartId];
  if (!dragDef) return null;
  const dragGeo = dragDef.resolve(opts.draggingVariant);
  const rot = opts.draggingRotation ?? 0;
  const excluded = opts.excludedInstanceIds ?? new Set<string>();

  // 统计已经被占用的父节点 (parentInstanceId + parentNodeId)
  const occupiedNodes = new Set<string>();
  for (const p of opts.blueprint.parts) {
    if (excluded.has(p.instanceId)) continue;
    if (p.parentInstanceId && p.parentNodeId) {
      occupiedNodes.add(`${p.parentInstanceId}:${p.parentNodeId}`);
    }
    // 如果某个零件是根零件，检查是否有子零件占用了拖拽连接向它的节点
    if (p.attachedNodeId) {
      occupiedNodes.add(`${p.instanceId}:${p.attachedNodeId}`);
    }
  }

  let bestStack: { dist: number; cand: SnapCandidate } | null = null;
  const dragStackNodes = dragGeo.nodes.filter((n) => n.type === 'stack');

  // 1. 优先尝试堆叠节点精确对齐（0 误差）
  if (dragStackNodes.length > 0) {
    for (const host of opts.blueprint.parts) {
      if (excluded.has(host.instanceId)) continue;
      const hostDef = opts.partCatalog[host.partId];
      if (!hostDef) continue;
      const hostGeo = hostDef.resolve(host.variant);

      for (const hNode of hostGeo.nodes) {
        if (hNode.type !== 'stack') continue;
        if (occupiedNodes.has(`${host.instanceId}:${hNode.id}`)) continue;

        const hPos = rotateVec2(hNode.x, hNode.y, host.rotation);
        const hNorm = rotateVec2(hNode.nx, hNode.ny, host.rotation);
        const hwX = host.x + hPos.x;
        const hwY = host.y + hPos.y;

        for (const dNode of dragStackNodes) {
          if (dNode.tier !== hNode.tier) continue;
          const dPos = rotateVec2(dNode.x, dNode.y, rot);
          const dNorm = rotateVec2(dNode.nx, dNode.ny, rot);

          // 法向量必须严格反向 dot < -0.95
          const dot = hNorm.x * dNorm.x + hNorm.y * dNorm.y;
          if (dot > -0.95) continue;

          // 如果零件放在 cursorX, cursorY，dNode 在世界的位置：
          const curNodeX = opts.cursorX + dPos.x;
          const curNodeY = opts.cursorY + dPos.y;
          const dist = Math.hypot(curNodeX - hwX, curNodeY - hwY);
          if (dist <= opts.maxSnapDistM && (!bestStack || dist < bestStack.dist)) {
            bestStack = {
              dist,
              cand: {
                snapType: 'stack',
                x: Number((hwX - dPos.x).toFixed(6)),
                y: Number((hwY - dPos.y).toFixed(6)),
                rotation: rot,
                mirrored: false,
                parentInstanceId: host.instanceId,
                parentNodeId: hNode.id,
                attachedNodeId: dNode.id,
                targetNodeWorldX: hwX,
                targetNodeWorldY: hwY,
              },
            };
          }
        }
      }
    }
  }

  if (bestStack) return bestStack.cand;

  // 2. 尝试径向或正面贴附吸附
  const radialNode: AttachNode | undefined = dragGeo.nodes.find(
    (n) => n.type === 'radial' || n.type === 'surface'
  );
  if (radialNode) {
    let bestRadial: { dist: number; cand: SnapCandidate } | null = null;
    for (const host of opts.blueprint.parts) {
      if (excluded.has(host.instanceId)) continue;
      const hostDef = opts.partCatalog[host.partId];
      if (!hostDef || hostDef.isSurfaceOverlay) continue;
      const hostGeo = hostDef.resolve(host.variant);
      const hh = hostGeo.height / 2;

      // 将鼠标转到宿主局部空间
      const rel = rotateVec2(opts.cursorX - host.x, opts.cursorY - host.y, -host.rotation);
      if (rel.y < -hh + 0.05 || rel.y > hh - 0.05) continue;

      if (radialNode.type === 'surface') {
        const halfW = Math.max(0.2, measureOutlineWidthAtY(hostGeo.outlinePolygon, rel.y) / 2);
        if (Math.abs(rel.x) <= halfW + opts.maxSnapDistM * 0.5) {
          const clampedX = Math.max(-halfW * 0.65, Math.min(halfW * 0.65, rel.x));
          const worldPt = rotateVec2(clampedX, rel.y, host.rotation);
          const dist = Math.abs(rel.x - clampedX);
          if (!bestRadial || dist < bestRadial.dist) {
            bestRadial = {
              dist,
              cand: {
                snapType: 'surface',
                x: host.x + worldPt.x,
                y: host.y + worldPt.y,
                rotation: host.rotation,
                mirrored: clampedX < 0,
                parentInstanceId: host.instanceId,
                targetNodeWorldX: host.x + worldPt.x,
                targetNodeWorldY: host.y + worldPt.y,
              },
            };
          }
        }
      } else {
        // radial 侧面附着（右侧 side = +1，左侧 side = -1 镜像）
        const spanW = measureOutlineWidthAtY(hostGeo.outlinePolygon, rel.y) || hostGeo.width;
        const side: 1 | -1 = rel.x >= 0 ? 1 : -1;
        const surfaceX = side * (spanW / 2);
        const distToSide = Math.abs(rel.x - surfaceX);
        if (distToSide <= opts.maxSnapDistM) {
          // 零件原点到附着边的距离（推入 0.02m 防缝隙）
          const embedOffset = Math.max(0, Math.abs(radialNode.x) - 0.02);
          const partLocalX = surfaceX + side * embedOffset;
          const worldPt = rotateVec2(partLocalX, rel.y, host.rotation);
          const worldSurf = rotateVec2(surfaceX, rel.y, host.rotation);
          if (!bestRadial || distToSide < bestRadial.dist) {
            bestRadial = {
              dist: distToSide,
              cand: {
                snapType: 'radial',
                x: Number((host.x + worldPt.x).toFixed(6)),
                y: Number((host.y + worldPt.y).toFixed(6)),
                rotation: host.rotation,
                mirrored: side === -1,
                parentInstanceId: host.instanceId,
                attachedNodeId: radialNode.id,
                targetNodeWorldX: host.x + worldSurf.x,
                targetNodeWorldY: host.y + worldSurf.y,
              },
            };
          }
        }
      }
    }
    if (bestRadial) return bestRadial.cand;
  }

  return null;
}

/**
 * 当可调零件（燃料箱长度/顶底直径、转接器等）尺寸变更时，
 * 自动级联重算其所有子零件（以及如果是向上长高时保持底部锚定或中心锚定）的精确贴合位置！
 */
export function reflowBlueprintConnections(
  blueprint: Blueprint,
  partCatalog: Record<string, PartDefinition>
): Blueprint {
  const partMap = new Map<string, PlacedPart>();
  for (const p of blueprint.parts) {
    partMap.set(p.instanceId, { ...p });
  }

  const visited = new Set<string>();
  const queue: string[] = [];
  if (blueprint.rootInstanceId && partMap.has(blueprint.rootInstanceId)) {
    queue.push(blueprint.rootInstanceId);
    visited.add(blueprint.rootInstanceId);
  }
  for (const p of blueprint.parts) {
    if (!p.parentInstanceId && !visited.has(p.instanceId)) {
      queue.push(p.instanceId);
      visited.add(p.instanceId);
    }
  }

  while (queue.length > 0) {
    const curId = queue.shift()!;
    const parent = partMap.get(curId)!;
    const parentDef = partCatalog[parent.partId];
    if (!parentDef) continue;
    const parentGeo = parentDef.resolve(parent.variant);

    for (const child of partMap.values()) {
      if (child.parentInstanceId !== curId || visited.has(child.instanceId)) continue;
      visited.add(child.instanceId);
      const childDef = partCatalog[child.partId];
      if (childDef) {
        const childGeo = childDef.resolve(child.variant);
        if (child.parentNodeId && child.attachedNodeId) {
          const pNode = parentGeo.nodes.find((n) => n.id === child.parentNodeId);
          const cNode = childGeo.nodes.find((n) => n.id === child.attachedNodeId);
          if (pNode && cNode) {
            const pOff = rotateVec2(pNode.x, pNode.y, parent.rotation);
            const cOff = rotateVec2(cNode.x, cNode.y, child.rotation);
            const alignedX = parent.x + pOff.x - cOff.x;
            const alignedY = parent.y + pOff.y - cOff.y;

            if (pNode.type === 'stack' && cNode.type === 'stack') {
              const tierMatch =
                pNode.tier === cNode.tier || Math.abs(pNode.diameter - cNode.diameter) < 0.02;
              if (!tierMatch) {
                const pNorm = rotateVec2(pNode.nx, pNode.ny, parent.rotation);
                child.x = Number((alignedX + pNorm.x * 0.25).toFixed(6));
                child.y = Number((alignedY + pNorm.y * 0.25).toFixed(6));
                child.parentInstanceId = null;
                child.parentNodeId = undefined;
                child.attachedNodeId = undefined;
              } else {
                child.x = Number(alignedX.toFixed(6));
                child.y = Number(alignedY.toFixed(6));
              }
            } else {
              child.x = Number(alignedX.toFixed(6));
              child.y = Number(alignedY.toFixed(6));
            }
          } else {
            child.parentInstanceId = null;
            child.parentNodeId = undefined;
            child.attachedNodeId = undefined;
          }
        } else {
          // 径向子零件：按父零件新半宽更新横向贴合位置
          const rel = rotateVec2(child.x - parent.x, child.y - parent.y, -parent.rotation);
          const clampedY = Math.max(-parentGeo.height / 2 + 0.05, Math.min(parentGeo.height / 2 - 0.05, rel.y));
          const spanW = measureOutlineWidthAtY(parentGeo.outlinePolygon, clampedY) || parentGeo.width;
          const side = child.mirrored ? -1 : 1;
          const rNode = childGeo.nodes.find((n) => n.type === 'radial');
          if (rNode) {
            const embed = Math.max(0, Math.abs(rNode.x) - 0.02);
            const newLocalX = side * (spanW / 2 + embed);
            const wPt = rotateVec2(newLocalX, clampedY, parent.rotation);
            child.x = Number((parent.x + wPt.x).toFixed(6));
            child.y = Number((parent.y + wPt.y).toFixed(6));
          }
        }
      }
      queue.push(child.instanceId);
    }
  }

  // 防穿地保护：重排完所有零件坐标后，计算整船最低点 minBottomY；若 < 0.05，整体上移 0.15 - minBottomY
  if (partMap.size > 0) {
    let minBottomY = Infinity;
    for (const p of partMap.values()) {
      const def = partCatalog[p.partId];
      if (!def) continue;
      const geo = def.resolve(p.variant);
      const halfSpanY =
        Math.abs(Math.cos(p.rotation)) * (geo.height / 2) +
        Math.abs(Math.sin(p.rotation)) * (geo.width / 2);
      minBottomY = Math.min(minBottomY, p.y - halfSpanY);
    }
    if (Number.isFinite(minBottomY) && minBottomY < 0.05) {
      const shiftY = 0.15 - minBottomY;
      for (const p of partMap.values()) {
        p.y = Number((p.y + shiftY).toFixed(6));
      }
    }
  }

  return {
    ...blueprint,
    parts: blueprint.parts.map((p) => partMap.get(p.instanceId) ?? p),
  };
}

/** 计算程序化整流罩自动包络载荷的半径与总高度（07 文档 1.8 节） */
export function computeAutoFairingDimensions(
  blueprint: Blueprint,
  partCatalog: Record<string, PartDefinition>,
  baseDiameterM: number,
  fairingBaseY: number
): { radiusM: number; heightM: number } {
  let maxHalfW = baseDiameterM / 2;
  let maxTopY = fairingBaseY + baseDiameterM * 0.8;

  for (const p of blueprint.parts) {
    const def = partCatalog[p.partId];
    if (!def || def.capabilities.isFairing) continue;
    const geo = def.resolve(p.variant);
    const pTop = p.y + geo.height / 2;
    const pBot = p.y - geo.height / 2;
    if (pTop > fairingBaseY + 0.15 && pBot >= fairingBaseY - 0.1) {
      maxTopY = Math.max(maxTopY, pTop);
      maxHalfW = Math.max(maxHalfW, Math.abs(p.x) + geo.width / 2 + 0.1);
    }
  }

  // 允许锤头整流罩最多比底座大一级（约 1.5 倍底座半径）
  const maxAllowedRadius = (baseDiameterM / 2) * 1.55;
  const radiusM = Number(Math.min(maxAllowedRadius, Math.max(baseDiameterM / 2, maxHalfW)).toFixed(2));
  const payloadCylH = Math.max(0.6, maxTopY - fairingBaseY + 0.2);
  const ogiveTipH = radiusM * 2 * 1.1;
  const heightM = Number((payloadCylH + ogiveTipH).toFixed(2));

  return { radiusM, heightM };
}

/** 精确计算蓝图的整船质量、重心/推力中心/升力中心、分级推重比与齐奥尔科夫斯基 Delta-V */
export function computeBlueprintStats(
  blueprint: Blueprint,
  partCatalog: Record<string, PartDefinition>,
  surfaceGravityMS2 = G0
): BlueprintSummaryStats {
  let totalMassKg = 0;
  let dryMassKg = 0;
  let totalCost = 0;
  let minX = Infinity;
  let maxX = -Infinity;
  let minY = Infinity;
  let maxY = -Infinity;

  let weightedComX = 0;
  let weightedComY = 0;
  let weightedCotX = 0;
  let weightedCotY = 0;
  let totalThrustVac = 0;
  let weightedColX = 0;
  let weightedColY = 0;
  let totalWingArea = 0;

  interface PartCalcEntry {
    placed: PlacedPart;
    def: PartDefinition;
    dryKg: number;
    fuelKg: number;
    resources: Partial<Record<ResourceType, number>>;
    engine?: ReturnType<PartDefinition['resolve']>['engine'];
  }

  const entries = new Map<string, PartCalcEntry>();

  for (const p of blueprint.parts) {
    const def = partCatalog[p.partId];
    if (!def) continue;
    const geo = def.resolve(p.variant);
    const { fuelMassKg, fuelCost, filled } = getPartResourceMassAndCost(
      geo.resources,
      p.variant.fuelFillRatio ?? 1.0
    );
    const partTotalKg = geo.dryMassKg + fuelMassKg;

    totalMassKg += partTotalKg;
    dryMassKg += geo.dryMassKg;
    totalCost += geo.cost + Math.round(fuelCost);

    minX = Math.min(minX, p.x - geo.width / 2);
    maxX = Math.max(maxX, p.x + geo.width / 2);
    minY = Math.min(minY, p.y - geo.height / 2);
    maxY = Math.max(maxY, p.y + geo.height / 2);

    const comOff = rotateVec2(geo.comX, geo.comY, p.rotation);
    weightedComX += (p.x + comOff.x) * partTotalKg;
    weightedComY += (p.y + comOff.y) * partTotalKg;

    if (geo.engine) {
      const tKN = Math.max(geo.engine.thrustVacuumKN, geo.engine.thrustSeaLevelKN);
      totalThrustVac += tKN;
      weightedCotX += p.x * tKN;
      weightedCotY += (p.y + geo.engine.nozzleOffsetYM) * tKN;
    }

    if (def.capabilities.wingAreaM2 && def.capabilities.wingAreaM2 > 0) {
      const area = def.capabilities.wingAreaM2;
      totalWingArea += area;
      weightedColX += p.x * area;
      weightedColY += p.y * area;
    }

    entries.set(p.instanceId, {
      placed: p,
      def,
      dryKg: geo.dryMassKg,
      fuelKg: fuelMassKg,
      resources: { ...filled },
      engine: geo.engine,
    });
  }

  const comX = totalMassKg > 0 ? weightedComX / totalMassKg : 0;
  const comY = totalMassKg > 0 ? weightedComY / totalMassKg : 0;
  const cotX = totalThrustVac > 0 ? weightedCotX / totalThrustVac : comX;
  const cotY = totalThrustVac > 0 ? weightedCotY / totalThrustVac : comY;
  const colX = totalWingArea > 0 ? weightedColX / totalWingArea : comX;
  const colY = totalWingArea > 0 ? weightedColY / totalWingArea : comY;

  // 模拟逐级点火与抛级计算每级 Delta-V 与推重比
  const remainingIds = new Set<string>(entries.keys());
  const activeEngines = new Set<string>();
  const stageCount = Math.max(1, blueprint.stages.length);
  const stageStats: StageStats[] = [];

  // 如果 blueprint.stages 为空但有发动机，做单级兜底模拟
  const effectiveStages: string[][] =
    blueprint.stages.some((s) => s.length > 0)
      ? blueprint.stages
      : [Array.from(entries.keys())];

  // 辅助函数：将 poolIds 内的零件视作无向连接图，断开/移除给定分离器 decouplerId 后，
  // 保留包含主控舱（isCommand || isProbe）的连通分量作为继续飞行的上面级，返回被抛离的所有 instanceId（含该分离器自身）
  const computeJettisonedByDecoupler = (poolIds: Set<string>, decouplerId: string): Set<string> => {
    const jettisoned = new Set<string>();
    if (!poolIds.has(decouplerId)) return jettisoned;
    jettisoned.add(decouplerId);

    const decEnt = entries.get(decouplerId);
    // 纯载荷蛤壳整流罩（DEC-04）仅抛离罩体自身，不切分内部载荷与底座的连接
    if (decEnt?.def.id === 'DEC-04') {
      return jettisoned;
    }

    const activeNodes = new Set<string>(poolIds);
    activeNodes.delete(decouplerId);
    if (activeNodes.size === 0) return jettisoned;

    const adj = new Map<string, Set<string>>();
    for (const id of activeNodes) adj.set(id, new Set());
    for (const id of activeNodes) {
      const p = entries.get(id)?.placed;
      if (p?.parentInstanceId && activeNodes.has(p.parentInstanceId)) {
        adj.get(id)!.add(p.parentInstanceId);
        adj.get(p.parentInstanceId)!.add(id);
      }
    }

    const visited = new Set<string>();
    const components: string[][] = [];
    for (const id of activeNodes) {
      if (visited.has(id)) continue;
      const comp: string[] = [];
      const q = [id];
      visited.add(id);
      while (q.length > 0) {
        const cur = q.shift()!;
        comp.push(cur);
        for (const nb of adj.get(cur) ?? []) {
          if (!visited.has(nb)) {
            visited.add(nb);
            q.push(nb);
          }
        }
      }
      components.push(comp);
    }

    if (components.length <= 1) {
      return jettisoned;
    }

    const scoreComp = (comp: string[]): number => {
      let score = 0;
      let sumY = 0;
      for (const cid of comp) {
        const ce = entries.get(cid);
        if (!ce) continue;
        if (ce.def.capabilities.isCommand) score += 10_000;
        if (ce.def.capabilities.isProbe) score += 4_000;
        if (blueprint.rootInstanceId === cid) score += 100;
        sumY += ce.placed.y;
      }
      const avgY = comp.length > 0 ? sumY / comp.length : 0;
      return score + avgY * 0.5 + comp.length * 0.01;
    };

    components.sort((a, b) => scoreComp(b) - scoreComp(a));
    const keptSet = new Set<string>(components[0]);
    for (const id of activeNodes) {
      if (!keptSet.has(id)) {
        jettisoned.add(id);
      }
    }
    return jettisoned;
  };

  // 辅助函数：计算给定发动机在不越过未分离分离器隔板（支持 fuelLine 跨接）时可抽取的燃料池零件集合
  const getEngineReachableFuelPool = (engineId: string, poolIds: Set<string>): Set<string> => {
    const adj = new Map<string, Set<string>>();
    for (const id of poolIds) adj.set(id, new Set());
    for (const id of poolIds) {
      const ce = entries.get(id);
      if (!ce) continue;
      const isBarrier = Boolean(ce.def.capabilities.decoupleForceKN && ce.def.capabilities.decoupleForceKN > 0);
      const pid = ce.placed.parentInstanceId;
      if (pid && poolIds.has(pid) && !isBarrier) {
        const pEnt = entries.get(pid);
        const parentIsBarrier = Boolean(
          pEnt?.def.capabilities.decoupleForceKN && pEnt.def.capabilities.decoupleForceKN > 0
        );
        if (!parentIsBarrier) {
          adj.get(id)!.add(pid);
          adj.get(pid)!.add(id);
        }
      }
      // DEC-10 燃料管路允许从供油侧流向受油侧
      if (
        ce.def.capabilities.isStrutOrFuelLine === 'fuelLine' &&
        pid &&
        ce.placed.targetInstanceId &&
        poolIds.has(pid) &&
        poolIds.has(ce.placed.targetInstanceId)
      ) {
        adj.get(ce.placed.targetInstanceId)!.add(pid);
        adj.get(pid)!.add(ce.placed.targetInstanceId);
      }
    }

    const reachable = new Set<string>();
    if (!poolIds.has(engineId)) return reachable;
    const q = [engineId];
    reachable.add(engineId);
    while (q.length > 0) {
      const cur = q.shift()!;
      for (const nb of adj.get(cur) ?? []) {
        if (!reachable.has(nb)) {
          reachable.add(nb);
          q.push(nb);
        }
      }
    }
    return reachable;
  };

  for (let sIdx = 0; sIdx < effectiveStages.length; sIdx++) {
    const stagePartIds = effectiveStages[sIdx] ?? [];

    // 1. 触发本级中的分离器（无向图断开分离器后保留含主控舱的连通分量，抛掉其余部分与分离器自身）与激活本级发动机
    for (const pid of stagePartIds) {
      const ent = entries.get(pid);
      if (!ent || !remainingIds.has(pid)) continue;

      if (ent.def.capabilities.isLaunchClamp) {
        remainingIds.delete(pid);
        continue;
      }

      if (ent.def.capabilities.decoupleForceKN && ent.def.capabilities.decoupleForceKN > 0) {
        const jettisoned = computeJettisonedByDecoupler(remainingIds, pid);
        for (const sid of jettisoned) {
          remainingIds.delete(sid);
          activeEngines.delete(sid);
        }
      } else if (ent.engine) {
        activeEngines.add(pid);
      }
    }

    // 计算当前级起始总质量
    let startMassKg = 0;
    for (const rid of remainingIds) {
      const e = entries.get(rid)!;
      startMassKg += e.dryKg + e.fuelKg;
    }

    // 汇总当前所有激活发动机推力、质量流率及每台发动机可抽取的燃料池（绝不越过未触发的分离器偷烧上面级燃料！）
    let sumThrustVacKN = 0;
    let sumThrustSlKN = 0;
    let sumMassFlowKgPerS = 0;
    const reachableFuelTankIds = new Set<string>();
    const engineFuelTypes = new Map<string, Set<ResourceType>>();

    for (const eid of activeEngines) {
      if (!remainingIds.has(eid)) continue;
      const e = entries.get(eid)!;
      if (!e.engine) continue;
      sumThrustVacKN += e.engine.thrustVacuumKN;
      sumThrustSlKN += e.engine.thrustSeaLevelKN;
      const mdot =
        e.engine.thrustVacuumKN > 0
          ? (e.engine.thrustVacuumKN * 1000) / (Math.max(10, e.engine.ispVacuum) * G0)
          : (e.engine.thrustSeaLevelKN * 1000) / (Math.max(10, e.engine.ispSeaLevel) * G0);
      sumMassFlowKgPerS += mdot;

      const rTypes = new Set<ResourceType>();
      for (const rk of Object.keys(e.engine.propellants) as ResourceType[]) {
        if (rk !== 'electric' && rk !== 'intakeAir') {
          rTypes.add(rk);
        }
      }
      const pool = e.def.family === 'SRB' ? new Set([eid]) : getEngineReachableFuelPool(eid, remainingIds);
      for (const tid of pool) {
        reachableFuelTankIds.add(tid);
        if (!engineFuelTypes.has(tid)) engineFuelTypes.set(tid, new Set());
        const tSet = engineFuelTypes.get(tid)!;
        for (const rt of rTypes) tSet.add(rt);
      }
    }

    // 若下一级包含径向分离器等半级抛离事件，仅先烧光即将被抛离分支或受限于其燃烧时间的推进剂
    const nextStageIds = effectiveStages[sIdx + 1] ?? [];
    let nextDecoupledPool: Set<string> | null = null;
    for (const npid of nextStageIds) {
      const nent = entries.get(npid);
      if (nent && nent.def.capabilities.decoupleForceKN && remainingIds.has(npid)) {
        const sub = computeJettisonedByDecoupler(remainingIds, npid);
        if (!nextDecoupledPool) nextDecoupledPool = new Set();
        for (const id of sub) nextDecoupledPool.add(id);
      }
    }

    // 检查是否存在“并联半级分离”：即部分激活发动机将在下一级被抛离，而另一部分激活发动机继续留存
    let boosterBurnLimitSec: number | null = null;
    let coreMdotKgPerS = 0;
    if (nextDecoupledPool && nextDecoupledPool.size > 0) {
      let jettisonedMdot = 0;
      let keptMdot = 0;
      for (const eid of activeEngines) {
        if (!remainingIds.has(eid)) continue;
        const e = entries.get(eid)!;
        if (!e.engine) continue;
        const mdot =
          e.engine.thrustVacuumKN > 0
            ? (e.engine.thrustVacuumKN * 1000) / (Math.max(10, e.engine.ispVacuum) * G0)
            : (e.engine.thrustSeaLevelKN * 1000) / (Math.max(10, e.engine.ispSeaLevel) * G0);
        if (nextDecoupledPool.has(eid)) jettisonedMdot += mdot;
        else keptMdot += mdot;
      }
      if (jettisonedMdot > 0 && keptMdot > 0) {
        let jettisonedFuelKg = 0;
        for (const tid of reachableFuelTankIds) {
          if (!nextDecoupledPool.has(tid)) continue;
          const ent = entries.get(tid)!;
          for (const rk of engineFuelTypes.get(tid) ?? []) {
            const amt = ent.resources[rk] ?? 0;
            if (amt > 0) jettisonedFuelKg += amt * RESOURCES[rk].densityKgPerUnit;
          }
        }
        if (jettisonedFuelKg > 0) {
          boosterBurnLimitSec = jettisonedFuelKg / jettisonedMdot;
          coreMdotKgPerS = keptMdot;
        }
      }
    }

    let burnableFuelKg = 0;
    let remainingCoreQuotaKg =
      boosterBurnLimitSec !== null ? coreMdotKgPerS * boosterBurnLimitSec : Infinity;

    for (const rid of reachableFuelTankIds) {
      // 如果下一级有串联分离器且当前没有该侧发动机激活，不跨分离器的 reachableFuelTankIds 已经天然保护了上面级！
      const isJettisonedNext = nextDecoupledPool ? nextDecoupledPool.has(rid) : true;
      const ent = entries.get(rid)!;
      const allowedTypes = engineFuelTypes.get(rid);
      if (!allowedTypes || allowedTypes.size === 0) continue;

      if (boosterBurnLimitSec !== null && !isJettisonedNext) {
        // 并联留存芯级：在本半级最多只烧 remainingCoreQuotaKg 质量的推进剂，余油留给抛掉助推器后的下一级
        let tankTargetFuelKg = 0;
        for (const rk of allowedTypes) {
          const amt = ent.resources[rk] ?? 0;
          if (amt > 0) tankTargetFuelKg += amt * RESOURCES[rk].densityKgPerUnit;
        }
        if (tankTargetFuelKg > 0 && remainingCoreQuotaKg > 0) {
          const takeRatio = Math.min(1, remainingCoreQuotaKg / tankTargetFuelKg);
          for (const rk of allowedTypes) {
            const amt = ent.resources[rk] ?? 0;
            if (amt > 0) {
              const takenUnits = amt * takeRatio;
              const takenKg = takenUnits * RESOURCES[rk].densityKgPerUnit;
              burnableFuelKg += takenKg;
              remainingCoreQuotaKg = Math.max(0, remainingCoreQuotaKg - takenKg);
              ent.resources[rk] = amt - takenUnits;
            }
          }
        }
      } else {
        for (const rk of allowedTypes) {
          const amt = ent.resources[rk] ?? 0;
          if (amt > 0) {
            burnableFuelKg += amt * RESOURCES[rk].densityKgPerUnit;
            ent.resources[rk] = 0;
          }
        }
      }

      // 更新剩余燃料质量
      let remFuel = 0;
      for (const [k, v] of Object.entries(ent.resources)) {
        if (v && v > 0) remFuel += v * RESOURCES[k as ResourceType].densityKgPerUnit;
      }
      ent.fuelKg = remFuel;
    }

    const endMassKg = Math.max(1, startMassKg - burnableFuelKg);
    const effIspVac =
      sumMassFlowKgPerS > 0 ? (sumThrustVacKN * 1000) / (sumMassFlowKgPerS * G0) : 0;
    const effIspSl =
      sumMassFlowKgPerS > 0 ? (sumThrustSlKN * 1000) / (sumMassFlowKgPerS * G0) : 0;

    const dvVac =
      effIspVac > 0 && startMassKg > endMassKg
        ? effIspVac * G0 * Math.log(startMassKg / endMassKg)
        : 0;
    const dvSl =
      effIspSl > 0 && startMassKg > endMassKg
        ? effIspSl * G0 * Math.log(startMassKg / endMassKg)
        : 0;

    const weightN = startMassKg * surfaceGravityMS2;
    const twrSl = weightN > 0 ? (sumThrustSlKN * 1000) / weightN : 0;
    const twrVac = weightN > 0 ? (sumThrustVacKN * 1000) / weightN : 0;
    const burnTimeSec = sumMassFlowKgPerS > 0 ? burnableFuelKg / sumMassFlowKgPerS : 0;

    stageStats.push({
      stageIndex: sIdx,
      partIds: stagePartIds,
      deltaVVacuum: dvVac,
      deltaVSeaLevel: dvSl,
      twrSeaLevel: twrSl,
      twrVacuum: twrVac,
      burnTimeSec,
      thrustVacuumKN: sumThrustVacKN,
      startMassKg,
      endMassKg,
    });
  }

  const firstActiveStage =
    stageStats.find((s) => s.thrustVacuumKN > 0 || s.twrSeaLevel > 0) ?? stageStats[0];
  const totalDeltaVVacuum = stageStats.reduce((acc, s) => acc + s.deltaVVacuum, 0);
  const totalDeltaVSeaLevel = stageStats.reduce((acc, s) => acc + s.deltaVSeaLevel, 0);

  return {
    totalMassKg,
    dryMassKg,
    totalCost,
    partCount: blueprint.parts.length,
    widthM: Number.isFinite(minX) ? Math.max(0, maxX - minX) : 0,
    heightM: Number.isFinite(minY) ? Math.max(0, maxY - minY) : 0,
    comX,
    comY,
    cotX,
    cotY,
    colX,
    colY,
    hasThrust: totalThrustVac > 0,
    hasLift: totalWingArea > 0,
    twrSeaLevel: firstActiveStage ? firstActiveStage.twrSeaLevel : 0,
    twrVacuum: firstActiveStage ? firstActiveStage.twrVacuum : 0,
    totalDeltaVVacuum,
    totalDeltaVSeaLevel,
    stages: stageStats.slice(0, stageCount),
  };
}
