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
  const category =
    opts.blueprint.facility === 'sph'
      ? 'plane'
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
    angle: opts.horizontalRunway ? theta + Math.PI / 2 : theta,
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
    rcsEnabled: false,
    lightsEnabled: false,
    gearDeployed: Boolean(opts.horizontalRunway),
    brakesEnabled: Boolean(opts.horizontalRunway),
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

  const { bottomExtentM, maxWidthM } = recenterVesselToCoM(vessel, opts.partCatalog, false);
  const clearance = opts.horizontalRunway ? maxWidthM / 2 + 0.05 : bottomExtentM + 0.05;
  const rSpawn = surfaceR + clearance;

  vessel.x = rSpawn * Math.cos(theta);
  vessel.y = rSpawn * Math.sin(theta);
  vessel.landedAltitudeM = rSpawn - opts.body.radiusM;

  if (opts.body.rotationPeriodSec > 0) {
    const omega = (2 * Math.PI) / opts.body.rotationPeriodSec;
    vessel.vx = -omega * vessel.y;
    vessel.vy = omega * vessel.x;
    vessel.orbitalSpeedMS = Math.hypot(vessel.vx, vessel.vy);
  }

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
    sub.vx += (rightX * impX + fwdX * impY) * dvScale;
    sub.vy += (rightY * impX + fwdY * impY) * dvScale;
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
      // 断开分离器与父零件的连接
      const impulseNs = def.capabilities.decoupleForceKN * 15; // N*s 冲量
      if (def.capabilities.isRadialDecoupler) {
        const dirX = p.localX >= 0 ? 1 : -1;
        p.parentInstanceId = null;
        decoupleImpulseMap.set(p.instanceId, { ix: dirX * impulseNs, iy: -impulseNs * 0.2 });
      } else {
        // 堆叠分离器：断开连接并向下推开下面级，向上轻推上面级
        p.parentInstanceId = null;
        decoupleImpulseMap.set(p.instanceId, { ix: 0, iy: -impulseNs });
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

/** 尝试将距离足够近、相对速度低且姿态对准的两艘带同档位对接口的飞船合并对接 */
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

  const getPortWorldPos = (v: VesselData, p: FlightPartState) => {
    const def = partCatalog[p.partId]!;
    const geo = def.resolve(p.variant);
    const fwdX = Math.cos(v.angle);
    const fwdY = Math.sin(v.angle);
    const rightX = Math.sin(v.angle);
    const rightY = -Math.cos(v.angle);
    const topLocalY = p.localY + geo.height / 2;
    return {
      wx: v.x + rightX * p.localX + fwdX * topLocalY,
      wy: v.y + rightY * p.localX + fwdY * topLocalY,
      nx: Math.cos(v.angle + p.localRotation),
      ny: Math.sin(v.angle + p.localRotation),
      tier: def.capabilities.dockingTier ?? p.variant.tier,
    };
  };

  const portsA = vA.parts.filter((p) => partCatalog[p.partId]?.capabilities.isDockingPort);
  if (portsA.length === 0) return false;

  for (let bIdx = 0; bIdx < allVessels.length; bIdx++) {
    if (bIdx === vAIdx) continue;
    const vB = allVessels[bIdx];
    if (vB.soiBodyId !== vA.soiBodyId) continue;
    if (Math.hypot(vA.x - vB.x, vA.y - vB.y) > 40) continue;
    if (Math.hypot(vA.vx - vB.vx, vA.vy - vB.vy) > 3.0) continue;

    const portsB = vB.parts.filter((p) => partCatalog[p.partId]?.capabilities.isDockingPort);
    for (const pa of portsA) {
      const wa = getPortWorldPos(vA, pa);
      for (const pb of portsB) {
        const wb = getPortWorldPos(vB, pb);
        if (wa.tier !== wb.tier) continue;
        const dist = Math.hypot(wa.wx - wb.wx, wa.wy - wb.wy);
        const dot = wa.nx * wb.nx + wa.ny * wb.ny;
        // 两个对接口距离 <= 1.2m 且法线相对 (dot < -0.88，偏差约 < 28 deg)
        if (dist <= 1.2 && dot < -0.88) {
          // 动量守恒合并速度
          const mA = vA.totalMassKg;
          const mB = vB.totalMassKg;
          const mSum = mA + mB;
          vA.vx = (vA.vx * mA + vB.vx * mB) / mSum;
          vA.vy = (vA.vy * mA + vB.vy * mB) / mSum;
          vA.angularVel = (vA.angularVel * mA + vB.angularVel * mB) / mSum;

          // 将 vB 所有零件转换到 vA 局部坐标系并挂接到 pa 下
          const dAngle = vB.angle - vA.angle;
          const fwdAX = Math.cos(vA.angle);
          const fwdAY = Math.sin(vA.angle);
          const rightAX = Math.sin(vA.angle);
          const rightAY = -Math.cos(vA.angle);

          const fwdBX = Math.cos(vB.angle);
          const fwdBY = Math.sin(vB.angle);
          const rightBX = Math.sin(vB.angle);
          const rightBY = -Math.cos(vB.angle);

          for (const partB of vB.parts) {
            const pwx = vB.x + rightBX * partB.localX + fwdBX * partB.localY;
            const pwy = vB.y + rightBY * partB.localX + fwdBY * partB.localY;
            const dx = pwx - vA.x;
            const dy = pwy - vA.y;
            const newLX = dx * rightAX + dy * rightAY;
            const newLY = dx * fwdAX + dy * fwdAY;

            vA.parts.push({
              ...partB,
              instanceId: `${partB.instanceId}_d`,
              localX: newLX,
              localY: newLY,
              localRotation: wrapAnglePi(partB.localRotation + dAngle),
              parentInstanceId: partB.instanceId === pb.instanceId ? pa.instanceId : partB.parentInstanceId ? `${partB.parentInstanceId}_d` : pa.instanceId,
            });
          }

          allVessels.splice(bIdx, 1);
          recenterVesselToCoM(vA, partCatalog, true);
          vA.orbit = stateToOrbit(vA.x, vA.y, vA.vx, vA.vy, body, utSec);
          if (vA.parts.length >= 8) vA.category = 'station';
          return true;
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
        // 锁定在星球表面随星球自转（支持地面车轮行驶！）
        let theta = v.landedAngleRad ?? Math.atan2(v.y, v.x);
        if (isActive && opts.wheelDriveInput && Math.abs(opts.wheelDriveInput) > 0.01 && !v.brakesEnabled) {
          const hasWheel = v.parts.some((p) => opts.partCatalog[p.partId]?.capabilities.landingGear?.isDrivenWheel);
          if (hasWheel) {
            const driveSpeed = opts.wheelDriveInput * 18; // m/s
            theta += (driveSpeed * dt) / body.radiusM;
            v.landedAngleRad = theta;
            v.surfaceSpeedMS = Math.abs(driveSpeed);
          }
        } else {
          v.surfaceSpeedMS = 0;
        }

        const elev = opts.sampleElevationFn(body, theta);
        const surfAlt = body.seaLevelM !== null ? Math.max(body.seaLevelM, elev) : elev;
        const { bottomExtentM } = recenterVesselToCoM(v, opts.partCatalog, false);
        const r = body.radiusM + surfAlt + bottomExtentM + 0.03;
        v.x = r * Math.cos(theta);
        v.y = r * Math.sin(theta);
        if (body.rotationPeriodSec > 0) {
          const omega = (2 * Math.PI) / body.rotationPeriodSec;
          v.vx = -omega * v.y;
          v.vy = omega * v.x;
        } else {
          v.vx = 0;
          v.vy = 0;
        }
        v.altitudeSeaLevelM = r - body.radiusM - bottomExtentM;
        v.altitudeTerrainM = 0;
        v.verticalSpeedMS = 0;
        v.orbitalSpeedMS = Math.hypot(v.vx, v.vy);
        v.gForce = body.surfaceGravityMS2 / G0;
        v.heatingIntensity = 0;
        stepPartAnimationsAndPower(v, opts.partCatalog, body, dt, isActive ? opts.steerInput : 0);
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

    const canGoOnRails =
      !anyThrusting &&
      rCenter - body.radiusM > Math.max(atmoTop + 200, 2000) &&
      (opts.timeWarp >= 5 || !isActive);

    if (canGoOnRails) {
      if (!v.onRails || !v.orbit) {
        v.orbit = stateToOrbit(v.x, v.y, v.vx, v.vy, body, opts.utSec - dt);
        v.onRails = true;
      }
      const st = orbitToState(v.orbit, body.mu, opts.utSec);
      v.x = st.x;
      v.y = st.y;
      v.vx = st.vx;
      v.vy = st.vy;
      v.angularVel = 0;
      updateTelemetryAndSituation(v, body, opts.sampleElevationFn, opts.utSec);
      stepPartAnimationsAndPower(v, opts.partCatalog, body, Math.min(dt, 2.0), 0);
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
  for (const rk of Object.keys(eng.propellants) as ResourceType[]) {
    const total = vessel.parts.reduce((acc, p) => acc + (p.resources[rk] ?? 0), 0);
    if (total <= 0.001) return false;
  }
  return true;
}

function stepPartAnimationsAndPower(
  vessel: VesselData,
  partCatalog: Record<string, PartDefinition>,
  body: CelestialBody,
  dt: number,
  steerCmd: number
): void {
  // 统计总电池与消耗/发电
  let netEcDelta = 0;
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

    // 发电与耗电
    if (def.capabilities.solarPeakEcPerSec) {
      const isPatch = !def.capabilities.isDeployable;
      const eff = isPatch ? 1 : p.deployProgress;
      netEcDelta += def.capabilities.solarPeakEcPerSec * eff * dt;
    }
    if (def.capabilities.generatorEcPerSec) {
      netEcDelta += def.capabilities.generatorEcPerSec * dt;
    }
    if (def.capabilities.isProbe) {
      netEcDelta -= 0.04 * dt;
    }
    if (vessel.lightsEnabled && def.capabilities.spotlightRangeM) {
      netEcDelta -= 0.12 * dt;
    }
    if (def.capabilities.reactionWheelEcPerSec && Math.abs(steerCmd) > 0.05) {
      netEcDelta -= def.capabilities.reactionWheelEcPerSec * Math.abs(steerCmd) * dt;
    }

    // ISRU 钻机采矿与转换器制燃料
    if (p.deployed && def.capabilities.isru) {
      if (
        def.capabilities.isru.drillOrePerSec &&
        (vessel.situation === 'landed' || vessel.situation === 'prelaunch')
      ) {
        netEcDelta -= def.capabilities.isru.ecPerSec * dt;
        distributeResourceDelta(vessel, 'ore', def.capabilities.isru.drillOrePerSec * dt);
      }
      if (def.capabilities.isru.converterOrePerSec) {
        const oreWanted = def.capabilities.isru.converterOrePerSec * dt;
        const oreTaken = consumeResourceFromPool(vessel.parts, 'ore', oreWanted);
        if (oreTaken > 0) {
          netEcDelta -= def.capabilities.isru.ecPerSec * dt;
          distributeResourceDelta(vessel, 'liquidFuel', oreTaken * 0.9);
          distributeResourceDelta(vessel, 'oxidizer', oreTaken * 1.1);
        }
      }
    }
  }

  if (Math.abs(netEcDelta) > 1e-6) {
    distributeResourceDelta(vessel, 'electric', netEcDelta);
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
  void body;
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
  let rem = amountNeeded;
  for (const p of pool) {
    const cur = p.resources[rType] ?? 0;
    if (cur <= 0) continue;
    const take = Math.min(cur, rem);
    p.resources[rType] = cur - take;
    rem -= take;
    if (rem <= 1e-8) break;
  }
  return amountNeeded - rem;
}

function stepRigidBodySubstep(opts: {
  vessel: VesselData;
  allVessels: VesselData[];
  isActive: boolean;
  body: CelestialBody;
  partCatalog: Record<string, PartDefinition>;
  sampleElevationFn: (body: CelestialBody, angleRad: number) => number;
  dt: number;
  utSec: number;
  steerInput: number;
  rcsForward: number;
  rcsRight: number;
  out: FlightStepOutput;
}): void {
  const { vessel: v, body, partCatalog, dt } = opts;
  const { totalMassKg, momentOfInertia, bottomExtentM, maxWidthM } = recenterVesselToCoM(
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
  const altSea = r - body.radiusM - bottomExtentM;
  const altGround = r - (body.radiusM + seaOrGround) - bottomExtentM;

  const atmo = sampleAtmosphere(body, Math.max(0, altSea));

  // 大气随星球共转速度
  let atmoVx = 0;
  let atmoVy = 0;
  if (body.rotationPeriodSec > 0) {
    const omega = (2 * Math.PI) / body.rotationPeriodSec;
    atmoVx = -omega * v.y;
    atmoVy = omega * v.x;
  }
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

  // SAS 自动姿态控制计算 steerCmd
  let steerCmd = v.controllable ? opts.steerInput : 0;
  if (v.controllable && Math.abs(steerCmd) < 0.02 && v.sasMode !== 'off') {
    let targetAngle: number | null = null;
    const useSurfRef = altSea < (body.atmosphere?.heightM ?? 0) * 0.5 && airSpeed > 5;
    const refVx = useSurfRef ? relVx : v.vx;
    const refVy = useSurfRef ? relVy : v.vy;
    const refSpeed = Math.hypot(refVx, refVy);

    if (v.sasMode === 'prograde' && refSpeed > 1) {
      targetAngle = Math.atan2(refVy, refVx);
    } else if (v.sasMode === 'retrograde' && refSpeed > 1) {
      targetAngle = wrapAnglePi(Math.atan2(refVy, refVx) + Math.PI);
    } else if (v.sasMode === 'radialOut') {
      targetAngle = theta;
    } else if (v.sasMode === 'radialIn') {
      targetAngle = wrapAnglePi(theta + Math.PI);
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

    // 反作用轮控制力矩
    if (def.capabilities.reactionWheelTorqueKNm && v.controllable) {
      const hasEc = v.parts.some((bp) => (bp.resources.electric ?? 0) > 0.01);
      if (hasEc) {
        torque += steerCmd * def.capabilities.reactionWheelTorqueKNm * 1000;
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
      p.gimbalAngleRad = -steerCmd * maxGimbalRad;

      const thrustWorldAngle = v.angle + p.localRotation - p.gimbalAngleRad;
      const tx = Math.cos(thrustWorldAngle) * actualThrustN;
      const ty = Math.sin(thrustWorldAngle) * actualThrustN;
      forceNonGravX += tx;
      forceNonGravY += ty;

      // 力矩 tau = r_local x F_local
      const fLocalRight = Math.sin(p.localRotation - p.gimbalAngleRad) * actualThrustN;
      const fLocalUp = Math.cos(p.localRotation - p.gimbalAngleRad) * actualThrustN;
      const nozzleY = p.localY + eng.nozzleOffsetYM;
      torque += p.localX * fLocalUp - nozzleY * fLocalRight;
    }
  }

  // 2. RCS 姿态与平移推进
  if (v.rcsEnabled && v.controllable && (Math.abs(steerCmd) > 0.05 || Math.abs(opts.rcsForward) > 0.05 || Math.abs(opts.rcsRight) > 0.05)) {
    let rcsCount = 0;
    let rcsThrustKN = 0;
    let useBiprop = false;
    for (const p of v.parts) {
      const cap = partCatalog[p.partId]?.capabilities;
      if (cap?.rcsThrustKN) {
        rcsCount++;
        rcsThrustKN += cap.rcsThrustKN;
        if (cap.rcsUseBiprop) useBiprop = true;
      }
    }
    if (rcsCount > 0) {
      const resKey: ResourceType = useBiprop ? 'liquidFuel' : 'monoprop';
      const demand = 0.08 * rcsThrustKN * dt;
      const got = consumeResourceFromPool(v.parts, resKey, demand);
      if (got > 1e-4) {
        const frac = got / demand;
        const fN = rcsThrustKN * 1000 * frac;
        forceNonGravX += (fwdX * opts.rcsForward + rightX * opts.rcsRight) * fN;
        forceNonGravY += (fwdY * opts.rcsForward + rightY * opts.rcsRight) * fN;
        torque += steerCmd * fN * 1.5;
      }
    }
  }

  // 3. 空气阻力、机翼升力、降落伞与气动加热
  let maxHeatRatio = 0;
  if (atmo.densityKgM3 > 1e-7 && airSpeed > 0.1) {
    const airDirX = relVx / airSpeed;
    const airDirY = relVy / airSpeed;

    // 跨音速波阻放大因子 (0.85 ~ 1.35 Mach)
    const transonicMult =
      mach > 0.8 && mach < 1.5 ? 1 + 0.55 * Math.exp(-Math.pow((mach - 1.05) / 0.18, 2)) : 1.0;

    let totalDragArea = 0;
    let totalWingArea = 0;
    let controlAuth = 0;
    let hasShieldAtFront = false;

    // 判断飞船迎风朝向：dot > 0 为正头迎风，dot < 0 为尾部/底盾迎风（再入姿态）
    const forwardDotAir = fwdX * airDirX + fwdY * airDirY;

    for (const p of v.parts) {
      const def = partCatalog[p.partId];
      if (!def || p.broken) continue;
      const geo = def.resolve(p.variant);

      let cd = def.dragCoeff * geo.width;
      if (def.capabilities.isAirbrake && p.deployProgress > 0.1) {
        cd += 4.5 * p.deployProgress;
      }

      // 降落伞状态机与巨大伞阻力
      if (def.capabilities.parachute) {
        const ch = def.capabilities.parachute;
        if (p.chuteState === 'armed' && atmo.pressureAtm >= ch.semiDeployPressureAtm) {
          p.chuteState = 'semi';
        }
        if (p.chuteState === 'semi' && altGround <= ch.fullDeployAltitudeM) {
          p.chuteState = 'full';
        }
        if (p.chuteState === 'semi') {
          cd += ch.canopyDiameterM * 1.8;
        } else if (p.chuteState === 'full') {
          cd += ch.canopyDiameterM * ch.canopyDiameterM * 0.55;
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
        if (def.capabilities.isDeployable && p.deployProgress > 0.3) {
          cd += 12.0 * p.deployProgress;
        }
      }

      totalDragArea += cd;
      if (def.capabilities.wingAreaM2) {
        totalWingArea += def.capabilities.wingAreaM2;
      }
      if (def.capabilities.controlSurfaceDeflectionDeg) {
        controlAuth += (def.capabilities.wingAreaM2 ?? 1.2) * 1.5;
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

    // 机翼升力与气动舵面力矩
    if (totalWingArea > 0) {
      const velAngle = Math.atan2(relVy, relVx);
      const aoa = wrapAnglePi(v.angle - velAngle);
      const cl = Math.sin(2 * aoa) * 1.15;
      const liftN = dynPressPa * totalWingArea * cl;
      // 升力垂直于气流方向 (-airDirY, airDirX)
      forceNonGravX += -airDirY * liftN;
      forceNonGravY += airDirX * liftN;
    }
    if (controlAuth > 0) {
      torque += steerCmd * dynPressPa * controlAuth * 0.45;
    }
    // 气动自然风标与角速度阻尼
    torque -= v.angularVel * dynPressPa * maxWidthM * 0.8;

    // 气动再入加热与隔热罩烧蚀
    const heatFluxKW = 1.6e-7 * Math.sqrt(atmo.densityKgM3) * Math.pow(airSpeed, 3);
    if (heatFluxKW > 0.5) {
      maxHeatRatio = Math.min(1, heatFluxKW / 2200);
    }

    const activeRadiatorKW = v.parts.reduce((acc, p) => {
      const d = partCatalog[p.partId];
      if (!d?.capabilities.radiatorCoolingKW || p.broken) return acc;
      const mult = d.capabilities.isDeployable ? p.deployProgress : 1;
      return acc + d.capabilities.radiatorCoolingKW * mult;
    }, 0);

    for (let i = v.parts.length - 1; i >= 0; i--) {
      const p = v.parts[i];
      const def = partCatalog[p.partId];
      if (!def) continue;

      // 隔热罩在逆行再入（forwardDotAir < -0.2）时为全船提供遮蔽
      const shieldedByHeatShield =
        hasShieldAtFront && !def.capabilities.isHeatShield && forwardDotAir < -0.15;

      let partHeatKW = heatFluxKW * (shieldedByHeatShield ? 0.08 : 0.65);
      if (def.capabilities.isHeatShield && (p.resources.ablator ?? 0) > 0 && p.tempK > 750) {
        const ablateRate = Math.min(p.resources.ablator!, partHeatKW * 0.004 * dt);
        p.resources.ablator! -= ablateRate;
        const maxAb = p.maxResources.ablator ?? 100;
        p.charLevel = Math.max(p.charLevel, 1 - p.resources.ablator! / maxAb);
        partHeatKW *= 0.14; // 烧蚀带走绝大部分热量
      } else if (partHeatKW > 80) {
        p.charLevel = Math.min(0.6, p.charLevel + dt * 0.03);
      }

      const coolingKW = ((p.tempK - 290) * 0.8 + activeRadiatorKW * 0.05);
      p.tempK = Math.max(240, p.tempK + ((partHeatKW - coolingKW) * dt) / 14);

      if (p.tempK >= p.maxTempK) {
        // 过热损毁爆炸！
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
  } else {
    // 真空中缓慢辐射冷却至 285 K
    for (const p of v.parts) {
      p.tempK += (285 - p.tempK) * Math.min(1, dt * 0.05);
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

  stepPartAnimationsAndPower(v, partCatalog, body, dt, steerCmd);

  // 5. 气态巨行星深层高压压毁检查（03 文档 3.6 节：木星/土星/天王星/海王星无地表）
  if (body.kind === 'gasGiant' && r < body.radiusM * 0.985) {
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

  // 6. 地形与海面着陆 / 撞击检测
  const newR = Math.hypot(v.x, v.y);
  const newTheta = Math.atan2(v.y, v.x);
  const newElev = opts.sampleElevationFn(body, newTheta);
  const isOverOcean = body.seaLevelM !== null && newElev < body.seaLevelM;
  const surfaceLevel = isOverOcean ? body.seaLevelM! : newElev;
  const minClearanceR = body.radiusM + surfaceLevel + bottomExtentM;

  if (newR <= minClearanceR && v.missionTimeSec > 0.25) {
    // 计算相对地表的撞击速度
    let groundVx = 0;
    let groundVy = 0;
    if (body.rotationPeriodSec > 0) {
      const om = (2 * Math.PI) / body.rotationPeriodSec;
      groundVx = -om * v.y;
      groundVy = om * v.x;
    }
    const impactSpeed = Math.hypot(v.vx - groundVx, v.vy - groundVy);

    // 找出底部接触零件的最大耐撞击速度
    let maxTolerance = 8;
    let bottomPartIdx = 0;
    let lowestY = Infinity;
    v.parts.forEach((p, idx) => {
      const def = partCatalog[p.partId];
      if (!def) return;
      const tol =
        def.capabilities.landingGear && p.deployProgress > 0.7
          ? def.capabilities.landingGear.maxSafeImpactMS
          : def.crashToleranceMS;
      if (p.localY < lowestY) {
        lowestY = p.localY;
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
        v.x = (minClearanceR + 0.3) * Math.cos(newTheta);
        v.y = (minClearanceR + 0.3) * Math.sin(newTheta);
        v.vx = groundVx + (v.vx - groundVx) * 0.3;
        v.vy = groundVy + (v.vy - groundVy) * 0.3;
        const sub = splitDisconnectedSubvessels(v, partCatalog, new Map());
        for (const sv of sub) opts.allVessels.push(sv);
      }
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
      v.x = (minClearanceR + 0.03) * Math.cos(newTheta);
      v.y = (minClearanceR + 0.03) * Math.sin(newTheta);
      v.vx = groundVx;
      v.vy = groundVy;
      v.angularVel = 0;
      if (v.category !== 'plane') {
        v.angle = newTheta;
      }
      opts.out.touchdowns.push({
        vesselId: v.id,
        bodyId: body.id,
        angleRad: newTheta,
        speedMS: impactSpeed,
        splashed: isOverOcean,
      });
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

  let rotVx = 0;
  let rotVy = 0;
  if (body.rotationPeriodSec > 0) {
    const om = (2 * Math.PI) / body.rotationPeriodSec;
    rotVx = -om * v.y;
    rotVy = om * v.x;
  }
  v.surfaceSpeedMS = Math.hypot(v.vx - rotVx, v.vy - rotVy);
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
