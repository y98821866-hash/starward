// ============================================================================
// 星途 (STARWARD) — 确定性、无状态、严格 2π 周期连续的程序化地形与点缀采样器
// 严格遵循 docs/art-spec/03_天体与地形.md 与 08_地形参数与地标剪影.md 全部规范
// ============================================================================

import {
  BiomeRegion,
  CelestialBody,
  Landmark,
  LandmarkSilhouettePoint,
  ReliefType,
} from '../../types/celestial';

const TWO_PI = Math.PI * 2;
const RAD_TO_DEG = 180 / Math.PI;
const DEG_TO_RAD = Math.PI / 180;

// ============================================================================
// 导出辅助类型定义
// ============================================================================

export interface SurfaceColorSample {
  /** 地表覆盖层主色 (0.3-3m)：已含区域边界平滑混合、沙滩带、坡度裸岩与纬度雪线 */
  surfaceColor: string;
  /** 地表受光面色 */
  surfaceLitColor: string;
  /** 地表背光面色 */
  surfaceShadeColor: string;
  /** 浅层风化层色 (3-200m)：比地表暗 15% */
  subsurfaceShallowColor: string;
  /** 深部基岩色 (200m 以下) */
  bedrockColor: string;
  /** 更深部统一暗色 */
  deepInteriorColor: string;
  /** 岩层水平/随地形弯曲的彩色地层条纹列表 */
  strataColors: string[];
  /** 当前海拔命中的地层条纹色（支持科罗拉多大峡谷 7 层 customStrata） */
  activeStratumColor: string;
  /** 当前点是否处于纬度雪线以上覆雪状态 */
  isSnowCovered: boolean;
  /** 当前点是否为 >60° 悬崖（用于叠加竖向裂纹） */
  isSteepCliff: boolean;
}

export type SurfacePropKind =
  | 'broadleafTree'
  | 'palmTree'
  | 'acaciaTree'
  | 'spruceTree'
  | 'cactus'
  | 'shrub'
  | 'pineDwarf'
  | 'rock'
  | 'volcanicBoulder'
  | 'iceBlock'
  | 'icePebble';

export interface SurfacePropInstance {
  id: string;
  kind: SurfacePropKind;
  /** 世界圆周角 (rad, 归一化至 [0, 2π)) */
  angleRad: number;
  /** 所在点已乘 k 后的精确地表高度 (m) */
  elevationM: number;
  /** 真实比例高度 (m)，树木 8-40m，石块 0.5-8m */
  heightM: number;
  /** 真实比例宽度 (m) */
  widthM: number;
  /** 受光侧颜色 */
  litColor: string;
  /** 背光侧颜色 */
  shadeColor: string;
  /** 无大气天体石块投下长影 */
  castsLongShadow: boolean;
}

// ============================================================================
// 基础数学、确定性哈希与色彩插值工具（纯函数、无状态）
// ============================================================================

/** 将任意角度归一化至 [0, 360) */
export function normalizeDeg(deg: number): number {
  if (!Number.isFinite(deg)) return 0;
  let r = ((deg % 360) + 360) % 360;
  if (r >= 360 || r < 0) r = 0;
  return r;
}

/** 将任意弧度归一化至 [0, 2π) */
function normalizeRad(rad: number): number {
  if (!Number.isFinite(rad)) return 0;
  let r = ((rad % TWO_PI) + TWO_PI) % TWO_PI;
  if (r >= TWO_PI || r < 0) r = 0;
  return r;
}

function clamp(v: number, min: number, max: number): number {
  return v < min ? min : v > max ? max : v;
}

function lerp(a: number, b: number, t: number): number {
  return a + (b - a) * t;
}

function smoothstep(t: number): number {
  const x = clamp(t, 0, 1);
  return x * x * (3 - 2 * x);
}

function quintic(t: number): number {
  const x = clamp(t, 0, 1);
  return x * x * x * (x * (x * 6 - 15) + 10);
}

/** 字符串确定性 32 位哈希 (FNV-1a) */
function hashString(str: string): number {
  let h = 0x811c9dc5;
  for (let i = 0; i < str.length; i++) {
    h ^= str.charCodeAt(i);
    h = Math.imul(h, 0x01000193);
  }
  return h >>> 0;
}

/** 整数对确定性哈希 -> [0, 1) */
function hash2iToUnit(ix: number, iy: number, seed: number): number {
  let h = Math.imul(ix | 0, 374761393) ^ Math.imul(iy | 0, 668265263) ^ Math.imul(seed | 0, 1442695041);
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  h = (h ^ (h >>> 16)) >>> 0;
  return h / 4294967296;
}

/** 单整数确定性哈希 -> [0, 1) */
function hash1iToUnit(i: number, seed: number): number {
  let h = Math.imul(i | 0, 2246822519) ^ Math.imul(seed | 0, 3266489917);
  h = Math.imul(h ^ (h >>> 15), 668265263);
  h = (h ^ (h >>> 13)) >>> 0;
  return h / 4294967296;
}

/**
 * 2D 梯度噪声在圆周 (rho * cos(θ), rho * sin(θ)) 上的限制采样：
 * 在 θ = 0 与 θ = 2π 处函数值及各阶导数 100% 严格周期连续闭合！
 * 返回值范围约 [-1, 1]。
 */
function samplePeriodicCircleNoise(angleRad: number, radiusM: number, wavelengthM: number, seed: number): number {
  const safeWavelength = Math.max(2, wavelengthM);
  // 限制最大采样圆半径以防超大天体上极高频超出 32 位整数晶格精度
  const rho = Math.min(250_000, Math.max(0.5, radiusM / safeWavelength));
  const ox = ((seed & 0xffff) * 0.0137) % 97.0;
  const oy = (((seed >>> 16) & 0xffff) * 0.0173) % 89.0;
  const x = rho * Math.cos(angleRad) + ox;
  const y = rho * Math.sin(angleRad) + oy;

  const ix = Math.floor(x);
  const iy = Math.floor(y);
  const fx = x - ix;
  const fy = y - iy;

  const gradDot = (gxIdx: number, gyIdx: number, dx: number, dy: number): number => {
    const angle = hash2iToUnit(gxIdx, gyIdx, seed) * TWO_PI;
    return Math.cos(angle) * dx + Math.sin(angle) * dy;
  };

  const n00 = gradDot(ix, iy, fx, fy);
  const n10 = gradDot(ix + 1, iy, fx - 1, fy);
  const n01 = gradDot(ix, iy + 1, fx, fy - 1);
  const n11 = gradDot(ix + 1, iy + 1, fx - 1, fy - 1);

  const ux = quintic(fx);
  const uy = quintic(fy);
  const nx0 = lerp(n00, n10, ux);
  const nx1 = lerp(n01, n11, ux);
  // 2D 梯度噪声峰值约 ±0.707，乘 1.414 归一化到 [-1, 1]
  return clamp(lerp(nx0, nx1, uy) * 1.4142, -1, 1);
}

/** 多层分形圆周周期噪声 fBm -> [-1, 1] */
function samplePeriodicFbm(
  angleRad: number,
  radiusM: number,
  baseWavelengthM: number,
  octaves: number,
  seed: number,
  persistence = 0.5,
  lacunarity = 2.05,
): number {
  let sum = 0;
  let amp = 1;
  let norm = 0;
  let wl = baseWavelengthM;
  for (let i = 0; i < octaves; i++) {
    sum += amp * samplePeriodicCircleNoise(angleRad, radiusM, wl, seed + i * 7919);
    norm += amp;
    amp *= persistence;
    wl /= lacunarity;
  }
  return norm > 0 ? sum / norm : 0;
}

/** 脊状多分形圆周周期噪声 Ridged Multifractal -> [0, 1]（山脊尖锐） */
function samplePeriodicRidged(
  angleRad: number,
  radiusM: number,
  baseWavelengthM: number,
  octaves: number,
  seed: number,
): number {
  let sum = 0;
  let amp = 1;
  let norm = 0;
  let weight = 1;
  let wl = baseWavelengthM;
  for (let i = 0; i < octaves; i++) {
    const n = samplePeriodicCircleNoise(angleRad, radiusM, wl, seed + i * 6151);
    let signal = 1 - Math.abs(n);
    signal = signal * signal * weight;
    weight = clamp(signal * 1.8, 0.15, 1);
    sum += signal * amp;
    norm += amp;
    amp *= 0.5;
    wl /= 2.1;
  }
  return norm > 0 ? clamp(sum / norm, 0, 1) : 0;
}

// ============================================================================
// Hex 颜色解析与混合
// ============================================================================

interface Rgb {
  r: number;
  g: number;
  b: number;
}

function hexToRgb(hex: string): Rgb {
  const clean = hex.startsWith('#') ? hex.slice(1) : hex;
  if (clean.length === 3) {
    return {
      r: parseInt(clean[0] + clean[0], 16) || 0,
      g: parseInt(clean[1] + clean[1], 16) || 0,
      b: parseInt(clean[2] + clean[2], 16) || 0,
    };
  }
  const num = parseInt(clean.slice(0, 6), 16) || 0;
  return {
    r: (num >> 16) & 0xff,
    g: (num >> 8) & 0xff,
    b: num & 0xff,
  };
}

