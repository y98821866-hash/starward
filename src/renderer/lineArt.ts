/**
 * 黑白线稿渲染层（Monochrome Line-Art Layer）
 *
 * 全游戏所有 Canvas 2D 绘制（零件、地形、天体、特效、地图、缩略图）统一经此层转换：
 *  - 一切颜色先被换算为亮度 L (0~1)，不再出现任何彩色；
 *  - 填充 = 纯黑底 + 按亮度分 5 档的斜线排线（越亮线越密，最亮档为交叉网线）；
 *  - 每个填充形状外圈自动描一条白色轮廓线（亮度越高轮廓越白）；
 *  - 描边 / 文字：灰阶提亮后绘制，保证黑底上清晰可读；
 *  - 渐变光晕（径向渐变、加色混合发光）保留为平滑灰阶，用作火焰与大气辉光；
 *  - 铺满整屏的不透明底色（天空）一律变为纯黑。
 *
 * 排线图案按屏幕像素对齐并随零件原点平移，飞行中不会"游泳"闪烁。
 */

type RGBA = [number, number, number, number];

interface TaggedGradient extends CanvasGradient {
  __sumLA?: number;
  __sumA?: number;
  __n?: number;
  __radial?: boolean;
}

const colorCache = new Map<string, RGBA>();
let parseCtx: CanvasRenderingContext2D | null = null;
let installed = false;

function clamp01(v: number): number {
  return v < 0 ? 0 : v > 1 ? 1 : v;
}

function hexToRgba(hex: string): RGBA | null {
  const h = hex.slice(1);
  if (h.length === 3 || h.length === 4) {
    const r = parseInt(h[0] + h[0], 16);
    const g = parseInt(h[1] + h[1], 16);
    const b = parseInt(h[2] + h[2], 16);
    const a = h.length === 4 ? parseInt(h[3] + h[3], 16) / 255 : 1;
    return [r, g, b, a];
  }
  if (h.length === 6 || h.length === 8) {
    const r = parseInt(h.slice(0, 2), 16);
    const g = parseInt(h.slice(2, 4), 16);
    const b = parseInt(h.slice(4, 6), 16);
    const a = h.length === 8 ? parseInt(h.slice(6, 8), 16) / 255 : 1;
    return [r, g, b, a];
  }
  return null;
}

const RGB_RE = /^rgba?\(\s*([\d.]+)\s*[, ]\s*([\d.]+)\s*[, ]\s*([\d.]+)\s*(?:[,/]\s*([\d.]+%?))?\s*\)$/i;

function parseColor(input: string, origSet: (this: CanvasRenderingContext2D, v: string) => void, origGet: () => unknown): RGBA {
  const cached = colorCache.get(input);
  if (cached) return cached;
  let out: RGBA | null = null;
  const s = input.trim();
  if (s[0] === '#') out = hexToRgba(s);
  if (!out) {
    const m = RGB_RE.exec(s);
    if (m) {
      let a = 1;
      if (m[4] !== undefined) a = m[4].endsWith('%') ? parseFloat(m[4]) / 100 : parseFloat(m[4]);
      out = [parseFloat(m[1]), parseFloat(m[2]), parseFloat(m[3]), a];
    }
  }
  if (!out && parseCtx) {
    origSet.call(parseCtx, '#000000');
    origSet.call(parseCtx, s);
    const norm = String(origGet.call(parseCtx));
    out = norm[0] === '#' ? hexToRgba(norm) : (() => {
      const m2 = RGB_RE.exec(norm);
      return m2 ? ([parseFloat(m2[1]), parseFloat(m2[2]), parseFloat(m2[3]), m2[4] !== undefined ? parseFloat(m2[4]) : 1] as RGBA) : null;
    })();
  }
  const res: RGBA = out ?? [0, 0, 0, 1];
  if (colorCache.size > 4000) colorCache.clear();
  colorCache.set(input, res);
  return res;
}

function luminance(c: RGBA): number {
  return clamp01((0.299 * c[0] + 0.587 * c[1] + 0.114 * c[2]) / 255);
}

function grayStr(l: number, a: number): string {
  const g = Math.round(clamp01(l) * 255);
  return a >= 0.999 ? `rgb(${g},${g},${g})` : `rgba(${g},${g},${g},${Number(a.toFixed(3))})`;
}

