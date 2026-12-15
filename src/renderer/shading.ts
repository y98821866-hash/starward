import {
  MATERIAL_PALETTES,
  MaterialId,
  MaterialPalette,
  RESOURCES,
  TankSkinId,
} from '../types';

export function hexToRgba(hex: string, alpha: number): string {
  const clean = hex.replace('#', '');
  const num = parseInt(clean.length === 3
    ? clean.split('').map((c) => c + c).join('')
    : clean, 16);
  const r = (num >> 16) & 255;
  const g = (num >> 8) & 255;
  const b = num & 255;
  return `rgba(${r}, ${g}, ${b}, ${Math.max(0, Math.min(1, alpha))})`;
}

// 为旧版 iPadOS Safari (< 15.4) 自动补齐 CanvasRenderingContext2D.prototype.roundRect，彻底杜绝黑屏崩溃！
if (
  typeof CanvasRenderingContext2D !== 'undefined' &&
  typeof CanvasRenderingContext2D.prototype.roundRect !== 'function'
) {
  CanvasRenderingContext2D.prototype.roundRect = function (
    x: number,
    y: number,
    w: number,
    h: number,
    radii?: number | DOMPointInit | (number | DOMPointInit)[]
  ) {
    const rawR = Array.isArray(radii) ? radii[0] : radii;
    const rNum = typeof rawR === 'number' ? rawR : 0;
    const r = Math.max(0, Math.min(rNum, Math.abs(w) / 2, Math.abs(h) / 2));
    this.moveTo(x + r, y);
    this.arcTo(x + w, y, x + w, y + h, r);
    this.arcTo(x + w, y + h, x, y + h, r);
    this.arcTo(x, y + h, x, y, r);
    this.arcTo(x, y, x + w, y, r);
    this.closePath();
    return this;
  };
}

export function lerpHexColor(hexA: string, hexB: string, t: number): string {
  const u = Math.max(0, Math.min(1, t));
  const a = parseInt(hexA.replace('#', ''), 16);
  const b = parseInt(hexB.replace('#', ''), 16);
  const ar = (a >> 16) & 255;
  const ag = (a >> 8) & 255;
  const ab = a & 255;
  const br = (b >> 16) & 255;
  const bg = (b >> 8) & 255;
  const bb = b & 255;
  const r = Math.round(ar + (br - ar) * u);
  const g = Math.round(ag + (bg - ag) * u);
  const bl = Math.round(ab + (bb - ab) * u);
  return `#${((1 << 24) + (r << 16) + (g << 8) + bl).toString(16).slice(1)}`;
}

/**
 * 01 文档 2.1 节：圆柱五段光线性渐变
 * 从左 (0.0) 到右 (1.0)：
 * 0.00-0.04 暗部->阴影 | 0.04-0.18 阴影->基色 | 0.18-0.34 高光带(峰值 0.26) | 0.34-0.62 基色 | 0.62-0.92 基色->阴影 | 0.92-1.00 阴影->暗部
 * 注意：镜像零件在调用本函数时同样从屏幕/零件局部左边缘到右边缘生成，确保左上光源绝对不翻转！
 */
export function createCylinderFiveBandGradient(
  ctx: CanvasRenderingContext2D,
  xLeft: number,
  width: number,
  material: MaterialId | MaterialPalette
): CanvasGradient {
  const pal: MaterialPalette =
    typeof material === 'string' ? MATERIAL_PALETTES[material] : material;
  const w = Math.max(0.001, width);
  const grad = ctx.createLinearGradient(xLeft, 0, xLeft + w, 0);
  grad.addColorStop(0.0, pal.dark);
  grad.addColorStop(0.04, pal.shadow);
  grad.addColorStop(0.18, pal.base);
  grad.addColorStop(0.26, pal.highlight);
  grad.addColorStop(0.34, pal.base);
  grad.addColorStop(0.62, pal.base);
  grad.addColorStop(0.92, pal.shadow);
  grad.addColorStop(1.0, pal.dark);
  return grad;
}