function rgbToHex(rgb: Rgb): string {
  const r = clamp(Math.round(rgb.r), 0, 255).toString(16).padStart(2, '0');
  const g = clamp(Math.round(rgb.g), 0, 255).toString(16).padStart(2, '0');
  const b = clamp(Math.round(rgb.b), 0, 255).toString(16).padStart(2, '0');
  return `#${r}${g}${b}`.toUpperCase();
}

function mixHex(hexA: string, hexB: string, t: number): string {
  const w = clamp(t, 0, 1);
  if (w <= 0) return hexA;
  if (w >= 1) return hexB;
  const a = hexToRgb(hexA);
  const b = hexToRgb(hexB);
  return rgbToHex({
    r: lerp(a.r, b.r, w),
    g: lerp(a.g, b.g, w),
    b: lerp(a.b, b.b, w),
  });
}

function darkenHex(hex: string, ratio: number): string {
  const c = hexToRgb(hex);
  const factor = clamp(1 - ratio, 0, 2);
  return rgbToHex({
    r: c.r * factor,
    g: c.g * factor,
    b: c.b * factor,
  });
}

// ============================================================================
// 地貌与地标查询及 ±0.3° 边界平滑混合权重
// ============================================================================

function findBiomeIndexAtDeg(biomes: BiomeRegion[], deg: number): number {
  if (biomes.length === 0) return -1;
  // 二分或线性查找（最多 67 个有序区间）
  let lo = 0;
  let hi = biomes.length - 1;
  while (lo <= hi) {
    const mid = (lo + hi) >> 1;
    const b = biomes[mid];
    if (deg < b.startDeg) {
      hi = mid - 1;
    } else if (deg >= b.endDeg) {
      lo = mid + 1;
    } else {
      return mid;
    }
  }
  // 兜底匹配（含跨 360° 特殊情况）
  for (let i = 0; i < biomes.length; i++) {
    const b = biomes[i];
    if (b.startDeg <= b.endDeg) {
      if (deg >= b.startDeg && deg < b.endDeg) return i;
    } else if (deg >= b.startDeg || deg < b.endDeg) {
      return i;
    }
  }
  return 0;
}

/** 查询指定弧度处的命名地貌区域 */
export function sampleBiomeAtAngle(body: CelestialBody, angleRad: number): BiomeRegion {
  const deg = normalizeDeg(angleRad * RAD_TO_DEG);
  const idx = findBiomeIndexAtDeg(body.biomes, deg);
  return body.biomes[Math.max(0, idx)];
}

/** 判断角度 deg 是否位于区间 [startDeg, endDeg] 内（支持跨 0° 区间），并返回归一化位置 t ∈ [0, 1] */
function evalArcInterval(deg: number, startDeg: number, endDeg: number): number | null {
  if (endDeg >= startDeg) {
    const span = endDeg - startDeg;
    if (span <= 0) return deg === startDeg ? 0.5 : null;
    if (span >= 360) return deg / 360;
    if (deg >= startDeg && deg <= endDeg) {
      return (deg - startDeg) / span;
    }
    return null;
  }
  // 跨越 360° -> 0° 的区间
  const span = 360 - startDeg + endDeg;
  if (deg >= startDeg) {
    return (deg - startDeg) / span;
  }
  if (deg <= endDeg) {
    return (360 - startDeg + deg) / span;
  }
  return null;
}

/** 查询指定弧度处的知名地标（若有嵌套则优先返回角度跨度更精确的地标） */
export function sampleLandmarkAtAngle(body: CelestialBody, angleRad: number): Landmark | null {
  if (!body.landmarks || body.landmarks.length === 0) return null;
  const deg = normalizeDeg(angleRad * RAD_TO_DEG);
  let best: Landmark | null = null;
  let bestSpan = Infinity;
  for (let i = 0; i < body.landmarks.length; i++) {
    const lm = body.landmarks[i];
    const t = evalArcInterval(deg, lm.startDeg, lm.endDeg);
    if (t !== null) {
      const span = lm.endDeg >= lm.startDeg ? lm.endDeg - lm.startDeg : 360 - lm.startDeg + lm.endDeg;
      if (span < bestSpan) {
        best = lm;
        bestSpan = span;
      }
    }
  }
  return best;
}

interface BiomeBlendInfo {
  primary: BiomeRegion;
  secondary: BiomeRegion | null;
  /** primary 的权重 [0.5, 1.0]，secondary 权重为 1 - primaryWeight */
  primaryWeight: number;
}

/**
 * 按 08 文档 2.2 节计算相邻地貌边界 ±0.3° 内的 smoothstep 平滑混合权重。
 * 在 360° -> 0° 闭合边界处自动循环混合最后一个区域与第一个区域，保证 C^1 光滑连续！
 */
function getBiomeBlendAtDeg(body: CelestialBody, deg: number): BiomeBlendInfo {
  const biomes = body.biomes;
  const n = biomes.length;
  const idx = Math.max(0, findBiomeIndexAtDeg(biomes, deg));
  const curr = biomes[idx];
  if (n <= 1) {
    return { primary: curr, secondary: null, primaryWeight: 1 };
  }

  const currSpan = Math.max(0.01, curr.endDeg - curr.startDeg);
  const halfBlendDeg = Math.min(0.3, currSpan * 0.45);

  const distToStart = deg - curr.startDeg;
  if (distToStart < halfBlendDeg) {
    const prev = biomes[(idx - 1 + n) % n];
    const prevSpan = Math.max(0.01, prev.endDeg - prev.startDeg);
    const effHalf = Math.min(halfBlendDeg, prevSpan * 0.45);
    if (distToStart < effHalf) {
      const u = 0.5 + 0.5 * (distToStart / effHalf);
      return {
        primary: curr,
        secondary: prev,
        primaryWeight: smoothstep(u),
      };
    }
  }

  const distToEnd = curr.endDeg - deg;
  if (distToEnd < halfBlendDeg) {
    const next = biomes[(idx + 1) % n];
    const nextSpan = Math.max(0.01, next.endDeg - next.startDeg);
    const effHalf = Math.min(halfBlendDeg, nextSpan * 0.45);
    if (distToEnd < effHalf) {
      const u = 0.5 + 0.5 * (distToEnd / effHalf);
      return {
        primary: curr,
        secondary: next,
        primaryWeight: smoothstep(u),
      };
    }
  }

  return { primary: curr, secondary: null, primaryWeight: 1 };
}

// ============================================================================
// Fritsch-Carlson 单调三次埃尔米特样条插值（绝对零过冲、严格命中所有极值关键点）
// ============================================================================

function interpolateMonotoneHermite(points: LandmarkSilhouettePoint[], tQuery: number): number {
  const n = points.length;
  if (n === 0) return 0;
  if (n === 1 || tQuery <= points[0].t) return points[0].elevationM;
  if (tQuery >= points[n - 1].t) return points[n - 1].elevationM;

  // 找到所在区间 k: points[k].t <= tQuery <= points[k+1].t
  let k = 0;
  for (let i = 0; i < n - 1; i++) {
    if (tQuery >= points[i].t && tQuery <= points[i + 1].t) {
      k = i;
      break;
    }
  }

  const secants: number[] = new Array(n - 1);
  for (let i = 0; i < n - 1; i++) {
    const dt = points[i + 1].t - points[i].t;
    secants[i] = dt > 1e-9 ? (points[i + 1].elevationM - points[i].elevationM) / dt : 0;
  }

  const tangents: number[] = new Array(n);
  tangents[0] = secants[0];
  tangents[n - 1] = secants[n - 2];
  for (let i = 1; i < n - 1; i++) {
    if (secants[i - 1] * secants[i] <= 0) {
      // 局部极值点或平坦拐点：切线斜率严格为 0，确保峰值如 8848m / -10994m / 21900m 零过冲！
      tangents[i] = 0;
    } else {
      tangents[i] = 0.5 * (secants[i - 1] + secants[i]);
    }
  }

  // Fritsch-Carlson 单调性斜率限幅
  for (let i = 0; i < n - 1; i++) {
    const d = secants[i];
    if (Math.abs(d) <= 1e-9) {
      tangents[i] = 0;
      tangents[i + 1] = 0;
    } else {
      const alpha = tangents[i] / d;
      const beta = tangents[i + 1] / d;
      const hypot = Math.hypot(alpha, beta);
      if (hypot > 3) {
        const tau = 3 / hypot;
        tangents[i] = tau * alpha * d;
        tangents[i + 1] = tau * beta * d;
      }
    }
  }

  const p0 = points[k];
  const p1 = points[k + 1];
  const h = p1.t - p0.t;
  if (h <= 1e-9) return p0.elevationM;

  const s = (tQuery - p0.t) / h;
  const s2 = s * s;
  const s3 = s2 * s;
  const h00 = 2 * s3 - 3 * s2 + 1;
  const h10 = s3 - 2 * s2 + s;
  const h01 = -2 * s3 + 3 * s2;
  const h11 = s3 - s2;

  return h00 * p0.elevationM + h10 * h * tangents[k] + h01 * p1.elevationM + h11 * h * tangents[k + 1];
}

