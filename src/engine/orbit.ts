import { CelestialBody, ManeuverNode, OrbitElements } from '../types';

const TWO_PI = Math.PI * 2;

export function wrapAnglePi(rad: number): number {
  let a = rad % TWO_PI;
  if (a <= -Math.PI) a += TWO_PI;
  if (a > Math.PI) a -= TWO_PI;
  return a;
}

/** 从相对中心天体的笛卡尔位置 (x, y) 与速度 (vx, vy) 解算 2D 开普勒轨道根数 */
export function stateToOrbit(
  x: number,
  y: number,
  vx: number,
  vy: number,
  body: CelestialBody,
  utSec: number
): OrbitElements {
  const mu = body.mu;
  const r = Math.max(1.0, Math.hypot(x, y));
  const v2 = vx * vx + vy * vy;

  // 比角动量标量 h = x * vy - y * vx
  let h = x * vy - y * vx;
  const direction: 1 | -1 = h >= 0 ? 1 : -1;
  if (Math.abs(h) < 1.0) {
    h = direction * 1.0;
  }

  // 比机械能 E = v^2 / 2 - mu / r
  let energy = 0.5 * v2 - mu / r;
  if (Math.abs(energy) < 1e-6) {
    energy = -1e-6;
  }

  // 偏心率矢量 e_vec = (v x h) / mu - r_vec / r
  const ex = (vy * h) / mu - x / r;
  const ey = (-vx * h) / mu - y / r;
  let e = Math.hypot(ex, ey);

  // 避开精确抛物线 e = 1.0 奇点
  if (Math.abs(e - 1.0) < 1e-5) {
    e = energy < 0 ? 1.0 - 1e-5 : 1.0 + 1e-5;
  }

  const semiMajorAxisM = -mu / (2 * energy);
  const posAngle = Math.atan2(y, x);
  const argOfPeriapsisRad = e > 1e-7 ? Math.atan2(ey, ex) : posAngle;

  // 真近点角 nu（沿运动方向度量）
  const nu = wrapAnglePi(direction * (posAngle - argOfPeriapsisRad));

  let meanAnomalyAtEpochRad = 0;
  let periodSec = Infinity;
  let periapsisR = 0;
  let apoapsisAltM = Infinity;

  if (e < 1.0 && semiMajorAxisM > 0) {
    const a = semiMajorAxisM;
    const E = 2 * Math.atan2(Math.sqrt(1 - e) * Math.sin(nu / 2), Math.sqrt(1 + e) * Math.cos(nu / 2));
    meanAnomalyAtEpochRad = E - e * Math.sin(E);
    const n = Math.sqrt(mu / (a * a * a));
    periodSec = TWO_PI / n;
    periapsisR = a * (1 - e);
    apoapsisAltM = a * (1 + e) - body.radiusM;
  } else {
    const absA = Math.abs(semiMajorAxisM);
    const factor = Math.sqrt((e - 1) / (e + 1)) * Math.tan(nu / 2);
    const clamped = Math.max(-0.9999999, Math.min(0.9999999, factor));
    const H = 2 * Math.atanh(clamped);
    meanAnomalyAtEpochRad = e * Math.sinh(H) - H;
    periapsisR = absA * (e - 1);
    apoapsisAltM = Infinity;
  }

  return {
    bodyId: body.id,
    semiMajorAxisM: e < 1.0 ? Math.abs(semiMajorAxisM) : -Math.abs(semiMajorAxisM),
    eccentricity: e,
    argOfPeriapsisRad,
    meanAnomalyAtEpochRad,
    epochTimeSec: utSec,
    direction,
    periapsisAltM: periapsisR - body.radiusM,
    apoapsisAltM,
    periodSec,
  };
}

/** 求解椭圆开普勒方程 E - e*sin(E) = M（带区间保底牛顿混合法，e -> 0.999999 依然 100% 精确收敛） */
export function solveEllipticKepler(MInput: number, e: number): number {
  const M = wrapAnglePi(MInput);
  if (Math.abs(M) < 1e-14) return 0;

  let lo = M < 0 ? -Math.PI : 0;
  let hi = M < 0 ? 0 : Math.PI;
  let E: number;
  if (e < 0.8) {
    E = M + e * Math.sin(M);
  } else if (Math.abs(M) < 0.45) {
    E = Math.cbrt(6 * M);
  } else {
    E = M + 0.85 * e * Math.sign(M);
  }
  E = Math.max(lo, Math.min(hi, E));

  for (let i = 0; i < 18; i++) {
    const f = E - e * Math.sin(E) - M;
    if (Math.abs(f) < 1e-13) break;
    if (f < 0) lo = E;
    else hi = E;

    const fp = 1 - e * Math.cos(E);
    let nextE = fp > 1e-9 ? E - f / fp : 0.5 * (lo + hi);
    if (nextE <= lo || nextE >= hi) {
      nextE = 0.5 * (lo + hi);
    }
    if (Math.abs(nextE - E) < 1e-13) {
      E = nextE;
      break;
    }
    E = nextE;
  }
  return E;
}