/** 球体径向渐变，光心在归一化 (0.35, 0.30) 处（注意 Canvas 局部 y 向上时，上方为 +y，屏幕向下时按坐标系调整） */
export function createSphereRadialGradient(
  ctx: CanvasRenderingContext2D,
  cx: number,
  cy: number,
  radius: number,
  material: MaterialId | MaterialPalette,
  yUp = true
): CanvasGradient {
  const pal: MaterialPalette =
    typeof material === 'string' ? MATERIAL_PALETTES[material] : material;
  const r = Math.max(0.001, radius);
  const lx = cx - 0.3 * r;
  const ly = yUp ? cy + 0.4 * r : cy - 0.4 * r;
  const grad = ctx.createRadialGradient(lx, ly, r * 0.06, cx, cy, r);
  grad.addColorStop(0.0, pal.highlight);
  grad.addColorStop(0.35, pal.base);
  grad.addColorStop(0.78, pal.shadow);
  grad.addColorStop(1.0, pal.dark);
  return grad;
}

/** 绘制圆柱/圆台外轮廓 1px 暗部边 + 最右侧 1px 18% 白色边缘光（01 文档 2.1 & 2.3 节） */
export function strokePartContourAndRimLight(
  ctx: CanvasRenderingContext2D,
  rightEdgeTop: [number, number],
  rightEdgeBottom: [number, number],
  material: MaterialId,
  pxPerMeter: number
): void {
  const pal = MATERIAL_PALETTES[material];
  const onePx = 1 / Math.max(1, pxPerMeter);

  ctx.save();
  ctx.lineWidth = onePx;
  ctx.strokeStyle = hexToRgba(pal.dark, 0.7);
  ctx.stroke();

  // 最右 1px 加 18% 白色边缘光，把船体和黑色太空分开
  ctx.beginPath();
  ctx.moveTo(rightEdgeTop[0] - onePx * 0.5, rightEdgeTop[1]);
  ctx.lineTo(rightEdgeBottom[0] - onePx * 0.5, rightEdgeBottom[1]);
  ctx.strokeStyle = 'rgba(255, 255, 255, 0.18)';
  ctx.lineWidth = onePx;
  ctx.stroke();
  ctx.restore();
}

/**
 * 在已裁剪 (clip) 的筒身/锥体区域内绘制材质皮肤细节、圆柱投影加强筋、横向焊缝与铆钉
 * 坐标系：局部米，+y 朝上
 */