/** 计算关键点之间的微纹理衰减包络：在每个关键点 t_k 处精确归零，平坦段全段归零，绝不改变极值峰值 */
function computeSilhouetteNoiseEnvelope(points: LandmarkSilhouettePoint[], tQuery: number): { env: number; spanAmpM: number } {
  const n = points.length;
  if (n < 2 || tQuery <= points[0].t || tQuery >= points[n - 1].t) {
    return { env: 0, spanAmpM: 0 };
  }
  for (let i = 0; i < n - 1; i++) {
    const p0 = points[i];
    const p1 = points[i + 1];
    if (tQuery >= p0.t && tQuery <= p1.t) {
      const dy = Math.abs(p1.elevationM - p0.elevationM);
      const dt = p1.t - p0.t;
      if (dy < 3 || dt <= 1e-9) {
        return { env: 0, spanAmpM: 0 };
      }
      const localS = (tQuery - p0.t) / dt;
      // sin^2(π * s) 在端点 s=0 和 s=1 处值与一阶导数均为 0
      const bell = Math.sin(Math.PI * localS);
      return {
        env: bell * bell,
        spanAmpM: Math.min(dy * 0.025, 45),
      };
    }
  }
  return { env: 0, spanAmpM: 0 };
}

// ============================================================================
// 19 种 ReliefType 的中观特征起伏（严格遵循 08 文档第 3 节全部参数）
// ============================================================================

/** 平滑量化阶梯函数（用于峡谷每 150-300m 一级台阶） */
function smoothTerrace(val: number, stepM: number, sharpness = 0.78): number {
  const scaled = val / stepM;
  const base = Math.floor(scaled);
  const frac = scaled - base;
  const edge = 0.5 * (1 - sharpness);
  let shaped: number;
  if (frac < edge) {
    shaped = 0.12 * (frac / Math.max(0.01, edge));
  } else if (frac > 1 - edge) {
    shaped = 0.88 + 0.12 * ((frac - (1 - edge)) / Math.max(0.01, edge));
  } else {
    const u = (frac - edge) / Math.max(0.01, 1 - 2 * edge);
    shaped = 0.12 + 0.76 * smoothstep(u);
  }
  return (base + shaped) * stepM;
}

/**
 * 采样单一 BiomeRegion 在未乘 k 前的真实海拔 (m)
 */
