/**
 * 真实气象体积云与湍流烟云程序化图集生成器（Procedural Volumetric Cloud & Smoke Atlas）
 *
 * 核心物理与美术建模：
 *  1. 256×256 高采样无缝周期低频噪声场（4 周期三次样条梯度噪声 + 多尺度反转 Worley 圆润云泡场），
 *     彻底杜绝高频砂砾噪点，保证每一团云泡边缘都是圆润自然的花椰菜弧线与丝滑雾缕；
 *  2. 内部三维云泡浮雕法线光照（3D Billowing Lobe Normal Relief）+ 宏观 Beer-Lambert 光程自阴影：
 *     不仅云冠外缘有银白透光边，云体内部也浮现出层层叠叠、前亮后暗的立体对流云泡簇，彻底告别扁平灰纸片；
 *  3. 四类真实气象云属 + 无缝翻滚浓烟团：
 *     - cumulus（积云/浓积云）：非对称迎风高耸主云塔 + 顺风绵延台地副云簇 + 露点凝结平缓暗底；
 *     - stratocumulus（层积云）：横向交错起伏的波状层云辊席与透光云隙；
 *     - altocumulus（高积云）：成群结队、每朵独立受光的圆润瓦块/鱼鳞状小云絮群（Mackerel Sky）；
 *     - cirrus（钩卷云/毛卷云）：高空急流流线场拉出的丝绸羽毛状长冰晶纤维束与上翘冰晶钩头；
 *     - smokePuff（湍流浓烟团）：中心饱满、左上迎光右下沉稳的花瓣状涡旋烟团，多团叠加无缝融合成翻滚烟柱。
 */

export type CloudGenus = 'cumulus' | 'stratocumulus' | 'altocumulus' | 'cirrus';

export interface CloudSpritePair {
  width: number;
  height: number;
  day: HTMLCanvasElement;
  night: HTMLCanvasElement;
}

export interface SmokeSpriteSet {
  size: number;
  bright: HTMLCanvasElement;
  dark: HTMLCanvasElement;
  /** 5 档连续灰度体积烟团 (0: 爆炸炭黑浓烟 -> 4: 高热洁白蒸汽烟)，平滑交叉混合零跳变 */
  levels: HTMLCanvasElement[];
}

