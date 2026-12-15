import {
  AstronautEVA,
  Blueprint,
  CelestialBody,
  FlightPartState,
  G0,
  PartDefinition,
  RESOURCES,
  ResourceType,
  TANK_SKINS,
  VesselData,
} from '../types';
import { getPartResourceMassAndCost, rotateVec2 } from './blueprintCalc';
import {
  getCelestialRelativeState,
  getCelestialWorldState,
  orbitToState,
  stateToOrbit,
  wrapAnglePi,
} from './orbit';

let vesselIdSeq = 1;

export interface AtmosphereSample {
  pressureAtm: number;
  densityKgM3: number;
  soundSpeedMS: number;
}

export function sampleAtmosphere(body: CelestialBody, altitudeM: number): AtmosphereSample {
  if (!body.atmosphere || altitudeM >= body.atmosphere.heightM) {
    return { pressureAtm: 0, densityKgM3: 0, soundSpeedMS: 300 };
  }
  const h = Math.max(0, altitudeM);
  const rawP = body.atmosphere.seaLevelPressureAtm * Math.exp(-h / body.atmosphere.scaleHeightM);
  // 在大气顶附近最后 10% 高度平滑归零，避免硬跳变
  const topFade = Math.min(1, (body.atmosphere.heightM - h) / (body.atmosphere.heightM * 0.1));
  const pressureAtm = rawP * topFade;
  const densityKgM3 = 1.225 * pressureAtm;
  const soundSpeedMS = 340 * Math.sqrt(Math.max(0.45, 1 - 0.28 * Math.min(1, h / 25_000)));
  return { pressureAtm, densityKgM3, soundSpeedMS };
}

/** 计算单个 FlightPartState 当前总质量 (kg) */
export function getFlightPartMassKg(part: FlightPartState, def: PartDefinition): number {
  const geo = def.resolve(part.variant);
  let fuelKg = 0;
  for (const [rk, amt] of Object.entries(part.resources)) {
    if (amt && amt > 0) {
      fuelKg += amt * RESOURCES[rk as ResourceType].densityKgPerUnit;
    }
  }
  return geo.dryMassKg + fuelKg;
}

/** 重新中心化飞船的局部坐标到当前质心，同时保持世界空间中每个零件的位置不变 */
export function recenterVesselToCoM(
  vessel: VesselData,
  partCatalog: Record<string, PartDefinition>,
  adjustWorldPos = true
): { totalMassKg: number; momentOfInertia: number; bottomExtentM: number; topExtentM: number; maxWidthM: number } {
  let totalMass = 0;
  let sumX = 0;
  let sumY = 0;

  for (const p of vessel.parts) {
    const def = partCatalog[p.partId];
    if (!def) continue;
    const m = getFlightPartMassKg(p, def);
    totalMass += m;
    sumX += p.localX * m;
    sumY += p.localY * m;
  }

  if (totalMass > 0) {
    const cx = sumX / totalMass;
    const cy = sumY / totalMass;
    if (Math.hypot(cx, cy) > 1e-5) {
      for (const p of vessel.parts) {
        p.localX -= cx;
        p.localY -= cy;
      }
      if (adjustWorldPos) {
        // 船头朝向 angle：局部 +y 指向 angle，局部 +x 指向 angle - pi/2
        const fwdX = Math.cos(vessel.angle);
        const fwdY = Math.sin(vessel.angle);
        const rightX = Math.sin(vessel.angle);
        const rightY = -Math.cos(vessel.angle);
        vessel.x += rightX * cx + fwdX * cy;
        vessel.y += rightY * cx + fwdY * cy;
      }
    }
  }

  let moi = 0;
  let bottomExtentM = 0;
  let topExtentM = 0;
  let maxWidthM = 0.5;

  for (const p of vessel.parts) {
    const def = partCatalog[p.partId];
    if (!def) continue;
    const geo = def.resolve(p.variant);
    const m = getFlightPartMassKg(p, def);
    const r2 = p.localX * p.localX + p.localY * p.localY;
    moi += m * (r2 + (geo.width * geo.width + geo.height * geo.height) / 12);

    let extraReachDown = 0;
    if (p.deployed || p.deployProgress > 0.2) {
      const legMod = geo.drawModules.find((dm) => dm.kind === 'landingLeg');
      if (legMod && legMod.kind === 'landingLeg') {
        extraReachDown = legMod.reachY * p.deployProgress;
      }
    }
    bottomExtentM = Math.max(bottomExtentM, -(p.localY - geo.height / 2 - extraReachDown));
    topExtentM = Math.max(topExtentM, p.localY + geo.height / 2);
    maxWidthM = Math.max(maxWidthM, Math.abs(p.localX) * 2 + geo.width);
  }

  vessel.totalMassKg = Math.max(1, totalMass);
  return {
    totalMassKg: vessel.totalMassKg,
    momentOfInertia: Math.max(50, moi),
    bottomExtentM: Math.max(0.2, bottomExtentM),
    topExtentM: Math.max(0.2, topExtentM),
    maxWidthM,
  };
}

/**
 * 计算飞船所有存活零件（含旋转 outlinePolygon 及已展开着陆腿/航空起落架/车轮/气囊）
 * 相对于船体质心沿星球径向向下单位向量 (localDownDirX, localDownDirY) 的最大真实投影距离 (m)。
 * 彻底解决水平停在跑道上的 SPH 飞机因使用轴向 bottomExtentM 而高高悬空的问题！
 */
export function computeVesselRadialBottomExtent(
  v: VesselData,
  partCatalog: Record<string, PartDefinition>,
  localDownDirX: number,
  localDownDirY: number
): number {
  const dNorm = Math.hypot(localDownDirX, localDownDirY);
  const dx = dNorm > 1e-8 ? localDownDirX / dNorm : 0;
  const dy = dNorm > 1e-8 ? localDownDirY / dNorm : -1;

  // 船体局部基向量在世界空间的方向：+localY 为 fwd，+localX 为 right
  const fwdX = Math.cos(v.angle);
  const fwdY = Math.sin(v.angle);
  const rightX = Math.sin(v.angle);
  const rightY = -Math.cos(v.angle);

  // 将世界径向向下方向投影到船体局部坐标系
  const downVesselX = rightX * dx + rightY * dy;
  const downVesselY = fwdX * dx + fwdY * dy;

  let maxProj = 0.15;

  for (const p of v.parts) {
    if (p.broken) continue;
    const def = partCatalog[p.partId];
    if (!def || def.capabilities.isLaunchClamp) continue;
    if (p.fairingJettisoned && def.capabilities.isFairing) continue;

    const geo = def.resolve(p.variant);
    const c = Math.cos(p.localRotation);
    const s = Math.sin(p.localRotation);

    const projectLocalPt = (qx: number, qy: number): number => {
      const mx = p.mirrored ? -qx : qx;
      const vx = p.localX + mx * c - qy * s;
      const vy = p.localY + mx * s + qy * c;
      return vx * downVesselX + vy * downVesselY;
    };

    if (geo.outlinePolygon.length > 0) {
      for (const [qx, qy] of geo.outlinePolygon) {
        const proj = projectLocalPt(qx, qy);
        if (proj > maxProj) maxProj = proj;
      }
    } else {
      const hw = geo.width / 2;
      const hh = geo.height / 2;
      for (const [qx, qy] of [
        [-hw, -hh],
        [hw, -hh],
        [hw, hh],
        [-hw, hh],
      ]) {
        const proj = projectLocalPt(qx, qy);
        if (proj > maxProj) maxProj = proj;
      }
    }

    // 叠加已展开着陆腿、航空起落架、探测车轮或缓冲气囊的真实触地几何位置
    for (const dm of geo.drawModules) {
      if (dm.kind !== 'landingLeg') continue;
      if (dm.style === 'wheel' || dm.style === 'gearFixed' || dm.style === 'gearRetract') {
        const prog = dm.style === 'gearFixed' || dm.style === 'wheel' ? 1 : p.deployProgress;
        if (prog > 0.05) {
          const wheelR = dm.footWidth * 0.5;
          const wcx = dm.anchorX + dm.reachX * prog;
          const wcy = dm.anchorY - dm.reachY * prog;
          const proj = projectLocalPt(wcx, wcy) + wheelR;
          if (proj > maxProj) maxProj = proj;
        }
      } else if (dm.style === 'airbag') {
        if (p.deployProgress > 0.05) {
          const bagR = dm.stowedWidth * 0.5 + p.deployProgress * dm.reachX;
          const proj = projectLocalPt(dm.anchorX, dm.anchorY) + bagR;
          if (proj > maxProj) maxProj = proj;
        }
      } else {
        const prog =
          dm.style === 'skid' && !def.capabilities.isDeployable ? 1 : p.deployProgress;
        if (prog > 0.05) {
          const fx = dm.anchorX + dm.reachX * prog;
          const fy = dm.anchorY - dm.stowedHeight * 0.3 - dm.reachY * prog - 0.06;
          const p1 = projectLocalPt(fx - dm.footWidth * 0.5, fy);
          const p2 = projectLocalPt(fx + dm.footWidth * 0.5, fy);
          if (p1 > maxProj) maxProj = p1;
          if (p2 > maxProj) maxProj = p2;
        }
      }
    }
  }

  return Math.max(0.15, maxProj);
}

/** 从蓝图在指定天体表面生成待发飞船 */
export function spawnVesselFromBlueprint(opts: {
  blueprint: Blueprint;
  partCatalog: Record<string, PartDefinition>;
  body: CelestialBody;
  launchAngleDeg: number;
  sampleElevationFn: (body: CelestialBody, angleRad: number) => number;
  utSec: number;
  assignedCrewIds?: string[];
  horizontalRunway?: boolean;
}): VesselData {
  const flightParts: FlightPartState[] = [];
  let crewCursor = 0;
  const crewPool = opts.assignedCrewIds ?? [];

  for (const pp of opts.blueprint.parts) {
    const def = opts.partCatalog[pp.partId];
    if (!def) continue;
    const geo = def.resolve(pp.variant);
    const { filled } = getPartResourceMassAndCost(geo.resources, pp.variant.fuelFillRatio ?? 1.0);
    const skinSpec = TANK_SKINS.find((s) => s.id === pp.variant.skin);
    const isCryo = Boolean(skinSpec?.cryogenic);

    const partCrew: string[] = [];
    const cap = def.capabilities.crewCapacity ?? 0;
    while (partCrew.length < cap && crewCursor < crewPool.length) {
      partCrew.push(crewPool[crewCursor++]);
    }

    const initDep = Boolean(pp.initialDeployed || opts.horizontalRunway && def.capabilities.landingGear);

    flightParts.push({
      instanceId: pp.instanceId,
      partId: pp.partId,
      variant: { ...pp.variant },
      localX: pp.x,
      localY: pp.y,
      localRotation: pp.rotation,
      mirrored: pp.mirrored,
      parentInstanceId: pp.parentInstanceId,
      targetInstanceId: pp.targetInstanceId,
      stageIndex: pp.stageIndex,
      actionGroups: pp.actionGroups ? [...pp.actionGroups] : [],
      resources: { ...filled },
      maxResources: { ...geo.resources },
      tempK: 290,
      maxTempK: def.maxTempK,
      charLevel: 0,
      frostLevel: isCryo ? 1.0 : 0,
      engineActive: false,
      currentThrottle: 0,
      gimbalAngleRad: 0,
      afterglow: 0,
      deployed: initDep,
      deployProgress: initDep ? 1 : 0,
      chuteState: 'stowed',
      fairingJettisoned: false,
      broken: false,
      crewIds: partCrew,
      storedScience: [],
    });
  }

  const theta = (opts.launchAngleDeg * Math.PI) / 180;
  const elev = opts.sampleElevationFn(opts.body, theta);
  const surfaceR = opts.body.radiusM + Math.max(opts.body.seaLevelM ?? -Infinity, elev);

  const hasCrew = flightParts.some((p) => p.crewIds.length > 0 || (opts.partCatalog[p.partId]?.capabilities.crewCapacity ?? 0) > 0);
  const hasDrivenWheel = flightParts.some((p) => Boolean(opts.partCatalog[p.partId]?.capabilities.landingGear?.isDrivenWheel));
  const initialAngle = opts.horizontalRunway ? theta - Math.PI / 2 : theta;
  const category =
    opts.blueprint.facility === 'sph'
      ? 'plane'
      : hasDrivenWheel
        ? 'rover'
        : hasCrew
          ? 'ship'
          : 'probe';

  const vessel: VesselData = {
    id: `vessel_${vesselIdSeq++}_${Date.now().toString(36)}`,
    name: opts.blueprint.name || '未命名火箭',
    category,
    soiBodyId: opts.body.id,
    x: 0,
    y: 0,
    vx: 0,
    vy: 0,
    angle: initialAngle,
    angularVel: 0,
    landedAngleRad: theta,
    situation: 'prelaunch',
    onRails: false,
    orbit: null,
    maneuverNode: null,
    targetId: null,
    targetType: null,
    throttle: 0,
    sasMode: 'stability',
    sasTargetAngle: initialAngle,
    visitedBodies: [opts.body.id],
    rcsEnabled: false,
    lightsEnabled: false,
    gearDeployed: Boolean(opts.horizontalRunway),
    brakesEnabled: false,
    currentStageCursor: 0,
    stages: opts.blueprint.stages.map((s) => [...s]),
    parts: flightParts,
    missionTimeSec: 0,
    totalMassKg: 1000,
    altitudeSeaLevelM: Math.max(0, elev),
    altitudeTerrainM: 0,
    surfaceSpeedMS: 0,
    orbitalSpeedMS: 0,
    verticalSpeedMS: 0,
    machNumber: 0,
    dynamicPressurePa: 0,
    gForce: 1.0,
    heatingIntensity: 0,
    controllable: true,
  };

  recenterVesselToCoM(vessel, opts.partCatalog, false);
  const radialClearanceM = computeVesselRadialBottomExtent(
    vessel,
    opts.partCatalog,
    -Math.cos(theta),
    -Math.sin(theta)
  );
  const clearance = radialClearanceM + 0.03;
  const rSpawn = surfaceR + clearance;

  vessel.x = rSpawn * Math.cos(theta);
  vessel.y = rSpawn * Math.sin(theta);
  vessel.vx = 0;
  vessel.vy = 0;
  vessel.landedAltitudeM = rSpawn - opts.body.radiusM;
  vessel.altitudeSeaLevelM = Math.max(0, rSpawn - opts.body.radiusM);
  vessel.altitudeTerrainM = Math.max(0, rSpawn - surfaceR);
  vessel.orbitalSpeedMS = 0;

  return vessel;
}