function sampleSingleBiomeRawElevationM(
  body: CelestialBody,
  biome: BiomeRegion,
  angleRad: number,
  deg: number,
  bodySeed: number,
): number {
  const R = body.radiusM;
  const circumferenceM = TWO_PI * R;
  const biomeSeed = bodySeed ^ hashString(biome.id);
  const minE = biome.minElevationM;
  const maxE = biome.maxElevationM;
  const spanE = Math.max(0, maxE - minE);
  const midE = 0.5 * (minE + maxE);

  // 区域内归一化位置 u ∈ [0, 1]，用于在山脉/火山区两端自然过渡
  const biomeArcT = clamp((deg - biome.startDeg) / Math.max(0.01, biome.endDeg - biome.startDeg), 0, 1);
  const archBell = Math.sin(Math.PI * biomeArcT); // 0 -> 1 -> 0

  // 地球 03 文档 2.3 节表格内两个非 ★ 重点子区域特征：
  // 1) 撒哈拉沙漠 19–21° 为提贝斯提高原（最高处库西山 3415 m），其余段为 200–700 m 星状沙海
  if (biome.id === 'earth_sahara_desert') {
    let baseSahara = 360 + 130 * samplePeriodicFbm(angleRad, R, 18_000, 3, biomeSeed);
    // 不对称沙丘（高 50–150 m，主波长 1.5 km）
    const duneCount = Math.max(12, Math.round(circumferenceM / 1500));
    const phase = ((normalizeRad(angleRad) / TWO_PI) * duneCount) % 1;
    const asymDune = phase < 0.74 ? phase / 0.74 : 1 - (phase - 0.74) / 0.26;
    const duneAmp = 45 + 35 * (0.5 + 0.5 * samplePeriodicCircleNoise(angleRad, R, 6000, biomeSeed + 17));
    baseSahara += (asymDune - 0.5) * 2 * duneAmp;

    // 19–21° 提贝斯提高原与库西山 (3415 m)
    if (deg > 18.5 && deg < 21.5) {
      const tibestiU = (deg - 18.5) / 3.0; // 0..1, 中心 20.0° 为 t=0.5
      const plateauEnv = Math.sin(Math.PI * tibestiU);
      const peakDist = Math.abs(tibestiU - 0.5) / 0.5;
      const emiKoussi = 1800 * Math.pow(plateauEnv, 0.8) + 1255 * Math.pow(Math.max(0, 1 - peakDist * 1.45), 1.6);
      baseSahara += emiKoussi;
    }
    return clamp(baseSahara, 180, 3415);
  }

  // 2) 太平洋西部 160–161° 为日本海沟（深 -8000 m），其余段约 -5800 m
  if (biome.id === 'earth_western_pacific') {
    let seabed = -5600 + 220 * samplePeriodicFbm(angleRad, R, 8000, 3, biomeSeed);
    if (deg >= 160.0 && deg <= 161.3) {
      const trenchU = (deg - 160.0) / 1.3;
      const vDepth = Math.pow(Math.sin(Math.PI * trenchU), 1.5);
      seabed -= 2400 * vDepth;
    }
    return clamp(seabed, -8050, -4500);
  }

  const relief: ReliefType = biome.relief;

  switch (relief) {
    case 'plains': {
      // 08 文档第 3 节：平原 振幅 20–60 m，主波长 4 km，3 层
      const amp = Math.min(spanE * 0.45, 45);
      const base = lerp(minE + spanE * 0.35, minE + spanE * 0.65, archBell);
      return base + amp * samplePeriodicFbm(angleRad, R, 4000, 3, biomeSeed);
    }

    case 'grassland': {
      // 草原：振幅 50–150 m，主波长 6 km，4 层
      const amp = Math.min(spanE * 0.4, 110);
      const trend = biome.id === 'earth_great_plains' ? biomeArcT : 0.35 + 0.3 * archBell;
      const base = lerp(minE + amp, maxE - amp, clamp(trend, 0.1, 0.9));
      return base + amp * samplePeriodicFbm(angleRad, R, 6000, 4, biomeSeed);
    }

    case 'rainforest': {
      // 雨林：振幅 30–120 m，主波长 3 km，4 层
      const amp = Math.min(spanE * 0.4, 75);
      const base = minE + spanE * (0.35 + 0.25 * archBell);
      return base + amp * samplePeriodicFbm(angleRad, R, 3000, 4, biomeSeed);
    }

    case 'dunes': {
      // 沙丘：振幅 50–150 m，主波长 1.5 km，2 层，不对称（迎风坡缓 10°，背风坡陡 32°）
      const duneCount = Math.max(8, Math.round(circumferenceM / 1500));
      const phase = ((normalizeRad(angleRad) / TWO_PI) * duneCount) % 1;
      // 迎风坡占 76%，背风滑落面占 24%，拐角柔和过渡
      const asym =
        phase < 0.76
          ? smoothstep(phase / 0.76)
          : 1 - smoothstep((phase - 0.76) / 0.24);
      const macro = samplePeriodicFbm(angleRad, R, 5000, 2, biomeSeed);
      const amp = clamp(spanE * 0.18, 45, 110);
      const base = minE + spanE * (0.35 + 0.25 * archBell) + macro * Math.min(120, spanE * 0.2);
      return clamp(base + (asym - 0.5) * 2 * amp, minE, maxE);
    }

    case 'rockDesert': {
      // 岩漠：振幅 30–100 m，主波长 2 km，5 层
      const amp = clamp(spanE * 0.2, 30, 95);
      const macro = samplePeriodicFbm(angleRad, R, 9000, 2, biomeSeed + 31) * Math.min(220, spanE * 0.22);
      const detail = samplePeriodicFbm(angleRad, R, 2000, 5, biomeSeed) * amp;
      return clamp(minE + spanE * 0.42 + macro + detail, minE, maxE);
    }

    case 'plateau': {
      // 高原：振幅 50–200 m，主波长 5 km，4 层，顶部削平
      const raw = samplePeriodicFbm(angleRad, R, 5000, 4, biomeSeed);
      // 顶部软限幅削平（黄土高原“塬”与青藏平顶高原特征）
      const flattened = Math.tanh(raw * 1.9) * 0.65;
      const amp = clamp(spanE * 0.28, 50, 185);
      const plateauBase = minE + spanE * (0.55 + 0.2 * archBell);
      return clamp(plateauBase + flattened * amp, minE, maxE);
    }

    case 'mountains': {
      // 山地：振幅 800–3000 m，主波长 12 km，6 层，脊状噪声，山脊鲜明但一般坡度 <= 35°
      const ridged = samplePeriodicRidged(angleRad, R, 12_000, 6, biomeSeed);
      const macroWave = 0.5 + 0.5 * samplePeriodicCircleNoise(angleRad, R, 28_000, biomeSeed + 101);
      const env = 0.25 + 0.75 * Math.pow(archBell, 0.65);
      const effectiveAmp = Math.min(spanE * 0.85, 2800);
      return clamp(minE + effectiveAmp * env * (0.65 * ridged + 0.35 * macroWave), minE, maxE);
    }

    case 'canyon': {
      // 峡谷：阶梯状，每 150–300 m 一级
      const valleyShape = Math.abs(2 * biomeArcT - 1); // V/U 形谷横截面 1 -> 0 -> 1
      const rawHeight = lerp(minE + spanE * 0.08, maxE - spanE * 0.08, Math.pow(valleyShape, 0.85));
      const noise = samplePeriodicFbm(angleRad, R, 3500, 3, biomeSeed) * Math.min(140, spanE * 0.12);
      const stepSize = clamp(spanE / 6, 150, 300);
      return clamp(smoothTerrace(rawHeight + noise, stepSize), minE, maxE);
    }

    case 'karstHills': {
      // 喀斯特孤峰（桂林）：峰高 100–400 m，峰间距 300–800 m，侧坡陡，峰顶圆润，峰间平坦河谷
      const cellSizeM = 620;
      const cellCount = Math.max(16, Math.round(circumferenceM / cellSizeM));
      const scaled = (normalizeRad(angleRad) / TWO_PI) * cellCount;
      const cellIdx = Math.floor(scaled) % cellCount;
      const localU = scaled - Math.floor(scaled); // [0, 1)

      const hasTower = hash1iToUnit(cellIdx, biomeSeed) > 0.22;
      let towerH = 0;
      if (hasTower) {
        const peakAmp = lerp(120, Math.min(340, spanE * 0.9), hash1iToUnit(cellIdx, biomeSeed + 19));
        const widthFrac = lerp(0.28, 0.44, hash1iToUnit(cellIdx, biomeSeed + 43));
        const center = lerp(0.35, 0.65, hash1iToUnit(cellIdx, biomeSeed + 71));
        const d = Math.abs(localU - center) / widthFrac;
        if (d < 1) {
          // 陡侧坡 + 圆角拱顶: (1 - d^2.4)^0.55
          towerH = peakAmp * Math.pow(1 - Math.pow(d, 2.4), 0.55);
        }
      }
      const valleyFloor = minE + 12 * samplePeriodicCircleNoise(angleRad, R, 2500, biomeSeed + 99);
      return clamp(valleyFloor + towerH, minE, maxE);
    }

    case 'pillarForest': {
      // 峰林石柱（张家界 45–47°，08 文档 5.9：约 25 根石柱，柱高 200–400 m，柱宽 50–200 m，侧壁 ~85°，柱顶平）
      const cellSizeM = 820; // 22.2 km 区域内恰好约 27 根石柱
      const cellCount = Math.max(24, Math.round(circumferenceM / cellSizeM));
      const scaled = (normalizeRad(angleRad) / TWO_PI) * cellCount;
      const cellIdx = Math.floor(scaled) % cellCount;
      const localU = scaled - Math.floor(scaled);

      const baseValley =
        minE +
        140 * archBell +
        45 * samplePeriodicFbm(angleRad, R, 4500, 2, biomeSeed);

      const pillarActive = hash1iToUnit(cellIdx, biomeSeed) > 0.12;
      if (!pillarActive) {
        return clamp(baseValley, minE, maxE);
      }

      const pillarHeight = lerp(210, 390, hash1iToUnit(cellIdx, biomeSeed + 29));
      // 柱宽 90–200 m 占 820 m 周期的比例
      const halfWidthFrac = lerp(0.07, 0.13, hash1iToUnit(cellIdx, biomeSeed + 53));
      const wallFrac = 0.022; // ~18 m 侧壁过渡 -> tan(320/18) ≈ 86° 陡立石柱侧壁！
      const center = lerp(0.28, 0.72, hash1iToUnit(cellIdx, biomeSeed + 83));
      const dist = Math.abs(localU - center);

      let profile = 0;
      if (dist <= halfWidthFrac) {
        // 平坦石柱顶 + 2m 微小植被起伏
        profile = 1.0;
      } else if (dist < halfWidthFrac + wallFrac) {
        profile = 1.0 - smoothstep((dist - halfWidthFrac) / wallFrac);
      }
      return clamp(baseValley + pillarHeight * profile, minE, maxE);
    }

    case 'iceSheet': {
      // 冰盖：振幅 5–20 m，主波长 20 km，2 层 + 表面 1–2 m 高、20 m 波长风雪波纹
      const dome = lerp(minE + spanE * 0.15, maxE - spanE * 0.12, Math.pow(archBell, 0.6));
      const macro = 14 * samplePeriodicFbm(angleRad, R, 20_000, 2, biomeSeed);
      const sastrugi = 1.2 * samplePeriodicCircleNoise(angleRad, R, 20, biomeSeed + 313);
      return clamp(dome + macro + sastrugi, minE, maxE);
    }

    case 'iceShelf': {
      // 冰架：振幅 2–5 m 极平坦浮动冰架
      const base = lerp(minE + 5, maxE - 4, biomeArcT);
      return clamp(base + 3.0 * samplePeriodicFbm(angleRad, R, 8000, 2, biomeSeed), minE, maxE);
    }

    case 'stratovolcano': {
      // 层状火山：凹面锥 H * (1 - r)^1.6
      const r = Math.abs(2 * biomeArcT - 1);
      const cone = minE + spanE * 0.68 * Math.pow(1 - r, 1.6);
      const radialGully = 35 * samplePeriodicFbm(angleRad, R, 2500, 3, biomeSeed);
      return clamp(cone + radialGully, minE, maxE);
    }

    case 'shieldVolcano': {
      // 盾状火山：凸面缓坡 5–7°
      const r = Math.abs(2 * biomeArcT - 1);
      const shield = minE + spanE * 0.62 * (1 - Math.pow(r, 1.8));
      const lavaFlow = Math.min(120, spanE * 0.05) * samplePeriodicFbm(angleRad, R, 5000, 3, biomeSeed);
      return clamp(shield + lavaFlow, minE, maxE);
    }

    case 'seabed': {
      // 海底：振幅 100–300 m，主波长 8 km，3 层
      const amp = Math.min(240, spanE * 0.35);
      const base = lerp(maxE - spanE * 0.25, minE + spanE * 0.25, Math.pow(archBell, 0.7));
      return clamp(base + amp * samplePeriodicFbm(angleRad, R, 8000, 3, biomeSeed), minE, maxE);
    }

    case 'maria': {
      // 月海、熔岩平原：振幅 5–20 m，主波长 3 km，2 层
      const amp = Math.min(18, Math.max(4, spanE * 0.12));
      return midE + amp * samplePeriodicFbm(angleRad, R, 3000, 2, biomeSeed);
    }

    case 'crateredHighlands': {
      // 撞击坑高地：振幅 300–1500 m，主波长 10 km，5 层
      const amp = clamp(spanE * 0.32, 180, 1200);
      const base = minE + spanE * (0.4 + 0.2 * archBell);
      return clamp(base + amp * samplePeriodicFbm(angleRad, R, 10_000, 5, biomeSeed), minE, maxE);
    }

    case 'europaIce': {
      // 欧罗巴冰壳：振幅 50–200 m，主波长 2 km，3 层 + 双脊线（两道 100 m 高平行脊，间距 300 m）
      const base = midE + Math.min(90, spanE * 0.28) * samplePeriodicFbm(angleRad, R, 2000, 3, biomeSeed);
      const cellSizeM = 2400;
      const cellCount = Math.max(16, Math.round(circumferenceM / cellSizeM));
      const scaled = (normalizeRad(angleRad) / TWO_PI) * cellCount;
      const cellIdx = Math.floor(scaled) % cellCount;
      const localM = (scaled - Math.floor(scaled) - 0.5) * cellSizeM; // [-1200m, +1200m]

      let doubleRidge = 0;
      if (hash1iToUnit(cellIdx, biomeSeed + 77) > 0.35) {
        // 两条峰中心相距 300 m（即 ±150 m），每道脊高 100 m，中间为轴向沟槽
        const leftRidge = Math.exp(-Math.pow((localM + 150) / 85, 2));
        const rightRidge = Math.exp(-Math.pow((localM - 150) / 85, 2));
        const centerTrough = -0.35 * Math.exp(-Math.pow(localM / 55, 2));
        doubleRidge = 100 * (leftRidge + rightRidge + centerTrough);
      }
      return clamp(base + doubleRidge, minE - 100, maxE + 120);
    }

    case 'chaosTerrain': {
      // 混沌地貌：振幅 200–800 m，主波长 1 km，4 层，削平的乱块，块间深沟
      const raw = samplePeriodicFbm(angleRad, R, 1100, 4, biomeSeed);
      const amp = clamp(spanE * 0.38, 160, 680);
      // 正值被削平为倾斜冰筏/岩块顶，负值深切为乱块间沟壑
      const block = raw > 0.08 ? Math.tanh(raw * 3.0) * 0.75 : raw * 1.15;
      return clamp(midE + block * amp, minE, maxE);
    }
  }
}

// ============================================================================
// 确定性周期撞击坑系统（严格遵循 08 文档第 4 节：简单坑 / 复杂坑 / 密度表 / 新鲜度）
// ============================================================================