/** 求解双曲开普勒方程 e*sinh(H) - H = M（卡丹三次闭式初值 + 对数渐近初值，彻底消除 e -> 1+ 近抛物发散） */
export function solveHyperbolicKepler(M: number, e: number): number {
  if (Math.abs(M) < 1e-14) return 0;
  let H: number;
  if (Math.abs(M) <= 2 * e) {
    // 小/中平近点角三次泰勒近似: (e/6)*H^3 + (e - 1)*H - M = 0
    const p = (2 * Math.max(0, e - 1)) / e;
    const q = (3 * M) / e;
    const disc = Math.sqrt(q * q + p * p * p);
    H = Math.cbrt(q + disc) + Math.cbrt(q - disc);
  } else {
    H = Math.sign(M) * Math.log((2 * Math.abs(M)) / e + 1.8);
  }

  for (let i = 0; i < 18; i++) {
    const sh = Math.sinh(H);
    const ch = Math.cosh(H);
    const f = e * sh - H - M;
    if (Math.abs(f) < 1e-12) break;
    const fp = Math.max(1e-9, e * ch - 1);
    const dH = Math.max(-3.0, Math.min(3.0, f / fp));
    H -= dH;
    if (Math.abs(dH) < 1e-12) break;
  }
  return H;
}

/** 从 2D 开普勒轨道根数解算任意时刻 utSec 相对中心天体的笛卡尔状态 (x, y, vx, vy) */
export function orbitToState(
  orbit: OrbitElements,
  mu: number,
  utSec: number
): { x: number; y: number; vx: number; vy: number } {
  const e = orbit.eccentricity;
  const dt = utSec - orbit.epochTimeSec;
  let r: number;
  let nu: number;
  let p: number;

  if (e < 1.0 && orbit.semiMajorAxisM > 0) {
    const a = orbit.semiMajorAxisM;
    const n = Math.sqrt(mu / (a * a * a));
    const M = orbit.meanAnomalyAtEpochRad + n * dt;
    const E = solveEllipticKepler(M, e);
    r = a * (1 - e * Math.cos(E));
    nu = 2 * Math.atan2(Math.sqrt(1 + e) * Math.sin(E / 2), Math.sqrt(1 - e) * Math.cos(E / 2));
    p = a * (1 - e * e);
  } else {
    const absA = Math.abs(orbit.semiMajorAxisM);
    const n = Math.sqrt(mu / (absA * absA * absA));
    const M = orbit.meanAnomalyAtEpochRad + n * dt;
    const H = solveHyperbolicKepler(M, e);
    r = absA * (e * Math.cosh(H) - 1);
    nu = 2 * Math.atan2(Math.sqrt(e + 1) * Math.sinh(H / 2), Math.sqrt(e - 1) * Math.cosh(H / 2));
    p = absA * (e * e - 1);
  }

  const theta = orbit.argOfPeriapsisRad + orbit.direction * nu;
  const cosT = Math.cos(theta);
  const sinT = Math.sin(theta);
  const x = r * cosT;
  const y = r * sinT;

  const vFactor = Math.sqrt(mu / Math.max(1e-3, p));
  const vr = vFactor * e * Math.sin(nu);
  const vt = orbit.direction * vFactor * (1 + e * Math.cos(nu));

  const vx = vr * cosT - vt * sinT;
  const vy = vr * sinT + vt * cosT;

  return { x, y, vx, vy };
}

/** 计算天体自身在 utSec 相对母天体的位置与速度 */
export function getCelestialRelativeState(
  body: CelestialBody,
  parentMu: number,
  utSec: number
): { x: number; y: number; vx: number; vy: number } {
  if (!body.orbit || !body.parentId || parentMu <= 0) {
    return { x: 0, y: 0, vx: 0, vy: 0 };
  }
  const orbElem: OrbitElements = {
    bodyId: body.parentId,
    semiMajorAxisM: body.orbit.semiMajorAxisM,
    eccentricity: body.orbit.eccentricity,
    argOfPeriapsisRad: body.orbit.argOfPeriapsisRad,
    meanAnomalyAtEpochRad: body.orbit.meanAnomalyAtEpochRad,
    epochTimeSec: 0,
    direction: 1,
    periapsisAltM: 0,
    apoapsisAltM: 0,
    periodSec: TWO_PI * Math.sqrt(Math.pow(body.orbit.semiMajorAxisM, 3) / parentMu),
  };
  return orbitToState(orbElem, parentMu, utSec);
}