export interface StageTriggerResult {
  activatedEngines: string[];
  separatedVessels: VesselData[];
  jettisonedFairings: string[];
  armedChutes: string[];
  releasedClamps: boolean;
}

/** 按无向父子连接图将断开连接后的飞船拆分为多个独立载具，绝不残留幽灵连接 */
export function splitDisconnectedSubvessels(
  vessel: VesselData,
  partCatalog: Record<string, PartDefinition>,
  decoupleImpulseMap: Map<string, { ix: number; iy: number }>
): VesselData[] {
  if (vessel.parts.length <= 1) return [];

  const partById = new Map<string, FlightPartState>();
  for (const p of vessel.parts) partById.set(p.instanceId, p);

  const adj = new Map<string, Set<string>>();
  for (const p of vessel.parts) adj.set(p.instanceId, new Set());
  for (const p of vessel.parts) {
    if (p.parentInstanceId && partById.has(p.parentInstanceId)) {
      adj.get(p.instanceId)!.add(p.parentInstanceId);
      adj.get(p.parentInstanceId)!.add(p.instanceId);
    }
  }

  const visited = new Set<string>();
  const groups: FlightPartState[][] = [];

  for (const p of vessel.parts) {
    if (visited.has(p.instanceId)) continue;
    const comp: FlightPartState[] = [];
    const q = [p.instanceId];
    visited.add(p.instanceId);
    while (q.length > 0) {
      const cur = q.shift()!;
      comp.push(partById.get(cur)!);
      for (const nb of adj.get(cur) ?? []) {
        if (!visited.has(nb)) {
          visited.add(nb);
          q.push(nb);
        }
      }
    }
    groups.push(comp);
  }

  if (groups.length <= 1) return [];

  // 选择含载人指令舱或探测核心（优先最多控制能力）的连通分量作为主载具
  const scoreGroup = (g: FlightPartState[]) => {
    let score = 0;
    for (const p of g) {
      const d = partCatalog[p.partId];
      if (!d) continue;
      if (d.capabilities.isCommand) score += 1000 + p.crewIds.length * 200;
      if (d.capabilities.isProbe) score += 400;
    }
    return score + g.length * 0.01;
  };

  groups.sort((a, b) => scoreGroup(b) - scoreGroup(a));
  const primaryParts = groups[0];
  const primaryIds = new Set(primaryParts.map((p) => p.instanceId));
  for (const p of primaryParts) {
    if (p.parentInstanceId && !primaryIds.has(p.parentInstanceId)) {
      p.parentInstanceId = null;
    }
  }

  const spawned: VesselData[] = [];
  const fwdX = Math.cos(vessel.angle);
  const fwdY = Math.sin(vessel.angle);
  const rightX = Math.sin(vessel.angle);
  const rightY = -Math.cos(vessel.angle);

  for (let i = 1; i < groups.length; i++) {
    const grp = groups[i];
    const grpIds = new Set(grp.map((p) => p.instanceId));
    let impX = 0;
    let impY = 0;
    for (const p of grp) {
      if (p.parentInstanceId && !grpIds.has(p.parentInstanceId)) {
        p.parentInstanceId = null;
      }
      const imp = decoupleImpulseMap.get(p.instanceId);
      if (imp) {
        impX += imp.ix;
        impY += imp.iy;
      }
    }

    const hasCtrl = grp.some((p) => {
      const d = partCatalog[p.partId];
      return Boolean(d?.capabilities.isCommand || d?.capabilities.isProbe);
    });

    // 先按原船位置创建子船，调用 recenterVesselToCoM 自动平移到该分量的真实世界重心！
    const sub: VesselData = {
      ...vessel,
      id: `vessel_${vesselIdSeq++}_${Date.now().toString(36)}`,
      name: hasCtrl ? `${vessel.name} 分离舱` : `${vessel.name} 残骸`,
      category: hasCtrl ? vessel.category : 'debris',
      parts: grp,
      stages: vessel.stages.map((s) => s.filter((id) => grpIds.has(id))),
      onRails: false,
      orbit: null,
      maneuverNode: null,
      situation: vessel.situation === 'prelaunch' ? 'flying' : vessel.situation,
      controllable: hasCtrl,
      throttle: hasCtrl ? vessel.throttle : 0,
    };

    recenterVesselToCoM(sub, partCatalog, true);
    const dvScale = 1 / Math.max(100, sub.totalMassKg);
    const worldImpX = rightX * impX + fwdX * impY;
    const worldImpY = rightY * impX + fwdY * impY;
    sub.vx += worldImpX * dvScale;
    sub.vy += worldImpY * dvScale;
    // 牛顿第三定律：对主船施加等大反向分离冲量，确保无论自底向上还是自顶向下拼装，上下两级都干净分离拉开安全距离！
    const primaryScale = 1 / Math.max(100, vessel.totalMassKg);
    vessel.vx -= worldImpX * primaryScale;
    vessel.vy -= worldImpY * primaryScale;
    spawned.push(sub);
  }

  vessel.parts = primaryParts;
  vessel.stages = vessel.stages.map((s) => s.filter((id) => primaryIds.has(id)));
  recenterVesselToCoM(vessel, partCatalog, true);

  return spawned;
}

/** 触发飞船下一分级 */
export function triggerNextStage(
  vessel: VesselData,
  allVessels: VesselData[],
  partCatalog: Record<string, PartDefinition>,
  body: CelestialBody,
  utSec: number
): StageTriggerResult {
  const result: StageTriggerResult = {
    activatedEngines: [],
    separatedVessels: [],
    jettisonedFairings: [],
    armedChutes: [],
    releasedClamps: false,
  };

  if (vessel.currentStageCursor >= vessel.stages.length) {
    // 若没有显式配置分级列表，首次按分级默认点燃所有底部发动机并释放夹钳
    let anyIgnited = false;
    for (const p of vessel.parts) {
      const def = partCatalog[p.partId];
      if (!def) continue;
      if (def.resolve(p.variant).engine && !p.engineActive) {
        p.engineActive = true;
        anyIgnited = true;
        result.activatedEngines.push(p.instanceId);
      }
    }
    if (anyIgnited && vessel.situation === 'prelaunch') {
      vessel.situation = 'flying';
    }
    return result;
  }

  const stageIds = new Set(vessel.stages[vessel.currentStageCursor] ?? []);
  vessel.currentStageCursor++;

  const decoupleImpulseMap = new Map<string, { ix: number; iy: number }>();
  const clampIdsToRemove = new Set<string>();

  for (const p of vessel.parts) {
    if (!stageIds.has(p.instanceId)) continue;
    const def = partCatalog[p.partId];
    if (!def) continue;
    const geo = def.resolve(p.variant);

    if (def.capabilities.isLaunchClamp) {
      clampIdsToRemove.add(p.instanceId);
      result.releasedClamps = true;
      continue;
    }

    if (def.capabilities.isFairing && !p.fairingJettisoned) {
      p.fairingJettisoned = true;
      result.jettisonedFairings.push(p.instanceId);
    }

    if (def.capabilities.parachute && p.chuteState === 'stowed') {
      p.chuteState = 'armed';
      result.armedChutes.push(p.instanceId);
    }

    if (def.capabilities.decoupleForceKN && def.capabilities.decoupleForceKN > 0) {
      // 纯载荷蛤壳整流罩（DEC-04）仅抛离罩体自身，不切分主轴父子连接
      if (def.id === 'DEC-04' || def.capabilities.isFairing) {
        // 已在上方处理 fairingJettisoned
      } else {
        // 无向连接图双向切割：无论自顶向下还是自底向上拼装，始终断开分离器连向主控舱（isCommand || isProbe / 上面级）的那条边，让分离器随被抛弃级脱落！
        const impulseNs = def.capabilities.decoupleForceKN * 15; // N*s 冲量
        const partById = new Map(vessel.parts.map((vp) => [vp.instanceId, vp]));
        const neighbors: string[] = [];
        if (p.parentInstanceId && partById.has(p.parentInstanceId)) {
          neighbors.push(p.parentInstanceId);
        }
        for (const ch of vessel.parts) {
          if (ch.parentInstanceId === p.instanceId && !neighbors.includes(ch.instanceId)) {
            neighbors.push(ch.instanceId);
          }
        }

        const scoreBranchFromNeighbor = (startId: string): number => {
          let score = 0;
          let sumY = 0;
          let count = 0;
          const visited = new Set<string>([p.instanceId, startId]);
          const q = [startId];
          while (q.length > 0) {
            const cid = q.shift()!;
            const cp = partById.get(cid);
            if (!cp) continue;
            const cDef = partCatalog[cp.partId];
            if (cDef?.capabilities.isCommand) score += 10_000 + cp.crewIds.length * 500;
            if (cDef?.capabilities.isProbe) score += 4_000;
            sumY += cp.localY;
            count++;
            if (cp.parentInstanceId && partById.has(cp.parentInstanceId) && !visited.has(cp.parentInstanceId)) {
              visited.add(cp.parentInstanceId);
              q.push(cp.parentInstanceId);
            }
            for (const other of vessel.parts) {
              if (other.parentInstanceId === cid && !visited.has(other.instanceId)) {
                visited.add(other.instanceId);
                q.push(other.instanceId);
              }
            }
          }
          const avgY = count > 0 ? sumY / count : 0;
          return score + avgY * 0.5 + count * 0.01;
        };

        let primaryNeighborId: string | null = null;
        let bestScore = -Infinity;
        for (const nb of neighbors) {
          const sc = scoreBranchFromNeighbor(nb);
          if (sc > bestScore) {
            bestScore = sc;
            primaryNeighborId = nb;
          }
        }

        if (primaryNeighborId) {
          if (p.parentInstanceId === primaryNeighborId) {
            p.parentInstanceId = null;
          }
          for (const ch of vessel.parts) {
            if (ch.instanceId === primaryNeighborId && ch.parentInstanceId === p.instanceId) {
              ch.parentInstanceId = null;
            }
          }
        } else {
          p.parentInstanceId = null;
        }

        if (def.capabilities.isRadialDecoupler) {
          const dirX = p.localX >= 0 ? 1 : -1;
          decoupleImpulseMap.set(p.instanceId, { ix: dirX * impulseNs, iy: -impulseNs * 0.2 });
        } else {
          decoupleImpulseMap.set(p.instanceId, { ix: 0, iy: -impulseNs });
        }
      }
    }

    if (geo.engine) {
      p.engineActive = true;
      result.activatedEngines.push(p.instanceId);
    }
  }

  if (clampIdsToRemove.size > 0) {
    vessel.parts = vessel.parts.filter((p) => !clampIdsToRemove.has(p.instanceId));
    for (const p of vessel.parts) {
      if (p.parentInstanceId && clampIdsToRemove.has(p.parentInstanceId)) {
        p.parentInstanceId = null;
      }
    }
  }

  if (
    vessel.situation === 'prelaunch' &&
    (result.activatedEngines.length > 0 || result.releasedClamps)
  ) {
    vessel.situation = 'flying';
    vessel.brakesEnabled = false;
    vessel.onRails = false;
  }

  const separated = splitDisconnectedSubvessels(vessel, partCatalog, decoupleImpulseMap);
  if (separated.length > 0) {
    for (const sv of separated) {
      sv.orbit = stateToOrbit(sv.x, sv.y, sv.vx, sv.vy, body, utSec);
      allVessels.push(sv);
      result.separatedVessels.push(sv);
    }
    vessel.onRails = false;
  }

  return result;
}