interface CraterTierSpec {
  cellArcM: number;
  spawnProb: number;
  minDiamM: number;
  maxDiamM: number;
}

function getCraterTiers(body: CelestialBody, biome: BiomeRegion): CraterTierSpec[] {
  if (body.craterProfile === 'none') return [];

  // 根据天体档位与当前局部地貌动态匹配 08 文档 4.2 节密度表（每 100 km 弧长数量）
  let profile = body.craterProfile;
  if (body.id === 'moon' && biome.relief === 'maria') {
    profile = 'maria';
  } else if (body.id === 'mars') {
    profile = biome.relief === 'crateredHighlands' ? 'marsHigh' : 'marsLow';
  }

  // 每档 cellArcM 内最多生成 1 个坑，spawnProb = (每 100km 密度) * (cellArcM / 100_000)
  switch (profile) {
    case 'saturated': // 月球高地、水星、卡利斯托：小坑 40 / 中坑 6 / 大坑 1 (per 100 km)
      return [
        { cellArcM: 25_000, spawnProb: 0.25, minDiamM: 5000, maxDiamM: 12_000 },
        { cellArcM: 8_000, spawnProb: 0.48, minDiamM: 600, maxDiamM: 4500 },
        { cellArcM: 1_500, spawnProb: 0.60, minDiamM: 120, maxDiamM: 480 },
      ];
    case 'maria': // 月海：小坑 15 / 中坑 2 / 大坑 0.3
      return [
        { cellArcM: 40_000, spawnProb: 0.12, minDiamM: 5000, maxDiamM: 9000 },
        { cellArcM: 12_500, spawnProb: 0.25, minDiamM: 600, maxDiamM: 3800 },
        { cellArcM: 2_500, spawnProb: 0.375, minDiamM: 110, maxDiamM: 460 },
      ];
    case 'marsHigh': // 火星高地：小坑 20 / 中坑 3 / 大坑 0.5
      return [
        { cellArcM: 30_000, spawnProb: 0.15, minDiamM: 5000, maxDiamM: 10_000 },
        { cellArcM: 10_000, spawnProb: 0.30, minDiamM: 600, maxDiamM: 4200 },
        { cellArcM: 2_000, spawnProb: 0.40, minDiamM: 120, maxDiamM: 480 },
      ];
    case 'marsLow': // 火星平原：小坑 8 / 中坑 1 / 大坑 0.1
      return [
        { cellArcM: 20_000, spawnProb: 0.20, minDiamM: 550, maxDiamM: 3200 },
        { cellArcM: 4_000, spawnProb: 0.32, minDiamM: 100, maxDiamM: 450 },
      ];
    case 'icyMoon': // 冰卫星：小坑 2 / 中坑 0.2 / 大坑 0
      return [
        { cellArcM: 40_000, spawnProb: 0.08, minDiamM: 550, maxDiamM: 2500 },
        { cellArcM: 10_000, spawnProb: 0.20, minDiamM: 100, maxDiamM: 450 },
      ];
    default:
      return [];
  }
}

/** 计算单个撞击坑在距坑中心距离 distM 处的高度偏移 (m)，严格符合 08 文档 4.1 & 4.3 节 */
function evalSingleCraterOffsetM(distM: number, diamM: number, isFresh: boolean): number {
  const radiusC = 0.5 * diamM;
  // 溅射裙向外延伸 1 D（即从 r = 0.5 D 延伸到 r = 1.5 D = 3 * radiusC）
  const maxReach = radiusC + diamM;
  if (distM >= maxReach) return 0;

  const ageDepthFactor = isFresh ? 1.0 : 0.5; // 4.3 节：老坑深度减半，坑缘磨圆
  const u = distM / radiusC; // u = 1 为坑缘

  if (diamM < 2000) {
    // 4.1 简单坑 (< 2 km)：深度 0.2 D，坑缘高度 0.04 D，碗形 + 1 D 递减溅射裙
    const depth = 0.2 * diamM * ageDepthFactor;
    const rimH = 0.04 * diamM * (isFresh ? 1.0 : 0.65);
    if (u <= 1.0) {
      const bowl = u * u; // 抛物线碗底 0 -> 1
      return -depth * (1 - bowl) + rimH * Math.pow(bowl, isFresh ? 2.5 : 1.5);
    }
    const ejectaT = (distM - radiusC) / diamM; // 0 -> 1
    return rimH * Math.pow(1 - ejectaT, isFresh ? 2.6 : 1.8);
  }

  // 4.1 复杂坑 (>= 2 km)：深度 0.1 D，坑缘 0.03 D，平底，坑壁 3 级阶梯，中央峰高为坑深一半、宽 0.15 D
  const depth = 0.1 * diamM * ageDepthFactor;
  const rimH = 0.03 * diamM * (isFresh ? 1.0 : 0.65);
  if (u <= 1.0) {
    let h = -depth;
    // 平底范围 u ∈ [0, 0.58]，坑壁 3 级阶梯 u ∈ [0.58, 1.0]
    if (u > 0.58) {
      const wallT = (u - 0.58) / 0.42; // 0 -> 1
      const terraced = isFresh ? smoothTerrace(wallT * 3, 1.0, 0.68) / 3 : smoothstep(wallT);
      h = lerp(-depth, rimH, terraced);
    }
    // 中央峰：宽 0.15 D -> 半径 0.075 D = 0.15 * radiusC，高 0.5 * depth
    const peakNorm = u / 0.18;
    if (peakNorm < 1) {
      const peakShape = Math.pow(1 - peakNorm * peakNorm, 1.5);
      h += 0.5 * depth * peakShape;
    }
    return h;
  }

  const ejectaT = (distM - radiusC) / diamM;
  return rimH * Math.pow(1 - ejectaT, isFresh ? 2.4 : 1.7);
}

function sampleCratersOffsetM(
  body: CelestialBody,
  biome: BiomeRegion,
  angleRad: number,
  bodySeed: number,
): number {
  const tiers = getCraterTiers(body, biome);
  if (tiers.length === 0) return 0;

  const circumferenceM = TWO_PI * body.radiusM;
  const normAngle = normalizeRad(angleRad);
  let totalOffset = 0;

  for (let tIdx = 0; tIdx < tiers.length; tIdx++) {
    const tier = tiers[tIdx];
    if (tier.maxDiamM > circumferenceM * 0.25) continue;

    // 严格正整数圆周分箱数，确保 0 rad 与 2π rad 环形邻接无缝闭合！
    const numCells = Math.max(6, Math.round(circumferenceM / tier.cellArcM));
    const actualCellArcM = circumferenceM / numCells;
    const scaled = (normAngle / TWO_PI) * numCells;
    const baseCell = Math.floor(scaled);
    const tierSeed = bodySeed + (tIdx + 1) * 104729;

    // 检查当前格与左右相邻 2 格（覆盖 1.5 D 溅射裙跨格影响）
    for (let delta = -2; delta <= 2; delta++) {
      const cellIdx = ((baseCell + delta) % numCells + numCells) % numCells;
      const roll = hash1iToUnit(cellIdx, tierSeed);
      if (roll > tier.spawnProb) continue;

      // 幂律直径分布：越小的坑越多
      const uDiam = Math.pow(hash1iToUnit(cellIdx, tierSeed + 13), 2.2);
      const diamM = Math.min(
        actualCellArcM * 1.1,
        lerp(tier.minDiamM, tier.maxDiamM, uDiam),
      );
      // 4.3 节：新鲜与老旧按 1 : 4 随机（20% 新鲜坑）
      const isFresh = hash1iToUnit(cellIdx, tierSeed + 37) < 0.2;
      const centerInCell = lerp(0.18, 0.82, hash1iToUnit(cellIdx, tierSeed + 61));

      // 计算环形分箱空间内的精确弧长距离
      const craterPos = baseCell + delta + centerInCell;
      const distM = Math.abs(scaled - craterPos) * actualCellArcM;
      totalOffset += evalSingleCraterOffsetM(distM, diamM, isFresh);
    }
  }

  return totalOffset;
}

// ============================================================================
// 核心导出 1：采样地表海拔 sampleTerrainElevationM
// ============================================================================

/**
 * 采样天体在给定圆周角 angleRad (弧度) 处的精确地表海拔（单位 m）：
 * - 已乘天体高度系数 `body.heightScaleK`；
 * - 不规则小天体（火卫一、火卫二、灶神星）自动叠加低阶周期谐波 `irregularHarmonics`；
 * - 在 `0` 与 `2π` 处 100% 严格周期连续闭合；
 * - 地球赤道星港发射台 (0.5°) 与跑道 (0.2°~0.4°) 周边 ±3 km 以上核心区严格保持海拔 12.0 m、坡度 0°；
 * - 珠峰 (8848 m)、挑战者深渊 (-10994 m)、奥林帕斯山 (21900 m) 等全部定制地标精确命中关键点海拔。
 */
