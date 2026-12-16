/**
 * 纯白疏密点画气象云与湍流烟云图集生成器（White Stipple / Pointillist Cloud & Smoke Atlas）
 *
 * 严格契合全游戏「纯黑底 + 纯白线/点」视觉规范：
 *  1. 绝不使用半透明灰雾涂抹——云朵与烟团完全由【纯白色 (#FFFFFF) 清脆细点】通过不同空间疏密度（Stipple Density）与细微点径层次构成；
 *  2. 形态与体积受光由真实气象物理场驱动：
 *     - cumulus（积云/浓积云）：非对称高耸对流云塔 + 伴生碎云絮 + 露点凝结平直云底，云冠迎光处白点密集簇拥如雪，云腰过渡自然，平底暗部白点稀疏深邃；
 *     - stratocumulus（层积云）：连绵波状宽幅云席与透光云隙；
 *     - altocumulus（高积云）：成群排列、每块独立受光的圆润鱼鳞/瓦块状小云絮群；
 *     - cirrus（钩卷云/毛卷云）：高空急流风切变拉出的丝绸羽毛状弯曲点丝束；
 *     - smokePuff（湍流尾烟云团）：无硬币边的高斯花瓣涡旋散点烟团；
 *  3. 浓云核心内置纯黑遮挡通道 (RGB=0)，在黑底上完全隐形零灰雾，同时真实遮挡云朵背后的繁星、远山与后层云点；
 *  4. 每朵云预烘焙 Small / Medium / Large 三档屏幕像素级 Mipmap 点阵，渲染时按实时屏幕像素宽度 1:1 自动选档，
 *     确保无论远望还是近距穿云，每一颗白点都保持 ~1.1~1.6 px 的清脆颗粒感，绝不放大成大圆饼或缩小糊成灰块。
 */

export type CloudGenus = 'cumulus' | 'stratocumulus' | 'altocumulus' | 'cirrus';

export interface CloudMipPair {
  width: number;
  height: number;
  day: HTMLCanvasElement;
  night: HTMLCanvasElement;
}

export interface CloudSpriteMips {
  genus: CloudGenus;
  saltBase: number;
  widths: [number, number, number];
  aspect: number;
  field: CloudLightingField;
  /** 按需懒烘焙缓存：Small (~180px), Medium (~352px), Large (~660px) */
  mips: [CloudMipPair | null, CloudMipPair | null, CloudMipPair | null];
  getMip: (mipIdx: 0 | 1 | 2) => CloudMipPair;
}

export interface SmokeMipEntry {
  size: number;
  levels: HTMLCanvasElement[];
}

export interface SmokeSpriteSet {
  /** 按需懒烘焙 3 档屏幕尺寸 Mip: [80px, 168px, 340px] */
  getMip: (mipIdx: 0 | 1 | 2) => SmokeMipEntry;
}

interface CloudAtlasCache {
  clouds: Record<CloudGenus, CloudSpriteMips[]>;
  smokePuffs: SmokeSpriteSet[];
}

let cachedAtlas: CloudAtlasCache | null = null;

const GRID = 256;
const GRID_MASK = GRID - 1;

function clamp(v: number, lo: number, hi: number): number {
  return v < lo ? lo : v > hi ? hi : v;
}

function smoothstep(edge0: number, edge1: number, x: number): number {
  const span = edge1 - edge0;
  if (Math.abs(span) < 1e-6) return x >= edge1 ? 1 : 0;
  const t = clamp((x - edge0) / span, 0, 1);
  return t * t * (3 - 2 * t);
}