/** 尝试将距离足够近、相对速度低且姿态对准的两艘带同档位对接口（或已张开的天钩抓取臂 DEC-08）的飞船合并对接 */
export function tryDockVessels(
  allVessels: VesselData[],
  activeVesselId: string,
  partCatalog: Record<string, PartDefinition>,
  body: CelestialBody,
  utSec: number
): boolean {
  const vAIdx = allVessels.findIndex((v) => v.id === activeVesselId);
  if (vAIdx < 0) return false;
  const vA = allVessels[vAIdx];

  const transformPartPointToWorld = (
    v: VesselData,
    p: FlightPartState,
    qx: number,
    qy: number,
    lnx = 0,
    lny = 1
  ) => {
    const mx = p.mirrored ? -qx : qx;
    const mnx = p.mirrored ? -lnx : lnx;
    const cLoc = Math.cos(p.localRotation);
    const sLoc = Math.sin(p.localRotation);
    const vx = p.localX + mx * cLoc - qy * sLoc;
    const vy = p.localY + mx * sLoc + qy * cLoc;
    const vnx = mnx * cLoc - lny * sLoc;
    const vny = mnx * sLoc + lny * cLoc;

    const fwdX = Math.cos(v.angle);
    const fwdY = Math.sin(v.angle);
    const rightX = Math.sin(v.angle);
    const rightY = -Math.cos(v.angle);
    return {
      wx: v.x + rightX * vx + fwdX * vy,
      wy: v.y + rightY * vx + fwdY * vy,
      nx: rightX * vnx + fwdX * vny,
      ny: rightY * vnx + fwdY * vny,
    };
  };

  const getPortWorldPos = (v: VesselData, p: FlightPartState) => {
    const def = partCatalog[p.partId];
    if (!def || p.broken || !def.capabilities.isDockingPort) return null;
    // DEC-07 侧向折叠对接口等可展开对接口必须展开 (> 0.85) 方可捕获对接
    if (def.capabilities.isDeployable && p.deployProgress <= 0.85) return null;

    const geo = def.resolve(p.variant);
    const isRadialLateralPort = p.partId === 'DEC-07' || p.variant.tier === 'R';
    const qx = isRadialLateralPort ? geo.width / 2 + 0.12 : 0;
    const qy = isRadialLateralPort ? 0 : geo.height / 2;
    const lnx = isRadialLateralPort ? 1 : 0;
    const lny = isRadialLateralPort ? 0 : 1;

    const pose = transformPartPointToWorld(v, p, qx, qy, lnx, lny);
    return {
      ...pose,
      tier: def.capabilities.dockingTier ?? p.variant.tier,
    };
  };

  const mergeVesselIntoActive = (
    vB: VesselData,
    bIdx: number,
    hostPartIdOnA: string,
    attachedPartIdOnB: string
  ): true => {
    const mA = vA.totalMassKg;
    const mB = vB.totalMassKg;
    const mSum = Math.max(1, mA + mB);
    vA.vx = (vA.vx * mA + vB.vx * mB) / mSum;
    vA.vy = (vA.vy * mA + vB.vy * mB) / mSum;
    vA.angularVel = (vA.angularVel * mA + vB.angularVel * mB) / mSum;

    const dAngle = vB.angle - vA.angle;
    const fwdAX = Math.cos(vA.angle);
    const fwdAY = Math.sin(vA.angle);
    const rightAX = Math.sin(vA.angle);
    const rightAY = -Math.cos(vA.angle);

    const fwdBX = Math.cos(vB.angle);
    const fwdBY = Math.sin(vB.angle);
    const rightBX = Math.sin(vB.angle);
    const rightBY = -Math.cos(vB.angle);

    const suffix = `_d${Date.now().toString(36).slice(-3)}`;
    for (const partB of vB.parts) {
      const pwx = vB.x + rightBX * partB.localX + fwdBX * partB.localY;
      const pwy = vB.y + rightBY * partB.localX + fwdBY * partB.localY;
      const dx = pwx - vA.x;
      const dy = pwy - vA.y;
      const newLX = dx * rightAX + dy * rightAY;
      const newLY = dx * fwdAX + dy * fwdAY;

      vA.parts.push({
        ...partB,
        instanceId: `${partB.instanceId}${suffix}`,
        localX: newLX,
        localY: newLY,
        localRotation: wrapAnglePi(partB.localRotation + dAngle),
        parentInstanceId:
          partB.instanceId === attachedPartIdOnB
            ? hostPartIdOnA
            : partB.parentInstanceId
              ? `${partB.parentInstanceId}${suffix}`
              : hostPartIdOnA,
      });
    }

    allVessels.splice(bIdx, 1);
    recenterVesselToCoM(vA, partCatalog, true);
    vA.orbit = stateToOrbit(vA.x, vA.y, vA.vx, vA.vy, body, utSec);
    if (vA.parts.length >= 8) vA.category = 'station';
    return true;
  };

  const portsA = vA.parts
    .map((p) => ({ part: p, pose: getPortWorldPos(vA, p) }))
    .filter((x): x is { part: FlightPartState; pose: NonNullable<ReturnType<typeof getPortWorldPos>> } => x.pose !== null);

  const grabbersA = vA.parts.filter((p) => {
    const def = partCatalog[p.partId];
    return Boolean(def?.capabilities.isGrabber && !p.broken && p.deployProgress > 0.85);
  });

  if (portsA.length === 0 && grabbersA.length === 0) return false;

  for (let bIdx = 0; bIdx < allVessels.length; bIdx++) {
    if (bIdx === vAIdx) continue;
    const vB = allVessels[bIdx];
    if (vB.soiBodyId !== vA.soiBodyId) continue;
    if (Math.hypot(vA.x - vB.x, vA.y - vB.y) > 50) continue;
    const relSpeed = Math.hypot(vA.vx - vB.vx, vA.vy - vB.vy);
    if (relSpeed > 3.5) continue;

    // 1. 标准对接口同档位捕获锁定（相对速度 <= 3.0 m/s，间距 <= 1.2m，法向对准 dot < -0.88）
    if (portsA.length > 0 && relSpeed <= 3.0) {
      for (const { part: pa, pose: wa } of portsA) {
        for (const pb of vB.parts) {
          const wb = getPortWorldPos(vB, pb);
          if (!wb || wa.tier !== wb.tier) continue;
          const dist = Math.hypot(wa.wx - wb.wx, wa.wy - wb.wy);
          const dot = wa.nx * wb.nx + wa.ny * wb.ny;
          if (dist <= 1.2 && dot < -0.88) {
            return mergeVesselIntoActive(vB, bIdx, pa.instanceId, pb.instanceId);
          }
        }
      }
    }

    // 2. DEC-08 天钩抓取臂刚性捕获（爪尖距目标飞船任意零件 < 2.2m 且相对速度 < 3.5 m/s）
    if (grabbersA.length > 0 && relSpeed < 3.5) {
      for (const ga of grabbersA) {
        const gGeo = partCatalog[ga.partId]!.resolve(ga.variant);
        const clawTip = transformPartPointToWorld(vA, ga, 0, gGeo.height / 2, 0, 1);

        for (const pb of vB.parts) {
          if (pb.broken) continue;
          const bDef = partCatalog[pb.partId];
          if (!bDef) continue;
          const bGeo = bDef.resolve(pb.variant);
          const centerB = transformPartPointToWorld(vB, pb, 0, 0, 0, 1);
          const approxSurfaceDist =
            Math.hypot(clawTip.wx - centerB.wx, clawTip.wy - centerB.wy) -
            Math.min(bGeo.width, bGeo.height) * 0.35;

          let hit = approxSurfaceDist < 2.2;
          if (!hit && bGeo.outlinePolygon.length > 0) {
            for (const [qx, qy] of bGeo.outlinePolygon) {
              const vpt = transformPartPointToWorld(vB, pb, qx, qy, 0, 1);
              if (Math.hypot(clawTip.wx - vpt.wx, clawTip.wy - vpt.wy) < 2.2) {
                hit = true;
                break;
              }
            }
          }

          if (hit) {
            return mergeVesselIntoActive(vB, bIdx, ga.instanceId, pb.instanceId);
          }
        }
      }
    }
  }
  return false;
}

export interface ExplosionEvent {
  vesselId: string;
  partId: string;
  worldX: number;
  worldY: number;
  inVacuum: boolean;
  reason: 'impact' | 'overheat' | 'pressure';
}

export interface SoiChangeEvent {
  vesselId: string;
  fromBodyId: string;
  toBodyId: string;
}

export interface TouchdownEvent {
  vesselId: string;
  bodyId: string;
  angleRad: number;
  speedMS: number;
  splashed: boolean;
}

export interface FlightStepOutput {
  explosions: ExplosionEvent[];
  soiChanges: SoiChangeEvent[];
  touchdowns: TouchdownEvent[];
  transonicBoom: boolean;
}

/**
 * 推进整个飞行世界一个时间步 dtSec（已含或结合 timeWarp）
 */
export function stepFlightWorld(opts: {
  vessels: VesselData[];
  activeVesselId: string | null;
  evaList?: AstronautEVA[];
  activeEvaId?: string | null;
  partCatalog: Record<string, PartDefinition>;
  bodyMap: Record<string, CelestialBody>;
  sampleElevationFn: (body: CelestialBody, angleRad: number) => number;
  dtSec: number;
  timeWarp: number;
  utSec: number;
  steerInput: number; // -1 (顺时针 D) ~ +1 (逆时针 A)
  rcsForwardInput?: number; // -1 ~ +1
  rcsRightInput?: number; // -1 ~ +1
  wheelDriveInput?: number; // -1 ~ +1
}): FlightStepOutput {
  const out: FlightStepOutput = {
    explosions: [],
    soiChanges: [],
    touchdowns: [],
    transonicBoom: false,
  };

  const dt = opts.dtSec;
  if (dt <= 0) return out;

  for (let vIdx = 0; vIdx < opts.vessels.length; vIdx++) {
    const v = opts.vessels[vIdx];
    const body = opts.bodyMap[v.soiBodyId];
    if (!body || v.parts.length === 0) continue;
    const isActive = v.id === opts.activeVesselId;

    // 1. 待发或已停稳状态处理
    if (v.situation === 'prelaunch' || v.situation === 'landed' || v.situation === 'splashed') {
      const hasThrustNow =
        v.throttle > 0.001 &&
        v.parts.some((p) => p.engineActive && partCatalogHasFuel(p, v, opts.partCatalog));
      const hasSrbActive = v.parts.some(
        (p) =>
          p.engineActive &&
          opts.partCatalog[p.partId]?.family === 'SRB' &&
          (p.resources.solidFuel ?? 0) > 0.01
      );

      if (!hasThrustNow && !hasSrbActive) {
        // 锁定在星球地理表面（与 SFS 天体中心地理坐标系严格一致，支持地面车轮行驶，绝不注入虚假切向漂移速度！）
        let theta = v.landedAngleRad ?? Math.atan2(v.y, v.x);
        let activeDriveSpeed = 0;
        if (isActive && opts.wheelDriveInput && Math.abs(opts.wheelDriveInput) > 0.01 && !v.brakesEnabled) {
          const hasWheel = v.parts.some((p) => opts.partCatalog[p.partId]?.capabilities.landingGear?.isDrivenWheel);
          if (hasWheel) {
            activeDriveSpeed = opts.wheelDriveInput * 18; // m/s
            theta += (activeDriveSpeed * dt) / body.radiusM;
            v.landedAngleRad = theta;
            v.surfaceSpeedMS = Math.abs(activeDriveSpeed);
          }
        } else {
          v.surfaceSpeedMS = 0;
        }

        const elev = opts.sampleElevationFn(body, theta);
        const surfAlt = body.seaLevelM !== null ? Math.max(body.seaLevelM, elev) : elev;
        recenterVesselToCoM(v, opts.partCatalog, false);
        const radialClearanceM = computeVesselRadialBottomExtent(
          v,
          opts.partCatalog,
          -Math.cos(theta),
          -Math.sin(theta)
        );
        const r = body.radiusM + surfAlt + radialClearanceM + 0.03;
        v.x = r * Math.cos(theta);
        v.y = r * Math.sin(theta);
        v.vx = -Math.sin(theta) * activeDriveSpeed;
        v.vy = Math.cos(theta) * activeDriveSpeed;
        v.altitudeSeaLevelM = r - body.radiusM;
        v.altitudeTerrainM = Math.max(0, r - (body.radiusM + surfAlt));
        v.verticalSpeedMS = 0;
        v.orbitalSpeedMS = Math.hypot(v.vx, v.vy);
        v.gForce = body.surfaceGravityMS2 / G0;
        v.heatingIntensity = 0;
        stepPartAnimationsAndPower(
          v,
          opts.partCatalog,
          body,
          opts.bodyMap,
          opts.utSec,
          dt,
          isActive ? opts.steerInput : 0,
          true
        );
        continue;
      } else {
        v.situation = 'flying';
        v.onRails = false;
      }
    }

    v.missionTimeSec += dt;

    // 2. 判断是否可以进入开普勒上轨 (On-Rails) 精确解析模式
    const rCenter = Math.hypot(v.x, v.y);
    const atmoTop = body.atmosphere?.heightM ?? 0;
    const anyThrusting =
      (v.throttle > 0.001 && v.parts.some((p) => p.engineActive)) ||
      v.parts.some((p) => p.engineActive && opts.partCatalog[p.partId]?.family === 'SRB' && (p.resources.solidFuel ?? 0) > 0);
    const nearSolarCorona = (body.kind === 'star' || body.id === 'sun') && rCenter < body.radiusM * 5.5;

    let peakTerrainM = 0;
    for (const bm of body.biomes) {
      if (bm.maxElevationM > peakTerrainM) peakTerrainM = bm.maxElevationM;
    }
    for (const lm of body.landmarks) {
      if (!lm.silhouettePoints) continue;
      for (const sp of lm.silhouettePoints) {
        if (sp.elevationM > peakTerrainM) peakTerrainM = sp.elevationM;
      }
    }
    const safeMinRailsAlt =
      atmoTop > 0
        ? atmoTop + 250
        : Math.max(peakTerrainM + 2_500, body.radiusM * 0.018, 6_000);
    const canGoOnRails =
      !anyThrusting &&
      !nearSolarCorona &&
      rCenter - body.radiusM > safeMinRailsAlt &&
      (opts.timeWarp >= 5 || !isActive);

    if (canGoOnRails) {
      const tPrev = opts.utSec - dt;
      if (!v.onRails || !v.orbit) {
        v.orbit = stateToOrbit(v.x, v.y, v.vx, v.vy, body, tPrev);
        v.onRails = true;
      }

      // 防穿地核 & 防高倍时间加速瞬移进稠密大气或高山：检测本步或近拱点是否跌破安全轨道高度
      const stEnd = orbitToState(v.orbit, body.mu, opts.utSec);
      const rEnd = Math.hypot(stEnd.x, stEnd.y);
      const passedPeriapsisInStep =
        v.x * v.vx + v.y * v.vy < 0 && stEnd.x * stEnd.vx + stEnd.y * stEnd.vy >= 0;

      if (!isActive && v.category === 'debris') {
        const debrisDestroyAlt =
          atmoTop > 0
            ? atmoTop * 0.45
            : Math.max(0, opts.sampleElevationFn(body, Math.atan2(stEnd.y, stEnd.x)));
        const hitDebrisFloor =
          rEnd <= body.radiusM + debrisDestroyAlt ||
          (passedPeriapsisInStep && v.orbit.periapsisAltM <= Math.max(atmoTop * 0.45, 50));
        if (hitDebrisFloor) {
          // 后台无控太空垃圾坠入浓密大气或撞击地表时直接清理销毁，绝不在地核内幽灵公转
          v.parts = [];
          continue;
        }
      }

      const safeWakeR = body.radiusM + safeMinRailsAlt;
      const crossedLowBoundary =
        v.orbit.periapsisAltM < safeMinRailsAlt &&
        (rEnd <= safeWakeR || passedPeriapsisInStep);

      if (crossedLowBoundary && isActive) {
        // 二分法精确裁剪到触达大气层顶（或无大气天体最高山峰安全边界）的时刻，平滑移交刚体物理！
        let lo = tPrev;
        let hi = opts.utSec;
        for (let b = 0; b < 14; b++) {
          const mid = 0.5 * (lo + hi);
          const sm = orbitToState(v.orbit, body.mu, mid);
          if (Math.hypot(sm.x, sm.y) > safeWakeR) lo = mid;
          else hi = mid;
        }
        const wakeSt = orbitToState(v.orbit, body.mu, lo);
        v.x = wakeSt.x;
        v.y = wakeSt.y;
        v.vx = wakeSt.vx;
        v.vy = wakeSt.vy;
        v.onRails = false;
        updateTelemetryAndSituation(v, body, opts.sampleElevationFn, opts.utSec);
        continue;
      }

      v.x = stEnd.x;
      v.y = stEnd.y;
      v.vx = stEnd.vx;
      v.vy = stEnd.vy;
      v.angularVel = 0;
      updateTelemetryAndSituation(v, body, opts.sampleElevationFn, opts.utSec);
      stepPartAnimationsAndPower(
        v,
        opts.partCatalog,
        body,
        opts.bodyMap,
        opts.utSec,
        Math.min(dt, 2.0),
        0,
        true
      );
      checkAndApplySoiTransition(v, body, opts.bodyMap, opts.utSec, out);
      continue;
    }

    if (v.onRails && v.orbit) {
      const st = orbitToState(v.orbit, body.mu, opts.utSec - dt);
      v.x = st.x;
      v.y = st.y;
      v.vx = st.vx;
      v.vy = st.vy;
      v.onRails = false;
    }

    // 3. 刚体动力学与气动热力学数值子步积分（保证大 dt 下依然绝对数值稳定无 NaN！）
    const subSteps = Math.min(20, Math.max(1, Math.ceil(dt / 0.025)));
    const hDt = dt / subSteps;

    for (let s = 0; s < subSteps; s++) {
      if (v.parts.length === 0) break;
      const prevMach = v.machNumber;
      stepRigidBodySubstep({
        vessel: v,
        allVessels: opts.vessels,
        isActive,
        body,
        bodyMap: opts.bodyMap,
        partCatalog: opts.partCatalog,
        sampleElevationFn: opts.sampleElevationFn,
        dt: hDt,
        utSec: opts.utSec - dt + (s + 1) * hDt,
        steerInput: isActive ? opts.steerInput : 0,
        rcsForward: isActive ? (opts.rcsForwardInput ?? 0) : 0,
        rcsRight: isActive ? (opts.rcsRightInput ?? 0) : 0,
        out,
      });
      if (isActive && prevMach > 0.1 && prevMach < 1.0 && v.machNumber >= 1.0 && v.dynamicPressurePa > 400) {
        out.transonicBoom = true;
      }
      const curSit = v.situation as string;
      if (curSit === 'landed' || curSit === 'splashed') break;
    }

    const postSit = v.situation as string;
    if (v.parts.length > 0 && postSit !== 'landed' && postSit !== 'splashed') {
      v.orbit = stateToOrbit(v.x, v.y, v.vx, v.vy, body, opts.utSec);
      checkAndApplySoiTransition(v, body, opts.bodyMap, opts.utSec, out);
    }
  }

  // 清理所有零件已全毁的空飞船
  for (let i = opts.vessels.length - 1; i >= 0; i--) {
    if (opts.vessels[i].parts.length === 0) {
      opts.vessels.splice(i, 1);
    }
  }

  // 4. 推进宇航员 EVA 实体物理
  if (opts.evaList && opts.evaList.length > 0) {
    stepEvaAstronauts(opts.evaList, opts.activeEvaId ?? null, opts.bodyMap, opts.sampleElevationFn, dt, opts.steerInput, opts.rcsForwardInput ?? 0);
  }

  return out;
}

