/**
 * 黑白线稿渲染层（Monochrome Outline Layer）
 *
 * 全游戏所有 Canvas 2D 绘制（零件、地形、天体、特效、地图、缩略图）统一经此层转换：
 *  - 一切颜色先被换算为亮度 L (0~1)，不再出现任何彩色；
 *  - 实体填充 = 纯黑（遮挡后方物体）+ 一圈白色轮廓线。**不做任何线条填色 / 排线 / 渐变上色**；
 *  - 零件上的渐变（圆柱五段光影、球体径向渐变）一律被当作平面，只留轮廓；
 *  - 只有真正的发光（加色混合或带透明的径向渐变：火焰、烟雾、大气辉光）保留柔和灰阶；
 *  - 描边 / 文字：灰阶提亮后绘制，保证黑底上清晰可读；
 *  - 铺满整屏的不透明底色（天空）一律变为纯黑。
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

function parseColor(
  input: string,
  origSet: (this: CanvasRenderingContext2D, v: string) => void,
  origGet: () => unknown
): RGBA {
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
    if (norm[0] === '#') {
      out = hexToRgba(norm);
    } else {
      const m2 = RGB_RE.exec(norm);
      if (m2) {
        out = [parseFloat(m2[1]), parseFloat(m2[2]), parseFloat(m2[3]), m2[4] !== undefined ? parseFloat(m2[4]) : 1];
      }
    }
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
        // 描边提亮：最暗的线也有 55% 亮度，亮线接近纯白
        const g = 0.55 + 0.45 * Math.sqrt(luminance(c));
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
    /** 真正的发光：保留柔和灰阶 */
    glow: boolean;
  }
  const readFill = (ctx: CanvasRenderingContext2D): FillInfo | null => {
    const st = origGetFill.call(ctx) as unknown;
    if (typeof st === 'string') {
      const c = parse(st);
      return { l: c[0] / 255, a: c[3], glow: false };
    }
    const g = st as TaggedGradient;
    if (g && g.__n) {
      const sumA = g.__sumA ?? 0;
      const meanA = sumA / g.__n;
      // 只有"径向 + 含透明色标"的渐变才是光晕；不透明的渐变（球体 / 圆柱光影）视为平面
      return {
        l: sumA > 0 ? (g.__sumLA ?? 0) / sumA : 0,
        a: meanA,
        glow: Boolean(g.__radial) && meanA < 0.88,
      };
    }
    return null;
  };

  const lineWidthFor = (m: DOMMatrix): number => {
    const s = Math.max(1e-6, Math.hypot(m.a, m.b));
    return (1.15 * dpr) / s;
  };

  // ---- 填充 = 纯黑遮挡 + 白色轮廓（不排线、不上灰） ----
  proto.fill = function (this: CanvasRenderingContext2D, ...args: unknown[]) {
    const info = readFill(this);
    const comp = this.globalCompositeOperation;
    const effA = (info?.a ?? 1) * this.globalAlpha;
    if (!info || info.glow || comp !== 'source-over' || effA < 0.34) {
      (origFill as (...a: unknown[]) => void).apply(this, args);
      return;
    }
    const m = this.getTransform();
    const path = args[0] instanceof Path2D ? (args[0] as Path2D) : undefined;
    const rule = (typeof args[0] === 'string' ? args[0] : args[1]) as CanvasFillRule | undefined;

    this.save();
    // 1) 纯黑底（遮挡后方物体）
    origSetFill.call(this, grayStr(0, info.a));
    if (path) (origFill as (p: Path2D, r?: CanvasFillRule) => void).call(this, path, rule);
    else (origFill as (r?: CanvasFillRule) => void).call(this, rule);
    // 2) 白色轮廓：亮面近白，暗面为中灰
    origSetStroke.call(this, grayStr(0.5 + 0.5 * Math.sqrt(info.l), Math.min(1, info.a)));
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
    if (big && !info.glow && comp === 'source-over') {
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
    if (info.glow || comp !== 'source-over' || pw < 3 || ph < 3) {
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
}