export function sampleTerrainElevationM(body: CelestialBody, angleRad: number): number {
  if (body.kind === 'star' || body.kind === 'gasGiant') {
    return 0;
  }

  const deg = normalizeDeg(angleRad * RAD_TO_DEG);

  // 地球赤道星港核心区平坦水平保护带：[359.82°, 360°) ∪ [0°, 1.10°]（宽逾 14.2 km，完整包裹跑道与发射台 ±3.5 km）
  let spaceportFlatWeight = 0;
  if (body.id === 'earth') {
    if (deg <= 1.10 || deg >= 359.82) {
      return 12.0;
    }
    if (deg > 1.10 && deg < 1.50) {
      spaceportFlatWeight = 1 - smoothstep((deg - 1.10) / 0.40);
    } else if (deg > 359.42 && deg < 359.82) {
      spaceportFlatWeight = smoothstep((deg - 359.42) / 0.40);
    }
  }

  const bodySeed = hashString(body.id);

  // 1. 采样相邻地貌 ±0.3° smoothstep 混合后的底层宏观 + 中观高度（未乘 k）
  const blend = getBiomeBlendAtDeg(body, deg);
  let rawElevationM = sampleSingleBiomeRawElevationM(body, blend.primary, angleRad, deg, bodySeed);
  if (blend.secondary && blend.primaryWeight < 1) {
    const secElev = sampleSingleBiomeRawElevationM(body, blend.secondary, angleRad, deg, bodySeed);
    rawElevationM = lerp(secElev, rawElevationM, blend.primaryWeight);
  }

  // 2. 确定性撞击坑偏移（在地标定制剪影区自动衰减，避免随机撞击坑破坏静海基地/天河基地/第谷坑剪影）
  const craterOffsetM = sampleCratersOffsetM(body, blend.primary, angleRad, bodySeed);

  // 3. 检查是否命中带定制 silhouettePoints 的知名地标
  const landmark = sampleLandmarkAtAngle(body, angleRad);
  if (landmark && landmark.silhouettePoints && landmark.silhouettePoints.length >= 2) {
    const lmT = evalArcInterval(deg, landmark.startDeg, landmark.endDeg);
    if (lmT !== null) {
      const pts = landmark.silhouettePoints;
      const silElev = interpolateMonotoneHermite(pts, lmT);
      const { env, spanAmpM } = computeSilhouetteNoiseEnvelope(pts, lmT);
      // 关键点之间叠加极少量当地微纹理（不超过关键点高差的 2.5%，且在所有关键点处归零！）
      const microNoise =
        spanAmpM > 0
          ? env * spanAmpM * samplePeriodicFbm(angleRad, body.radiusM, 1800, 2, bodySeed ^ hashString(landmark.id))
          : 0;
      const landmarkElev = silElev + microNoise;

      // 地标首尾 6% 宽度与底层地貌平滑衔接，中间 88% 权重为 1.0，保证极值点 100% 精确命中！
      const edgeWidth = 0.06;
      let lmWeight = 1.0;
      if (lmT < edgeWidth) {
        lmWeight = smoothstep(lmT / edgeWidth);
      } else if (lmT > 1 - edgeWidth) {
        lmWeight = smoothstep((1 - lmT) / edgeWidth);
      }
      rawElevationM = lerp(rawElevationM + craterOffsetM, landmarkElev, lmWeight);
    } else {
      rawElevationM += craterOffsetM;
    }
  } else {
    rawElevationM += craterOffsetM;
  }

  // 4. 乘以 08 文档第 1 节天体高度系数 k
  let scaledElevationM = rawElevationM * body.heightScaleK;

  // 5. 若处于地球星港外侧缓坡过渡带，平滑收敛至 12.0 m 水平面
  if (spaceportFlatWeight > 0) {
    scaledElevationM = lerp(scaledElevationM, 12.0, spaceportFlatWeight);
  }

  // 6. 不规则小天体（火卫一、火卫二、灶神星）叠加低阶整数周期谐波轮廓
  if (body.irregularHarmonics && body.irregularHarmonics.length > 0) {
    let harmonicOffsetM = 0;
    for (let i = 0; i < body.irregularHarmonics.length; i++) {
      const h = body.irregularHarmonics[i];
      // order 为正整数，cos(order * θ + phase) 在 0 与 2π 严格周期闭合
      harmonicOffsetM += h.ampRatio * body.radiusM * Math.cos(Math.round(h.order) * angleRad + h.phaseRad);
    }
    scaledElevationM += harmonicOffsetM;
  }

  return scaledElevationM;
}

// ============================================================================
// 核心导出 2：采样地表局部坡度角 sampleSurfaceSlopeDeg
// ============================================================================

/**
 * 计算给定角度处的局部地表坡度角（单位：度，范围 [0, 90)）。
 */
export function sampleSurfaceSlopeDeg(body: CelestialBody, angleRad: number): number {
  if (body.kind === 'star' || body.kind === 'gasGiant') {
    return 0;
  }
  const R = Math.max(100, body.radiusM);
  // 取地表弧长步长约 ±4 m 做中心差分
  const deltaArcM = clamp(R * 1e-5, 2.0, 6.0);
  const dTheta = deltaArcM / R;
  const hPlus = sampleTerrainElevationM(body, angleRad + dTheta);
  const hMinus = sampleTerrainElevationM(body, angleRad - dTheta);
  const dh = Math.abs(hPlus - hMinus);
  if (dh <= 1e-7) return 0;
  return Math.atan2(dh, 2 * deltaArcM) * RAD_TO_DEG;
}

// ============================================================================
// 核心导出 3：采样地表、浅层、深部岩层与雪线/坡度配色 sampleSurfaceColors
// ============================================================================

/**
 * 按 03 文档 1.2 & 1.3 节计算地球随纬度变化的雪线高度：
 * 赤道 (0°/180°) -> 5000 m；中纬 (45°) -> 3000 m；极地 (>=78°) -> 0 m。
 */
function getEarthSnowLineElevationM(angleRad: number): number {
  const latDeg = Math.abs(Math.asin(clamp(Math.sin(angleRad), -1, 1))) * RAD_TO_DEG;
  if (latDeg <= 45) {
    const t = smoothstep(latDeg / 45);
    return lerp(5000, 3000, t);
  }
  if (latDeg <= 78) {
    const t = smoothstep((latDeg - 45) / 33);
    return lerp(3000, 0, t);
  }
  return 0;
}

/**
 * 按 03 文档 1.2 & 1.3 节、08 文档 2.2 & 5.4 节输出地表色、浅层风化色、基岩与地层条纹色：
 * - 相邻地貌边界 ±0.3° smoothstep 混色；
 * - 地球海陆交界 0.1° 海滩带 (#E8D7A8)；
 * - 坡度 <35° 地貌色，35°~60° 裸岩色，>60° 悬崖色；
 * - 地球纬度雪线（赤道 5000m、中纬 3000m、极地 0m -> #F4F8FB / 背光 #C9D6E3）；
 * - 珠峰 8200–8400m 黄色岩带 (#C9B27A) 与科罗拉多大峡谷 7 层彩色岩层 customStrata。
 */