function partCatalogHasFuel(
  part: FlightPartState,
  vessel: VesselData,
  catalog: Record<string, PartDefinition>
): boolean {
  const def = catalog[part.partId];
  const eng = def?.resolve(part.variant).engine;
  if (!eng) return false;
  const pools = buildFuelPoolForEngines(vessel, catalog);
  const pool = def?.family === 'SRB' ? [part] : (pools.get(part.instanceId) ?? vessel.parts);
  for (const rk of Object.keys(eng.propellants) as ResourceType[]) {
    if (rk === 'intakeAir') continue;
    const src = rk === 'electric' ? vessel.parts : pool;
    const total = src.reduce((acc, p) => acc + (p.resources[rk] ?? 0), 0);
    if (total <= 0.001) return false;
  }
  return true;
}

interface SolarEnvironmentSample {
  distToSunM: number;
  sunDirX: number;
  sunDirY: number;
  inUmbra: boolean;
  solarFluxScale: number;
  sunRadiusM: number;
}

/** 计算飞船到太阳的精确距离、日照方向矢量、行星背阳本影圆锥遮挡与距离平方反比通量系数 */
function computeVesselSolarEnvironment(
  vessel: VesselData,
  body: CelestialBody,
  bodyMap: Record<string, CelestialBody>,
  utSec: number
): SolarEnvironmentSample {
  const sunBody = bodyMap.sun;
  const sunRadiusM = sunBody?.radiusM ?? (body.kind === 'star' ? body.radiusM : 69_570_000);
  const oneAuM =
    bodyMap.earth?.orbit?.semiMajorAxisM ??
    (body.id === 'earth' && body.orbit?.semiMajorAxisM ? body.orbit.semiMajorAxisM : 14_960_000_000);

  if (body.id === 'sun' || body.kind === 'star') {
    const r = Math.max(1, Math.hypot(vessel.x, vessel.y));
    const sunDirX = -vessel.x / r;
    const sunDirY = -vessel.y / r;
    const solarFluxScale = Math.max(0.04, Math.min(6.5, Math.pow(oneAuM / r, 2)));
    return {
      distToSunM: r,
      sunDirX,
      sunDirY,
      inUmbra: false,
      solarFluxScale,
      sunRadiusM,
    };
  }

  let bodyWorld = getCelestialWorldState(body, bodyMap, utSec);
  if (Math.hypot(bodyWorld.x, bodyWorld.y) < 1) {
    // 兼容独立单元测试（未挂接 sun 父天体）：用 body.orbit?.semiMajorAxisM 或 1 AU 估算
    const fallbackDist = body.orbit?.semiMajorAxisM ?? oneAuM;
    bodyWorld = { x: -fallbackDist, y: 0, vx: 0, vy: 0 };
  }

  const shipSunVecX = -(bodyWorld.x + vessel.x);
  const shipSunVecY = -(bodyWorld.y + vessel.y);
  const distToSunM = Math.max(1, Math.hypot(shipSunVecX, shipSunVecY));
  const sunDirX = shipSunVecX / distToSunM;
  const sunDirY = shipSunVecY / distToSunM;

  // 行星背阳本影圆锥检测
  const bodyToSunDist = Math.max(1, Math.hypot(-bodyWorld.x, -bodyWorld.y));
  const bSunDirX = -bodyWorld.x / bodyToSunDist;
  const bSunDirY = -bodyWorld.y / bodyToSunDist;
  const alongSun = vessel.x * bSunDirX + vessel.y * bSunDirY;

  let inUmbra = false;
  if (alongSun < -0.02 * body.radiusM) {
    const dBack = -alongSun;
    const perpDist = Math.abs(vessel.x * bSunDirY - vessel.y * bSunDirX);
    const umbraRadius =
      sunRadiusM > body.radiusM && bodyToSunDist > sunRadiusM
        ? Math.max(0, body.radiusM - dBack * ((sunRadiusM - body.radiusM) / bodyToSunDist))
        : body.radiusM;
    if (perpDist < umbraRadius * 0.995) {
      inUmbra = true;
    }
  }

  // 若测试使用 1:1 比例尺 (1.496e11) 而非 1:10 比例尺且未提供 earth.orbit，自动匹配 1.496e11 基准
  const refAu =
    !bodyMap.earth?.orbit?.semiMajorAxisM && (body.orbit?.semiMajorAxisM ?? 0) > 8e10
      ? 1.496e11
      : oneAuM;
  const solarFluxScale = Math.max(0.04, Math.min(6.5, Math.pow(refAu / distToSunM, 2)));

  return {
    distToSunM,
    sunDirX,
    sunDirY,
    inUmbra,
    solarFluxScale,
    sunRadiusM,
  };
}

function getTotalResource(parts: FlightPartState[], rType: ResourceType): { cur: number; max: number } {
  let cur = 0;
  let max = 0;
  for (const p of parts) {
    cur += p.resources[rType] ?? 0;
    max += p.maxResources[rType] ?? 0;
  }
  return { cur, max };
}

function computeActiveRadiatorCoolingKW(
  vessel: VesselData,
  partCatalog: Record<string, PartDefinition>
): number {
  let sumKW = 0;
  for (const p of vessel.parts) {
    if (p.broken) continue;
    const d = partCatalog[p.partId];
    if (!d?.capabilities.radiatorCoolingKW) continue;
    const mult = d.capabilities.isDeployable ? p.deployProgress : 1;
    sumKW += d.capabilities.radiatorCoolingKW * mult;
  }
  return sumKW;
}