/** 排线密度分档：0 无线 / 1 稀疏 / 2 中疏 / 3 中密 / 4 密 / 5 交叉网线 */
function levelOf(l: number): number {
  if (l < 0.07) return 0;
  if (l < 0.2) return 1;
  if (l < 0.4) return 2;
  if (l < 0.6) return 3;
  if (l < 0.8) return 4;
  return 5;
}

const LEVEL_SPEC: Record<number, { cell: number; alpha: number; cross: boolean }> = {
  1: { cell: 13, alpha: 0.34, cross: false },
  2: { cell: 9.5, alpha: 0.46, cross: false },
  3: { cell: 6.5, alpha: 0.6, cross: false },
  4: { cell: 4.8, alpha: 0.76, cross: false },
  5: { cell: 6.5, alpha: 0.82, cross: true },
};

const patternCache = new Map<number, CanvasPattern>();

function getPattern(ctx: CanvasRenderingContext2D, level: number, dpr: number): CanvasPattern | null {
  const key = level * 10 + dpr;
  const hit = patternCache.get(key);
  if (hit) return hit;
  const spec = LEVEL_SPEC[level];
  if (!spec) return null;
  const size = Math.max(3, Math.round(spec.cell * dpr));
  const tile = document.createElement('canvas');
  tile.width = size;
  tile.height = size;
  const t = tile.getContext('2d');
  if (!t) return null;
  t.strokeStyle = `rgba(255,255,255,${spec.alpha})`;
  t.lineWidth = Math.max(1, dpr * 0.85);
  t.lineCap = 'butt';
  const drawDiag = (flip: boolean) => {
    t.beginPath();
    const f = (x: number, y: number): [number, number] => (flip ? [size - x, y] : [x, y]);
    const segs: [number, number, number, number][] = [
      [-2, size + 2, size + 2, -2],
      [-size / 2 - 2, size / 2 + 2, size / 2 + 2, -size / 2 - 2],
      [size / 2 - 2, size * 1.5 + 2, size * 1.5 + 2, size / 2 - 2],
    ];
    for (const [x0, y0, x1, y1] of segs) {
      const [a0, b0] = f(x0, y0);
      const [a1, b1] = f(x1, y1);
      t.moveTo(a0, b0);
      t.lineTo(a1, b1);
    }
    t.stroke();
  };
  drawDiag(false);
  if (spec.cross) drawDiag(true);
  const pat = ctx.createPattern(tile, 'repeat');
  if (pat) patternCache.set(key, pat);
  return pat;
}