export function sampleSurfaceColors(
  body: CelestialBody,
  angleRad: number,
  elevationM: number,
  slopeDeg: number,
): SurfaceColorSample {
  const deg = normalizeDeg(angleRad * RAD_TO_DEG);
  const blend = getBiomeBlendAtDeg(body, deg);
  const p1 = blend.primary.surfacePalette;

  let baseColor = p1.base;
  let litColor = p1.lit;
  let shadeColor = p1.shade;
  let rockColor = p1.rock ?? darkenHex(p1.base, 0.22);
  let strataColors = p1.strata && p1.strata.length > 0 ? [...p1.strata] : [p1.lit, rockColor, p1.shade];

  // 1. 相邻地貌边界 ±0.3° 平滑混色
  if (blend.secondary && blend.primaryWeight < 1) {
    const p2 = blend.secondary.surfacePalette;
    const secWeight = 1 - blend.primaryWeight;
    baseColor = mixHex(baseColor, p2.base, secWeight);
    litColor = mixHex(litColor, p2.lit, secWeight);
    shadeColor = mixHex(shadeColor, p2.shade, secWeight);
    rockColor = mixHex(rockColor, p2.rock ?? darkenHex(p2.base, 0.22), secWeight);
  }

  // 2. 08 文档 2.2 节：地球海陆交界处 0.1° 宽沙滩带 (#E8D7A8)，陡峭海岸保留岩石崖
  if (
    body.id === 'earth' &&
    elevationM >= -3 &&
    elevationM <= 16 &&
    slopeDeg < 28 &&
    blend.primary.category !== 'spaceport' &&
    blend.primary.category !== 'ice' &&
    blend.primary.category !== 'polarCap'
  ) {
    const nearOcean =
      blend.primary.category === 'ocean' ||
      (blend.secondary !== null && blend.secondary.category === 'ocean');
    if (nearOcean) {
      const distBoundary = Math.min(deg - blend.primary.startDeg, blend.primary.endDeg - deg);
      if (distBoundary <= 0.12) {
        const beachWeight = (1 - smoothstep(distBoundary / 0.12)) * (1 - smoothstep(Math.max(0, elevationM - 6) / 10));
        baseColor = mixHex(baseColor, '#E8D7A8', beachWeight);
        litColor = mixHex(litColor, '#F5E7BF', beachWeight);
        shadeColor = mixHex(shadeColor, '#BFA97A', beachWeight);
      }
    }
  }

  // 3. 检查地标定制岩层（如科罗拉多大峡谷 7 层岩层、水手号峡谷岩层、珠峰 8200-8400m 黄色岩带）
  const landmark = sampleLandmarkAtAngle(body, angleRad);
  const realElevM = body.heightScaleK > 0 ? elevationM / body.heightScaleK : elevationM;
  let activeStratumColor = strataColors[Math.abs(Math.floor(realElevM / 180)) % strataColors.length];

  if (landmark?.customStrata && landmark.customStrata.length > 0) {
    strataColors = landmark.customStrata.map((s) => s.color);
    // 按海拔精确匹配对应岩层，超出上下限时夹取首尾岩层
    let matched = landmark.customStrata[landmark.customStrata.length - 1].color;
    if (realElevM >= landmark.customStrata[0].maxM) {
      matched = landmark.customStrata[0].color;
    } else {
      for (let i = 0; i < landmark.customStrata.length; i++) {
        const st = landmark.customStrata[i];
        if (realElevM >= st.minM && realElevM <= st.maxM) {
          matched = st.color;
          break;
        }
      }
    }
    activeStratumColor = matched;
    // 在大峡谷区域让裸岩与阶梯面直接体现当前海拔地层色彩
    rockColor = mixHex(rockColor, activeStratumColor, 0.85);
    baseColor = mixHex(baseColor, activeStratumColor, 0.65);
    litColor = mixHex(litColor, darkenHex(activeStratumColor, -0.12), 0.6);
    shadeColor = mixHex(shadeColor, darkenHex(activeStratumColor, 0.25), 0.6);
  }

  // 08 文档 5.1 节：珠穆朗玛峰 8200–8400 m 处露出标志性黄色岩带 #C9B27A
  const isEverestYellowBand =
    landmark?.id === 'lm_earth_mount_everest' && realElevM >= 8200 && realElevM <= 8400;
  if (isEverestYellowBand) {
    activeStratumColor = '#C9B27A';
    rockColor = '#C9B27A';
  }

  // 4. 地球纬度雪线着色（03 文档 1.3 节：#F4F8FB，背光 #C9D6E3）
  let isSnowCovered = false;
  if (body.id === 'earth' && elevationM > 0.5) {
    const snowLineM = getEarthSnowLineElevationM(angleRad);
    // 富士山雪顶在 2600 m 以上（08 文档 5.2 节）
    const effectiveSnowLineM =
      landmark?.id === 'lm_earth_mount_fuji' ? Math.min(snowLineM, 2600) : snowLineM;

    if (elevationM >= effectiveSnowLineM && !isEverestYellowBand) {
      const snowTransition = smoothstep((elevationM - effectiveSnowLineM) / 180);
      // 超过 58° 的绝壁难以挂住积雪，露出陡峭裸岩
      const slopeSnowHold = 1 - smoothstep((slopeDeg - 50) / 12);
      const snowWeight = snowTransition * slopeSnowHold;
      if (snowWeight > 0.45) {
        isSnowCovered = true;
      }
      baseColor = mixHex(baseColor, '#F4F8FB', snowWeight);
      litColor = mixHex(litColor, '#FFFFFF', snowWeight);
      shadeColor = mixHex(shadeColor, '#C9D6E3', snowWeight);
    } else if (isEverestYellowBand) {
      baseColor = '#C9B27A';
      litColor = '#DFCA95';
      shadeColor = '#9A8658';
    }
  }

  // 5. 坡度裸岩与悬崖着色（03 文档 1.3 节：<35° 地貌色，35°–60° 裸岩，>60° 悬崖）
  const isSteepCliff = slopeDeg > 60;
  if (slopeDeg > 35) {
    const rockWeight = smoothstep((slopeDeg - 35) / 20);
    const cliffDarken = slopeDeg > 60 ? smoothstep((slopeDeg - 60) / 18) * 0.22 : 0;
    const exposedRock = darkenHex(rockColor, cliffDarken);
    baseColor = mixHex(baseColor, exposedRock, rockWeight);
    litColor = mixHex(litColor, darkenHex(exposedRock, -0.1), rockWeight);
    shadeColor = mixHex(shadeColor, darkenHex(exposedRock, 0.28), rockWeight);
  }

  // 6. 地下剖面分层色（03 文档 1.2 节：浅层 3-200m 比地表暗 15%，200m 以下岩石色+地层条纹，更深统一暗色）
  const subsurfaceShallowColor = darkenHex(baseColor, 0.15);
  const bedrockColor = rockColor;
  const deepInteriorColor = darkenHex(rockColor, 0.48);

  return {
    surfaceColor: baseColor,
    surfaceLitColor: litColor,
    surfaceShadeColor: shadeColor,
    subsurfaceShallowColor,
    bedrockColor,
    deepInteriorColor,
    strataColors,
    activeStratumColor,
    isSnowCovered,
    isSteepCliff,
  };
}

// ============================================================================
// 核心导出 4：确定性采样视野弧段内的地表点缀 sampleSurfacePropsInArc
// ============================================================================

interface PropTemplate {
  kind: SurfacePropKind;
  minH: number;
  maxH: number;
  aspectW: number;
  litColor: string;
  shadeColor: string;
}