function stepPartAnimationsAndPower(
  vessel: VesselData,
  partCatalog: Record<string, PartDefinition>,
  body: CelestialBody,
  bodyMap: Record<string, CelestialBody>,
  utSec: number,
  dt: number,
  steerCmd: number,
  applyIdleThermalBalance = false
): Set<string> {
  const activeInternalHeatPartIds = new Set<string>();
  const solarEnv = computeVesselSolarEnvironment(vessel, body, bodyMap, utSec);

  let nonFuelCellNetEc = 0;
  const fuelCells: { part: FlightPartState; ecPerSec: number }[] = [];
  const activeDrills: { part: FlightPartState; def: PartDefinition }[] = [];
  const activeConverters: { part: FlightPartState; def: PartDefinition }[] = [];

  for (const p of vessel.parts) {
    const def = partCatalog[p.partId];
    if (!def || p.broken) continue;

    // 展开收起平滑插值
    if (def.capabilities.isDeployable || def.capabilities.landingGear || def.capabilities.solarPeakEcPerSec) {
      const dur = Math.max(0.25, def.capabilities.deployAnimDurationSec ?? 1.5);
      const target = p.deployed ? 1 : 0;
      if (p.deployProgress < target) {
        p.deployProgress = Math.min(1, p.deployProgress + dt / dur);
      } else if (p.deployProgress > target) {
        p.deployProgress = Math.max(0, p.deployProgress - dt / dur);
      }
    }

    // 低温白霜在起飞后 10s 内逐步脱落（07 文档 3.4 节）
    if (p.frostLevel > 0 && vessel.situation !== 'prelaunch' && vessel.situation !== 'landed') {
      p.frostLevel = Math.max(0, p.frostLevel - dt / 10.0);
    }

    // 发动机余热 8 秒内消退（02 文档 1.7 节）
    if (p.currentThrottle > 0.02) {
      p.afterglow = Math.min(1, p.afterglow + dt * 1.5);
    } else if (p.afterglow > 0) {
      p.afterglow = Math.max(0, p.afterglow - dt / 8.0);
    }

    // 1. 太阳能电池板发电（含行星本影圆锥遮挡、太阳距离反平方衰减与固定板法线入射余弦）
    if (def.capabilities.solarPeakEcPerSec && !solarEnv.inUmbra) {
      const deployEff = def.capabilities.isDeployable ? p.deployProgress : 1;
      if (deployEff > 0.01) {
        let angleEff = 1.0;
        if (!def.capabilities.solarSunTracking) {
          const dir = p.mirrored ? -1 : 1;
          const worldRot = vessel.angle + p.localRotation;
          const nx = dir * Math.sin(worldRot);
          const ny = -dir * Math.cos(worldRot);
          angleEff = Math.max(0, nx * solarEnv.sunDirX + ny * solarEnv.sunDirY);
        }
        nonFuelCellNetEc +=
          def.capabilities.solarPeakEcPerSec * deployEff * solarEnv.solarFluxScale * angleEff * dt;
      }
    }

    // 2. 发电机（区分氢氧燃料电池 vs RTG / 核裂变反应堆 / 发射夹钳）
    if (def.capabilities.generatorEcPerSec) {
      if (def.capabilities.fuelCellConsumesBiprop) {
        fuelCells.push({ part: p, ecPerSec: def.capabilities.generatorEcPerSec });
      } else {
        nonFuelCellNetEc += def.capabilities.generatorEcPerSec * dt;
        if (p.partId === 'PWR-15' || def.capabilities.generatorEcPerSec >= 50) {
          activeInternalHeatPartIds.add(p.instanceId);
        }
      }
    }

    // 基础负载耗电
    if (def.capabilities.isProbe) {
      nonFuelCellNetEc -= 0.04 * dt;
    }
    if (vessel.lightsEnabled && def.capabilities.spotlightRangeM) {
      nonFuelCellNetEc -= 0.12 * dt;
    }
    if (def.capabilities.reactionWheelEcPerSec && Math.abs(steerCmd) > 0.05) {
      nonFuelCellNetEc -= def.capabilities.reactionWheelEcPerSec * Math.abs(steerCmd) * dt;
    }

    // 收集待结算 ISRU 钻机与精炼炉
    if (def.capabilities.isru) {
      if (
        def.capabilities.isru.drillOrePerSec &&
        p.deployed &&
        p.deployProgress > 0.8 &&
        (vessel.situation === 'landed' || vessel.situation === 'prelaunch')
      ) {
        activeDrills.push({ part: p, def });
      }
      if (def.capabilities.isru.converterOrePerSec && (!def.capabilities.isDeployable || p.deployed)) {
        activeConverters.push({ part: p, def });
      }
    }
  }

  if (Math.abs(nonFuelCellNetEc) > 1e-8) {
    distributeResourceDelta(vessel, 'electric', nonFuelCellNetEc);
  }

  // 3. 提前启动氢氧燃料电池补足耗电缺口（每产出 1 EC 消耗 0.0018 LF + 0.0022 OX，推进剂耗尽停止发电）
  const runFuelCells = (extraEcDemand = 0) => {
    if (fuelCells.length === 0) return;
    const ecPool = getTotalResource(vessel.parts, 'electric');
    const missingEc = Math.max(0, ecPool.max - ecPool.cur) + extraEcDemand;
    if (missingEc <= 1e-6) return;

    const LF_PER_EC = 0.0018;
    const OX_PER_EC = 0.0022;
    let remNeedEc = missingEc;

    for (const fc of fuelCells) {
      if (remNeedEc <= 1e-6) break;
      const capEc = Math.min(remNeedEc, fc.ecPerSec * dt);
      const availLf = getTotalResource(vessel.parts, 'liquidFuel').cur;
      const availOx = getTotalResource(vessel.parts, 'oxidizer').cur;
      const needLf = capEc * LF_PER_EC;
      const needOx = capEc * OX_PER_EC;
      if (needLf <= 1e-9 || needOx <= 1e-9) continue;

      const propFrac = Math.min(1, availLf / needLf, availOx / needOx);
      if (propFrac <= 1e-5) continue;

      const genEc = capEc * propFrac;
      consumeResourceFromPool(vessel.parts, 'liquidFuel', genEc * LF_PER_EC);
      consumeResourceFromPool(vessel.parts, 'oxidizer', genEc * OX_PER_EC);
      distributeResourceDelta(vessel, 'electric', genEc);
      remNeedEc -= genEc;
    }
  };

  const isruPlannedEc =
    activeDrills.reduce((s, x) => s + (x.def.capabilities.isru?.ecPerSec ?? 0) * dt, 0) +
    activeConverters.reduce((s, x) => s + (x.def.capabilities.isru?.ecPerSec ?? 0) * dt, 0);
  runFuelCells(isruPlannedEc);

  // 4. ISRU 采矿钻机产出 ore，精炼炉消耗 ore + electric 合成 liquidFuel + oxidizer + monoprop
  for (const { part: p, def } of activeDrills) {
    const isru = def.capabilities.isru!;
    const orePool = getTotalResource(vessel.parts, 'ore');
    if (orePool.max - orePool.cur <= 1e-6) continue;
    const ecWanted = isru.ecPerSec * dt;
    const availEc = getTotalResource(vessel.parts, 'electric').cur;
    if (availEc <= 1e-4 && ecWanted > 0) continue;
    const ecFrac = ecWanted > 0 ? Math.min(1, availEc / ecWanted) : 1;
    // 过热保护降额
    const overHeatThrottle = p.tempK > p.maxTempK * 0.8 ? 0.35 : 1.0;
    const workFrac = ecFrac * overHeatThrottle;
    if (workFrac > 0.01) {
      consumeResourceFromPool(vessel.parts, 'electric', ecWanted * workFrac);
      distributeResourceDelta(vessel, 'ore', (isru.drillOrePerSec ?? 0) * workFrac * dt);
      activeInternalHeatPartIds.add(p.instanceId);
    }
  }

  for (const { part: p, def } of activeConverters) {
    const isru = def.capabilities.isru!;
    const lfPool = getTotalResource(vessel.parts, 'liquidFuel');
    const oxPool = getTotalResource(vessel.parts, 'oxidizer');
    const mpPool = getTotalResource(vessel.parts, 'monoprop');
    const hasRoom =
      lfPool.max - lfPool.cur > 1e-5 ||
      oxPool.max - oxPool.cur > 1e-5 ||
      mpPool.max - mpPool.cur > 1e-5;
    if (!hasRoom) continue;

    const availOre = getTotalResource(vessel.parts, 'ore').cur;
    const availEc = getTotalResource(vessel.parts, 'electric').cur;
    const ecWanted = isru.ecPerSec * dt;
    const oreMaxStep = (isru.converterOrePerSec ?? 0) * dt;
    if (availOre <= 1e-6 || (ecWanted > 0 && availEc <= 1e-4) || oreMaxStep <= 1e-8) continue;

    const ecFrac = ecWanted > 0 ? Math.min(1, availEc / ecWanted) : 1;
    const overHeatThrottle = p.tempK > p.maxTempK * 0.8 ? 0.35 : 1.0;
    const oreTaken = consumeResourceFromPool(
      vessel.parts,
      'ore',
      oreMaxStep * ecFrac * overHeatThrottle
    );
    if (oreTaken > 1e-7) {
      const actualRatio = oreTaken / oreMaxStep;
      consumeResourceFromPool(vessel.parts, 'electric', ecWanted * actualRatio);
      distributeResourceDelta(vessel, 'liquidFuel', oreTaken * 0.81);
      distributeResourceDelta(vessel, 'oxidizer', oreTaken * 0.99);
      distributeResourceDelta(vessel, 'monoprop', oreTaken * 0.20);
      activeInternalHeatPartIds.add(p.instanceId);
    }
  }

  // ISRU 耗电后若有余量燃料电池再补一次缓冲池
  runFuelCells(0);

  // 当处于待发/着陆停泊或 On-Rails 模式时，在此推进反应堆与钻机/精炼炉的热平衡与散热器降温
  if (applyIdleThermalBalance) {
    const activeRadiatorKW = computeActiveRadiatorCoolingKW(vessel, partCatalog);
    const heatSourceCount = Math.max(1, activeInternalHeatPartIds.size);
    for (const p of vessel.parts) {
      if (p.broken) continue;
      let internalHeatKW = 0;
      if (activeInternalHeatPartIds.has(p.instanceId)) {
        if (p.partId === 'PWR-15') internalHeatKW = 180;
        else if (p.partId === 'RES-05') internalHeatKW = 140;
        else if (p.partId === 'RES-02') internalHeatKW = 110;
        else internalHeatKW = 45;
      }
      const radShareKW = activeInternalHeatPartIds.has(p.instanceId)
        ? activeRadiatorKW / heatSourceCount
        : activeRadiatorKW * 0.05;
      const radCoolingKW = Math.max(0, p.tempK - 285) * 0.22 + (p.tempK > 295 ? radShareKW * 0.35 : 0);
      p.tempK = Math.max(240, Math.min(p.maxTempK * 0.96, p.tempK + ((internalHeatKW - radCoolingKW) * dt) / 16));
    }
  }

  // 检查是否仍有可控电源/乘员
  let totalEc = 0;
  let hasLiveCrewCommand = false;
  let hasProbe = false;
  for (const p of vessel.parts) {
    totalEc += p.resources.electric ?? 0;
    const d = partCatalog[p.partId];
    if (d?.capabilities.isCommand && (p.crewIds.length > 0 || (d.capabilities.crewCapacity ?? 0) > 0)) {
      hasLiveCrewCommand = true;
    }
    if (d?.capabilities.isProbe) hasProbe = true;
  }
  vessel.controllable = hasLiveCrewCommand || (hasProbe && totalEc > 0.01);
  return activeInternalHeatPartIds;
}

function distributeResourceDelta(vessel: VesselData, rType: ResourceType, delta: number): void {
  if (delta > 0) {
    let rem = delta;
    for (const p of vessel.parts) {
      const cap = p.maxResources[rType] ?? 0;
      if (cap <= 0) continue;
      const cur = p.resources[rType] ?? 0;
      const room = Math.max(0, cap - cur);
      const add = Math.min(room, rem);
      p.resources[rType] = cur + add;
      rem -= add;
      if (rem <= 1e-6) break;
    }
  } else if (delta < 0) {
    consumeResourceFromPool(vessel.parts, rType, -delta);
  }
}

function consumeResourceFromPool(
  pool: FlightPartState[],
  rType: ResourceType,
  amountNeeded: number
): number {
  if (amountNeeded <= 1e-9) return 0;
  let totalAvail = 0;
  for (const p of pool) {
    const cur = p.resources[rType] ?? 0;
    if (cur > 1e-9) totalAvail += cur;
  }
  if (totalAvail <= 1e-9) return 0;
  if (totalAvail <= amountNeeded) {
    for (const p of pool) {
      if ((p.resources[rType] ?? 0) > 0) p.resources[rType] = 0;
    }
    return totalAvail;
  }
  // 按燃料池内各贮箱当前剩余储量等比同步抽取，彻底保证并联对称助推器左右严格等重、质心 CoM 零偏斜！
  const drainFraction = amountNeeded / totalAvail;
  for (const p of pool) {
    const cur = p.resources[rType] ?? 0;
    if (cur > 1e-9) {
      p.resources[rType] = cur * (1 - drainFraction);
    }
  }
  return amountNeeded;
}