/** 计算天体在太阳系全局坐标系（太阳为 0,0）中的精确位置与速度 */
export function getCelestialWorldState(
  body: CelestialBody,
  bodyMap: Record<string, CelestialBody>,
  utSec: number
): { x: number; y: number; vx: number; vy: number } {
  let x = 0;
  let y = 0;
  let vx = 0;
  let vy = 0;
  let cur: CelestialBody | undefined = body;
  let guard = 0;
  while (cur && cur.parentId && guard++ < 6) {
    const parent: CelestialBody | undefined = bodyMap[cur.parentId];
    const parentMu = parent ? parent.mu : 1.327e18;
    const rel = getCelestialRelativeState(cur, parentMu, utSec);
    x += rel.x;
    y += rel.y;
    vx += rel.vx;
    vy += rel.vy;
    cur = parent;
  }
  return { x, y, vx, vy };
}

/** 采样轨道折线点（用于地图界面渲染，椭圆采样完整闭合圈，双曲线采样 SOI 范围段） */
export function sampleOrbitPoints(
  orbit: OrbitElements,
  body: CelestialBody,
  segments = 128
): [number, number][] {
  const pts: [number, number][] = [];
  const e = orbit.eccentricity;

  if (e < 1.0 && orbit.semiMajorAxisM > 0) {
    const a = orbit.semiMajorAxisM;
    const b = a * Math.sqrt(Math.max(0, 1 - e * e));
    const cosW = Math.cos(orbit.argOfPeriapsisRad);
    const sinW = Math.sin(orbit.argOfPeriapsisRad);
    for (let i = 0; i <= segments; i++) {
      const E = (i / segments) * TWO_PI;
      const ox = a * (Math.cos(E) - e);
      const oy = orbit.direction * b * Math.sin(E);
      const wx = ox * cosW - oy * sinW;
      const wy = ox * sinW + oy * cosW;
      pts.push([wx, wy]);
    }
  } else {
    const absA = Math.abs(orbit.semiMajorAxisM);
    const p = absA * (e * e - 1);
    const maxR = Number.isFinite(body.soiRadiusM) ? body.soiRadiusM * 1.02 : absA * 15;
    // 由 r = p / (1 + e cos(nu)) = maxR 求最大真近点角
    const cosLimit = Math.max(-1 / e + 0.015, (p / maxR - 1) / e);
    const nuLimit = Math.acos(Math.max(-0.999, Math.min(0.999, cosLimit)));
    for (let i = 0; i <= segments; i++) {
      const nu = -nuLimit + (2 * nuLimit * i) / segments;
      const r = p / Math.max(1e-4, 1 + e * Math.cos(nu));
      if (r > maxR * 1.1) continue;
      const theta = orbit.argOfPeriapsisRad + orbit.direction * nu;
      pts.push([r * Math.cos(theta), r * Math.sin(theta)]);
    }
  }
  return pts;
}

/** 计算添加机动节点脉冲后的新预测轨道 */
export function computeManeuverOrbit(
  baseOrbit: OrbitElements,
  node: ManeuverNode,
  body: CelestialBody
): OrbitElements {
  const st = orbitToState(baseOrbit, body.mu, node.utSec);
  const v = Math.hypot(st.vx, st.vy);
  let px = 0;
  let py = 1;
  if (v > 1e-4) {
    px = st.vx / v;
    py = st.vy / v;
  }
  // 径向外单位向量（从天体中心指向当前飞船位置）
  const r = Math.max(1, Math.hypot(st.x, st.y));
  const rx = st.x / r;
  const ry = st.y / r;

  const nvx = st.vx + px * node.progradeMS + rx * node.radialOutMS;
  const nvy = st.vy + py * node.progradeMS + ry * node.radialOutMS;

  return stateToOrbit(st.x, st.y, nvx, nvy, body, node.utSec);
}

export interface PatchedConicPrediction {
  transitionType: 'enterChildSoi' | 'exitCurrentSoi';
  targetBodyId: string;
  transitionUtSec: number;
  nextOrbit: OrbitElements;
  closestApproachDistanceM?: number;
  closestApproachUtSec?: number;
}