function getBiomePropConfig(
  body: CelestialBody,
  biome: BiomeRegion,
  deg: number,
  isSnowCovered: boolean,
): { maxPer100m: number; templates: PropTemplate[] } {
  // 无大气天体（月球、水星、双火卫、冰卫星、谷神星、灶神星等）：08 文档第 6 节 石块 0.5–8 m 投下长影
  if (!body.atmosphere || body.atmosphere.seaLevelPressureAtm < 0.001) {
    const p = biome.surfacePalette;
    const isIcy =
      biome.category === 'ice' ||
      body.id === 'europa' ||
      body.id === 'enceladus' ||
      body.id === 'miranda' ||
      body.id === 'triton' ||
      body.id === 'pluto' ||
      body.id === 'charon';
    return {
      maxPer100m: 3,
      templates: [
        {
          kind: isIcy ? 'iceBlock' : 'rock',
          minH: 0.5,
          maxH: 6.5,
          aspectW: 1.35,
          litColor: p.lit,
          shadeColor: body.atmosphere ? p.shade : '#05070C',
        },
      ],
    };
  }

  // 火星：红色岩石
  if (body.id === 'mars') {
    if (biome.category === 'polarCap') {
      return {
        maxPer100m: 2,
        templates: [{ kind: 'iceBlock', minH: 0.6, maxH: 3.2, aspectW: 1.4, litColor: '#FFFFFF', shadeColor: '#C9A48A' }],
      };
    }
    return {
      maxPer100m: 3,
      templates: [
        { kind: 'rock', minH: 0.6, maxH: 4.5, aspectW: 1.4, litColor: '#D98559', shadeColor: '#5E4033' },
      ],
    };
  }

  // 泰坦：圆润冰卵石
  if (body.id === 'titan') {
    if (biome.category === 'ocean') return { maxPer100m: 0, templates: [] };
    return {
      maxPer100m: 3,
      templates: [
        { kind: 'icePebble', minH: 0.4, maxH: 2.0, aspectW: 1.6, litColor: '#C2A378', shadeColor: '#5E492E' },
      ],
    };
  }

  // 金星：黑色玄武岩块
  if (body.id === 'venus') {
    return {
      maxPer100m: 2,
      templates: [
        { kind: 'volcanicBoulder', minH: 0.8, maxH: 4.0, aspectW: 1.4, litColor: '#B8743C', shadeColor: '#4A2B13' },
      ],
    };
  }

  // 地球：按 08 文档第 6 节地貌点缀素材表精确分配
  if (biome.category === 'spaceport' || biome.category === 'ocean' || biome.category === 'saltFlat') {
    return { maxPer100m: 0, templates: [] };
  }

  if (isSnowCovered || biome.earthTheme === 'iceSheet') {
    return {
      maxPer100m: 2,
      templates: [
        { kind: 'iceBlock', minH: 0.8, maxH: 3.5, aspectW: 1.4, litColor: '#FFFFFF', shadeColor: '#BFD3E4' },
        { kind: 'rock', minH: 0.8, maxH: 3.8, aspectW: 1.3, litColor: '#9C9284', shadeColor: '#564F47' },
      ],
    };
  }

  // 喀斯特与张家界峰林：峰顶小松树
  if (biome.relief === 'pillarForest' || biome.relief === 'karstHills') {
    return {
      maxPer100m: 5,
      templates: [
        { kind: 'pineDwarf', minH: 5, maxH: 11, aspectW: 0.75, litColor: '#4E8C45', shadeColor: '#244A24' },
        { kind: 'shrub', minH: 1.2, maxH: 2.8, aspectW: 1.2, litColor: '#5C9A4A', shadeColor: '#275227' },
      ],
    };
  }

  switch (biome.earthTheme) {
    case 'rainforest':
      // 雨林：高大阔叶树 (25–40 m)、棕榈
      return {
        maxPer100m: 11,
        templates: [
          { kind: 'broadleafTree', minH: 25, maxH: 40, aspectW: 0.72, litColor: '#4C8F3F', shadeColor: '#1C4524' },
          { kind: 'palmTree', minH: 16, maxH: 26, aspectW: 0.55, litColor: '#5EA349', shadeColor: '#224F29' },
        ],
      };

    case 'savanna':
      // 稀树草原：金合欢（伞形 8–12 m）、草丛
      return {
        maxPer100m: 4,
        templates: [
          { kind: 'acaciaTree', minH: 8, maxH: 12, aspectW: 1.35, litColor: '#7A9642', shadeColor: '#455724' },
          { kind: 'shrub', minH: 0.9, maxH: 2.0, aspectW: 1.3, litColor: '#C4B358', shadeColor: '#8C7A35' },
        ],
      };

    case 'taiga':
      // 针叶林：尖塔形云杉（15–30 m），密集
      return {
        maxPer100m: 9,
        templates: [
          { kind: 'spruceTree', minH: 15, maxH: 30, aspectW: 0.38, litColor: '#3F7352', shadeColor: '#1A3A28' },
        ],
      };

    case 'temperateForest':
      // 温带森林：阔叶树（15–25 m）
      return {
        maxPer100m: 7,
        templates: [
          { kind: 'broadleafTree', minH: 15, maxH: 25, aspectW: 0.75, litColor: '#5C9A4A', shadeColor: '#275227' },
        ],
      };

    case 'temperateGrass':
    case 'wetland':
      // 草原：草丛、零星小树
      return {
        maxPer100m: 4,
        templates: [
          { kind: 'shrub', minH: 0.8, maxH: 2.2, aspectW: 1.25, litColor: '#B8D67A', shadeColor: '#6E8F3C' },
          { kind: 'broadleafTree', minH: 8, maxH: 14, aspectW: 0.8, litColor: '#6BA84F', shadeColor: '#355E29' },
        ],
      };

    case 'tundra':
      // 苔原：低矮灌丛
      return {
        maxPer100m: 4,
        templates: [
          { kind: 'shrub', minH: 0.6, maxH: 1.6, aspectW: 1.4, litColor: '#A9B48D', shadeColor: '#6A7556' },
          { kind: 'rock', minH: 0.6, maxH: 2.4, aspectW: 1.3, litColor: '#9C9284', shadeColor: '#564F47' },
        ],
      };

    case 'duneDesert':
    case 'rockDesert':
    case 'redSandstone':
    case 'loess': {
      // 08 文档第 6 节：偶尔的仙人掌（只在美洲区域：北美西南 130–146° 与南美阿塔卡马 313–319°）、枯灌木、岩石
      const isAmericasDesert = (deg >= 130 && deg <= 146) || (deg >= 313 && deg <= 319);
      const templates: PropTemplate[] = [
        { kind: 'rock', minH: 0.7, maxH: 3.5, aspectW: 1.35, litColor: '#C4AD88', shadeColor: '#7A6650' },
        { kind: 'shrub', minH: 0.7, maxH: 1.8, aspectW: 1.2, litColor: '#B09A68', shadeColor: '#756443' },
      ];
      if (isAmericasDesert) {
        templates.unshift({
          kind: 'cactus',
          minH: 3.5,
          maxH: 8.0,
          aspectW: 0.35,
          litColor: '#5E944B',
          shadeColor: '#2E5225',
        });
      }
      return { maxPer100m: 2, templates };
    }

    case 'volcanicRock':
      return {
        maxPer100m: 3,
        templates: [
          { kind: 'volcanicBoulder', minH: 0.8, maxH: 4.2, aspectW: 1.35, litColor: '#57504B', shadeColor: '#221E1C' },
        ],
      };

    case 'beach':
      return {
        maxPer100m: 3,
        templates: [
          { kind: 'palmTree', minH: 10, maxH: 18, aspectW: 0.6, litColor: '#6EB34D', shadeColor: '#2D5925' },
        ],
      };

    default:
      // 高山：岩块、碎石堆
      return {
        maxPer100m: 3,
        templates: [
          { kind: 'rock', minH: 0.8, maxH: 5.0, aspectW: 1.35, litColor: '#9C9284', shadeColor: '#564F47' },
        ],
      };
  }
}

/**
 * 按 08 文档第 6 节确定性生成视野弧段 [minAngleRad, maxAngleRad] 内的树木与岩石点缀列表。
 * 采用世界圆周固定 100 m 整数分箱哈希，镜头移动时点缀 100% 锁定在原地绝不闪烁，且在 0 / 2π 处无缝衔接。
 */
export function sampleSurfacePropsInArc(
  body: CelestialBody,
  minAngleRad: number,
  maxAngleRad: number,
): SurfacePropInstance[] {
  if (body.kind === 'star' || body.kind === 'gasGiant') {
    return [];
  }
  if (!Number.isFinite(minAngleRad) || !Number.isFinite(maxAngleRad) || maxAngleRad <= minAngleRad) {
    return [];
  }

  const R = body.radiusM;
  const circumferenceM = TWO_PI * R;
  // 每格约 100 m 弧长，对应 08 文档第 6 节“每 100 m 弧长 0–12 个”
  const numCells = Math.max(360, Math.round(circumferenceM / 100));
  const cellRad = TWO_PI / numCells;

  // 若一次请求跨越超过一整圈，限制为最多一圈
  const clampedSpanRad = Math.min(TWO_PI, maxAngleRad - minAngleRad);
  const effectiveMaxRad = minAngleRad + clampedSpanRad;

  const firstCell = Math.floor(minAngleRad / cellRad);
  const lastCell = Math.ceil(effectiveMaxRad / cellRad);
  const totalCells = Math.max(1, lastCell - firstCell);

  // 若调用方传入超宽视野（如 > 25 km），自动步进稀疏抽样以保证实时帧率（近地 < 3km 视野内 cellStep === 1 全密度输出）
  const cellStep = Math.max(1, Math.ceil(totalCells / 220));
  const bodySeed = hashString(body.id) ^ 0x5f3759df;
  const castsLongShadow = !body.atmosphere || body.atmosphere.seaLevelPressureAtm < 0.001;

  const results: SurfacePropInstance[] = [];

  for (let c = firstCell; c <= lastCell; c += cellStep) {
    const wrappedCell = ((c % numCells) + numCells) % numCells;
    const cellStartAngle = c * cellRad;
    const midAngle = cellStartAngle + 0.5 * cellRad;
    const deg = normalizeDeg(midAngle * RAD_TO_DEG);

    // 地球赤道星港核心区不刷野生树木岩石，以免挡住发射台与跑道
    if (body.id === 'earth' && (deg <= 1.35 || deg >= 359.55)) {
      continue;
    }

    const biome = sampleBiomeAtAngle(body, midAngle);
    const midElev = sampleTerrainElevationM(body, midAngle);

    // 有液态海的天体（地球、泰坦）：海平面及水下不生成陆生树木/岩石
    if (body.seaLevelM !== null && midElev < body.seaLevelM + 1.0) {
      continue;
    }

    const isSnow =
      body.id === 'earth' && midElev > 0.5 && midElev >= getEarthSnowLineElevationM(midAngle);
    const config = getBiomePropConfig(body, biome, deg, isSnow);
    if (config.maxPer100m <= 0 || config.templates.length === 0) {
      continue;
    }

    // 确定性决定该 100 m 弧格内的点缀个数 (0 .. maxPer100m)
    const countRoll = hash1iToUnit(wrappedCell, bodySeed);
    const count = Math.floor(countRoll * (config.maxPer100m + 0.85));
    if (count <= 0) continue;

    for (let j = 0; j < count; j++) {
      const subSeed = bodySeed + j * 15485863;
      const offsetFrac = hash1iToUnit(wrappedCell, subSeed + 7);
      const rawAngle = cellStartAngle + offsetFrac * cellRad;
      if (rawAngle < minAngleRad || rawAngle > effectiveMaxRad) {
        continue;
      }

      const normAngle = normalizeRad(rawAngle);
      const slope = sampleSurfaceSlopeDeg(body, normAngle);
      // 超过 45° 的悬崖不刷普通大树
      if (slope > 45) continue;

      const elev = sampleTerrainElevationM(body, normAngle);
      if (body.seaLevelM !== null && elev < body.seaLevelM + 0.5) continue;

      const tplIdx = Math.floor(hash1iToUnit(wrappedCell, subSeed + 23) * config.templates.length) % config.templates.length;
      const tpl = config.templates[tplIdx];

      const sizeRoll = hash1iToUnit(wrappedCell, subSeed + 41);
      const heightM = Number(lerp(tpl.minH, tpl.maxH, sizeRoll).toFixed(2));
      const widthM = Number((heightM * tpl.aspectW * lerp(0.85, 1.15, hash1iToUnit(wrappedCell, subSeed + 59))).toFixed(2));

      results.push({
        id: `prop_${body.id}_${wrappedCell}_${j}`,
        kind: tpl.kind,
        angleRad: normAngle,
        elevationM: elev,
        heightM,
        widthM,
        litColor: tpl.litColor,
        shadeColor: tpl.shadeColor,
        castsLongShadow,
      });
    }
  }

  return results;
}