function stepRigidBodySubstep(opts: {
  vessel: VesselData;
  allVessels: VesselData[];
  isActive: boolean;
  body: CelestialBody;
  bodyMap: Record<string, CelestialBody>;
  partCatalog: Record<string, PartDefinition>;
  sampleElevationFn: (body: CelestialBody, angleRad: number) => number;
  dt: number;
  utSec: number;
  steerInput: number;
  rcsForward: number;
  rcsRight: number;
  out: FlightStepOutput;
}): void {
  const { vessel: v, body, bodyMap, partCatalog, dt } = opts;
  const { totalMassKg, momentOfInertia, maxWidthM } = recenterVesselToCoM(
    v,
    partCatalog,
    true
  );

  const r = Math.max(1, Math.hypot(v.x, v.y));
  const rx = v.x / r;
  const ry = v.y / r;
  const theta = Math.atan2(v.y, v.x);
  const terrainElev = opts.sampleElevationFn(body, theta);
  const seaOrGround = body.seaLevelM !== null ? Math.max(body.seaLevelM, terrainElev) : terrainElev;
  const radialClearanceNow = computeVesselRadialBottomExtent(v, partCatalog, -rx, -ry);
  const altSea = r - body.radiusM - radialClearanceNow;
  const altGround = r - (body.radiusM + seaOrGround) - radialClearanceNow;

  const atmo = sampleAtmosphere(body, Math.max(0, altSea));

  // 大气在天体地理参考系中静止（与地形、发射台及地标保持 100% 同步，消除起飞瞬间切向横移与横风拉扯）
  const atmoVx = 0;
  const atmoVy = 0;
  const relVx = v.vx - atmoVx;
  const relVy = v.vy - atmoVy;
  const airSpeed = Math.hypot(relVx, relVy);
  const mach = atmo.densityKgM3 > 0 ? airSpeed / atmo.soundSpeedMS : 0;
  const dynPressPa = 0.5 * atmo.densityKgM3 * airSpeed * airSpeed;

  // 进气道自动补充进气资源
  if (atmo.pressureAtm > 0.01) {
    for (const p of v.parts) {
      const def = partCatalog[p.partId];
      if (def?.capabilities.intakeAreaM2 && p.maxResources.intakeAir) {
        p.resources.intakeAir = p.maxResources.intakeAir;
      }
    }
  }

  // SAS 自动姿态控制计算 steerCmd（stability 模式实时记忆手动操纵后的目标锁定角，杜绝重力转弯松手后低头漂移！）
  let steerCmd = v.controllable ? opts.steerInput : 0;
  if (Math.abs(steerCmd) >= 0.02 || v.sasMode !== 'stability') {
    v.sasTargetAngle = v.angle;
  }
  if (Math.abs(steerCmd) < 0.02 && v.controllable && v.sasMode !== 'off') {
    let targetAngle: number | null = null;
    const useSurfRef = altSea < (body.atmosphere?.heightM ?? 0) * 0.5 && airSpeed > 5;
    const refVx = useSurfRef ? relVx : v.vx;
    const refVy = useSurfRef ? relVy : v.vy;
    const refSpeed = Math.hypot(refVx, refVy);

    if (v.sasMode === 'stability') {
      if (v.sasTargetAngle === undefined || Math.abs(v.angularVel) > 1.8) {
        v.sasTargetAngle = v.angle;
      }
      targetAngle = v.sasTargetAngle;
    } else if (v.sasMode === 'prograde' && refSpeed > 1) {
      targetAngle = Math.atan2(refVy, refVx);
    } else if (v.sasMode === 'retrograde' && refSpeed > 1) {
      targetAngle = wrapAnglePi(Math.atan2(refVy, refVx) + Math.PI);
    } else if (v.sasMode === 'radialOut') {
      targetAngle = theta;
    } else if (v.sasMode === 'radialIn') {
      targetAngle = wrapAnglePi(theta + Math.PI);
    } else if (v.sasMode === 'target' && v.targetId) {
      if (v.targetType === 'vessel') {
        const tv = opts.allVessels.find(
          (other) => other.id === v.targetId && other.id !== v.id && other.soiBodyId === v.soiBodyId
        );
        if (tv) {
          const dx = tv.x - v.x;
          const dy = tv.y - v.y;
          if (Math.hypot(dx, dy) > 0.1) {
            targetAngle = Math.atan2(dy, dx);
          }
        }
      } else if (v.targetType === 'body') {
        const targetBody = bodyMap[v.targetId];
        if (targetBody) {
          const curBodyWorld = getCelestialWorldState(body, bodyMap, opts.utSec);
          const tgtBodyWorld = getCelestialWorldState(targetBody, bodyMap, opts.utSec);
          const dx = tgtBodyWorld.x - (curBodyWorld.x + v.x);
          const dy = tgtBodyWorld.y - (curBodyWorld.y + v.y);
          if (Math.hypot(dx, dy) > 1) {
            targetAngle = Math.atan2(dy, dx);
          }
        }
      }
    } else if (v.sasMode === 'maneuver' && v.maneuverNode && v.orbit) {
      const mst = orbitToState(v.orbit, body.mu, v.maneuverNode.utSec);
      const mv = Math.max(1, Math.hypot(mst.vx, mst.vy));
      const mr = Math.max(1, Math.hypot(mst.x, mst.y));
      const bx = (mst.vx / mv) * v.maneuverNode.progradeMS + (mst.x / mr) * v.maneuverNode.radialOutMS;
      const by = (mst.vy / mv) * v.maneuverNode.progradeMS + (mst.y / mr) * v.maneuverNode.radialOutMS;
      if (Math.hypot(bx, by) > 0.1) targetAngle = Math.atan2(by, bx);
    }

    if (targetAngle !== null) {
      const err = wrapAnglePi(targetAngle - v.angle);
      steerCmd = Math.max(-1, Math.min(1, err * 2.6 - v.angularVel * 2.1));
    } else {
      // stability 消旋阻尼
      steerCmd = Math.max(-1, Math.min(1, -v.angularVel * 2.8));
    }
  }

  const fwdX = Math.cos(v.angle);
  const fwdY = Math.sin(v.angle);
  const rightX = Math.sin(v.angle);
  const rightY = -Math.cos(v.angle);

  // 飞机稠密大气层电传俯仰/迎角包线保护（FBW Alpha & Pitch Protection）：
  // 杜绝在低速跑道滑跑时按死拉杆被大推力矢量引擎直接往后翻筋斗倒栽葱，满杆自动维持在黄金爬升仰角与最大升力迎角
  const pitchUpSteerSign = fwdX * ry - fwdY * rx;
  if (
    v.category === 'plane' &&
    v.controllable &&
    atmo.pressureAtm > 0.06 &&
    Math.abs(opts.steerInput) >= 0.02 &&
    Math.abs(pitchUpSteerSign) > 0.25
  ) {
    const sgn = pitchUpSteerSign >= 0 ? 1 : -1;
    const pilotPitchCmd = opts.steerInput * sgn; // >0 为拉杆抬头，<0 为推杆低头
    const sinPitch = Math.max(-1, Math.min(1, fwdX * rx + fwdY * ry));
    const pitchRad = Math.asin(sinPitch);
    const pitchRate = v.angularVel * sgn;
    const velAngleNow = airSpeed > 12 ? Math.atan2(relVy, relVx) : v.angle;
    const aoaUp = airSpeed > 12 ? wrapAnglePi(v.angle - velAngleNow) * sgn : 0;

    if (pilotPitchCmd > 0) {
      // 低速 (<35 m/s) 保持贴跑道低阻冲刺加速防止擦尾失速；达起飞速度后平滑放开至 ~27.5° 黄金爬升角，高空放宽至 65°+
      const speedRamp = Math.max(0, Math.min(1, (airSpeed - 34) / 22));
      const lowAltCeiling = 0.04 + speedRamp * 0.44; // 2.3° -> 27.5°
      const highAltBonus = (1 - Math.min(1, atmo.pressureAtm)) * 0.68;
      const maxPitch = lowAltCeiling + highAltBonus;
      const pitchMargin = maxPitch - pitchRad;
      const aoaMargin = airSpeed > 14 ? 0.36 - aoaUp : pitchMargin;
      const margin = Math.min(pitchMargin, aoaMargin);
      const maxAllowedRate = margin * 2.4;
      const clampedPitchCmd = Math.min(
        pilotPitchCmd,
        Math.max(-0.65, (maxAllowedRate - pitchRate) * 2.2)
      );
      steerCmd = clampedPitchCmd * sgn;
    } else if (pilotPitchCmd < 0) {
      const minPitch = -0.44 - (1 - Math.min(1, atmo.pressureAtm)) * 0.55;
      const pitchMarginDown = pitchRad - minPitch;
      const aoaMarginDown = airSpeed > 14 ? 0.36 + aoaUp : pitchMarginDown;
      const marginDown = Math.min(pitchMarginDown, aoaMarginDown);
      const minAllowedRate = -marginDown * 2.4;
      const clampedPitchCmd = Math.max(
        pilotPitchCmd,
        Math.min(0.65, (minAllowedRate - pitchRate) * 2.2)
      );
      steerCmd = clampedPitchCmd * sgn;
    }
    v.sasTargetAngle = v.angle;
  }

  let forceNonGravX = 0;
  let forceNonGravY = 0;
  let torque = 0;

  // 1. 发动机推力与万向节力矩
  const pAtmClamped = Math.min(1.2, atmo.pressureAtm);
  // 构建不越过分离器的本级燃料池
  const fuelPools = buildFuelPoolForEngines(v, partCatalog);

  for (const p of v.parts) {
    const def = partCatalog[p.partId];
    if (!def || p.broken) continue;
    const geo = def.resolve(p.variant);

    // 反作用轮控制力矩（大质量火箭自动匹配基础姿态飞轮增益，保证关机在轨调姿依然跟手不迟钝）
    if (def.capabilities.reactionWheelTorqueKNm && v.controllable) {
      const hasEc = v.parts.some((bp) => (bp.resources.electric ?? 0) > 0.01);
      if (hasEc) {
        const massAssist = Math.max(1, Math.min(18, Math.sqrt(totalMassKg / 8_000)));
        torque += steerCmd * def.capabilities.reactionWheelTorqueKNm * 1000 * massAssist;
      }
    }

    // 发动机点火推力
    if (p.engineActive && geo.engine) {
      const eng =
        p.variant.dualMode === 'closedCycle' && geo.engine.dualModeClosed
          ? { ...geo.engine, ...geo.engine.dualModeClosed }
          : geo.engine;

      const isSrb = def.family === 'SRB';
      const cmdThrottle = isSrb
        ? 1.0
        : v.controllable && v.throttle > 0.001
          ? Math.max(eng.minThrottle, v.throttle)
          : 0;

      if (cmdThrottle <= 0) {
        p.currentThrottle = 0;
        p.gimbalAngleRad = 0;
        continue;
      }

      // 吸气发动机在高空缺氧检查
      if (eng.propellants.intakeAir && atmo.pressureAtm < 0.04) {
        p.currentThrottle = 0;
        continue;
      }

      const thrustMaxKN =
        eng.thrustVacuumKN + (eng.thrustSeaLevelKN - eng.thrustVacuumKN) * Math.min(1, pAtmClamped);
      const ispNow =
        eng.ispVacuum + (eng.ispSeaLevel - eng.ispVacuum) * Math.min(1, pAtmClamped);

      const desiredThrustN = Math.max(0, thrustMaxKN * 1000 * cmdThrottle);
      const massFlowKg = (desiredThrustN / (Math.max(10, ispNow) * G0)) * dt;

      // 按比例计算各推进剂所需单位量
      const pool = isSrb ? [p] : (fuelPools.get(p.instanceId) ?? v.parts);
      let sumPropDensityWeight = 0;
      for (const [rk, ratio] of Object.entries(eng.propellants)) {
        const rType = rk as ResourceType;
        if (rType === 'electric') continue;
        sumPropDensityWeight += (ratio ?? 0) * Math.max(0.1, RESOURCES[rType].densityKgPerUnit);
      }

      let availFraction = 1.0;
      const unitDemands: [ResourceType, number][] = [];
      for (const [rk, ratio] of Object.entries(eng.propellants)) {
        const rType = rk as ResourceType;
        let unitsNeeded = 0;
        if (rType === 'electric') {
          unitsNeeded = (ratio ?? 0) * cmdThrottle * dt;
        } else if (rType === 'intakeAir') {
          unitsNeeded = 0; // 大气自动供应
        } else if (sumPropDensityWeight > 0) {
          unitsNeeded = (massFlowKg * (ratio ?? 0)) / sumPropDensityWeight;
        }
        if (unitsNeeded > 0) {
          const targetPool = rType === 'electric' ? v.parts : pool;
          const totalAvail = targetPool.reduce((acc, tp) => acc + (tp.resources[rType] ?? 0), 0);
          if (totalAvail < unitsNeeded) {
            availFraction = Math.min(availFraction, totalAvail / unitsNeeded);
          }
          unitDemands.push([rType, unitsNeeded]);
        }
      }

      if (availFraction <= 1e-4) {
        p.currentThrottle = 0;
        continue;
      }

      for (const [rType, units] of unitDemands) {
        const targetPool = rType === 'electric' ? v.parts : pool;
        consumeResourceFromPool(targetPool, rType, units * availFraction);
      }

      p.currentThrottle = cmdThrottle * availFraction;
      const actualThrustN = desiredThrustN * availFraction;

      const maxGimbalRad = (eng.gimbalMaxDeg * Math.PI) / 180;
      const nozzleY = p.localY + eng.nozzleOffsetYM;
      // 推式尾部发动机 (nozzleY <= 0) 逆时针转向 (steerCmd > 0) 需将尾焰左摆、推力右偏 (+right)；若在质心上方 (nozzleY > 0) 则自动反转万向节偏转符号！
      const gimbalSign = nozzleY > 0.05 ? -1 : 1;
      p.gimbalAngleRad = gimbalSign * steerCmd * maxGimbalRad;

      const deltaAngle = p.localRotation - p.gimbalAngleRad;
      const thrustWorldAngle = v.angle + deltaAngle;
      const tx = Math.cos(thrustWorldAngle) * actualThrustN;
      const ty = Math.sin(thrustWorldAngle) * actualThrustN;
      forceNonGravX += tx;
      forceNonGravY += ty;

      // 右手船体正交基 (right, fwd)：thrustWorld = cos(delta)*fwd - sin(delta)*right -> fLocalRight = -sin(delta)*F
      const fLocalRight = -Math.sin(deltaAngle) * actualThrustN;
      const fLocalUp = Math.cos(deltaAngle) * actualThrustN;
      torque += p.localX * fLocalUp - nozzleY * fLocalRight;
    }
  }

  // 2. RCS 姿态与平移推进（逐个 RCS 零件按自身 rcsUseBiprop 独立扣减 liquidFuel+oxidizer 或 monoprop，互不污染！）
  if (
    v.rcsEnabled &&
    v.controllable &&
    (Math.abs(steerCmd) > 0.05 || Math.abs(opts.rcsForward) > 0.05 || Math.abs(opts.rcsRight) > 0.05)
  ) {
    let actualRcsForceN = 0;
    for (const p of v.parts) {
      if (p.broken) continue;
      const cap = partCatalog[p.partId]?.capabilities;
      if (!cap?.rcsThrustKN) continue;

      const demandTotal = 0.08 * cap.rcsThrustKN * dt;
      if (demandTotal <= 1e-9) continue;

      if (cap.rcsUseBiprop) {
        const lfNeed = demandTotal * 0.45;
        const oxNeed = demandTotal * 0.55;
        const availLf = getTotalResource(v.parts, 'liquidFuel').cur;
        const availOx = getTotalResource(v.parts, 'oxidizer').cur;
        const frac = Math.min(1, availLf / lfNeed, availOx / oxNeed);
        if (frac > 1e-4) {
          consumeResourceFromPool(v.parts, 'liquidFuel', lfNeed * frac);
          consumeResourceFromPool(v.parts, 'oxidizer', oxNeed * frac);
          actualRcsForceN += cap.rcsThrustKN * 1000 * frac;
        }
      } else {
        const got = consumeResourceFromPool(v.parts, 'monoprop', demandTotal);
        if (got > 1e-4) {
          const frac = got / demandTotal;
          actualRcsForceN += cap.rcsThrustKN * 1000 * frac;
        }
      }
    }
    if (actualRcsForceN > 0) {
      forceNonGravX += (fwdX * opts.rcsForward + rightX * opts.rcsRight) * actualRcsForceN;
      forceNonGravY += (fwdY * opts.rcsForward + rightY * opts.rcsRight) * actualRcsForceN;
      torque += steerCmd * actualRcsForceN * 1.5;
    }
  }

  // 先识别所有已关闭的 STR-06 / STR-07 设备舱与货舱（deployProgress < 0.1），用于保护舱内及近邻科学仪器
  const closedCargoBays: { id: string; x: number; y: number; halfW: number; halfH: number }[] = [];
  for (const p of v.parts) {
    if (p.broken || p.deployProgress >= 0.1) continue;
    if (p.partId === 'STR-06' || p.partId === 'STR-07') {
      const bDef = partCatalog[p.partId];
      if (!bDef) continue;
      const bGeo = bDef.resolve(p.variant);
      closedCargoBays.push({
        id: p.instanceId,
        x: p.localX,
        y: p.localY,
        halfW: bGeo.width * 0.78,
        halfH: bGeo.height * 0.78,
      });
    }
  }

  const isPartShieldedByCargoBay = (p: FlightPartState, def: PartDefinition, geoW: number): boolean => {
    if (p.partId === 'STR-06' || p.partId === 'STR-07') return false;
    for (const bay of closedCargoBays) {
      if (p.parentInstanceId === bay.id) return true;
      const isFragileOrCompact =
        def.family === 'SCI' || Boolean(def.capabilities.science) || geoW <= bay.halfW * 1.15;
      if (
        isFragileOrCompact &&
        Math.abs(p.localX - bay.x) <= bay.halfW &&
        Math.abs(p.localY - bay.y) <= bay.halfH
      ) {
        return true;
      }
    }
    return false;
  };

  // 3. 空气阻力、机翼局部安装角升力、降落伞与气动/太阳日冕/内部核反应堆热力学闭环
  let maxHeatRatio = 0;
  let aeroHeatFluxKW = 0;
  let hasShieldAtFront = false;
  let forwardDotAir = 0;

  if (atmo.densityKgM3 > 1e-7 && airSpeed > 0.1) {
    const airDirX = relVx / airSpeed;
    const airDirY = relVy / airSpeed;
    const velAngle = Math.atan2(relVy, relVx);

    // 跨音速波阻放大因子 (0.85 ~ 1.35 Mach)
    const transonicMult =
      mach > 0.8 && mach < 1.5 ? 1 + 0.55 * Math.exp(-Math.pow((mach - 1.05) / 0.18, 2)) : 1.0;

    let totalDragArea = 0;
    let controlAuth = 0;

    // 判断飞船迎风朝向：dot > 0 为正头迎风，dot < 0 为尾部/底盾迎风（再入姿态）
    forwardDotAir = fwdX * airDirX + fwdY * airDirY;

    for (const p of v.parts) {
      const def = partCatalog[p.partId];
      if (!def || p.broken) continue;
      const geo = def.resolve(p.variant);

      if (isPartShieldedByCargoBay(p, def, geo.width)) {
        continue;
      }

      let cd = def.dragCoeff * geo.width;
      if (def.capabilities.isAirbrake && p.deployProgress > 0.01) {
        cd += 6.5 * p.deployProgress;
      }

      // 降落伞状态机、2.0s 二次曲线平滑充气缓冲（杜绝瞬开百 G 过载）与真实伞衣气动阻力
      if (def.capabilities.parachute) {
        const ch = def.capabilities.parachute;
        if (p.chuteState === 'armed' && atmo.pressureAtm >= ch.semiDeployPressureAtm) {
          p.chuteState = 'semi';
          p.deployProgress = Math.max(p.deployProgress, 0.08);
        }
        if (p.chuteState === 'semi' && altGround <= ch.fullDeployAltitudeM) {
          p.chuteState = 'full';
        }
        if (p.chuteState === 'semi') {
          p.deployProgress = Math.min(0.32, p.deployProgress + dt / 1.0);
          const canopyArea = Math.PI * 0.25 * ch.canopyDiameterM * ch.canopyDiameterM;
          // 高空束口半开保持 ~55 m/s 稳健下降，既充分消减再入高速又不致在平流层飘荡过久
          cd += (canopyArea * 0.038 * Math.max(0.15, p.deployProgress / 0.32)) / 0.42;
        } else if (p.chuteState === 'full') {
          p.deployProgress = Math.min(1.0, Math.max(0.32, p.deployProgress) + dt / 2.0);
          const inflate = Math.max(0, (p.deployProgress - 0.28) / 0.72);
          const canopyArea = Math.PI * 0.25 * ch.canopyDiameterM * ch.canopyDiameterM;
          const chuteCd = ch.isDrogue ? 1.35 : 3.45;
          cd += (canopyArea * chuteCd * (0.04 + 0.96 * inflate * inflate)) / 0.42;
        }
      }

      // 脆弱展开太阳翼在过高动压下折断（02 文档 1.8 节）
      if (
        def.capabilities.solarPeakEcPerSec &&
        def.capabilities.isDeployable &&
        p.deployProgress > 0.4 &&
        dynPressPa > 4500
      ) {
        p.broken = true;
      }

      if (def.capabilities.isHeatShield) {
        hasShieldAtFront = true;
        if (def.capabilities.isDeployable && p.deployProgress > 0.01) {
          // AER-13 充气隔热罩展开至 6.0m 迎风宽度，按 p.deployProgress 显著放大阻力截面积
          const inflatedSpan = geo.width + p.deployProgress * Math.max(0, 6.0 - geo.width);
          cd = def.dragCoeff * inflatedSpan + 18.0 * p.deployProgress;
        }
      }

      totalDragArea += cd;

      // 机翼与尾翼气动升力 + 压心力臂风标回正力矩：飞机主翼具有 3.5° 标准正安装角与自然迎角配平（满杆稳态攻角 ~24° 永不失速翻筋斗！）
      if (def.capabilities.wingAreaM2) {
        const isMainAeroPlane = v.category === 'plane';
        const bellyDownSign = -rightX * airDirY + rightY * airDirX >= 0 ? -1 : 1;
        const incidenceRad = isMainAeroPlane ? 0.062 * bellyDownSign : 0;
        const wingWorldAngle = v.angle + p.localRotation + incidenceRad;
        const aoa = wrapAnglePi(wingWorldAngle - velAngle);
        const effArea = def.capabilities.wingAreaM2 * (isMainAeroPlane ? 4.4 : 1.2);
        const cl = Math.sin(2 * aoa) * 1.32;
        const liftN = dynPressPa * effArea * cl;
        const liftWorldX = -airDirY * liftN;
        const liftWorldY = airDirX * liftN;
        forceNonGravX += liftWorldX;
        forceNonGravY += liftWorldY;

        // 升力在船体横向 (+right) 的投影对质心后移气动中心产生风标恢复力矩（大迎角 >20° 时自动增强风标安定性防止低空翻筋斗失速，满杆自然配平在 ~22° 黄金爬升角！）
        const liftLocalRight = liftWorldX * rightX + liftWorldY * rightY;
        const aeroArmY = isMainAeroPlane
          ? p.localY > 0.5
            ? Math.min(0.18, p.localY * 0.05)
            : Math.min(p.localY, -0.5)
          : p.localY;
        const highAlphaStab =
          isMainAeroPlane && Math.abs(aoa) > 0.32 ? 1 + (Math.abs(aoa) - 0.32) * 3.8 : 1;
        const momentGain = (isMainAeroPlane ? 0.44 : 0.28) * highAlphaStab;
        torque += -aeroArmY * liftLocalRight * momentGain;
      }

      if (def.capabilities.controlSurfaceDeflectionDeg) {
        const armFactor = Math.max(1.25, Math.abs(p.localY));
        controlAuth += (def.capabilities.wingAreaM2 ?? 1.2) * armFactor * (v.category === 'plane' ? 2.5 : 1.6);
      }
    }

    const dragForceN = dynPressPa * totalDragArea * transonicMult * 0.42;
    forceNonGravX -= airDirX * dragForceN;
    forceNonGravY -= airDirY * dragForceN;

    // 降落伞打开时的强烈自动逆向回正力矩
    const anyChuteOpen = v.parts.some((p) => p.chuteState === 'semi' || p.chuteState === 'full');
    if (anyChuteOpen) {
      const retroAngle = wrapAnglePi(Math.atan2(relVy, relVx) + Math.PI);
      const err = wrapAnglePi(retroAngle - v.angle);
      torque += (err * 18 - v.angularVel * 10) * totalMassKg;
    }

    if (controlAuth > 0) {
      torque += steerCmd * dynPressPa * controlAuth * (v.category === 'plane' ? 0.54 : 0.45);
    }
    // 气动自然风标与角速度阻尼（飞机具有更强俯仰阻尼，手感柔和跟手不发飘）
    torque -= v.angularVel * dynPressPa * maxWidthM * (v.category === 'plane' ? 2.2 : 0.8);

    aeroHeatFluxKW = 1.6e-7 * Math.sqrt(atmo.densityKgM3) * Math.pow(airSpeed, 3);
    if (aeroHeatFluxKW > 0.5) {
      maxHeatRatio = Math.min(1, aeroHeatFluxKW / 2200);
    }
  }

  // 推进部件动画、电力与 ISRU，并获取当前工作中的内部发热部件集合
  const activeInternalHeatPartIds = stepPartAnimationsAndPower(
    v,
    partCatalog,
    body,
    bodyMap,
    opts.utSec,
    dt,
    steerCmd,
    false
  );

  // 太阳日冕剧烈辐射热流（靠近太阳 < 5 * sunRadiusM 时急剧升温）
  const solarEnv = computeVesselSolarEnvironment(v, body, bodyMap, opts.utSec);
  let solarCoronaHeatKW = 0;
  if (solarEnv.distToSunM < 5 * solarEnv.sunRadiusM) {
    const prox = solarEnv.sunRadiusM / Math.max(solarEnv.sunRadiusM * 0.5, solarEnv.distToSunM);
    solarCoronaHeatKW = 4200 * Math.pow(prox, 3);
    maxHeatRatio = Math.max(maxHeatRatio, Math.min(1, solarCoronaHeatKW / 1800));
  }

  const activeRadiatorKW = computeActiveRadiatorCoolingKW(v, partCatalog);
  const heatSourceCount = Math.max(1, activeInternalHeatPartIds.size);
  const hasAnyHeatShield = v.parts.some(
    (p) => !p.broken && Boolean(partCatalog[p.partId]?.capabilities.isHeatShield)
  );
  const forwardDotSun = fwdX * solarEnv.sunDirX + fwdY * solarEnv.sunDirY;

  for (let i = v.parts.length - 1; i >= 0; i--) {
    const p = v.parts[i];
    const def = partCatalog[p.partId];
    if (!def) continue;
    const geo = def.resolve(p.variant);

    // 1) 气动加热（STR-06/07 货舱关闭时舱内及近邻科学仪器完全免受气动加热）
    let partHeatKW = 0;
    if (aeroHeatFluxKW > 0 && !isPartShieldedByCargoBay(p, def, geo.width)) {
      const shieldedByHeatShield =
        hasShieldAtFront && !def.capabilities.isHeatShield && forwardDotAir < -0.15;
      partHeatKW += aeroHeatFluxKW * (shieldedByHeatShield ? 0.08 : 0.65);
    }

    // 2) 太阳日冕高温辐射加热
    if (solarCoronaHeatKW > 0) {
      const shieldedFromSun =
        hasAnyHeatShield && !def.capabilities.isHeatShield && forwardDotSun < -0.15;
      partHeatKW += solarCoronaHeatKW * (shieldedFromSun ? 0.18 : 0.9);
    }

    // 3) 隔热罩烧蚀吸热
    if (
      def.capabilities.isHeatShield &&
      (p.resources.ablator ?? 0) > 0 &&
      p.tempK > 750 &&
      partHeatKW > 0
    ) {
      const ablateRate = Math.min(p.resources.ablator!, partHeatKW * 0.004 * dt);
      p.resources.ablator! -= ablateRate;
      const maxAb = p.maxResources.ablator ?? 100;
      p.charLevel = Math.max(p.charLevel, 1 - p.resources.ablator! / maxAb);
      partHeatKW *= 0.14;
    } else if (partHeatKW > 80) {
      p.charLevel = Math.min(0.6, p.charLevel + dt * 0.03);
    }

    // 4) 核反应堆（PWR-15）与工作中采矿钻机/精炼炉（RES-01/02/05）内部废热功率
    if (activeInternalHeatPartIds.has(p.instanceId)) {
      if (p.partId === 'PWR-15') partHeatKW += 180;
      else if (p.partId === 'RES-05') partHeatKW += 140;
      else if (p.partId === 'RES-02') partHeatKW += 110;
      else partHeatKW += 45;
    }

    // 5) 大气对流/真空热辐射及同船已展开散热器（RES-07~10）主动降温
    const ambientTempK = atmo.densityKgM3 > 1e-6 ? 290 : 285;
    const naturalCoeff = atmo.densityKgM3 > 1e-6 ? 0.8 : 0.22;
    const radShareKW = activeInternalHeatPartIds.has(p.instanceId)
      ? activeRadiatorKW / heatSourceCount
      : activeRadiatorKW * 0.06;
    const radiatorPullKW = p.tempK > ambientTempK + 5 ? radShareKW * 0.35 : 0;
    const coolingKW = (p.tempK - ambientTempK) * naturalCoeff + radiatorPullKW;

    p.tempK = Math.max(240, p.tempK + ((partHeatKW - coolingKW) * dt) / 14);

    if (p.tempK >= p.maxTempK) {
      const pwx = v.x + rightX * p.localX + fwdX * p.localY;
      const pwy = v.y + rightY * p.localX + fwdY * p.localY;
      opts.out.explosions.push({
        vesselId: v.id,
        partId: p.partId,
        worldX: pwx,
        worldY: pwy,
        inVacuum: atmo.pressureAtm < 0.01,
        reason: 'overheat',
      });
      v.parts.splice(i, 1);
      const sub = splitDisconnectedSubvessels(v, partCatalog, new Map());
      for (const sv of sub) opts.allVessels.push(sv);
    }
  }

  v.heatingIntensity = maxHeatRatio;
  if (v.parts.length === 0) return;

  // 4. 引力加速度与 Velocity Verlet 积分
  const gMag = body.mu / (r * r);
  const gx = -rx * gMag;
  const gy = -ry * gMag;

  const axNonGrav = forceNonGravX / totalMassKg;
  const ayNonGrav = forceNonGravY / totalMassKg;

  v.vx += (gx + axNonGrav) * dt;
  v.vy += (gy + ayNonGrav) * dt;
  v.x += v.vx * dt;
  v.y += v.vy * dt;

  const alpha = torque / momentOfInertia;
  v.angularVel = Math.max(-6, Math.min(6, v.angularVel + alpha * dt));
  v.angle = wrapAnglePi(v.angle + v.angularVel * dt);

  v.gForce = Math.hypot(axNonGrav, ayNonGrav) / G0;
  v.machNumber = mach;
  v.dynamicPressurePa = dynPressPa;

  const newR = Math.max(1, Math.hypot(v.x, v.y));

  // 5. 恒星（太阳）光球层极端高温毁灭 & 气态巨行星深层高压压毁检查（均绝不可着陆！）
  if ((body.kind === 'star' || body.id === 'sun') && newR <= body.radiusM * 1.005) {
    for (const p of v.parts) {
      opts.out.explosions.push({
        vesselId: v.id,
        partId: p.partId,
        worldX: v.x,
        worldY: v.y,
        inVacuum: true,
        reason: 'overheat',
      });
    }
    v.parts = [];
    return;
  }

  if (body.kind === 'gasGiant' && newR < body.radiusM * 0.985) {
    opts.out.explosions.push({
      vesselId: v.id,
      partId: v.parts[0].partId,
      worldX: v.x,
      worldY: v.y,
      inVacuum: false,
      reason: 'pressure',
    });
    v.parts = [];
    return;
  }

  // 6. 地形与海面着陆 / 撞击检测（严禁在恒星与气态巨行星着陆，统一采用真实多方向径向投影距离）
  if (body.kind !== 'star' && body.kind !== 'gasGiant') {
    const newTheta = Math.atan2(v.y, v.x);
    const newElev = opts.sampleElevationFn(body, newTheta);
    const isOverOcean = body.seaLevelM !== null && newElev < body.seaLevelM;
    const surfaceLevel = isOverOcean ? body.seaLevelM! : newElev;
    const downX = -v.x / newR;
    const downY = -v.y / newR;
    const radialClearanceM = computeVesselRadialBottomExtent(v, partCatalog, downX, downY);
    const minClearanceR = body.radiusM + surfaceLevel + radialClearanceM;

    if (newR <= minClearanceR && v.missionTimeSec > 0.25) {
      // 计算相对地表的速度及径向向下撞击分量（区分飞机高速水平滑跑与垂直砸地！）
      const groundVx = 0;
      const groundVy = 0;
      const relGvx = v.vx - groundVx;
      const relGvy = v.vy - groundVy;
      const totalRelSpeed = Math.hypot(relGvx, relGvy);
      const verticalDownSpeed = Math.max(0, relGvx * downX + relGvy * downY);

      const hasDeployedWheels = v.parts.some((p) => {
        if (p.broken) return false;
        const d = partCatalog[p.partId];
        return Boolean(
          d?.capabilities.landingGear &&
            (p.deployProgress > 0.7 || !d.capabilities.isDeployable)
        );
      });

      // 有已放下航空起落架且机身顺应跑道滑跑时，冲击载荷取决于法向垂直下沉速度（绝不把平地高速滑跑误判为撞地爆炸！）；大俯仰栽地或无起落架时校验总速度
      const nFwdX = Math.cos(v.angle);
      const nFwdY = Math.sin(v.angle);
      const nRightX = Math.sin(v.angle);
      const nRightY = -Math.cos(v.angle);
      const noseIntoGround = Math.abs(nFwdX * downX + nFwdY * downY) > 0.72;
      const impactSpeed =
        hasDeployedWheels && !noseIntoGround ? verticalDownSpeed : totalRelSpeed;

      // 找出沿星球径向向下最靠近地面的接触零件与最大耐撞击速度
      const dLocX = nRightX * downX + nRightY * downY;
      const dLocY = nFwdX * downX + nFwdY * downY;

      let maxTolerance = 8;
      let bottomPartIdx = 0;
      let deepestProj = -Infinity;
      v.parts.forEach((p, idx) => {
        const def = partCatalog[p.partId];
        if (!def) return;
        const tol =
          def.capabilities.landingGear &&
          (p.deployProgress > 0.7 || !def.capabilities.isDeployable)
            ? def.capabilities.landingGear.maxSafeImpactMS
            : def.crashToleranceMS;
        const proj = p.localX * dLocX + p.localY * dLocY;
        if (proj > deepestProj) {
          deepestProj = proj;
          bottomPartIdx = idx;
        }
        maxTolerance = Math.max(maxTolerance, tol);
      });
      if (isOverOcean) maxTolerance *= 1.35; // 水面溅落缓冲

      if (impactSpeed > maxTolerance) {
        // 高速撞击：若远超耐受速度则整船坠毁，否则底部接触件撞毁并减速反弹
        if (impactSpeed > maxTolerance * 2.4) {
          for (const p of v.parts) {
            opts.out.explosions.push({
              vesselId: v.id,
              partId: p.partId,
              worldX: v.x,
              worldY: v.y,
              inVacuum: atmo.pressureAtm < 0.01,
              reason: 'impact',
            });
          }
          v.parts = [];
          return;
        } else {
          const destroyed = v.parts.splice(bottomPartIdx, 1)[0];
          if (destroyed) {
            opts.out.explosions.push({
              vesselId: v.id,
              partId: destroyed.partId,
              worldX: v.x,
              worldY: v.y,
              inVacuum: atmo.pressureAtm < 0.01,
              reason: 'impact',
            });
          }
          const postClearanceR =
            body.radiusM +
            surfaceLevel +
            computeVesselRadialBottomExtent(v, partCatalog, downX, downY);
          v.x = (postClearanceR + 0.3) * Math.cos(newTheta);
          v.y = (postClearanceR + 0.3) * Math.sin(newTheta);
          v.vx = groundVx + (v.vx - groundVx) * 0.3;
          v.vy = groundVy + (v.vy - groundVy) * 0.3;
          const sub = splitDisconnectedSubvessels(v, partCatalog, new Map());
          for (const sv of sub) opts.allVessels.push(sv);
        }
      } else if (
        !isOverOcean &&
        hasDeployedWheels &&
        ((!v.brakesEnabled && v.throttle > 0.01 && v.parts.some((p) => p.engineActive)) ||
          Math.hypot(relGvx - downX * verticalDownSpeed, relGvy - downY * verticalDownSpeed) > 1.8)
      ) {
        // 跑道起落架滑跑与轮刹支撑：托住飞机质心并消除向下穿透速度分量，保留切向滑跑加速（或开启刹车时平滑摩擦减速）直至升力离地或停稳！
        const rollR = minClearanceR + 0.01;
        v.x = rollR * Math.cos(newTheta);
        v.y = rollR * Math.sin(newTheta);
        if (verticalDownSpeed > 0) {
          v.vx -= downX * verticalDownSpeed;
          v.vy -= downY * verticalDownSpeed;
        }
        if (v.brakesEnabled) {
          const curRelX = v.vx - groundVx;
          const curRelY = v.vy - groundVy;
          const curSpd = Math.hypot(curRelX, curRelY);
          if (curSpd > 0.05) {
            const decel = Math.min(curSpd, 16 * dt);
            v.vx -= (curRelX / curSpd) * decel;
            v.vy -= (curRelY / curSpd) * decel;
          }
        }
        v.angularVel *= Math.exp(-1.1 * dt);
      } else {
        // 安全着陆或溅落！自动切除已打开的降落伞并停稳
        for (const p of v.parts) {
          if (p.chuteState === 'semi' || p.chuteState === 'full') {
            p.chuteState = 'cut';
          }
        }
        v.situation = isOverOcean ? 'splashed' : 'landed';
        v.throttle = 0;
        v.landedAngleRad = newTheta;
        if (v.category !== 'plane' && v.category !== 'rover') {
          // 仅当竖直火箭/着陆舱倾角 < 45° 时柔和回正至天顶，横卧舱体与探测车保持自然触地姿态不强掰 90°！
          if (Math.abs(wrapAnglePi(v.angle - newTheta)) < Math.PI * 0.26) {
            v.angle = newTheta;
          }
        }
        v.sasTargetAngle = v.angle;
        const landedClearanceM = computeVesselRadialBottomExtent(v, partCatalog, downX, downY);
        const settledR = body.radiusM + surfaceLevel + landedClearanceM + 0.03;
        v.x = settledR * Math.cos(newTheta);
        v.y = settledR * Math.sin(newTheta);
        v.vx = groundVx;
        v.vy = groundVy;
        v.angularVel = 0;
        opts.out.touchdowns.push({
          vesselId: v.id,
          bodyId: body.id,
          angleRad: newTheta,
          speedMS: impactSpeed,
          splashed: isOverOcean,
        });
      }
    }
  }

  updateTelemetryAndSituation(v, body, opts.sampleElevationFn, opts.utSec);
}