/** 拼接圆锥曲线预测：扫描未来 1 个轨道周期（或逃逸段）是否捕获子天体 SOI 或离开当前 SOI */
export function predictNextSoiPatch(
  orbit: OrbitElements,
  currentBody: CelestialBody,
  bodyMap: Record<string, CelestialBody>,
  nowUtSec: number,
  focusedTargetBodyId?: string | null
): {
  patch: PatchedConicPrediction | null;
  closestApproach?: { bodyId: string; distanceM: number; utSec: number; vesselPos: [number, number]; targetPos: [number, number] };
} {
  const children = Object.values(bodyMap).filter((b) => b.parentId === currentBody.id);
  const horizonSec = Number.isFinite(orbit.periodSec)
    ? Math.min(orbit.periodSec, 86400 * 120)
    : Number.isFinite(currentBody.soiRadiusM)
      ? Math.min(
          86400 * 60,
          (currentBody.soiRadiusM / Math.max(50, Math.sqrt(currentBody.mu / Math.abs(orbit.semiMajorAxisM)))) * 2.5
        )
      : 86400 * 30;

  const steps = 160;
  const dt = horizonSec / steps;

  let closestApproach:
    | { bodyId: string; distanceM: number; utSec: number; vesselPos: [number, number]; targetPos: [number, number] }
    | undefined;
  let minTargetDist = Infinity;

  for (let i = 1; i <= steps; i++) {
    const t = nowUtSec + i * dt;
    const vst = orbitToState(orbit, currentBody.mu, t);
    const vr = Math.hypot(vst.x, vst.y);

    // 1. 检查是否进入某个子天体的引力范围 SOI
    for (const child of children) {
      const cst = getCelestialRelativeState(child, currentBody.mu, t);
      const dist = Math.hypot(vst.x - cst.x, vst.y - cst.y);

      if (focusedTargetBodyId === child.id && dist < minTargetDist) {
        minTargetDist = dist;
        closestApproach = {
          bodyId: child.id,
          distanceM: dist,
          utSec: t,
          vesselPos: [vst.x, vst.y],
          targetPos: [cst.x, cst.y],
        };
      }

      if (dist <= child.soiRadiusM) {
        // 二分法精确求进入 SOI 边界时刻
        let lo = t - dt;
        let hi = t;
        for (let b = 0; b < 12; b++) {
          const mid = 0.5 * (lo + hi);
          const vm = orbitToState(orbit, currentBody.mu, mid);
          const cm = getCelestialRelativeState(child, currentBody.mu, mid);
          if (Math.hypot(vm.x - cm.x, vm.y - cm.y) <= child.soiRadiusM) {
            hi = mid;
          } else {
            lo = mid;
          }
        }
        const crossT = hi;
        const vc = orbitToState(orbit, currentBody.mu, crossT);
        const cc = getCelestialRelativeState(child, currentBody.mu, crossT);
        const nextOrbit = stateToOrbit(
          vc.x - cc.x,
          vc.y - cc.y,
          vc.vx - cc.vx,
          vc.vy - cc.vy,
          child,
          crossT
        );
        return {
          patch: {
            transitionType: 'enterChildSoi',
            targetBodyId: child.id,
            transitionUtSec: crossT,
            nextOrbit,
          },
          closestApproach,
        };
      }
    }

    // 2. 检查是否离开当前子天体/行星的引力范围 SOI 回到母天体
    if (currentBody.parentId && Number.isFinite(currentBody.soiRadiusM) && vr >= currentBody.soiRadiusM) {
      const parent = bodyMap[currentBody.parentId];
      if (parent) {
        let lo = t - dt;
        let hi = t;
        for (let b = 0; b < 12; b++) {
          const mid = 0.5 * (lo + hi);
          const vm = orbitToState(orbit, currentBody.mu, mid);
          if (Math.hypot(vm.x, vm.y) >= currentBody.soiRadiusM) {
            hi = mid;
          } else {
            lo = mid;
          }
        }
        const crossT = hi;
        const vc = orbitToState(orbit, currentBody.mu, crossT);
        const bodyRel = getCelestialRelativeState(currentBody, parent.mu, crossT);
        const nextOrbit = stateToOrbit(
          bodyRel.x + vc.x,
          bodyRel.y + vc.y,
          bodyRel.vx + vc.vx,
          bodyRel.vy + vc.vy,
          parent,
          crossT
        );
        return {
          patch: {
            transitionType: 'exitCurrentSoi',
            targetBodyId: parent.id,
            transitionUtSec: crossT,
            nextOrbit,
          },
          closestApproach,
        };
      }
    }
  }

  return { patch: null, closestApproach };
}

export type OrbitRegimeTag =
  | 'impact'
  | 'subOrbital'
  | 'aerobrake'
  | 'escape'
  | 'synchronous'
  | 'lowOrbit'
  | 'mediumOrbit'
  | 'highOrbit'
  | 'highlyElliptical'
  | 'heliocentric';