export function installLineArt(): void {
  if (installed) return;
  if (typeof window === 'undefined' || typeof CanvasRenderingContext2D === 'undefined') return;
  if (new URLSearchParams(window.location.search).get('color') === '1') return;
  installed = true;

  const proto = CanvasRenderingContext2D.prototype;
  const fillDesc = Object.getOwnPropertyDescriptor(proto, 'fillStyle')!;
  const strokeDesc = Object.getOwnPropertyDescriptor(proto, 'strokeStyle')!;
  const shadowDesc = Object.getOwnPropertyDescriptor(proto, 'shadowColor')!;
  const origSetFill = fillDesc.set!;
  const origGetFill = fillDesc.get!;
  const origSetStroke = strokeDesc.set!;
  const origGetStroke = strokeDesc.get!;
  const origSetShadow = shadowDesc.set!;
  const origFill = proto.fill;
  const origFillRect = proto.fillRect;
  const origFillText = proto.fillText;
  const origStroke = proto.stroke;
  const dpr = Math.max(1, Math.min(3, Math.round(window.devicePixelRatio || 1)));

  const pc = document.createElement('canvas');
  pc.width = 1;
  pc.height = 1;
  parseCtx = pc.getContext('2d');

  const parse = (c: string) => parseColor(c, origSetFill as never, origGetFill as never);

  // ---- 颜色赋值：统一换算为灰度 ----
  Object.defineProperty(proto, 'fillStyle', {
    configurable: true,
    enumerable: true,
    get: fillDesc.get,
    set(v: unknown) {
      if (typeof v === 'string') {
        const c = parse(v);
        origSetFill.call(this, grayStr(luminance(c), c[3]));
      } else {
        origSetFill.call(this, v as never);
      }
    },
  });
  Object.defineProperty(proto, 'strokeStyle', {
    configurable: true,
    enumerable: true,
    get: strokeDesc.get,
    set(v: unknown) {
      if (typeof v === 'string') {
        const c = parse(v);
        const g = 0.4 + 0.6 * Math.sqrt(luminance(c));
        origSetStroke.call(this, grayStr(g, c[3]));
      } else {
        origSetStroke.call(this, v as never);
      }
    },
  });
  Object.defineProperty(proto, 'shadowColor', {
    configurable: true,
    enumerable: true,
    get: shadowDesc.get,
    set(v: string) {
      const c = parse(v);
      origSetShadow.call(this, grayStr(0.5 + 0.5 * Math.sqrt(luminance(c)), c[3]));
    },
  });

  // ---- 渐变：色标灰度化并统计平均亮度 / 透明度 ----
  const gradProto = CanvasGradient.prototype as unknown as {
    addColorStop: (o: number, c: string) => void;
  };
  const origAddStop = gradProto.addColorStop;
  gradProto.addColorStop = function (this: TaggedGradient, offset: number, color: string) {
    const c = parse(color);
    const l = luminance(c);
    this.__sumLA = (this.__sumLA ?? 0) + l * c[3];
    this.__sumA = (this.__sumA ?? 0) + c[3];
    this.__n = (this.__n ?? 0) + 1;
    origAddStop.call(this, offset, grayStr(l, c[3]));
  };
  const origRadial = proto.createRadialGradient;
  proto.createRadialGradient = function (this: CanvasRenderingContext2D, ...a: [number, number, number, number, number, number]) {
    const g = origRadial.apply(this, a) as TaggedGradient;
    g.__radial = true;
    return g;
  };
  if (proto.createConicGradient) {
    const origConic = proto.createConicGradient;
    proto.createConicGradient = function (this: CanvasRenderingContext2D, ...a: [number, number, number]) {
      const g = origConic.apply(this, a) as TaggedGradient;
      g.__radial = true;
      return g;
    };
  }

  interface FillInfo {
    l: number;
    a: number;
    smooth: boolean;
  }
  const readFill = (ctx: CanvasRenderingContext2D): FillInfo | null => {
    const st = origGetFill.call(ctx) as unknown;
    if (typeof st === 'string') {
      const c = parse(st);
      return { l: c[0] / 255, a: c[3], smooth: false };
    }
    const g = st as TaggedGradient;
    if (g && g.__n) {
      const sumA = g.__sumA ?? 0;
      return {
        l: sumA > 0 ? (g.__sumLA ?? 0) / sumA : 0,
        a: sumA / g.__n,
        smooth: Boolean(g.__radial),
      };
    }
    return null;
  };

  const lineWidthFor = (m: DOMMatrix): number => {
    const s = Math.max(1e-6, Math.hypot(m.a, m.b));
    return (1.15 * dpr) / s;
  };

  // ---- 填充 = 黑底 + 排线 + 白色轮廓 ----
  proto.fill = function (this: CanvasRenderingContext2D, ...args: unknown[]) {
    const info = readFill(this);
    const comp = this.globalCompositeOperation;
    const effA = (info?.a ?? 1) * this.globalAlpha;
    if (!info || info.smooth || comp !== 'source-over' || effA < 0.34) {
      (origFill as (...a: unknown[]) => void).apply(this, args);
      return;
    }
    const m = this.getTransform();
    const path = args[0] instanceof Path2D ? (args[0] as Path2D) : undefined;
    const rule = (typeof args[0] === 'string' ? args[0] : args[1]) as CanvasFillRule | undefined;
    const doFill = () => {
      if (path) (origFill as (p: Path2D, r?: CanvasFillRule) => void).call(this, path, rule);
      else (origFill as (r?: CanvasFillRule) => void).call(this, rule);
    };

    // 探测覆盖面积：命中 >= 7/9 视为整屏背景（不排线）；>= 3/9 视为大面积（疏线、暗轮廓）
    let isBackdrop = false;
    let isLarge = false;
    const cv = this.canvas as HTMLCanvasElement | undefined;
    if (cv && cv.width > 0 && info.l > 0.04) {
      const test = (fx: number, fy: number): boolean => {
        const px = fx * cv.width;
        const py = fy * cv.height;
        return path ? this.isPointInPath(path, px, py, rule) : this.isPointInPath(px, py, rule);
      };
      if (test(0.5, 0.5) || test(0.5, 0.88)) {
        let hit = 0;
        for (const fy of [0.1, 0.5, 0.9]) {
          for (const fx of [0.1, 0.5, 0.9]) {
            if (test(fx, fy)) hit++;
          }
        }
        isBackdrop = hit >= 7;
        isLarge = hit >= 3;
      }
    }

    this.save();
    // 1) 纯黑底
    origSetFill.call(this, grayStr(0, info.a));
    doFill();
    // 2) 排线（铺满整屏的背景形状只留黑底与轮廓；大面积形状用疏线）
    let level = isBackdrop ? 0 : levelOf(info.l);
    if (isLarge && level > 2) level = 2;
    if (isLarge && level === 2) level = 1;
    if (level > 0) {
      const pat = getPattern(this, level, dpr);
      if (pat) {
        try {
          pat.setTransform(m.inverse().multiply(new DOMMatrix().translate(m.e, m.f)));
        } catch {
          /* 不可逆矩阵：跳过排线 */
        }
        origSetFill.call(this, pat as never);
        doFill();
      }
    }
    // 3) 白色轮廓：亮面近白，中暗面收敛为中灰，大面积形状更暗
    const outlineBase = isLarge ? 0.26 + 0.5 * info.l : 0.3 + 0.7 * info.l;
    origSetStroke.call(this, grayStr(Math.min(1, outlineBase), Math.min(1, info.a)));
    this.lineWidth = lineWidthFor(m);
    this.lineJoin = 'round';
    this.setLineDash([]);
    if (path) (origStroke as (p: Path2D) => void).call(this, path);
    else (origStroke as () => void).call(this);
    this.restore();
  } as typeof proto.fill;

  proto.fillRect = function (this: CanvasRenderingContext2D, x: number, y: number, w: number, h: number) {
    const info = readFill(this);
    if (!info) {
      origFillRect.call(this, x, y, w, h);
      return;
    }
    const m = this.getTransform();
    const pw = Math.hypot(m.a, m.b) * Math.abs(w);
    const ph = Math.hypot(m.c, m.d) * Math.abs(h);
    const cv = this.canvas as HTMLCanvasElement;
    const big = Boolean(cv) && pw >= cv.width * 0.7 && ph >= cv.height * 0.7;
    const comp = this.globalCompositeOperation;
    if (big && !info.smooth && comp === 'source-over') {
      // 整屏底色：不透明 / 偏暗 → 纯黑；亮色半透明 → 视作闪光，保留灰阶
      if (info.a * this.globalAlpha >= 0.95 || info.l < 0.35) {
        this.save();
        origSetFill.call(this, grayStr(0, Math.min(1, info.a)));
        origFillRect.call(this, x, y, w, h);
        this.restore();
        return;
      }
      origFillRect.call(this, x, y, w, h);
      return;
    }
    if (info.smooth || comp !== 'source-over' || pw < 3 || ph < 3) {
      origFillRect.call(this, x, y, w, h);
      return;
    }
    const p = new Path2D();
    p.rect(x, y, w, h);
    this.fill(p);
  };

  // ---- 文字：提亮到白系灰阶 ----
  proto.fillText = function (this: CanvasRenderingContext2D, ...a: [string, number, number, number?]) {
    const st = origGetFill.call(this) as unknown;
    if (typeof st === 'string') {
      const c = parse(st);
      const g = 0.5 + 0.5 * Math.pow(c[0] / 255, 0.7);
      origSetFill.call(this, grayStr(g, c[3]));
      (origFillText as (...x: unknown[]) => void).apply(this, a);
      origSetFill.call(this, st);
    } else {
      (origFillText as (...x: unknown[]) => void).apply(this, a);
    }
  } as typeof proto.fillText;

  // 供 getStrokeStyle 读取的占位引用（避免 tree-shake 警告）
  void origGetStroke;
}