export function drawSkinSurfaceDetails(
  ctx: CanvasRenderingContext2D,
  opts: {
    yBottom: number;
    yTop: number;
    bottomWidth: number;
    topWidth: number;
    material: MaterialId;
    skin?: TankSkinId;
    weldEveryM?: number;
    stringers?: boolean;
    heatTintBottom?: boolean;
    pxPerMeter: number;
    microDetailAlpha: number; // LOD >= 24 时为 1，8~24 间平滑淡出为 0
    mediumDetailAlpha: number; // LOD >= 8 时为 1
  }
): void {
  const {
    yBottom,
    yTop,
    bottomWidth,
    topWidth,
    material,
    skin,
    pxPerMeter,
    microDetailAlpha,
    mediumDetailAlpha,
  } = opts;
  const h = yTop - yBottom;
  if (h <= 0.02) return;
  const maxW = Math.max(bottomWidth, topWidth);
  const onePx = 1 / Math.max(1, pxPerMeter);
  const pal = MATERIAL_PALETTES[material];

  const widthAtY = (y: number) => {
    const t = Math.max(0, Math.min(1, (y - yBottom) / h));
    return bottomWidth + (topWidth - bottomWidth) * t;
  };

  // 1. 黑白滚转条纹皮肤（每 1m 一节，横向 4 格棋盘格，叠加半透明五段光保留圆柱体积！）
  if (skin === 'rollPattern') {
    const segH = 1.0;
    const rows = Math.max(1, Math.ceil(h / segH));
    for (let r = 0; r < rows; r++) {
      const yb = yBottom + r * segH;
      const yt = Math.min(yTop, yb + segH);
      const wm = widthAtY((yb + yt) / 2);
      // 圆柱投影 4 格分界：-0.5, -0.18, +0.18, +0.5
      const stops = [-0.5, -0.18, 0.18, 0.5];
      for (let c = 0; c < 3; c++) {
        const isBlack = (r + c) % 2 === 1;
        if (!isBlack) continue;
        const xl = stops[c] * wm;
        const xr = stops[c + 1] * wm;
        ctx.fillStyle = 'rgba(24, 28, 34, 0.78)';
        ctx.fillRect(xl, yb, xr - xl, yt - yb);
      }
    }
  }

  // 2. 橙色泡沫皮肤：每 1.5m 白色加强框带 + 细小斑点纹
  if (skin === 'orangeFoam') {
    if (mediumDetailAlpha > 0.05) {
      ctx.fillStyle = `rgba(242, 232, 218, ${0.24 * mediumDetailAlpha})`;
      for (let y = yBottom + 1.5; y < yTop - 0.2; y += 1.5) {
        ctx.fillRect(-maxW / 2, y - 0.03, maxW, 0.06);
      }
    }
    if (microDetailAlpha > 0.05) {
      ctx.fillStyle = `rgba(110, 53, 16, ${0.18 * microDetailAlpha})`;
      let seed = 1337;
      const count = Math.min(160, Math.floor(maxW * h * 14));
      for (let i = 0; i < count; i++) {
        seed = (seed * 16807) % 2147483647;
        const rx = ((seed % 1000) / 1000 - 0.5) * maxW * 0.92;
        seed = (seed * 16807) % 2147483647;
        const ry = yBottom + ((seed % 1000) / 1000) * h;
        ctx.fillRect(rx, ry, onePx * 1.6, onePx * 1.6);
      }
    }
  }

  // 3. 不锈钢或铝银：竖向拉丝 + 下部 1.5m 热变色
  if ((skin === 'stainless' || skin === 'aluminum' || material === 'stainless') && microDetailAlpha > 0.05) {
    ctx.strokeStyle = `rgba(255, 255, 255, ${0.12 * microDetailAlpha})`;
    ctx.lineWidth = onePx;
    const lines = Math.min(28, Math.floor(maxW * 10));
    for (let i = 1; i < lines; i++) {
      const x = -maxW / 2 + (i / lines) * maxW;
      ctx.beginPath();
      ctx.moveTo(x, yBottom);
      ctx.lineTo(x, yTop);
      ctx.stroke();
    }
  }
  if (opts.heatTintBottom && h >= 1.2) {
    const tintH = Math.min(1.5, h * 0.45);
    const tg = ctx.createLinearGradient(0, yBottom, 0, yBottom + tintH);
    tg.addColorStop(0.0, 'rgba(122, 108, 255, 0.24)');
    tg.addColorStop(0.55, 'rgba(201, 162, 122, 0.20)');
    tg.addColorStop(1.0, 'rgba(201, 162, 122, 0.0)');
    ctx.fillStyle = tg;
    ctx.fillRect(-maxW / 2, yBottom, maxW, tintH);
  }

  // 4. 碳纤维黑：45° 斜交编织细纹（仅高放大倍率 microDetailAlpha）
  if ((skin === 'carbonBlack' || material === 'carbonBlack') && microDetailAlpha > 0.05) {
    ctx.strokeStyle = `rgba(255, 255, 255, ${0.08 * microDetailAlpha})`;
    ctx.lineWidth = onePx;
    const step = 0.14;
    for (let d = -maxW - h; d < maxW + h; d += step) {
      ctx.beginPath();
      ctx.moveTo(d, yBottom);
      ctx.lineTo(d + h, yTop);
      ctx.stroke();
    }
  }

  // 5. 金色箔 / 银色箔：多层隔热褶皱切面与高光点
  if ((skin === 'goldFoil' || skin === 'silverFoil' || material === 'goldFoil' || material === 'silverFoil') && mediumDetailAlpha > 0.05) {
    const isGold = skin === 'goldFoil' || material === 'goldFoil';
    let s = 4201;
    const facets = Math.min(48, Math.max(8, Math.floor(maxW * h * 8)));
    for (let i = 0; i < facets; i++) {
      s = (s * 48271) % 2147483647;
      const fx = ((s % 1000) / 1000 - 0.5) * maxW * 0.88;
      s = (s * 48271) % 2147483647;
      const fy = yBottom + ((s % 1000) / 1000) * h;
      const fw = 0.12 + ((s % 17) / 17) * 0.22;
      const fh = 0.08 + ((s % 13) / 13) * 0.18;
      ctx.fillStyle =
        i % 2 === 0
          ? hexToRgba(isGold ? '#FFE89E' : '#FFFFFF', 0.22 * mediumDetailAlpha)
          : hexToRgba(isGold ? '#7A5410' : '#5F656E', 0.18 * mediumDetailAlpha);
      ctx.beginPath();
      ctx.moveTo(fx, fy);
      ctx.lineTo(fx + fw, fy + fh * 0.3);
      ctx.lineTo(fx + fw * 0.4, fy + fh);
      ctx.closePath();
      ctx.fill();
    }
  }

  if (mediumDetailAlpha <= 0.05) return;

  // 6. 5 条圆柱投影竖向加强筋：x = 0.5 * sin(phi), phi = -60, -30, 0, 30, 60 deg（02 文档 1.5 节）
  if (opts.stringers) {
    const phis = [(-60 * Math.PI) / 180, (-30 * Math.PI) / 180, 0, (30 * Math.PI) / 180, (60 * Math.PI) / 180];
    ctx.lineWidth = onePx;
    for (const phi of phis) {
      const factor = 0.5 * Math.sin(phi);
      const xb = factor * bottomWidth;
      const xt = factor * topWidth;
      ctx.strokeStyle = hexToRgba(pal.dark, 0.28 * mediumDetailAlpha);
      ctx.beginPath();
      ctx.moveTo(xb, yBottom);
      ctx.lineTo(xt, yTop);
      ctx.stroke();

      ctx.strokeStyle = `rgba(255, 255, 255, ${0.22 * mediumDetailAlpha})`;
      ctx.beginPath();
      ctx.moveTo(xb + onePx, yBottom);
      ctx.lineTo(xt + onePx, yTop);
      ctx.stroke();
    }
  }

  // 7. 横向焊缝与成对铆钉（01 文档 2.3 节：铆钉 1.2px 圆点，间距 0.25m）
  if (opts.weldEveryM && opts.weldEveryM > 0.15) {
    const step = opts.weldEveryM;
    for (let y = yBottom + step; y < yTop - 0.12; y += step) {
      const wy = widthAtY(y);
      ctx.strokeStyle = hexToRgba(pal.dark, 0.35 * mediumDetailAlpha);
      ctx.lineWidth = onePx;
      ctx.beginPath();
      ctx.moveTo(-wy / 2, y);
      ctx.lineTo(wy / 2, y);
      ctx.stroke();

      if (microDetailAlpha > 0.08) {
        const rivetR = (0.6 / Math.max(24, pxPerMeter));
        for (let rx = -wy / 2 + 0.15; rx <= wy / 2 - 0.15; rx += 0.25) {
          ctx.fillStyle = hexToRgba(pal.dark, 0.55 * microDetailAlpha);
          ctx.beginPath();
          ctx.arc(rx, y + 0.03, rivetR, 0, Math.PI * 2);
          ctx.fill();
          ctx.beginPath();
          ctx.arc(rx, y - 0.03, rivetR, 0, Math.PI * 2);
          ctx.fill();
        }
      }
    }
  }
}