interface CloudAtlasCache {
  clouds: Record<CloudGenus, CloudSpritePair[]>;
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

interface NoiseTables {
  perlin: Float32Array;
  worleyMacro: Float32Array; // 5x5 大尺度圆润对流云泡
  worleyMed: Float32Array;   // 9x9 中尺度花椰菜云瓣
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
      // 球冠剖面 sqrt(max(0, 1 - r^2)) 赋予每个细胞真正饱满的半球云泡体积，而非尖锥！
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
    perlin: buildPeriodicPerlin(rng, 4), // 低基础频率 (4 周期 / 256px = 每周期 64px)，超丝滑无砂砾感！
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
  // 4 种极具自然不对称动势的真实积云构型 + 微脱离伴生碎云絮 (Fractus wisps)
  if (variantIdx % 4 === 0) {
    return [
      { cx: -0.24, cy: -0.26, rx: 0.33, ry: 0.54, weight: 1.08 },
      { cx: -0.1, cy: -0.4, rx: 0.24, ry: 0.38, weight: 0.98 },
      { cx: -0.48, cy: 0.04, rx: 0.31, ry: 0.35, weight: 0.88 },
      { cx: 0.14, cy: -0.05, rx: 0.35, ry: 0.43, weight: 0.94 },
      { cx: 0.42, cy: 0.11, rx: 0.36, ry: 0.33, weight: 0.86 },
      { cx: 0.66, cy: 0.24, rx: 0.25, ry: 0.2, weight: 0.68 },
      { cx: -0.72, cy: 0.24, rx: 0.2, ry: 0.16, weight: 0.52 }, // 左侧伴生碎云絮
      { cx: 0.54, cy: -0.22, rx: 0.17, ry: 0.15, weight: 0.48 }, // 右上飘散小云絮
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

function bakeCloudSpritePair(
  width: number,
  height: number,
  genus: CloudGenus,
  variantIdx: number
): CloudSpritePair {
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
      // 成排波状云辊，中间偶留呼吸感云隙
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

  const density = new Float32Array(width * height);
  // 额外记录三维云泡高度场 relief(x, y)，用于计算云朵肚子内部层层叠叠的前景云泡三维球面受光！
  const reliefField = new Float32Array(width * height);

  for (let py = 0; py < height; py++) {
    const v = (py / (height - 1)) * 2 - 1; // -1 顶 -> +1 底
    for (let px = 0; px < width; px++) {
      const u = (px / (width - 1)) * 2 - 1; // -1 左 -> +1 右
      const idx = py * width + px;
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

        // 平缓微起伏露点凝结高度底面
        const baseWave = (fbmPerlin(tbl, nu * 1.1, offV, 2) - 0.5) * 0.1;
        const baseLine = (genus === 'cumulus' ? 0.45 : 0.4) + baseWave;
        const baseMask = 1 - smoothstep(baseLine - 0.1, baseLine + 0.2, v);
        const edgeFade = smoothstep(1.0, 0.76, Math.abs(u)) * smoothstep(1.0, 0.8, Math.abs(v));

        const env = field * baseMask * edgeFade;
        if (env > 0.008) {
          relief = billowingRelief(tbl, nu + warpX * 0.65, nv + warpY * 0.65);
          // 中高频花椰菜圆瓣雕刻场：让外轮廓呈现出清晰的团簇状花椰菜圆弧与局部飘散碎絮，而非光滑模糊橡皮泥边！
          const edgeCauliflower =
            sampleTable(tbl.worleyMed, nu * 1.45 + warpX * 0.8, nv * 1.45 + warpY * 0.8) * 0.58 +
            sampleTable(tbl.worleyMed, nu * 2.7 - warpY * 0.6, nv * 2.7 + warpX * 0.6) * 0.24 +
            fbmPerlin(tbl, nu * 2.9, nv * 2.9, 3) * 0.18;
          const erode = genus === 'cumulus' ? 0.58 : 0.6;
          const carved = (env - (1 - edgeCauliflower) * erode) / (1 - erode * 0.55);
          // 云顶对流边缘凝实清晰 (sharpness 0.52)，云底与下风边缘渐柔 (0.82)
          const topSharp = 0.48 + 0.34 * clamp((v + 0.5) * 0.8, 0, 1);
          rho = smoothstep(0.04, topSharp, carved);
        }
      } else if (genus === 'altocumulus') {
        // 真实鱼鳞云 / 瓦块状高积云群（Mackerel Sky）：每颗细胞是一朵直径 ~28px 的圆润独立小云絮，成排分布！
        const nu = u * 0.75 + offU;
        const nv = v * 0.52 + offV;
        const warpX = (fbmPerlin(tbl, nu * 0.8, nv * 0.8, 2) - 0.5) * 0.16;
        const warpY = (fbmPerlin(tbl, nu * 0.8 + 1.9, nv * 0.8 + 3.1, 2) - 0.5) * 0.16;

        // 群落大包络（自然不规则云群轮廓，而非硬椭圆）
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
          // 细胞间隙自然透出黑色夜空，形成成群排列的圆润鱼鳞云块！
          rho = smoothstep(0.34, 0.78, relief * (0.35 + 0.65 * flockEnv)) * flockEnv * 0.92;
        }
      } else {
        // 真实高空羽毛卷云 / 钩卷云（Cirrus Uncinus / Fibratus）：丝绸般连贯弯曲的长冰晶纤维束！
        const bendDir = variantIdx % 2 === 0 ? 1 : -1;
        // 顺高空急流风切变的优雅弧形流线坐标
        const streamBend = 0.24 * Math.sin(u * 1.9 + offU) + bendDir * 0.18 * u * u;
        const vLocal = v - streamBend;
        // 抛物线冰晶沉降拖尾剪切：越往下沉被风吹得越远
        const fallShear = bendDir * 0.48 * Math.pow(clamp((vLocal + 0.55) * 0.75, 0, 1.4), 1.7);
        const su = u + fallShear;

        // 极低横向频率 + 适中纵向频率 = 丝滑修长的羽毛长纤维（彻底告别砂砾点！）
        const fu = su * 0.26 + offU;
        const fv = vLocal * 1.45 + offV;
        const flowWarp = (fbmPerlin(tbl, fu * 1.2, fv * 0.45, 3) - 0.5) * 0.32;

        // 脊状丝缕函数 (Ridged silky strands)
        const s1 = 1 - Math.abs(2 * sampleTable(tbl.perlin, fu, fv + flowWarp) - 1);
        const s2 = 1 - Math.abs(2 * sampleTable(tbl.perlin, fu * 1.85 + 0.31, fv * 1.9 + flowWarp * 1.4) - 1);
        const strands = Math.pow(s1, 1.55) * 0.64 + Math.pow(s2, 1.75) * 0.36;

        // 钩卷云上翘冰晶母云簇头 (Uncinus hook tuft)
        const hookU = (u + bendDir * 0.44) * 2.2;
        const hookV = (vLocal + 0.2) * 2.6;
        const hookTuft = Math.exp(-(hookU * hookU + hookV * hookV)) * 0.54;

        // 每缕冰晶纤维具有各自不同的起止长度，彻底消除左右两端齐刷刷的排笔切口！
        const tipStagger = (sampleTable(tbl.perlin, offU + 0.4, fv * 0.85) - 0.5) * 0.46;
        const staggeredAbsU = Math.abs(u + tipStagger);
        const ribbonMask =
          Math.exp(-Math.pow(vLocal * 2.25, 2)) *
          smoothstep(0.98, 0.42, staggeredAbsU) *
          smoothstep(1.0, 0.86, Math.abs(u)) *
          smoothstep(1.0, 0.78, Math.abs(v));

        relief = strands;
        const raw = ribbonMask * (strands * 0.94 + hookTuft);
        rho = smoothstep(0.18, 0.74, raw) * 0.84;
      }

      density[idx] = rho;
      reliefField[idx] = relief * smoothstep(0, 0.35, rho);
    }
  }

  // 第二遍：宏观 Beer-Lambert 光程透射 + 内部三维云泡表面法线受光（3D Lobe Relief Shading）！
  const dayCanvas = document.createElement('canvas');
  dayCanvas.width = width;
  dayCanvas.height = height;
  const nightCanvas = document.createElement('canvas');
  nightCanvas.width = width;
  nightCanvas.height = height;

  const dayCtx = dayCanvas.getContext('2d')!;
  const nightCtx = nightCanvas.getContext('2d')!;
  const dayImg = dayCtx.createImageData(width, height);
  const nightImg = nightCtx.createImageData(width, height);
  const dData = dayImg.data;
  const nData = nightImg.data;

  // 太阳默认从左上方照射 (-0.68, -0.73)
  const raySteps = [3, 7, 13, 22, 34, 48];
  const ldx = -0.68;
  const ldy = -0.73;

  for (let py = 0; py < height; py++) {
    const heightRatio = 1 - py / Math.max(1, height - 1);
    for (let px = 0; px < width; px++) {
      const idx = py * width + px;
      const rho = density[idx];
      if (rho <= 0.004) continue;

      // 1) 宏观云体自阴影光程积分
      let opticalDepth = 0;
      for (let s = 0; s < raySteps.length; s++) {
        const dist = raySteps[s];
        const sx = Math.round(px + ldx * dist);
        const sy = Math.round(py + ldy * dist);
        if (sx >= 0 && sx < width && sy >= 0 && sy < height) {
          opticalDepth += density[sy * width + sx] * (0.11 + s * 0.035);
        }
      }

      // 2) 云体肚子内部三维云泡球面浮雕法线受光（消除内部死灰平涂，雕出层层叠叠的前景亮白翻滚云团！）
      const xPrev = Math.max(0, px - 2);
      const xNext = Math.min(width - 1, px + 2);
      const yPrev = Math.max(0, py - 2);
      const yNext = Math.min(height - 1, py + 2);
      const dRdx = (reliefField[py * width + xNext] - reliefField[py * width + xPrev]) * 2.4;
      const dRdy = (reliefField[yNext * width + px] - reliefField[yPrev * width + px]) * 2.4;
      // 表面法线 N = (-dRdx, -dRdy, 0.55) 与左上前向太阳光 L = (-ldx_out, -ldy_out, 0.62) = (+0.54, +0.58, 0.61) 点积 -> 等等：
      // 屏幕坐标 px 向右增大、py 向下增大；太阳在左上方，即外法线指向左上方 (-0.54, -0.58, +0.61) 时迎光！
      // 当云泡左上方坡面时，relief 往右下方增大 (dRdx > 0, dRdy > 0)，所以外法线 (-dRdx, -dRdy) 指向左上方 -> -dRdx*(-0.54) + -dRdy*(-0.58) = +0.54*dRdx + 0.58*dRdy > 0！
      const nx = -dRdx;
      const ny = -dRdy;
      const nz = 0.58;
      const nLen = Math.hypot(nx, ny, nz);
      const lobeNdotL = clamp((nx * -0.54 + ny * -0.58 + nz * 0.61) / nLen, 0, 1);

      const beerPrimary = Math.exp(-2.65 * opticalDepth);
      const beerMulti = 0.42 * Math.exp(-0.72 * opticalDepth);
      const macroTrans = Math.max(beerPrimary, beerMulti);
      const silverRim = Math.exp(-opticalDepth * 3.8) * (1 - rho * 0.35) * 0.24;

      // 增强安塞尔·亚当斯式黑白风光摄影动态对比：迎光云冠纯净银白 (0.98)，背光褶皱深邃立体，平底凝重炭灰 (0.16~0.28)！
      const baseDarken = smoothstep(0.05, 0.48, heightRatio);
      const skyAmbient = 0.12 + 0.16 * baseDarken;

      let lumDay: number;
      if (genus === 'cirrus') {
        lumDay = clamp(0.74 + 0.26 * (macroTrans * 0.6 + lobeNdotL * 0.4), 0, 1);
      } else {
        const lobeContrast = Math.pow(lobeNdotL, 1.35);
        const directLit = (macroTrans * 0.54 + lobeContrast * 0.46) * (0.32 + 0.68 * baseDarken);
        lumDay = clamp(skyAmbient + directLit * 0.76 + silverRim, 0.13, 0.99);
      }

      const lumNight =
        genus === 'cirrus'
          ? clamp(0.22 + 0.16 * macroTrans, 0, 0.42)
          : clamp(0.05 + baseDarken * 0.08 + (macroTrans * 0.6 + lobeNdotL * 0.4) * 0.21, 0.04, 0.35);

      const alpha =
        genus === 'cirrus'
          ? clamp(Math.pow(rho, 1.05) * 0.86, 0, 0.84)
          : clamp(Math.pow(rho, 0.85) * 0.94, 0, 0.95);

      const gDay = Math.round(lumDay * 255);
      const gNight = Math.round(lumNight * 255);
      const aByte = Math.round(alpha * 255);
      const p4 = idx * 4;

      dData[p4] = gDay;
      dData[p4 + 1] = gDay;
      dData[p4 + 2] = gDay;
      dData[p4 + 3] = aByte;

      nData[p4] = gNight;
      nData[p4 + 1] = gNight;
      nData[p4 + 2] = gNight;
      nData[p4 + 3] = aByte;
    }
  }

  dayCtx.putImageData(dayImg, 0, 0);
  nightCtx.putImageData(nightImg, 0, 0);
  return { width, height, day: dayCanvas, night: nightCanvas };
}

function bakeSmokePuffSprite(size: number, variantIdx: number): SmokeSpriteSet {
  const tbl = getNoiseTables();
  const rng = mulberry32(0x27d4eb2f ^ (variantIdx * 4099));
  const offU = rng() * 5;
  const offV = rng() * 5;

  // 中心浑厚球核 + 6 瓣不对称外翻浓烟花椰菜团（中心实心饱满，绝不形成空心肥皂泡亮圈！）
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

  const density = new Float32Array(size * size);
  const relief = new Float32Array(size * size);

  for (let py = 0; py < size; py++) {
    const v = (py / (size - 1)) * 2 - 1;
    for (let px = 0; px < size; px++) {
      const u = (px / (size - 1)) * 2 - 1;
      const r = Math.hypot(u, v);
      if (r >= 0.98) continue;

      const nu = u * 0.54 + offU;
      const nv = v * 0.54 + offV;
      const warpX = (fbmPerlin(tbl, nu, nv, 3) - 0.5) * 0.26;
      const warpY = (fbmPerlin(tbl, nu + 1.7, nv + 2.9, 3) - 0.5) * 0.26;

      const billow = billowingRelief(tbl, nu * 1.1 + warpX * 0.6, nv * 1.1 + warpY * 0.6);
      // 用花椰菜场与多瓣包络扰动等效半径，配合纯高斯无平台软核衰减，彻底消除马赫带硬币外环！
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
      const rho = clamp(Math.exp(-3.1 * rEff * rEff) * boundaryZero * (0.68 + 0.42 * billow), 0, 1);

      const idx = py * size + px;
      const domeHeight = Math.sqrt(Math.max(0, 1 - Math.min(1, r * r)));
      density[idx] = rho;
      relief[idx] = (domeHeight * 0.55 + billow * 0.45) * rho;
    }
  }

  const levelSpecs: [number, number][] = [
    [0.06, 0.24], // 0: 大气爆炸炭黑灰浓烟
    [0.12, 0.43], // 1: 深灰扬尘/浓烟
    [0.17, 0.58], // 2: 中灰扩散冷却烟
    [0.22, 0.72], // 3: 亮银尾烟
    [0.26, 0.74], // 4: 高热洁白蒸汽白烟
  ];
  const levels = levelSpecs.map(() => {
    const cv = document.createElement('canvas');
    cv.width = size;
    cv.height = size;
    return cv;
  });
  const levelCtxs = levels.map((cv) => cv.getContext('2d')!);
  const levelImgs = levelCtxs.map((c) => c.createImageData(size, size));

  for (let py = 0; py < size; py++) {
    const v = (py / (size - 1)) * 2 - 1;
    for (let px = 0; px < size; px++) {
      const u = (px / (size - 1)) * 2 - 1;
      const idx = py * size + px;
      const rho = density[idx];
      if (rho <= 0.006) continue;

      const xPrev = Math.max(0, px - 2);
      const xNext = Math.min(size - 1, px + 2);
      const yPrev = Math.max(0, py - 2);
      const yNext = Math.min(size - 1, py + 2);
      const dHdx = (relief[py * size + xNext] - relief[py * size + xPrev]) * 1.9;
      const dHdy = (relief[yNext * size + px] - relief[yPrev * size + px]) * 1.9;
      const nx = -dHdx;
      const ny = -dHdy;
      const nz = 0.65;
      const nLen = Math.hypot(nx, ny, nz);
      const ndotl = clamp((nx * -0.52 + ny * -0.58 + nz * 0.63) / nLen, 0, 1);

      const coreWarmth = 0.68 + 0.32 * smoothstep(0.0, 0.7, rho);
      const hemiShade = clamp(0.58 - 0.24 * u - 0.28 * v, 0.14, 0.96);
      const lit = (ndotl * 0.56 + hemiShade * 0.44) * coreWarmth;
      // 无平台纯光滑高斯体积切片 Alpha，多团重叠积分为浑然一体的翻滚浓烟云柱，彻底杜绝硬币环边！
      const alpha = clamp(rho * 0.62, 0, 0.62);
      const ab = Math.round(alpha * 255);
      const p4 = idx * 4;

      for (let li = 0; li < levelSpecs.length; li++) {
        const [baseLum, gainLum] = levelSpecs[li];
        const lum = clamp(baseLum + lit * gainLum, baseLum * 0.7, 0.99);
        const gByte = Math.round(lum * 255);
        const arr = levelImgs[li].data;
        arr[p4] = gByte;
        arr[p4 + 1] = gByte;
        arr[p4 + 2] = gByte;
        arr[p4 + 3] = ab;
      }
    }
  }

  for (let li = 0; li < levels.length; li++) {
    levelCtxs[li].putImageData(levelImgs[li], 0, 0);
  }
  return { size, bright: levels[4], dark: levels[1], levels };
}

/**
 * 懒加载获取全局程序化体积云与湍流烟云图集（Node/Vitest 无 DOM 环境下安全返回 null 并由调用方优雅回退）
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
        cumulus: [0, 1, 2, 3].map((i) => bakeCloudSpritePair(256, 144, 'cumulus', i)),
        stratocumulus: [0, 1, 2].map((i) => bakeCloudSpritePair(320, 112, 'stratocumulus', i)),
        altocumulus: [0, 1].map((i) => bakeCloudSpritePair(256, 112, 'altocumulus', i)),
        cirrus: [0, 1, 2].map((i) => bakeCloudSpritePair(320, 96, 'cirrus', i)),
      },
      smokePuffs: [0, 1, 2, 3].map((i) => bakeSmokePuffSprite(128, i)),
    };
    return cachedAtlas;
  } catch {
    return null;
  }
}

/**
 * 在当前坐标系中心 (0, 0) 绘制一朵带昼夜平滑过渡与真实太阳受光方位的体积云
 * 局部空间约定：+X 向右（顺时针切向），-Y 向上（指向当地天顶）
 */
export function drawVolumetricCloudSprite(
  ctx: CanvasRenderingContext2D,
  opts: {
    genus: CloudGenus;
    variantSeed: number;
    width: number;
    height: number;
    alpha: number;
    /** 当地太阳向上分量 (>0 白昼, <0 黑夜) */
    sunUp: number;
    /** 当地太阳向右分量 (>0 太阳在右侧 -> 水平翻转贴图使右侧迎光发亮) */
    sunRight: number;
  }
): void {
  if (opts.alpha <= 0.008) return;
  const atlas = getProceduralCloudAtlas();

  if (!atlas) {
    // 无 DOM 测试环境轻量径向发光降级（不触发 lineArt 轮廓描边）
    const r = Math.max(1, opts.width * 0.45);
    const g = ctx.createRadialGradient(0, 0, r * 0.08, 0, 0, r);
    g.addColorStop(0, `rgba(235, 235, 235, ${Math.min(0.8, opts.alpha)})`);
    g.addColorStop(1, 'rgba(180, 180, 180, 0)');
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
  const pair = list[Math.abs(opts.variantSeed) % list.length];
  // 昼夜平滑权重：太阳高度角 -7° -> +11° 丝滑过渡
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