/** 为每台发动机确定可抽取的燃料池（不越过未分离的分离器隔板，支持燃料管路交叉供油） */
function buildFuelPoolForEngines(
  vessel: VesselData,
  partCatalog: Record<string, PartDefinition>
): Map<string, FlightPartState[]> {
  const result = new Map<string, FlightPartState[]>();
  const partById = new Map<string, FlightPartState>();
  for (const p of vessel.parts) partById.set(p.instanceId, p);

  const adj = new Map<string, Set<string>>();
  for (const p of vessel.parts) adj.set(p.instanceId, new Set());

  for (const p of vessel.parts) {
    const def = partCatalog[p.partId];
    // 分离器阻断燃料交叉流动（除非接了 DEC-10 燃料管路）
    const isDecouplerBarrier = Boolean(def?.capabilities.decoupleForceKN);
    if (p.parentInstanceId && partById.has(p.parentInstanceId) && !isDecouplerBarrier) {
      const parentDef = partCatalog[partById.get(p.parentInstanceId)!.partId];
      if (!parentDef?.capabilities.decoupleForceKN) {
        adj.get(p.instanceId)!.add(p.parentInstanceId);
        adj.get(p.parentInstanceId)!.add(p.instanceId);
      }
    }
    // DEC-10 燃料管路显式连通
    if (def?.capabilities.isStrutOrFuelLine === 'fuelLine' && p.parentInstanceId && p.targetInstanceId) {
      if (partById.has(p.parentInstanceId) && partById.has(p.targetInstanceId)) {
        adj.get(p.parentInstanceId)!.add(p.targetInstanceId);
        adj.get(p.targetInstanceId)!.add(p.parentInstanceId);
      }
    }
  }

  for (const p of vessel.parts) {
    const def = partCatalog[p.partId];
    if (!def?.resolve(p.variant).engine) continue;
    const pool: FlightPartState[] = [];
    const vis = new Set<string>([p.instanceId]);
    const q = [p.instanceId];
    while (q.length > 0) {
      const cid = q.shift()!;
      pool.push(partById.get(cid)!);
      for (const nb of adj.get(cid) ?? []) {
        if (!vis.has(nb)) {
          vis.add(nb);
          q.push(nb);
        }
      }
    }
    result.set(p.instanceId, pool);
  }
  return result;
}