/** 绘制推进剂标识带（02 文档 1.6 节，颜色与界面资源色严格一致） */
export function drawPropellantBand(
  ctx: CanvasRenderingContext2D,
  yCenter: number,
  height: number,
  width: number,
  style: 'biprop' | 'lfOnly' | 'monoprop' | 'xenon' | 'ore'
): void {
  const xl = -width / 2;
  const yb = yCenter - height / 2;
  ctx.save();
  ctx.beginPath();
  ctx.rect(xl, yb, width, height);
  ctx.clip();

  if (style === 'biprop') {
    const segs = 6;
    const sw = width / segs;
    for (let i = 0; i < segs; i++) {
      ctx.fillStyle = i % 2 === 0 ? RESOURCES.liquidFuel.color : RESOURCES.oxidizer.color;
      ctx.fillRect(xl + i * sw, yb, sw + 0.005, height);
    }
  } else if (style === 'lfOnly') {
    ctx.fillStyle = RESOURCES.liquidFuel.color;
    ctx.fillRect(xl, yb, width, height);
  } else if (style === 'monoprop') {
    ctx.fillStyle = RESOURCES.monoprop.color;
    ctx.fillRect(xl, yb, width, height);
    // 黑色 45° 斜纹
    ctx.fillStyle = '#1A1A1A';
    const stripeW = 0.12;
    for (let x = xl - height; x < xl + width + height; x += stripeW * 2) {
      ctx.beginPath();
      ctx.moveTo(x, yb);
      ctx.lineTo(x + stripeW, yb);
      ctx.lineTo(x + stripeW + height, yb + height);
      ctx.lineTo(x + height, yb + height);
      ctx.closePath();
      ctx.fill();
    }
  } else if (style === 'xenon') {
    ctx.fillStyle = RESOURCES.xenon.color;
    ctx.fillRect(xl, yb, width, height);
  } else if (style === 'ore') {
    ctx.fillStyle = RESOURCES.ore.color;
    ctx.fillRect(xl, yb, width, height);
  }

  // 叠加一层淡圆柱光阴影让标识带贴合曲面
  const shade = ctx.createLinearGradient(xl, 0, xl + width, 0);
  shade.addColorStop(0.0, 'rgba(0,0,0,0.32)');
  shade.addColorStop(0.26, 'rgba(255,255,255,0.22)');
  shade.addColorStop(0.65, 'rgba(0,0,0,0.0)');
  shade.addColorStop(1.0, 'rgba(0,0,0,0.38)');
  ctx.fillStyle = shade;
  ctx.fillRect(xl, yb, width, height);
  ctx.restore();
}