/** 分类当前轨道状态，用于触发 T2 轨道标题卡（01 文档 6.6 节） */
export function classifyOrbitRegime(orbit: OrbitElements, body: CelestialBody): {
  tag: OrbitRegimeTag;
  statusKind: 'normal' | 'escape' | 'aerobrake' | 'impact';
  titleZh: string;
  titleEn: string;
} {
  const atmoH = body.atmosphere?.heightM ?? 0;
  const pe = orbit.periapsisAltM;
  const ap = orbit.apoapsisAltM;
  const retroSuffixZh = orbit.direction === -1 ? '（逆行）' : '';
  const retroSuffixEn = orbit.direction === -1 ? ' (Retrograde)' : '';

  if (orbit.eccentricity >= 1.0 || (Number.isFinite(body.soiRadiusM) && ap + body.radiusM >= body.soiRadiusM)) {
    return {
      tag: 'escape',
      statusKind: 'escape',
      titleZh: `逃逸轨道 · 离开${body.nameZh}引力`,
      titleEn: `Escape Trajectory · Leaving ${body.nameEn}`,
    };
  }

  if (pe <= 0) {
    // 亚轨道 vs 撞击轨迹：远拱点高于大气顶（或无大气天体远拱点 > 15km）提示撞击/亚轨道
    if (atmoH > 0 && ap > atmoH) {
      return {
        tag: 'subOrbital',
        statusKind: 'normal',
        titleZh: `亚轨道飞行 · ${body.nameZh}`,
        titleEn: `Sub-orbital Flight · ${body.nameEn}`,
      };
    }
    return {
      tag: 'impact',
      statusKind: 'impact',
      titleZh: `撞击轨迹 · 近拱点低于${body.nameZh}地表`,
      titleEn: `Impact Trajectory · ${body.nameEn} Surface`,
    };
  }

  if (atmoH > 0 && pe < atmoH) {
    return {
      tag: 'aerobrake',
      statusKind: 'aerobrake',
      titleZh: `气动刹车轨迹 · ${body.nameZh}大气层`,
      titleEn: `Aerobraking Trajectory · ${body.nameEn}`,
    };
  }

  if (body.kind === 'star') {
    return {
      tag: 'heliocentric',
      statusKind: 'normal',
      titleZh: `进入轨道 · 日心轨道${retroSuffixZh}`,
      titleEn: `Orbit Achieved · Heliocentric Orbit${retroSuffixEn}`,
    };
  }

  // 判断同步轨道（周期误差 < 3% 且偏心率 < 0.08 且顺行）
  if (
    body.rotationPeriodSec > 0 &&
    orbit.direction === 1 &&
    orbit.eccentricity < 0.08 &&
    Math.abs(orbit.periodSec - body.rotationPeriodSec) / body.rotationPeriodSec < 0.03
  ) {
    return {
      tag: 'synchronous',
      statusKind: 'normal',
      titleZh: `进入轨道 · ${body.nameZh}同步轨道`,
      titleEn: `Synchronous Orbit · ${body.nameEn}`,
    };
  }

  if (orbit.eccentricity >= 0.45) {
    return {
      tag: 'highlyElliptical',
      statusKind: 'normal',
      titleZh: `进入轨道 · 高椭圆${body.nameZh}轨道${retroSuffixZh}`,
      titleEn: `Highly Elliptical ${body.nameEn} Orbit${retroSuffixEn}`,
    };
  }

  const nearCircZh = orbit.eccentricity < 0.015 ? '（近圆）' : '';
  if (ap <= body.highSpaceAltitudeM) {
    return {
      tag: 'lowOrbit',
      statusKind: 'normal',
      titleZh: `进入轨道 · 低${body.nameZh}轨道${nearCircZh}${retroSuffixZh}`,
      titleEn: `Low ${body.nameEn} Orbit${retroSuffixEn}`,
    };
  }
  if (ap <= body.highSpaceAltitudeM * 4) {
    return {
      tag: 'mediumOrbit',
      statusKind: 'normal',
      titleZh: `进入轨道 · 中${body.nameZh}轨道${retroSuffixZh}`,
      titleEn: `Medium ${body.nameEn} Orbit${retroSuffixEn}`,
    };
  }
  return {
    tag: 'highOrbit',
    statusKind: 'normal',
    titleZh: `进入轨道 · 高${body.nameZh}轨道${retroSuffixZh}`,
    titleEn: `High ${body.nameEn} Orbit${retroSuffixEn}`,
  };
}