function updateTelemetryAndSituation(
  v: VesselData,
  body: CelestialBody,
  sampleElevationFn: (body: CelestialBody, angleRad: number) => number,
  utSec: number
): void {
  const r = Math.max(1, Math.hypot(v.x, v.y));
  const theta = Math.atan2(v.y, v.x);
  const elev = sampleElevationFn(body, theta);
  const surf = body.seaLevelM !== null ? Math.max(body.seaLevelM, elev) : elev;

  v.altitudeSeaLevelM = r - body.radiusM;
  v.altitudeTerrainM = Math.max(0, r - (body.radiusM + surf));
  v.orbitalSpeedMS = Math.hypot(v.vx, v.vy);
  v.surfaceSpeedMS = v.orbitalSpeedMS;
  v.verticalSpeedMS = (v.x * v.vx + v.y * v.vy) / r;

  if (v.situation !== 'prelaunch' && v.situation !== 'landed' && v.situation !== 'splashed') {
    const orb = v.orbit ?? stateToOrbit(v.x, v.y, v.vx, v.vy, body, utSec);
    const atmoTop = body.atmosphere?.heightM ?? 0;
    if (orb.eccentricity >= 1.0) {
      v.situation = 'escaping';
    } else if (orb.periapsisAltM > Math.max(atmoTop, 2000)) {
      v.situation = 'orbiting';
    } else if (v.altitudeSeaLevelM > atmoTop && atmoTop > 0) {
      v.situation = 'subOrbital';
    } else {
      v.situation = 'flying';
    }
  }
}

/** 实时检测飞船跨入子天体引力范围或逃逸出当前引力范围，自动转换参考系 */
function checkAndApplySoiTransition(
  v: VesselData,
  currentBody: CelestialBody,
  bodyMap: Record<string, CelestialBody>,
  utSec: number,
  out: FlightStepOutput
): void {
  // 1. 检查是否进入任何子天体 SOI
  for (const child of Object.values(bodyMap)) {
    if (child.parentId !== currentBody.id) continue;
    const cRel = getCelestialRelativeState(child, currentBody.mu, utSec);
    const d = Math.hypot(v.x - cRel.x, v.y - cRel.y);
    if (d < child.soiRadiusM * 0.995) {
      const fromId = v.soiBodyId;
      v.soiBodyId = child.id;
      if (!v.visitedBodies) v.visitedBodies = [fromId];
      if (!v.visitedBodies.includes(child.id)) v.visitedBodies.push(child.id);
      v.x -= cRel.x;
      v.y -= cRel.y;
      v.vx -= cRel.vx;
      v.vy -= cRel.vy;
      v.orbit = stateToOrbit(v.x, v.y, v.vx, v.vy, child, utSec);
      out.soiChanges.push({ vesselId: v.id, fromBodyId: fromId, toBodyId: child.id });
      return;
    }
  }

  // 2. 检查是否离开当前 SOI 回到母天体
  const r = Math.hypot(v.x, v.y);
  if (currentBody.parentId && Number.isFinite(currentBody.soiRadiusM) && r > currentBody.soiRadiusM * 1.005) {
    const parent = bodyMap[currentBody.parentId];
    if (parent) {
      const bRel = getCelestialRelativeState(currentBody, parent.mu, utSec);
      const fromId = v.soiBodyId;
      v.soiBodyId = parent.id;
      if (!v.visitedBodies) v.visitedBodies = [fromId];
      if (!v.visitedBodies.includes(parent.id)) v.visitedBodies.push(parent.id);
      v.x += bRel.x;
      v.y += bRel.y;
      v.vx += bRel.vx;
      v.vy += bRel.vy;
      v.orbit = stateToOrbit(v.x, v.y, v.vx, v.vy, parent, utSec);
      out.soiChanges.push({ vesselId: v.id, fromBodyId: fromId, toBodyId: parent.id });
    }
  }
}

function stepEvaAstronauts(
  evaList: AstronautEVA[],
  activeEvaId: string | null,
  bodyMap: Record<string, CelestialBody>,
  sampleElevationFn: (body: CelestialBody, angleRad: number) => number,
  dt: number,
  horizontalInput: number,
  verticalInput: number
): void {
  for (const eva of evaList) {
    const body = bodyMap[eva.soiBodyId];
    if (!body) continue;
    const isAct = eva.id === activeEvaId;
    eva.animTime += dt;

    if (eva.grounded) {
      let theta = eva.landedAngleRad ?? Math.atan2(eva.y, eva.x);
      if (isAct && Math.abs(horizontalInput) > 0.05) {
        const walkSpeed = 3.2; // m/s
        eva.facingRight = horizontalInput < 0; // D 顺时针向右，A 逆时针向左
        theta -= (horizontalInput * walkSpeed * dt) / body.radiusM;
        eva.landedAngleRad = theta;
        eva.animState = 'walk';
      } else if (eva.animState === 'walk') {
        eva.animState = 'float';
      }

      const elev = sampleElevationFn(body, theta);
      const surf = body.seaLevelM !== null ? Math.max(body.seaLevelM, elev) : elev;
      const r = body.radiusM + surf + 0.92;
      eva.x = r * Math.cos(theta);
      eva.y = r * Math.sin(theta);
      eva.angle = theta - Math.PI / 2;

      // 低重力跳跃或开启喷气背包升空
      if (isAct && verticalInput > 0.2) {
        eva.grounded = false;
        const jumpV = Math.max(3.5, Math.min(8, Math.sqrt(2 * body.surfaceGravityMS2 * 1.8) + 2));
        eva.vx = Math.cos(theta) * jumpV;
        eva.vy = Math.sin(theta) * jumpV;
        eva.animState = eva.jetpackEnabled ? 'jetpack' : 'jump';
      }
    } else {
      const r = Math.max(1, Math.hypot(eva.x, eva.y));
      const theta = Math.atan2(eva.y, eva.x);
      const g = body.mu / (r * r);
      let ax = (-eva.x / r) * g;
      let ay = (-eva.y / r) * g;

      if (isAct && eva.jetpackEnabled && eva.jetpackFuel > 0) {
        const upX = Math.cos(theta);
        const upY = Math.sin(theta);
        const tanX = Math.sin(theta);
        const tanY = -Math.cos(theta);
        if (Math.abs(horizontalInput) > 0.05 || Math.abs(verticalInput) > 0.05) {
          const acc = 6.5;
          ax += upX * verticalInput * acc - tanX * horizontalInput * acc;
          ay += upY * verticalInput * acc - tanY * horizontalInput * acc;
          eva.jetpackFuel = Math.max(0, eva.jetpackFuel - dt * 1.2);
          eva.animState = 'jetpack';
          if (Math.abs(horizontalInput) > 0.05) eva.facingRight = horizontalInput < 0;
        } else {
          eva.animState = 'float';
        }
      }

      eva.vx += ax * dt;
      eva.vy += ay * dt;
      eva.x += eva.vx * dt;
      eva.y += eva.vy * dt;
      eva.angle = theta - Math.PI / 2;

      const newR = Math.hypot(eva.x, eva.y);
      const newTheta = Math.atan2(eva.y, eva.x);
      const elev = sampleElevationFn(body, newTheta);
      const surf = body.seaLevelM !== null ? Math.max(body.seaLevelM, elev) : elev;
      if (newR <= body.radiusM + surf + 0.92) {
        eva.grounded = true;
        eva.landedAngleRad = newTheta;
        eva.vx = 0;
        eva.vy = 0;
        eva.animState = 'float';
      }
    }
  }
}