/** 绘制 45° 黄黑警示条（01 文档 1.3 节：#F2C230 / #1A1A1A，条宽 0.12 m）与爆炸螺栓圆点 */
export function drawWarningBand(
  ctx: CanvasRenderingContext2D,
  yCenter: number,
  height: number,
  width: number,
  bolts = false
): void {
  const xl = -width / 2;
  const yb = yCenter - height / 2;
  ctx.save();
  ctx.beginPath();
  ctx.rect(xl, yb, width, height);
  ctx.clip();

  ctx.fillStyle = '#F2C230';
  ctx.fillRect(xl, yb, width, height);
  ctx.fillStyle = '#1A1A1A';
  const sw = 0.12;
  for (let x = xl - height * 2; x < xl + width + height * 2; x += sw * 2) {
    ctx.beginPath();
    ctx.moveTo(x, yb);
    ctx.lineTo(x + sw, yb);
    ctx.lineTo(x + sw + height, yb + height);
    ctx.lineTo(x + height, yb + height);
    ctx.closePath();
    ctx.fill();
  }
  ctx.restore();

  if (bolts) {
    ctx.fillStyle = '#C9CDD1';
    const boltYOffset = height * 0.85;
    for (let bx = xl + 0.12; bx <= width / 2 - 0.12; bx += 0.2) {
      ctx.beginPath();
      ctx.arc(bx, yCenter + boltYOffset, 0.016, 0, Math.PI * 2);
      ctx.fill();
      ctx.beginPath();
      ctx.arc(bx, yCenter - boltYOffset, 0.016, 0, Math.PI * 2);
      ctx.fill();
    }
  }
}

/** 绘制标准铝合金接口环（02 文档 1.2 节：铝合金银 + 两条 1px 横向暗线 + 上沿 1px 高光） */
export function drawInterfaceRing(
  ctx: CanvasRenderingContext2D,
  xOffset: number,
  yCenter: number,
  height: number,
  width: number,
  pxPerMeter: number
): void {
  const xl = xOffset - width / 2;
  const yb = yCenter - height / 2;
  const onePx = 1 / Math.max(1, pxPerMeter);
  // 节点处向外多画 0.5 屏幕像素防抗锯齿漏光（07 文档 3.3 节）
  const bleed = 0.5 * onePx;

  ctx.fillStyle = createCylinderFiveBandGradient(ctx, xl, width, 'aluminum');
  ctx.fillRect(xl, yb - bleed, width, height + bleed * 2);

  if (pxPerMeter >= 6) {
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.45)';
    ctx.lineWidth = onePx;
    ctx.beginPath();
    ctx.moveTo(xl, yb + height - onePx * 0.5);
    ctx.lineTo(xl + width, yb + height - onePx * 0.5);
    ctx.stroke();

    ctx.strokeStyle = 'rgba(30, 38, 48, 0.42)';
    ctx.beginPath();
    ctx.moveTo(xl, yCenter - height * 0.18);
    ctx.lineTo(xl + width, yCenter - height * 0.18);
    ctx.moveTo(xl, yCenter + height * 0.18);
    ctx.lineTo(xl + width, yCenter + height * 0.18);
    ctx.stroke();
  }
}