function mulberry32(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** 快速确定性二维整数哈希 -> [0, 1) 浮点数，用于无网格伪影的蓝噪声点位抖动与落点抽样 */
function hash2D(ix: number, iy: number, salt: number): number {
  let h = Math.imul(ix, 374761393) ^ Math.imul(iy, 668265263) ^ Math.imul(salt, 1442695041);
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
}

interface NoiseTables {
  perlin: Float32Array;
  worleyMacro: Float32Array;
  worleyMed: Float32Array;
}

let noiseTables: NoiseTables | null = null;

function buildPeriodicPerlin(rng: () => number, period: number): Float32Array {
  const gradX = new Float32Array(period * period);
  const gradY = new Float32Array(period * period);
  for (let i = 0; i < period * period; i++) {
    const ang = rng() * Math.PI * 2;
    gradX[i] = Math.cos(ang);
    gradY[i] = Math.sin(ang);
  }

  const out = new Float32Array(GRID * GRID);
  for (let y = 0; y < GRID; y++) {
    const gy = (y / GRID) * period;
    const y0 = Math.floor(gy);
    const fy = gy - y0;
    const uy = fy * fy * fy * (fy * (fy * 6 - 15) + 10);
    const iy0 = y0 % period;
    const iy1 = (y0 + 1) % period;

    for (let x = 0; x < GRID; x++) {
      const gx = (x / GRID) * period;
      const x0 = Math.floor(gx);
      const fx = gx - x0;
      const ux = fx * fx * fx * (fx * (fx * 6 - 15) + 10);
      const ix0 = x0 % period;
      const ix1 = (x0 + 1) % period;

      const i00 = iy0 * period + ix0;
      const i10 = iy0 * period + ix1;
      const i01 = iy1 * period + ix0;
      const i11 = iy1 * period + ix1;

      const n00 = gradX[i00] * fx + gradY[i00] * fy;
      const n10 = gradX[i10] * (fx - 1) + gradY[i10] * fy;
      const n01 = gradX[i01] * fx + gradY[i01] * (fy - 1);
      const n11 = gradX[i11] * (fx - 1) + gradY[i11] * (fy - 1);

      const nx0 = n00 + (n10 - n00) * ux;
      const nx1 = n01 + (n11 - n01) * ux;
      out[y * GRID + x] = clamp(0.5 + 0.7 * (nx0 + (nx1 - nx0) * uy), 0, 1);
    }
  }
  return out;
}

function buildPeriodicWorley(rng: () => number, cells: number): Float32Array {
  const featX = new Float32Array(cells * cells);
  const featY = new Float32Array(cells * cells);
  for (let cy = 0; cy < cells; cy++) {
    for (let cx = 0; cx < cells; cx++) {
      featX[cy * cells + cx] = cx + 0.14 + rng() * 0.72;
      featY[cy * cells + cx] = cy + 0.14 + rng() * 0.72;
    }
  }

  const out = new Float32Array(GRID * GRID);
  for (let y = 0; y < GRID; y++) {
    const py = (y / GRID) * cells;
    const cy0 = Math.floor(py);
    for (let x = 0; x < GRID; x++) {
      const px = (x / GRID) * cells;
      const cx0 = Math.floor(px);
      let minDist2 = 999;
      for (let dy = -1; dy <= 1; dy++) {
        const ny = ((cy0 + dy) % cells + cells) % cells;
        const wrapY = cy0 + dy - ny;
        for (let dx = -1; dx <= 1; dx++) {
          const nx = ((cx0 + dx) % cells + cells) % cells;
          const wrapX = cx0 + dx - nx;
          const ddx = px - (featX[ny * cells + nx] + wrapX);
          const ddy = py - (featY[ny * cells + nx] + wrapY);
          const d2 = ddx * ddx + ddy * ddy;
          if (d2 < minDist2) minDist2 = d2;
        }
      }
      const rNorm = Math.min(1, Math.sqrt(minDist2) * 0.92);
      out[y * GRID + x] = Math.sqrt(Math.max(0, 1 - rNorm * rNorm));
    }
  }
  return out;
}

function getNoiseTables(): NoiseTables {
  if (noiseTables) return noiseTables;
  const rng = mulberry32(0x51a7c10d);
  noiseTables = {
    perlin: buildPeriodicPerlin(rng, 4),
    worleyMacro: buildPeriodicWorley(rng, 5),
    worleyMed: buildPeriodicWorley(rng, 9),
  };
  return noiseTables;
}

function sampleTable(tbl: Float32Array, u: number, v: number): number {
  const gx = u * GRID;
  const gy = v * GRID;
  const x0 = Math.floor(gx);
  const y0 = Math.floor(gy);
  const fx = gx - x0;
  const fy = gy - y0;
  const ix0 = x0 & GRID_MASK;
  const ix1 = (x0 + 1) & GRID_MASK;
  const iy0 = y0 & GRID_MASK;
  const iy1 = (y0 + 1) & GRID_MASK;

  const v00 = tbl[iy0 * GRID + ix0];
  const v10 = tbl[iy0 * GRID + ix1];
  const v01 = tbl[iy1 * GRID + ix0];
  const v11 = tbl[iy1 * GRID + ix1];
  const vx0 = v00 + (v10 - v00) * fx;
  const vx1 = v01 + (v11 - v01) * fx;
  return vx0 + (vx1 - vx0) * fy;
}

function fbmPerlin(tbl: NoiseTables, u: number, v: number, octaves = 4): number {
  let sum = 0;
  let amp = 0.54;
  let norm = 0;
  let fu = u;
  let fv = v;
  for (let i = 0; i < octaves; i++) {
    sum += amp * sampleTable(tbl.perlin, fu, fv);
    norm += amp;
    fu = fu * 2.02 + 0.19;
    fv = fv * 2.01 + 0.37;
    amp *= 0.48;
  }
  return sum / norm;
}

function billowingRelief(tbl: NoiseTables, u: number, v: number): number {
  const w0 = sampleTable(tbl.worleyMacro, u, v);
  const w1 = sampleTable(tbl.worleyMed, u * 1.15 + 0.17, v * 1.15 + 0.29);
  const w2 = sampleTable(tbl.worleyMed, u * 2.3 + 0.43, v * 2.3 + 0.11);
  const p = fbmPerlin(tbl, u * 1.6, v * 1.6, 3);
  return w0 * 0.44 + w1 * 0.28 + w2 * 0.13 + p * 0.15;
}

interface Lobe {
  cx: number;
  cy: number;
  rx: number;
  ry: number;
  weight: number;
}

function buildCumulusLobes(variantIdx: number, rng: () => number): Lobe[] {
  if (variantIdx % 4 === 0) {
    return [
      { cx: -0.24, cy: -0.26, rx: 0.33, ry: 0.54, weight: 1.08 },
      { cx: -0.1, cy: -0.4, rx: 0.24, ry: 0.38, weight: 0.98 },
      { cx: -0.48, cy: 0.04, rx: 0.31, ry: 0.35, weight: 0.88 },
      { cx: 0.14, cy: -0.05, rx: 0.35, ry: 0.43, weight: 0.94 },
      { cx: 0.42, cy: 0.11, rx: 0.36, ry: 0.33, weight: 0.86 },
      { cx: 0.66, cy: 0.24, rx: 0.25, ry: 0.2, weight: 0.68 },
      { cx: -0.72, cy: 0.24, rx: 0.2, ry: 0.16, weight: 0.52 },
      { cx: 0.54, cy: -0.22, rx: 0.17, ry: 0.15, weight: 0.48 },
      { cx: -0.02, cy: 0.24, rx: 0.74, ry: 0.25, weight: 0.88 },
    ];
  }
  if (variantIdx % 4 === 1) {
    return [
      { cx: -0.32, cy: -0.18, rx: 0.32, ry: 0.47, weight: 0.98 },
      { cx: 0.22, cy: -0.32, rx: 0.34, ry: 0.55, weight: 1.08 },
      { cx: 0.37, cy: -0.1, rx: 0.31, ry: 0.4, weight: 0.9 },
      { cx: -0.04, cy: 0.03, rx: 0.34, ry: 0.37, weight: 0.88 },
      { cx: -0.58, cy: 0.2, rx: 0.28, ry: 0.24, weight: 0.76 },
      { cx: 0.6, cy: 0.21, rx: 0.29, ry: 0.24, weight: 0.78 },
      { cx: -0.62, cy: -0.12, rx: 0.16, ry: 0.14, weight: 0.46 },
      { cx: 0.01, cy: 0.25, rx: 0.74, ry: 0.25, weight: 0.86 },
    ];
  }
  if (variantIdx % 4 === 2) {
    return [
      { cx: -0.36, cy: 0.0, rx: 0.35, ry: 0.37, weight: 0.94 },
      { cx: -0.05, cy: -0.18, rx: 0.38, ry: 0.46, weight: 1.04 },
      { cx: 0.29, cy: -0.05, rx: 0.36, ry: 0.41, weight: 0.95 },
      { cx: 0.58, cy: 0.16, rx: 0.29, ry: 0.26, weight: 0.78 },
      { cx: -0.61, cy: 0.18, rx: 0.27, ry: 0.24, weight: 0.74 },
      { cx: 0.68, cy: -0.08, rx: 0.18, ry: 0.14, weight: 0.46 },
      { cx: 0.0, cy: 0.22, rx: 0.76, ry: 0.25, weight: 0.86 },
    ];
  }
  const j = (rng() - 0.5) * 0.08;
  return [
    { cx: 0.2 + j, cy: -0.3, rx: 0.34, ry: 0.55, weight: 1.08 },
    { cx: 0.36 + j, cy: -0.38, rx: 0.25, ry: 0.36, weight: 0.92 },
    { cx: -0.14 + j, cy: -0.07, rx: 0.34, ry: 0.42, weight: 0.94 },
    { cx: -0.46, cy: 0.12, rx: 0.34, ry: 0.31, weight: 0.85 },
    { cx: -0.7, cy: 0.23, rx: 0.21, ry: 0.17, weight: 0.55 },
    { cx: 0.56, cy: 0.14, rx: 0.32, ry: 0.3, weight: 0.82 },
    { cx: 0.01, cy: 0.24, rx: 0.74, ry: 0.25, weight: 0.88 },
  ];
}

interface CloudLightingField {
  fw: number;
  fh: number;
  density: Float32Array;
  bright: Float32Array; // 0~1 受光明度（决定白点疏密度）
}

function buildCloudLightingField(
  genus: CloudGenus,
  variantIdx: number,
  fw: number,
  fh: number
): CloudLightingField {
  const tbl = getNoiseTables();
  const rng = mulberry32(0x9e3779b9 ^ (variantIdx * 7919 + genus.charCodeAt(0) * 313));
  const offU = rng() * 5;
  const offV = rng() * 5;

  const lobes: Lobe[] = [];
  if (genus === 'cumulus') {
    lobes.push(...buildCumulusLobes(variantIdx, rng));
  } else if (genus === 'stratocumulus') {
    const count = 8;
    for (let i = 0; i < count; i++) {
      const t = (i / (count - 1)) * 2 - 1;
      const gapDip = i === 3 && variantIdx === 1 ? 0.62 : 1.0;
      lobes.push({
        cx: t * 0.74 + (rng() - 0.5) * 0.07,
        cy: 0.02 + (rng() - 0.5) * 0.15,
        rx: 0.27 + rng() * 0.12,
        ry: (0.38 + rng() * 0.2 * (1 - Math.abs(t) * 0.35)) * gapDip,
        weight: (0.8 + rng() * 0.24) * gapDip,
      });
    }
  }

  const density = new Float32Array(fw * fh);
  const reliefField = new Float32Array(fw * fh);

  for (let py = 0; py < fh; py++) {
    const v = (py / (fh - 1)) * 2 - 1;
    for (let px = 0; px < fw; px++) {
      const u = (px / (fw - 1)) * 2 - 1;
      const idx = py * fw + px;
      let rho = 0;
      let relief = 0;

      if (genus === 'cumulus' || genus === 'stratocumulus') {
        const aspectScaleU = genus === 'cumulus' ? 0.95 : 1.45;
        const nu = u * aspectScaleU * 0.5 + offU;
        const nv = v * 0.52 + offV;

        const warpX = (fbmPerlin(tbl, nu * 0.9, nv * 0.9, 3) - 0.5) * 0.22;
        const warpY = (fbmPerlin(tbl, nu * 0.9 + 2.3, nv * 0.9 + 1.4, 3) - 0.5) * 0.2;
        const wu = u + warpX * (0.5 - 0.2 * v);
        const wv = v + warpY * 0.85;

        let field = 0;
        for (let k = 0; k < lobes.length; k++) {
          const lb = lobes[k];
          const dx = (wu - lb.cx) / lb.rx;
          const dy = (wv - lb.cy) / lb.ry;
          const d2 = dx * dx + dy * dy;
          if (d2 < 1) {
            const fall = 1 - d2;
            field += lb.weight * fall * fall;
          }
        }
        field = clamp(field * 0.82, 0, 1.22);

        const baseWave = (fbmPerlin(tbl, nu * 1.1, offV, 2) - 0.5) * 0.1;
        const baseLine = (genus === 'cumulus' ? 0.45 : 0.4) + baseWave;
        const baseMask = 1 - smoothstep(baseLine - 0.1, baseLine + 0.2, v);
        const edgeFade = smoothstep(1.0, 0.76, Math.abs(u)) * smoothstep(1.0, 0.8, Math.abs(v));

        const env = field * baseMask * edgeFade;
        if (env > 0.008) {
          relief = billowingRelief(tbl, nu + warpX * 0.65, nv + warpY * 0.65);
          const edgeCauliflower =
            sampleTable(tbl.worleyMed, nu * 1.45 + warpX * 0.8, nv * 1.45 + warpY * 0.8) * 0.58 +
            sampleTable(tbl.worleyMed, nu * 2.7 - warpY * 0.6, nv * 2.7 + warpX * 0.6) * 0.24 +
            fbmPerlin(tbl, nu * 2.9, nv * 2.9, 3) * 0.18;
          const erode = genus === 'cumulus' ? 0.58 : 0.6;
          const carved = (env - (1 - edgeCauliflower) * erode) / (1 - erode * 0.55);
          const topSharp = 0.48 + 0.34 * clamp((v + 0.5) * 0.8, 0, 1);
          rho = smoothstep(0.04, topSharp, carved);
        }
      } else if (genus === 'altocumulus') {
        const nu = u * 0.75 + offU;
        const nv = v * 0.52 + offV;
        const warpX = (fbmPerlin(tbl, nu * 0.8, nv * 0.8, 2) - 0.5) * 0.16;
        const warpY = (fbmPerlin(tbl, nu * 0.8 + 1.9, nv * 0.8 + 3.1, 2) - 0.5) * 0.16;

        const flockNoise = fbmPerlin(tbl, nu * 0.7, nv * 0.7, 3);
        const radDist = Math.hypot(u * 0.92 + warpX * 0.8, v * 1.08 + warpY * 0.8);
        const flockEnv =
          smoothstep(0.96, 0.35, radDist - (flockNoise - 0.5) * 0.38) *
          smoothstep(1.0, 0.8, Math.abs(u)) *
          smoothstep(1.0, 0.8, Math.abs(v));

        if (flockEnv > 0.02) {
          const cellMajor = sampleTable(tbl.worleyMacro, nu * 1.45 + warpX, nv * 1.55 + warpY);
          const cellSub = sampleTable(tbl.worleyMed, nu * 1.5 + warpX, nv * 1.5 + warpY);
          const softFbm = fbmPerlin(tbl, nu * 1.8, nv * 1.8, 3);
          relief = cellMajor * 0.62 + cellSub * 0.23 + softFbm * 0.15;
          rho = smoothstep(0.34, 0.78, relief * (0.35 + 0.65 * flockEnv)) * flockEnv * 0.92;
        }
      } else {
        const bendDir = variantIdx % 2 === 0 ? 1 : -1;
        const streamBend = 0.24 * Math.sin(u * 1.9 + offU) + bendDir * 0.18 * u * u;
        const vLocal = v - streamBend;
        const fallShear = bendDir * 0.48 * Math.pow(clamp((vLocal + 0.55) * 0.75, 0, 1.4), 1.7);
        const su = u + fallShear;

        const fu = su * 0.26 + offU;
        const fv = vLocal * 1.45 + offV;
        const flowWarp = (fbmPerlin(tbl, fu * 1.2, fv * 0.45, 3) - 0.5) * 0.32;

        const s1 = 1 - Math.abs(2 * sampleTable(tbl.perlin, fu, fv + flowWarp) - 1);
        const s2 = 1 - Math.abs(2 * sampleTable(tbl.perlin, fu * 1.85 + 0.31, fv * 1.9 + flowWarp * 1.4) - 1);
        // 强化卷云纤维脊与黑夜留白沟槽对比，呈现出丝丝分明的羽毛拉丝质感
        const strands = Math.pow(s1, 2.35) * 0.66 + Math.pow(s2, 2.55) * 0.34;

        const hookU = (u + bendDir * 0.44) * 2.2;
        const hookV = (vLocal + 0.2) * 2.6;
        const hookTuft = Math.exp(-(hookU * hookU + hookV * hookV)) * 0.48;

        const tipStagger = (sampleTable(tbl.perlin, offU + 0.4, fv * 0.85) - 0.5) * 0.46;
        const staggeredAbsU = Math.abs(u + tipStagger);
        const ribbonMask =
          Math.exp(-Math.pow(vLocal * 2.35, 2)) *
          smoothstep(0.98, 0.42, staggeredAbsU) *
          smoothstep(1.0, 0.86, Math.abs(u)) *
          smoothstep(1.0, 0.78, Math.abs(v));

        relief = strands;
        const raw = ribbonMask * (strands * 0.96 + hookTuft);
        rho = smoothstep(0.22, 0.72, raw) * 0.9;
      }

      density[idx] = rho;
      reliefField[idx] = relief * smoothstep(0, 0.35, rho);
    }
  }

  const bright = new Float32Array(fw * fh);
  const raySteps = [2, 5, 10, 17, 26, 38];
  const ldx = -0.68;
  const ldy = -0.73;

  for (let py = 0; py < fh; py++) {
    const heightRatio = 1 - py / Math.max(1, fh - 1);
    for (let px = 0; px < fw; px++) {
      const idx = py * fw + px;
      const rho = density[idx];
      if (rho <= 0.004) continue;

      let opticalDepth = 0;
      for (let s = 0; s < raySteps.length; s++) {
        const dist = raySteps[s];
        const sx = Math.round(px + ldx * dist);
        const sy = Math.round(py + ldy * dist);
        if (sx >= 0 && sx < fw && sy >= 0 && sy < fh) {
          opticalDepth += density[sy * fw + sx] * (0.12 + s * 0.036);
        }
      }

      const xPrev = Math.max(0, px - 2);
      const xNext = Math.min(fw - 1, px + 2);
      const yPrev = Math.max(0, py - 2);
      const yNext = Math.min(fh - 1, py + 2);
      const dRdx = (reliefField[py * fw + xNext] - reliefField[py * fw + xPrev]) * 2.4;
      const dRdy = (reliefField[yNext * fw + px] - reliefField[yPrev * fw + px]) * 2.4;
      const nx = -dRdx;
      const ny = -dRdy;
      const nz = 0.58;
      const nLen = Math.hypot(nx, ny, nz);
      const lobeNdotL = clamp((nx * -0.54 + ny * -0.58 + nz * 0.61) / nLen, 0, 1);

      const beerPrimary = Math.exp(-2.7 * opticalDepth);
      const beerMulti = 0.38 * Math.exp(-0.75 * opticalDepth);
      const macroTrans = Math.max(beerPrimary, beerMulti);
      const silverRim = Math.exp(-opticalDepth * 3.8) * (1 - rho * 0.35) * 0.25;
      const baseDarken = smoothstep(0.05, 0.5, heightRatio);

      if (genus === 'cirrus') {
        bright[idx] = clamp(0.45 + 0.55 * (macroTrans * 0.6 + lobeNdotL * 0.4), 0, 1);
      } else {
        const lobeContrast = Math.pow(lobeNdotL, 1.35);
        const directLit = (macroTrans * 0.54 + lobeContrast * 0.46) * (0.22 + 0.78 * baseDarken);
        bright[idx] = clamp(0.04 + 0.14 * baseDarken + directLit * 0.82 + silverRim, 0.04, 1);
      }
    }
  }

  return { fw, fh, density, bright };
}

function sampleFieldBilinear(arr: Float32Array, fw: number, fh: number, nx: number, ny: number): number {
  const gx = clamp(nx, 0, 1) * (fw - 1);
  const gy = clamp(ny, 0, 1) * (fh - 1);
  const x0 = Math.floor(gx);
  const y0 = Math.floor(gy);
  const x1 = Math.min(fw - 1, x0 + 1);
  const y1 = Math.min(fh - 1, y0 + 1);
  const fx = gx - x0;
  const fy = gy - y0;
  const v00 = arr[y0 * fw + x0];
  const v10 = arr[y0 * fw + x1];
  const v01 = arr[y1 * fw + x0];
  const v11 = arr[y1 * fw + x1];
  return (v00 + (v10 - v00) * fx) * (1 - fy) + (v01 + (v11 - v01) * fx) * fy;
}

/** 在纯白点覆盖缓冲 whiteDotAlpha 上盖下一颗抗锯齿清脆纯白圆点 */
function stampCrispWhiteDot(
  whiteBuf: Float32Array,
  w: number,
  h: number,
  cx: number,
  cy: number,
  radius: number,
  peakAlpha = 0.96
): void {
  const rOuter = radius + 0.52;
  const x0 = Math.max(0, Math.floor(cx - rOuter));
  const x1 = Math.min(w - 1, Math.ceil(cx + rOuter));
  const y0 = Math.max(0, Math.floor(cy - rOuter));
  const y1 = Math.min(h - 1, Math.ceil(cy + rOuter));
  const rInner = Math.max(0, radius - 0.45);

  for (let py = y0; py <= y1; py++) {
    const dy = py - cy;
    for (let px = x0; px <= x1; px++) {
      const d = Math.hypot(px - cx, dy);
      if (d >= rOuter) continue;
      const cov = d <= rInner ? 1 : (rOuter - d) / Math.max(1e-4, rOuter - rInner);
      const a = cov * peakAlpha;
      const idx = py * w + px;
      if (a > whiteBuf[idx]) whiteBuf[idx] = a;
    }
  }
}

/**
 * 将纯白散点缓冲 (RGB=255) 与浓云内部纯黑遮星层 (RGB=0) 按精确 Porter-Duff source-over 合成写入 Canvas：
 * 黑底上无灰雾（背景保持 100% 纯黑，仅见不同密度的清脆纯白点），同时浓云核心能自然遮挡后方星星与远山白线！
 */
function composeStippleToCanvas(
  w: number,
  h: number,
  whiteDotAlpha: Float32Array,
  blackOccBase: Float32Array | null,
  occScale = 1.0
): HTMLCanvasElement {
  const cv = document.createElement('canvas');
  cv.width = w;
  cv.height = h;
  const ctx = cv.getContext('2d')!;
  const img = ctx.createImageData(w, h);
  const data = img.data;
  const len = w * h;

  for (let i = 0; i < len; i++) {
    const aDot = whiteDotAlpha[i];
    const aOcc = blackOccBase ? blackOccBase[i] * occScale : 0;
    const aOut = aDot + aOcc * (1 - aDot);
    if (aOut <= 0.003) continue;
    const gray = Math.min(255, Math.round((255 * aDot) / aOut));
    const p4 = i * 4;
    data[p4] = gray;
    data[p4 + 1] = gray;
    data[p4 + 2] = gray;
    data[p4 + 3] = Math.min(255, Math.round(aOut * 255));
  }

  ctx.putImageData(img, 0, 0);
  return cv;
}

function renderCloudMipFromField(
  field: CloudLightingField,
  genus: CloudGenus,
  w: number,
  h: number,
  salt: number
): CloudMipPair {
  const occBuf = genus === 'cirrus' ? null : new Float32Array(w * h);
  if (occBuf) {
    for (let py = 0; py < h; py++) {
      const ny = py / Math.max(1, h - 1);
      for (let px = 0; px < w; px++) {
        const nx = px / Math.max(1, w - 1);
        const rho = sampleFieldBilinear(field.density, field.fw, field.fh, nx, ny);
        if (rho > 0.18) {
          occBuf[py * w + px] = smoothstep(0.18, 0.78, rho) * 0.86;
        }
      }
    }
  }

  const dayDots = new Float32Array(w * h);
  const nightDots = new Float32Array(w * h);

  // 抖动六角蜂窝蓝噪声晶格：无横平竖直网格纹，点间距恒定契合屏幕像素尺度
  const cellStep = genus === 'cirrus' ? 2.25 : 2.55;
  const rowStep = cellStep * 0.8660254;
  const rows = Math.ceil(h / rowStep) + 1;
  const cols = Math.ceil(w / cellStep) + 1;

  for (let r = 0; r < rows; r++) {
    const rowShift = (r & 1) * 0.5 * cellStep;
    for (let c = 0; c < cols; c++) {
      const jx = (hash2D(c, r, salt + 11) - 0.5) * cellStep * 0.86;
      const jy = (hash2D(c, r, salt + 37) - 0.5) * rowStep * 0.86;
      const px = c * cellStep + rowShift + jx;
      const py = r * rowStep + jy;
      if (px < 1.5 || px >= w - 1.5 || py < 1.5 || py >= h - 1.5) continue;

      const nx = px / (w - 1);
      const ny = py / (h - 1);
      const rho = sampleFieldBilinear(field.density, field.fw, field.fh, nx, ny);
      if (rho <= 0.025) continue;

      const b = sampleFieldBilinear(field.bright, field.fw, field.fh, nx, ny);
      // 白点空间疏密度曲线：云顶迎光处高度密集雪白 (~95%)，云腰中密度过渡，平底暗部与边缘稀疏散落 (~4~15%)
      const probDay =
        genus === 'cirrus'
          ? Math.pow(rho, 0.95) * (0.16 + 0.78 * Math.pow(b, 1.25))
          : Math.pow(rho, 0.66) * (0.04 + 0.93 * Math.pow(b, 1.42));

      const roll = hash2D(c, r, salt + 73);
      if (roll < probDay) {
        const sizeJitter = 0.88 + 0.24 * hash2D(c, r, salt + 109);
        const dotR =
          (genus === 'cirrus'
            ? 0.58 + 0.38 * b
            : 0.72 + 0.68 * Math.pow(b, 1.15) * smoothstep(0.05, 0.6, rho)) * sizeJitter;
        const dotAlpha = clamp(0.72 + 0.26 * b, 0.65, 0.98);
        stampCrispWhiteDot(dayDots, w, h, px, py, dotR, dotAlpha);

        // 夜间云层：仅保留约 28% 的清冷星尘微白点勾勒受微光映照的云冠与轮廓
        if (roll < probDay * 0.28) {
          stampCrispWhiteDot(nightDots, w, h, px, py, dotR * 0.85, dotAlpha * 0.78);
        }
      }
    }
  }

  return {
    width: w,
    height: h,
    day: composeStippleToCanvas(w, h, dayDots, occBuf),
    night: composeStippleToCanvas(w, h, nightDots, occBuf),
  };
}

function bakeCloudSpriteMips(genus: CloudGenus, variantIdx: number): CloudSpriteMips {
  const aspect =
    genus === 'cumulus'
      ? 144 / 256
      : genus === 'cirrus'
        ? 96 / 320
        : 112 / 300;
  const field = buildCloudLightingField(genus, variantIdx, 216, Math.round(216 * aspect));
  const widths: [number, number, number] =
    genus === 'cirrus' ? [200, 380, 700] : [180, 352, 660];
  const saltBase = variantIdx * 997 + genus.charCodeAt(0) * 131;
  const mips: [CloudMipPair | null, CloudMipPair | null, CloudMipPair | null] = [null, null, null];

  return {
    genus,
    saltBase,
    widths,
    aspect,
    field,
    mips,
    getMip(mipIdx: 0 | 1 | 2): CloudMipPair {
      let hit = mips[mipIdx];
      if (!hit) {
        const w = widths[mipIdx];
        hit = renderCloudMipFromField(
          field,
          genus,
          w,
          Math.max(48, Math.round(w * aspect)),
          saltBase + mipIdx * 53
        );
        mips[mipIdx] = hit;
      }
      return hit;
    },
  };
}

function bakeSmokePuffSprite(variantIdx: number): SmokeSpriteSet {
  const tbl = getNoiseTables();
  const rng = mulberry32(0x27d4eb2f ^ (variantIdx * 4099));
  const offU = rng() * 5;
  const offV = rng() * 5;

  const petals: Lobe[] = [{ cx: 0, cy: 0, rx: 0.62, ry: 0.62, weight: 0.95 }];
  const petalCount = 6;
  for (let i = 0; i < petalCount; i++) {
    const ang = (i / petalCount) * Math.PI * 2 + (rng() - 0.5) * 0.55;
    const rad = 0.24 + rng() * 0.16;
    petals.push({
      cx: Math.cos(ang) * rad,
      cy: Math.sin(ang) * rad,
      rx: 0.44 + rng() * 0.14,
      ry: 0.42 + rng() * 0.14,
      weight: 0.55 + rng() * 0.28,
    });
  }

  // 在 128x128 基准场计算无平台高斯花瓣烟团厚度与立体受光度
  const FS = 128;
  const density = new Float32Array(FS * FS);
  const relief = new Float32Array(FS * FS);

  for (let py = 0; py < FS; py++) {
    const v = (py / (FS - 1)) * 2 - 1;
    for (let px = 0; px < FS; px++) {
      const u = (px / (FS - 1)) * 2 - 1;
      const r = Math.hypot(u, v);
      if (r >= 0.98) continue;

      const nu = u * 0.54 + offU;
      const nv = v * 0.54 + offV;
      const warpX = (fbmPerlin(tbl, nu, nv, 3) - 0.5) * 0.26;
      const warpY = (fbmPerlin(tbl, nu + 1.7, nv + 2.9, 3) - 0.5) * 0.26;
      const billow = billowingRelief(tbl, nu * 1.1 + warpX * 0.6, nv * 1.1 + warpY * 0.6);

      let lobeBoost = 0;
      for (let k = 1; k < petals.length; k++) {
        const pt = petals[k];
        const dx = (u + warpX * 0.7 - pt.cx) / (pt.rx * 1.15);
        const dy = (v + warpY * 0.7 - pt.cy) / (pt.ry * 1.15);
        const d2 = dx * dx + dy * dy;
        if (d2 < 1) lobeBoost += pt.weight * (1 - d2) * (1 - d2) * 0.24;
      }

      const rEff = Math.max(0, r * (1.26 - 0.46 * billow) - lobeBoost * 0.32);
      const boundaryZero = Math.pow(Math.max(0, 1 - r * r), 1.8);
      const rho = clamp(Math.exp(-3.0 * rEff * rEff) * boundaryZero * (0.68 + 0.42 * billow), 0, 1);

      const idx = py * FS + px;
      const domeHeight = Math.sqrt(Math.max(0, 1 - Math.min(1, r * r)));
      density[idx] = rho;
      relief[idx] = (domeHeight * 0.55 + billow * 0.45) * rho;
    }
  }

  const litField = new Float32Array(FS * FS);
  for (let py = 0; py < FS; py++) {
    const v = (py / (FS - 1)) * 2 - 1;
    for (let px = 0; px < FS; px++) {
      const u = (px / (FS - 1)) * 2 - 1;
      const idx = py * FS + px;
      const rho = density[idx];
      if (rho <= 0.006) continue;

      const xPrev = Math.max(0, px - 2);
      const xNext = Math.min(FS - 1, px + 2);
      const yPrev = Math.max(0, py - 2);
      const yNext = Math.min(FS - 1, py + 2);
      const dHdx = (relief[py * FS + xNext] - relief[py * FS + xPrev]) * 1.9;
      const dHdy = (relief[yNext * FS + px] - relief[yPrev * FS + px]) * 1.9;
      const nx = -dHdx;
      const ny = -dHdy;
      const nz = 0.65;
      const nLen = Math.hypot(nx, ny, nz);
      const ndotl = clamp((nx * -0.52 + ny * -0.58 + nz * 0.63) / nLen, 0, 1);
      const coreWarmth = 0.68 + 0.32 * smoothstep(0.0, 0.7, rho);
      const hemiShade = clamp(0.58 - 0.24 * u - 0.28 * v, 0.14, 0.96);
      litField[idx] = clamp((ndotl * 0.56 + hemiShade * 0.44) * coreWarmth, 0.08, 1);
    }
  }

  // 5 档白点疏密度等级，按 Mip 档位懒烘焙且单次采样 rhoBase，首帧极速零阻塞
  const densityScales = [0.14, 0.3, 0.5, 0.72, 0.94];
  const occScales = [0.72, 0.58, 0.48, 0.42, 0.38];
  const mipSizes: [number, number, number] = [80, 168, 340];
  const mipCache: [SmokeMipEntry | null, SmokeMipEntry | null, SmokeMipEntry | null] = [null, null, null];

  return {
    getMip(mipIdx: 0 | 1 | 2): SmokeMipEntry {
      let hit = mipCache[mipIdx];
      if (hit) return hit;

      const sz = mipSizes[mipIdx];
      const salt = variantIdx * 1619 + mipIdx * 317;
      const cellStep = 2.6;
      const rowStep = cellStep * 0.8660254;
      const rows = Math.ceil(sz / rowStep) + 1;
      const cols = Math.ceil(sz / cellStep) + 1;

      const dotBuffers = densityScales.map(() => new Float32Array(sz * sz));
      const rhoBase = new Float32Array(sz * sz);
      for (let py = 0; py < sz; py++) {
        const ny = py / (sz - 1);
        for (let px = 0; px < sz; px++) {
          const nx = px / (sz - 1);
          const rho = sampleFieldBilinear(density, FS, FS, nx, ny);
          if (rho > 0.08) rhoBase[py * sz + px] = rho;
        }
      }

      for (let r = 0; r < rows; r++) {
        const rowShift = (r & 1) * 0.5 * cellStep;
        for (let c = 0; c < cols; c++) {
          const px = c * cellStep + rowShift + (hash2D(c, r, salt + 13) - 0.5) * cellStep * 0.88;
          const py = r * rowStep + (hash2D(c, r, salt + 41) - 0.5) * rowStep * 0.88;
          if (px < 1.5 || px >= sz - 1.5 || py < 1.5 || py >= sz - 1.5) continue;

          const nx = px / (sz - 1);
          const ny = py / (sz - 1);
          const rho = sampleFieldBilinear(density, FS, FS, nx, ny);
          if (rho <= 0.025) continue;

          const lit = sampleFieldBilinear(litField, FS, FS, nx, ny);
          const baseProb = Math.pow(rho, 0.92) * (0.14 + 0.86 * Math.pow(lit, 1.2));
          const roll = hash2D(c, r, salt + 89);
          const sizeJit = 0.86 + 0.28 * hash2D(c, r, salt + 127);

          for (let li = 0; li < densityScales.length; li++) {
            const pLvl = baseProb * densityScales[li];
            if (roll < pLvl) {
              const dotR = (0.7 + 0.55 * lit * (0.65 + 0.35 * (li / 4))) * sizeJit;
              stampCrispWhiteDot(dotBuffers[li], sz, sz, px, py, dotR, 0.88);
            }
          }
        }
      }

      const levels = densityScales.map((_, li) =>
        composeStippleToCanvas(sz, sz, dotBuffers[li], rhoBase, occScales[li])
      );
      hit = { size: sz, levels };
      mipCache[mipIdx] = hit;
      return hit;
    },
  };
}

/**
 * 懒加载获取全局纯白疏密散点气象云与湍流烟云图集
 */
export function getProceduralCloudAtlas(): CloudAtlasCache | null {
  if (cachedAtlas) return cachedAtlas;
  if (typeof document === 'undefined') return null;

  try {
    const probe = document.createElement('canvas');
    probe.width = 2;
    probe.height = 2;
    const probeCtx = probe.getContext('2d');
    if (!probeCtx || typeof probeCtx.createImageData !== 'function') {
      return null;
    }

    cachedAtlas = {
      clouds: {
        cumulus: [0, 1, 2, 3].map((i) => bakeCloudSpriteMips('cumulus', i)),
        stratocumulus: [0, 1, 2].map((i) => bakeCloudSpriteMips('stratocumulus', i)),
        altocumulus: [0, 1].map((i) => bakeCloudSpriteMips('altocumulus', i)),
        cirrus: [0, 1, 2].map((i) => bakeCloudSpriteMips('cirrus', i)),
      },
      smokePuffs: [0, 1, 2, 3].map((i) => bakeSmokePuffSprite(i)),
    };
    return cachedAtlas;
  } catch {
    return null;
  }
}

/**
 * 在当前坐标系中心 (0, 0) 绘制一朵按实时屏幕像素宽度自动匹配 Mip 粒度的纯白疏密散点气象云
 */
export function drawVolumetricCloudSprite(
  ctx: CanvasRenderingContext2D,
  opts: {
    genus: CloudGenus;
    variantSeed: number;
    width: number;
    height: number;
    alpha: number;
    sunUp: number;
    sunRight: number;
  }
): void {
  if (opts.alpha <= 0.008) return;
  const atlas = getProceduralCloudAtlas();

  if (!atlas) {
    const r = Math.max(1, opts.width * 0.45);
    const g = ctx.createRadialGradient(0, 0, r * 0.08, 0, 0, r);
    g.addColorStop(0, `rgba(255, 255, 255, ${Math.min(0.8, opts.alpha)})`);
    g.addColorStop(1, 'rgba(255, 255, 255, 0)');
    ctx.save();
    ctx.scale(1, Math.max(0.18, opts.height / Math.max(1, opts.width)));
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.arc(0, 0, r, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
    return;
  }

  const list = atlas.clouds[opts.genus];
  const entry = list[Math.abs(opts.variantSeed) % list.length];

  // 读取当前矩阵真实屏幕缩放，选择 1:1 匹配屏幕像素宽度的散点 Mip 档位，确保白点永远清脆不放大成圆饼
  let screenWidthPx = opts.width;
  if (typeof ctx.getTransform === 'function') {
    const m = ctx.getTransform();
    if (m && typeof m.a === 'number' && typeof m.b === 'number') {
      screenWidthPx = opts.width * Math.max(1e-6, Math.hypot(m.a, m.b));
    }
  }
  const mipIdx: 0 | 1 | 2 = screenWidthPx < 240 ? 0 : screenWidthPx < 480 ? 1 : 2;
  const pair = entry.getMip(mipIdx);

  const dayWeight = clamp((opts.sunUp + 0.12) / 0.32, 0, 1);
  const flipX = opts.sunRight > 0.02 ? -1 : 1;

  ctx.save();
  if (flipX < 0) ctx.scale(-1, 1);

  const hw = opts.width * 0.5;
  const hh = opts.height * 0.5;

  if (dayWeight < 0.99) {
    ctx.globalAlpha = opts.alpha * (1 - dayWeight * 0.85);
    ctx.drawImage(pair.night, -hw, -hh, opts.width, opts.height);
  }
  if (dayWeight > 0.01) {
    ctx.globalAlpha = opts.alpha * dayWeight;
    ctx.drawImage(pair.day, -hw, -hh, opts.width, opts.height);
  }

  ctx.restore();
}
