import {
  AstronautEVA,
  DrawModule,
  FlightPartState,
  MATERIAL_PALETTES,
  MaterialId,
  PartDefinition,
  PartVariantConfig,
  ResolvedPartGeometry,
  SIZE_TIERS,
  UI_COLORS,
} from '../types';
import {
  createCylinderFiveBandGradient,
  createSphereRadialGradient,
  drawInterfaceRing,
  drawPropellantBand,
  drawSkinSurfaceDetails,
  drawWarningBand,
  hexToRgba,
  lerpHexColor,
  strokePartContourAndRimLight,
} from './shading';

export interface PartRenderDynamicState {
  mirrored?: boolean;
  deployProgress?: number; // 0 (stowed) -> 1 (deployed)
  gimbalAngleRad?: number;
  throttle?: number; // 0 -> 1
  afterglow?: number; // 0 -> 1
  tempRatio?: number; // tempK / maxTempK (0 -> 1)
  charLevel?: number; // 0 -> 1
  frostLevel?: number; // 0 -> 1
  chuteState?: 'stowed' | 'armed' | 'semi' | 'full' | 'cut';
  fairingAlpha?: number; // VAB 0.35, Flight 1.0, Jettisoned 0
  isNightOrShadow?: boolean;
  lightsOn?: boolean;
  batteryRatio?: number; // 0 -> 1
  reactionWheelLoad?: number; // 0 -> 1
  commTransmitting?: boolean;
  sunAngleLocalRad?: number;
  timeSec?: number;
  broken?: boolean;
  groundDistanceM?: number;
  hasInterstageShroud?: boolean;
}

function smoothBand(val: number, low: number, high: number): number {
  if (val <= low) return 0;
  if (val >= high) return 1;
  const t = (val - low) / (high - low);
  return t * t * (3 - 2 * t);
}

/**
 * 在当前 ctx 原点（已平移旋转到零件中心，且 ctx 处于标准屏幕 +y 向下坐标系）渲染单个零件
 * 函数内部自动执行 scale(1, -1) 进入 +y 向上的零件几何米制坐标系，同时保持左上五段光源不随镜像翻转！
 */
export function renderResolvedPart(
  ctx: CanvasRenderingContext2D,
  def: PartDefinition,
  variant: PartVariantConfig,
  geo: ResolvedPartGeometry,
  pxPerMeter: number,
  dyn: PartRenderDynamicState = {}
): void {
  if (dyn.broken) return;

  const mirrored = Boolean(dyn.mirrored);
  const mx = (x: number) => (mirrored ? -x : x);
  const onePx = 1 / Math.max(1, pxPerMeter);
  const bleed = 0.5 * onePx;

  // 01 文档 2.4 节：5 级 LOD 平滑权重
  const microAlpha = smoothBand(pxPerMeter, 19, 25); // >= 24 全开
  const mediumAlpha = smoothBand(pxPerMeter, 6.5, 9.5); // >= 8 全开
  const basicAlpha = smoothBand(pxPerMeter, 2.4, 3.6); // >= 3 全开

  ctx.save();
  ctx.scale(1, -1); // +y 朝上（鼻锥朝上，喷管朝下）

  // LOD Level 4 (0.5 ~ 3 px/m)：极远距离平涂两段明暗剪影
  if (basicAlpha <= 0.02) {
    const poly = geo.outlinePolygon;
    if (poly.length >= 3) {
      ctx.beginPath();
      poly.forEach(([px, py], idx) => {
        const vx = mx(px);
        if (idx === 0) ctx.moveTo(vx, py);
        else ctx.lineTo(vx, py);
      });
      ctx.closePath();
      const grad = ctx.createLinearGradient(-geo.width / 2, 0, geo.width / 2, 0);
      grad.addColorStop(0, '#E6E9ED');
      grad.addColorStop(0.55, '#E6E9ED');
      grad.addColorStop(0.56, '#9AA8BD');
      grad.addColorStop(1, '#9AA8BD');
      ctx.fillStyle = grad;
      ctx.fill();
    }
    ctx.restore();
    return;
  }

  const timeSec = dyn.timeSec ?? 0;
  const deployP = dyn.deployProgress ?? 0;

  // 发射夹钳（DEC-09）自动向下延伸红白钢桁架接地立柱（置于夹钳主体下层，彻底消除半空悬浮）
  if (def.capabilities.isLaunchClamp && dyn.groundDistanceM && dyn.groundDistanceM > 0.5) {
    drawLaunchClampGroundTower(ctx, geo, dyn.groundDistanceM, onePx);
  }

  for (let mIdx = 0; mIdx < geo.drawModules.length; mIdx++) {
    // CRW-06 充气展开时由动态膨胀几何完整接管绘制；AER-04 展开时跳过静态贴壁翼板仅保留第 0 个铰链支座
    if (def.id === 'CRW-06' && deployP > 0.02) continue;
    if (def.id === 'AER-04' && deployP > 0.02 && mIdx > 0) continue;

    const mod = geo.drawModules[mIdx];
    drawSingleModule(ctx, mod, {
      def,
      variant,
      geo,
      pxPerMeter,
      onePx,
      bleed,
      mirrored,
      mx,
      microAlpha,
      mediumAlpha,
      basicAlpha,
      deployP,
      timeSec,
      dyn,
    });
  }

  // 11 款（13 项 ID）可展开功能零件程序化动态展开几何绘制
  if (deployP > 0.01) {
    drawProceduralDeployableAnimation(ctx, {
      def,
      variant,
      geo,
      pxPerMeter,
      onePx,
      bleed,
      mirrored,
      mx,
      microAlpha,
      mediumAlpha,
      basicAlpha,
      deployP,
      timeSec,
      dyn,
    });
  }

  // 发动机外围自动套绘铝白色圆柱级间整流护罩（带纵向蛤壳拼缝与顶底标准接口环）
  if (geo.engine && dyn.hasInterstageShroud) {
    drawEngineInterstageShroud(ctx, variant, geo, pxPerMeter, onePx, mediumAlpha);
  }

  // 聚光灯 / 泛光照明灯光锥（UTL-01 / UTL-02 等带 spotlightRangeM 零件开启灯光时）
  if (dyn.lightsOn && def.capabilities.spotlightRangeM) {
    drawSpotlightBeamCone(ctx, def, variant, geo, mirrored, mx);
  }

  // 程序化整流罩外壳绘制（DEC-04 / DEC-05）
  if (def.capabilities.isFairing && (dyn.fairingAlpha ?? 1) > 0.01) {
    const fAlpha = dyn.fairingAlpha ?? 1;
    const baseD = SIZE_TIERS[variant.tier].diameter || 2.5;
    const fRad = variant.fairingRadius ?? baseD / 2;
    const fH = variant.fairingHeight ?? baseD * 2.6;
    const yBase = geo.height / 2;
    const cylH = fH * 0.55;
    const yShoulder = yBase + cylH;
    const yTip = yBase + fH;

    ctx.save();
    ctx.globalAlpha *= fAlpha;
    ctx.beginPath();
    ctx.moveTo(-baseD / 2, yBase);
    ctx.lineTo(-fRad, yBase + Math.min(0.4, cylH * 0.3));
    ctx.lineTo(-fRad, yShoulder);
    ctx.quadraticCurveTo(-fRad * 0.92, yBase + fH * 0.82, 0, yTip);
    ctx.quadraticCurveTo(fRad * 0.92, yBase + fH * 0.82, fRad, yShoulder);
    ctx.lineTo(fRad, yBase + Math.min(0.4, cylH * 0.3));
    ctx.lineTo(baseD / 2, yBase);
    ctx.closePath();

    ctx.fillStyle = createCylinderFiveBandGradient(ctx, -fRad, fRad * 2, 'thermalWhite');
    ctx.fill();

    // 正中竖向分离线与每 1.5m 横向分段线（07 文档 1.8 节）
    if (mediumAlpha > 0.05) {
      ctx.strokeStyle = `rgba(90, 101, 120, ${0.45 * mediumAlpha})`;
      ctx.lineWidth = onePx;
      ctx.beginPath();
      ctx.moveTo(0, yBase);
      ctx.lineTo(0, yTip);
      for (let sy = yBase + 1.5; sy < yShoulder; sy += 1.5) {
        ctx.moveTo(-fRad, sy);
        ctx.lineTo(fRad, sy);
      }
      ctx.stroke();
    }
    ctx.restore();
  }

  // 降落伞展开伞衣绘制（02 文档 4.2 节 & 07 文档 2.8 节：半开细长抖动 / 全开 12 瓣橙白半椭圆带顶孔）
  if (dyn.chuteState === 'semi' || dyn.chuteState === 'full') {
    const chMod = geo.drawModules.find((m) => m.kind === 'chuteCanister');
    const fullD =
      (chMod && chMod.kind === 'chuteCanister' ? chMod.canopyDiameter : undefined) ??
      def.capabilities.parachute?.canopyDiameterM ??
      12;
    const isFull = dyn.chuteState === 'full';
    const curD = isFull ? fullD : fullD * 0.26;
    const cordLen = fullD * (isFull ? 1.2 : 0.95);
    const canopyH = curD * (isFull ? 0.45 : 0.85);
    const flutter = Math.sin(timeSec * (isFull ? 4.5 : 18)) * (isFull ? 0.03 : 0.1) * curD;
    const anchorY = geo.height / 2;
    const canopyBaseY = anchorY + cordLen;

    ctx.save();
    // 伞绳
    ctx.strokeStyle = 'rgba(220, 228, 238, 0.72)';
    ctx.lineWidth = Math.max(onePx, 0.02);
    const goreCount = 6;
    for (let i = 0; i <= goreCount; i++) {
      const gx = flutter + (-curD / 2 + (i / goreCount) * curD);
      ctx.beginPath();
      ctx.moveTo(0, anchorY);
      ctx.lineTo(gx, canopyBaseY);
      ctx.stroke();
    }

    // 橙白相间 6 可见伞瓣半椭圆
    for (let i = 0; i < goreCount; i++) {
      const t0 = i / goreCount;
      const t1 = (i + 1) / goreCount;
      const a0 = Math.PI * (1 - t0);
      const a1 = Math.PI * (1 - t1);
      ctx.fillStyle = i % 2 === 0 ? '#FF7A1A' : '#F5F5F2';
      ctx.beginPath();
      ctx.moveTo(flutter + (curD / 2) * Math.cos(a0), canopyBaseY);
      ctx.ellipse(flutter, canopyBaseY, curD / 2, canopyH, 0, a1, a0, false);
      ctx.lineTo(flutter + (curD / 2) * Math.cos(a1), canopyBaseY);
      ctx.closePath();
      ctx.fill();
    }
    // 顶部通气孔暗缝
    ctx.fillStyle = 'rgba(11, 18, 32, 0.55)';
    ctx.fillRect(flutter - curD * 0.05, canopyBaseY + canopyH * 0.92, curD * 0.1, canopyH * 0.1);
    ctx.restore();
  }

  // 低温结霜层（07 文档 3.4 节：发射台上橙色泡沫或不锈钢油箱覆 #F4F8FB 40% 白霜）
  if ((dyn.frostLevel ?? 0) > 0.02) {
    const fl = dyn.frostLevel!;
    ctx.save();
    ctx.fillStyle = `rgba(244, 248, 251, ${0.38 * fl})`;
    ctx.beginPath();
    geo.outlinePolygon.forEach(([px, py], idx) => {
      if (idx === 0) ctx.moveTo(mx(px), py);
      else ctx.lineTo(mx(px), py);
    });
    ctx.closePath();
    ctx.fill();
    ctx.restore();
  }

  // 烧蚀与回收烟熏焦痕层（07 文档 3.6 节）
  if ((dyn.charLevel ?? 0) > 0.02 && !def.capabilities.isHeatShield) {
    const cl = Math.min(1, dyn.charLevel!);
    ctx.save();
    const cg = ctx.createLinearGradient(0, -geo.height / 2, 0, geo.height / 2);
    cg.addColorStop(0, `rgba(20, 16, 14, ${0.42 * cl})`);
    cg.addColorStop(0.65, `rgba(20, 16, 14, ${0.12 * cl})`);
    cg.addColorStop(1, 'rgba(20, 16, 14, 0)');
    ctx.fillStyle = cg;
    ctx.beginPath();
    geo.outlinePolygon.forEach(([px, py], idx) => {
      if (idx === 0) ctx.moveTo(mx(px), py);
      else ctx.lineTo(mx(px), py);
    });
    ctx.closePath();
    ctx.fill();
    ctx.restore();
  }

  // 受热辐射红橙白发光层（02 文档 1.8 节：温度比 50% #8B1A00 -> 75% #FF6A00 -> 95% #FFE9A8）
  const tempRatio = dyn.tempRatio ?? 0;
  if (tempRatio > 0.5) {
    let glowColor = '#8B1A00';
    let glowAlpha = 0;
    if (tempRatio < 0.75) {
      const u = (tempRatio - 0.5) / 0.25;
      glowColor = lerpHexColor('#8B1A00', '#FF6A00', u);
      glowAlpha = u * 0.45;
    } else {
      const u = Math.min(1, (tempRatio - 0.75) / 0.22);
      glowColor = lerpHexColor('#FF6A00', '#FFE9A8', u);
      glowAlpha = 0.45 + u * 0.42;
    }
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    ctx.fillStyle = hexToRgba(glowColor, glowAlpha);
    ctx.beginPath();
    geo.outlinePolygon.forEach(([px, py], idx) => {
      if (idx === 0) ctx.moveTo(mx(px), py);
      else ctx.lineTo(mx(px), py);
    });
    ctx.closePath();
    ctx.fill();
    ctx.restore();
  }

  ctx.restore();
}

/** 发射夹钳（DEC-09）从底座向下延伸至地面的红白相间重型钢桁架立柱 */
function drawLaunchClampGroundTower(
  ctx: CanvasRenderingContext2D,
  geo: ResolvedPartGeometry,
  groundDistanceM: number,
  onePx: number
): void {
  const yTop = -geo.height / 2;
  const extLen = Math.max(0.5, groundDistanceM);
  const yBottom = yTop - extLen;
  const colW = 0.56;
  const xl = -colW / 2;
  const xr = colW / 2;
  const bayH = 0.9;
  const bays = Math.max(1, Math.ceil(extLen / bayH));
  const stepH = extLen / bays;
  const strutW = Math.max(onePx * 1.6, 0.055);

  ctx.save();
  ctx.lineCap = 'round';
  for (let i = 0; i < bays; i++) {
    const y0 = yTop - (i + 1) * stepH;
    const y1 = yTop - i * stepH;
    const isRed = i % 2 === 0;
    ctx.strokeStyle = isRed
      ? MATERIAL_PALETTES.brandRed.base
      : MATERIAL_PALETTES.thermalWhite.base;
    ctx.lineWidth = strutW;
    ctx.beginPath();
    ctx.moveTo(xl + strutW * 0.5, y0);
    ctx.lineTo(xl + strutW * 0.5, y1);
    ctx.moveTo(xr - strutW * 0.5, y0);
    ctx.lineTo(xr - strutW * 0.5, y1);
    ctx.moveTo(xl, y0);
    ctx.lineTo(xr, y0);
    ctx.moveTo(xl, y0);
    ctx.lineTo(xr, y1);
    ctx.moveTo(xr, y0);
    ctx.lineTo(xl, y1);
    ctx.stroke();
  }

  // 底部地面锚固钢基座法兰
  ctx.fillStyle = MATERIAL_PALETTES.decouplerGray.base;
  ctx.fillRect(-colW * 0.72, yBottom - 0.14, colW * 1.44, 0.16);
  ctx.restore();
}

/** 发动机外围自动套绘与顶底接口等宽的铝白色圆柱级间整流护罩（带纵向拼缝与接口环） */
function drawEngineInterstageShroud(
  ctx: CanvasRenderingContext2D,
  variant: PartVariantConfig,
  geo: ResolvedPartGeometry,
  pxPerMeter: number,
  onePx: number,
  mediumAlpha: number
): void {
  const stackNode = geo.nodes.find((n) => n.type === 'stack');
  const D = stackNode?.diameter || SIZE_TIERS[variant.tier]?.diameter || geo.width;
  const hh = geo.height / 2;
  const ringH = Math.min(geo.height * 0.16, SIZE_TIERS[variant.tier]?.ringHeight || 0.1);
  const xl = -D / 2;

  ctx.save();
  ctx.beginPath();
  ctx.rect(xl, -hh, D, geo.height);
  ctx.fillStyle = createCylinderFiveBandGradient(ctx, xl, D, 'thermalWhite');
  ctx.fill();

  if (mediumAlpha > 0.08) {
    // 纵向蛤壳分离拼缝与横向加强筋环
    ctx.strokeStyle = `rgba(62, 72, 86, ${0.48 * mediumAlpha})`;
    ctx.lineWidth = onePx;
    ctx.beginPath();
    ctx.moveTo(0, -hh + ringH);
    ctx.lineTo(0, hh - ringH);
    ctx.moveTo(-D * 0.28, -hh + ringH);
    ctx.lineTo(-D * 0.28, hh - ringH);
    ctx.moveTo(D * 0.28, -hh + ringH);
    ctx.lineTo(D * 0.28, hh - ringH);
    if (geo.height > 1.2) {
      ctx.moveTo(xl, 0);
      ctx.lineTo(xl + D, 0);
    }
    ctx.stroke();
  }

  drawInterfaceRing(ctx, 0, hh - ringH / 2, ringH, D, pxPerMeter);
  drawInterfaceRing(ctx, 0, -hh + ringH / 2, ringH, D, pxPerMeter);
  strokePartContourAndRimLight(ctx, [D / 2, hh], [D / 2, -hh], 'thermalWhite', pxPerMeter);
  ctx.restore();
}

/** 聚光灯 / 广角泛光灯 / 航行灯开启时的柔和半透明光锥（UTL-01 / UTL-02） */
function drawSpotlightBeamCone(
  ctx: CanvasRenderingContext2D,
  def: PartDefinition,
  variant: PartVariantConfig,
  geo: ResolvedPartGeometry,
  mirrored: boolean,
  mx: (x: number) => number
): void {
  const rangeM = def.capabilities.spotlightRangeM ?? 0;
  if (rangeM <= 0) return;

  const dir = mirrored ? -1 : 1;
  const rgbMap: Record<string, string> = {
    white: '238, 247, 255',
    warm: '255, 222, 162',
    red: '255, 92, 96',
    green: '84, 232, 140',
  };
  const rgb = rgbMap[variant.lightColor ?? (def.id === 'UTL-02' ? 'warm' : 'white')] ?? rgbMap.warm;

  // UTL-03 航行频闪信标灯仅在射程较短时绘制柔和全向光晕，UTL-01 / UTL-02 绘制定向照明光锥
  if (rangeM < 20) {
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    const lx = mx(geo.width * 0.25);
    const rg = ctx.createRadialGradient(lx, 0, 0.02, lx, 0, 0.85);
    rg.addColorStop(0, `rgba(${rgb}, 0.35)`);
    rg.addColorStop(1, `rgba(${rgb}, 0)`);
    ctx.fillStyle = rg;
    ctx.beginPath();
    ctx.arc(lx, 0, 0.85, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
    return;
  }

  const isFlood = def.id === 'UTL-02' || rangeM <= 80;
  const visualLen = isFlood ? Math.min(11, rangeM * 0.16) : Math.min(18, rangeM * 0.15);
  const spreadHalf = isFlood ? visualLen * 0.58 : visualLen * 0.24;
  // UTL-01 着陆聚光灯斜向下投射照亮着陆地表；UTL-02 广角泛光灯向外侧宽幅照明
  const aimAngle = isFlood ? -0.22 : -1.05;

  const originX = mx(geo.width * 0.32);
  const originY = -geo.height * 0.08;
  const ca = Math.cos(aimAngle);
  const sa = Math.sin(aimAngle);
  const dirX = dir * ca;
  const dirY = sa;
  const perpX = -dirY;
  const perpY = dirX;

  const endCenterX = originX + dirX * visualLen;
  const endCenterY = originY + dirY * visualLen;

  ctx.save();
  ctx.globalCompositeOperation = 'lighter';
  const grad = ctx.createLinearGradient(originX, originY, endCenterX, endCenterY);
  grad.addColorStop(0, `rgba(${rgb}, 0.42)`);
  grad.addColorStop(0.35, `rgba(${rgb}, 0.20)`);
  grad.addColorStop(1, `rgba(${rgb}, 0.0)`);

  ctx.fillStyle = grad;
  ctx.beginPath();
  ctx.moveTo(originX - perpX * 0.06, originY - perpY * 0.06);
  ctx.lineTo(endCenterX - perpX * spreadHalf, endCenterY - perpY * spreadHalf);
  ctx.lineTo(endCenterX + perpX * spreadHalf, endCenterY + perpY * spreadHalf);
  ctx.lineTo(originX + perpX * 0.06, originY + perpY * 0.06);
  ctx.closePath();
  ctx.fill();
  ctx.restore();
}

/** 根据 deployProgress (0 -> 1) 为 11 款可展开功能零件绘制生动的程序化展开几何动画 */
function drawProceduralDeployableAnimation(
  ctx: CanvasRenderingContext2D,
  env: ModuleDrawEnv
): void {
  const { def, geo, pxPerMeter, onePx, mirrored, mx, mediumAlpha, deployP, timeSec, dyn } = env;
  const dir = mirrored ? -1 : 1;

  switch (def.id) {
    case 'CRW-06': {
      // 充气居住舱：随 deployP 从高 2.0m×宽 2.5m 轴向伸长至 3.4m，并向两侧鼓出至 3.75m 白色凯夫拉分段气囊环
      const dEnd = SIZE_TIERS.M.diameter; // 2.5m
      const rH = SIZE_TIERS.M.ringHeight;
      const curH = 2.0 + 1.4 * deployP;
      const hh = curH / 2;
      const capH = 0.32;
      const bagBot = -hh + capH;
      const bagTop = hh - capH;
      const bagH = bagTop - bagBot;
      const maxBulgeW = 2.4 + 1.35 * deployP; // 2.4 -> 3.75m
      const lobes = 5;
      const lobeH = bagH / lobes;

      ctx.save();
      // 5 节鼓出凯夫拉气囊环（保持左上五段圆柱光照）
      for (let i = 0; i < lobes; i++) {
        const y0 = bagBot + i * lobeH;
        const y1 = y0 + lobeH;
        const ym = (y0 + y1) / 2;
        const uCenter = Math.abs(((i + 0.5) / lobes) * 2 - 1); // 0 在中间，1 在两端
        const envFactor = 1 - 0.18 * uCenter * uCenter;
        const wEdge = dEnd * 0.96 + (maxBulgeW - dEnd * 0.96) * envFactor * 0.82;
        const wPeak = dEnd * 0.96 + (maxBulgeW - dEnd * 0.96) * envFactor;

        ctx.beginPath();
        ctx.moveTo(-wEdge / 2, y0 - onePx * 0.5);
        ctx.quadraticCurveTo(-wPeak / 2, ym, -wEdge / 2, y1 + onePx * 0.5);
        ctx.lineTo(wEdge / 2, y1 + onePx * 0.5);
        ctx.quadraticCurveTo(wPeak / 2, ym, wEdge / 2, y0 - onePx * 0.5);
        ctx.closePath();
        ctx.fillStyle = createCylinderFiveBandGradient(ctx, -wPeak / 2, wPeak, 'chuteWhite');
        ctx.fill();

        if (i > 0 && mediumAlpha > 0.08) {
          // 芳纶约束环带
          ctx.fillStyle = `rgba(182, 152, 92, ${0.65 * mediumAlpha})`;
          ctx.fillRect(-wEdge / 2, y0 - 0.025, wEdge, 0.05);
        }
      }

      // 上下刚性铝合金端盖与 M 档接口环
      ctx.fillStyle = createCylinderFiveBandGradient(ctx, -dEnd / 2, dEnd, 'aluminum');
      ctx.fillRect(-dEnd / 2, -hh, dEnd, capH);
      ctx.fillRect(-dEnd / 2, hh - capH, dEnd, capH);
      drawInterfaceRing(ctx, 0, hh - rH / 2, rH, dEnd, pxPerMeter);
      drawInterfaceRing(ctx, 0, -hh + rH / 2, rH, dEnd, pxPerMeter);

      // 两侧圆形防微陨石舷窗
      const winSpread = 0.45 + 0.36 * deployP;
      const nightLit = Boolean(dyn.isNightOrShadow || dyn.lightsOn);
      for (const wx of [-winSpread, winSpread]) {
        ctx.fillStyle = nightLit ? '#FFD58A' : '#1A2B3F';
        ctx.beginPath();
        ctx.arc(wx, 0, 0.12 + 0.03 * deployP, 0, Math.PI * 2);
        ctx.fill();
        ctx.strokeStyle = MATERIAL_PALETTES.aluminum.base;
        ctx.lineWidth = Math.max(onePx, 0.03);
        ctx.stroke();
      }
      ctx.restore();
      break;
    }

    case 'RES-08':
    case 'RES-09': {
      // 折叠主动散热器：向侧面伸出多节银灰/暗红微光散热翼板
      const isMega = def.id === 'RES-09';
      const panels = isMega ? 5 : 3;
      const fullSpan = isMega ? 6.8 : 2.55;
      const wingH = isMega ? 1.46 : 0.82;
      const startX = mx(geo.width / 2);
      const segW = (fullSpan / panels) * deployP;
      const heatGlow = Math.max(0.22, Math.min(1, (dyn.tempRatio ?? 0.25) * 1.6));

      ctx.save();
      for (let i = 0; i < panels; i++) {
        const x0 = dir > 0 ? startX + i * segW : startX - (i + 1) * segW;
        const w = Math.max(0.02, segW - 0.025);
        const yb = -wingH / 2;

        ctx.fillStyle = isMega ? '#ADB4BE' : '#D9DFE7';
        ctx.fillRect(x0, yb, w, wingH);

        // 暗红微光氨/钾热管辐射辉光带
        const glowColor = lerpHexColor('#5C1810', '#FF5828', heatGlow);
        ctx.fillStyle = hexToRgba(glowColor, 0.22 + 0.35 * heatGlow);
        ctx.fillRect(x0 + w * 0.06, yb + wingH * 0.08, w * 0.88, wingH * 0.84);

        if (mediumAlpha > 0.1 && w > 0.12) {
          ctx.strokeStyle = `rgba(55, 62, 74, ${0.45 * mediumAlpha})`;
          ctx.lineWidth = onePx;
          ctx.strokeRect(x0, yb, w, wingH);
          const channels = isMega ? 6 : 4;
          for (let c = 1; c < channels; c++) {
            const cy = yb + (c / channels) * wingH;
            ctx.beginPath();
            ctx.moveTo(x0, cy);
            ctx.lineTo(x0 + w, cy);
            ctx.stroke();
          }
        }
      }
      ctx.restore();
      break;
    }

    case 'RES-01':
    case 'RES-02': {
      // 采矿钻机：向下伸出碳化钨螺旋钻杆与旋转螺旋刃
      const isHeavy = def.id === 'RES-02';
      const shaftW = isHeavy ? 0.20 : 0.11;
      const yStart = -geo.height / 2 + 0.05;
      const ext = (isHeavy ? 1.85 : 1.05) * deployP;
      const yTip = yStart - ext;

      ctx.save();
      ctx.fillStyle = createCylinderFiveBandGradient(ctx, -shaftW / 2, shaftW, 'stainless');
      ctx.fillRect(-shaftW / 2, yTip + shaftW * 0.7, shaftW, Math.max(0.02, ext - shaftW * 0.7));

      // 旋转螺旋钻刃斜纹
      const pitch = isHeavy ? 0.22 : 0.14;
      const phase = ((timeSec * 2.4) % 1) * pitch;
      ctx.strokeStyle = MATERIAL_PALETTES.carbonBlack.base;
      ctx.lineWidth = Math.max(onePx * 1.5, shaftW * 0.22);
      ctx.beginPath();
      for (let y = yTip + shaftW + phase; y < yStart - 0.06; y += pitch) {
        ctx.moveTo(-shaftW * 0.56, y - pitch * 0.35);
        ctx.lineTo(shaftW * 0.56, y + pitch * 0.35);
      }
      ctx.stroke();

      // 金刚石锥形钻头尖端
      ctx.fillStyle = MATERIAL_PALETTES.titaniumGrid.dark;
      ctx.beginPath();
      ctx.moveTo(-shaftW * 0.58, yTip + shaftW * 0.75);
      ctx.lineTo(shaftW * 0.58, yTip + shaftW * 0.75);
      ctx.lineTo(0, yTip);
      ctx.closePath();
      ctx.fill();
      ctx.restore();
      break;
    }

    case 'UTL-05': {
      // 电动伸缩登舱梯：从收纳盒底部向下抽出多节铝合金横档梯架
      const maxLen = 4.2 * deployP;
      const yTop = -geo.height / 2 + 0.04;
      const yBot = yTop - maxLen;
      const railHalfW = 0.085;

      ctx.save();
      ctx.strokeStyle = MATERIAL_PALETTES.aluminum.highlight;
      ctx.lineWidth = Math.max(onePx * 1.6, 0.026);
      ctx.beginPath();
      ctx.moveTo(-railHalfW, yTop);
      ctx.lineTo(-railHalfW, yBot);
      ctx.moveTo(railHalfW, yTop);
      ctx.lineTo(railHalfW, yBot);
      ctx.stroke();

      // 金属防滑横档
      ctx.strokeStyle = MATERIAL_PALETTES.stainless.base;
      ctx.lineWidth = Math.max(onePx * 1.3, 0.02);
      const rungStep = 0.28;
      ctx.beginPath();
      for (let ry = yTop - 0.22; ry >= yBot + 0.05; ry -= rungStep) {
        ctx.moveTo(-railHalfW, ry);
        ctx.lineTo(railHalfW, ry);
      }
      ctx.stroke();
      ctx.restore();
      break;
    }

    case 'SCI-08': {
      // 折叠磁力计伸杆：向外侧伸出细长交叉桁架长杆与末端金色磁通门探头
      const boomLen = 4.1 * deployP;
      const baseX = mx(geo.width * 0.35);
      const baseY = 0.06;
      const tipX = baseX + dir * boomLen;
      const halfH = 0.075;
      const bays = Math.max(2, Math.round(boomLen / 0.38));
      const bayW = (dir * boomLen) / bays;

      ctx.save();
      ctx.strokeStyle = MATERIAL_PALETTES.aluminum.highlight;
      ctx.lineWidth = Math.max(onePx * 1.3, 0.022);
      ctx.beginPath();
      ctx.moveTo(baseX, baseY - halfH);
      ctx.lineTo(tipX, baseY - halfH * 0.65);
      ctx.moveTo(baseX, baseY + halfH);
      ctx.lineTo(tipX, baseY + halfH * 0.65);
      for (let i = 0; i < bays; i++) {
        const x0 = baseX + i * bayW;
        const x1 = x0 + bayW;
        ctx.moveTo(x0, baseY - halfH * 0.85);
        ctx.lineTo(x1, baseY + halfH * 0.85);
        ctx.moveTo(x0, baseY + halfH * 0.85);
        ctx.lineTo(x1, baseY - halfH * 0.85);
      }
      ctx.stroke();

      // 末端镀金磁通门氦光泵双探头
      const sensorR = 0.085;
      ctx.fillStyle = createSphereRadialGradient(ctx, tipX, baseY, sensorR, 'goldFoil', true);
      ctx.beginPath();
      ctx.arc(tipX, baseY, sensorR, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
      break;
    }

    case 'SCI-13': {
      // 三关节采样机械臂：向外展开三段铰接臂杆、伺服转轴与末端岩芯采样铲
      const sx = mx(0.02);
      const sy = 0.24;
      const elbowX = sx + dir * (0.1 + 0.56 * deployP);
      const elbowY = sy + 0.16 * deployP;
      const wristX = elbowX + dir * (0.04 + 0.52 * deployP);
      const wristY = elbowY - (0.25 + 0.52 * deployP);
      const scoopX = wristX + dir * (0.04 + 0.24 * deployP);
      const scoopY = wristY - 0.22 * deployP;

      ctx.save();
      ctx.strokeStyle = MATERIAL_PALETTES.thermalWhite.base;
      ctx.lineWidth = Math.max(onePx * 2.2, 0.065);
      ctx.lineCap = 'round';
      ctx.lineJoin = 'round';
      ctx.beginPath();
      ctx.moveTo(sx, sy);
      ctx.lineTo(elbowX, elbowY);
      ctx.lineTo(wristX, wristY);
      ctx.lineTo(scoopX, scoopY);
      ctx.stroke();

      // 三处伺服关节圆盘
      ctx.fillStyle = MATERIAL_PALETTES.decouplerGray.base;
      for (const [jx, jy] of [
        [sx, sy],
        [elbowX, elbowY],
        [wristX, wristY],
      ]) {
        ctx.beginPath();
        ctx.arc(jx, jy, 0.055, 0, Math.PI * 2);
        ctx.fill();
      }

      // 末端采样铲斗与微钻尖
      ctx.fillStyle = MATERIAL_PALETTES.titaniumGrid.base;
      ctx.beginPath();
      ctx.moveTo(scoopX, scoopY + 0.07);
      ctx.lineTo(scoopX + dir * 0.2, scoopY - 0.02);
      ctx.lineTo(scoopX + dir * 0.08, scoopY - 0.12);
      ctx.lineTo(scoopX - dir * 0.04, scoopY - 0.06);
      ctx.closePath();
      ctx.fill();
      ctx.restore();
      break;
    }

    case 'AER-04': {
      // 折叠钛合金栅格翼：从贴壁竖直向下位置绕顶部铰链向外侧翻折 90° 展开蜂窝网格翼面
      const h = geo.height;
      const finLen = h * 0.88;
      const finThick = geo.width * 0.55;
      const hingeX = mx(0.02);
      const hingeY = h * 0.34;
      // deployP=0 时贴壁朝下 (angle=0)，deployP=1 时向外侧水平翻起 90° (dir * PI/2)
      const swingRad = dir * (Math.PI / 2) * deployP;

      ctx.save();
      ctx.translate(hingeX, hingeY);
      ctx.rotate(swingRad);

      // 钛灰栅格翼外框
      ctx.fillStyle = hexToRgba(MATERIAL_PALETTES.titaniumGrid.dark, 0.35);
      ctx.fillRect(-finThick / 2, -finLen, finThick, finLen);
      ctx.strokeStyle = MATERIAL_PALETTES.titaniumGrid.highlight;
      ctx.lineWidth = Math.max(onePx * 1.8, 0.035);
      ctx.strokeRect(-finThick / 2, -finLen, finThick, finLen);

      // 蜂窝斜交激波网格格栅
      const cells = h > 1.0 ? 6 : 4;
      const cellH = finLen / cells;
      ctx.strokeStyle = MATERIAL_PALETTES.titaniumGrid.base;
      ctx.lineWidth = Math.max(onePx * 1.1, 0.02);
      ctx.beginPath();
      for (let i = 0; i < cells; i++) {
        const y0 = -i * cellH;
        const y1 = y0 - cellH;
        ctx.moveTo(-finThick / 2, y0);
        ctx.lineTo(finThick / 2, y1);
        ctx.moveTo(finThick / 2, y0);
        ctx.lineTo(-finThick / 2, y1);
      }
      ctx.stroke();
      ctx.restore();
      break;
    }

    case 'AER-11': {
      // 液压气动减速板：向外翻起 70° 橙黑阻力板与银色液压撑杆
      const hingeX = mx(geo.width * 0.35);
      const hingeY = geo.height * 0.42;
      const panelLen = geo.height * 0.92;
      const panelThick = 0.085;
      const swingRad = dir * ((70 * Math.PI) / 180) * deployP;

      // 计算撑杆在障板中部的铰接点
      const attachDist = panelLen * 0.48;
      const sinA = Math.sin(swingRad);
      const cosA = Math.cos(swingRad);
      const strutEndX = hingeX + sinA * attachDist;
      const strutEndY = hingeY - cosA * attachDist;

      ctx.save();
      // 银色液压作动撑杆
      ctx.strokeStyle = MATERIAL_PALETTES.stainless.highlight;
      ctx.lineWidth = Math.max(onePx * 2, 0.045);
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.moveTo(mx(0.02), -geo.height * 0.12);
      ctx.lineTo(strutEndX, strutEndY);
      ctx.stroke();

      // 翻起的 70° 橙黑减速板
      ctx.translate(hingeX, hingeY);
      ctx.rotate(swingRad);
      ctx.fillStyle = '#FF7A1A';
      ctx.fillRect(-panelThick / 2, -panelLen, panelThick, panelLen);
      ctx.fillStyle = MATERIAL_PALETTES.heatTile.base;
      ctx.fillRect(-panelThick * 0.25, -panelLen * 0.92, panelThick * 0.5, panelLen * 0.84);
      ctx.restore();
      break;
    }

    case 'DEC-07': {
      // 展开式侧向对接口：翻开上下气动保护舱盖，向外顶出伸缩金属对接环
      const outerX = mx(geo.width / 2);
      const neckExt = 0.34 * deployP;
      const collarW = 0.92;
      const doorOpen = 0.26 * deployP;

      ctx.save();
      // 内部深色对接舱槽
      ctx.fillStyle = MATERIAL_PALETTES.nozzleInner.dark;
      const slotW = 0.14;
      ctx.fillRect(dir > 0 ? outerX - slotW : outerX, -0.52, slotW, 1.04);

      // 上下掀开的防热保护舱盖
      ctx.strokeStyle = MATERIAL_PALETTES.thermalWhite.highlight;
      ctx.lineWidth = Math.max(onePx * 2.2, 0.06);
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.moveTo(outerX, 0.54);
      ctx.lineTo(outerX + dir * doorOpen, 0.54 + doorOpen * 0.85);
      ctx.moveTo(outerX, -0.54);
      ctx.lineTo(outerX + dir * doorOpen, -0.54 - doorOpen * 0.85);
      ctx.stroke();

      // 伸出的波纹金属对接颈与 S 档导向对接环端面
      const neckX = dir > 0 ? outerX : outerX - neckExt;
      ctx.fillStyle = MATERIAL_PALETTES.decouplerGray.base;
      ctx.fillRect(neckX, -collarW * 0.42, neckExt, collarW * 0.84);

      const ringThick = 0.09;
      const ringX = dir > 0 ? outerX + neckExt - ringThick * 0.3 : outerX - neckExt - ringThick * 0.7;
      ctx.fillStyle = MATERIAL_PALETTES.aluminum.highlight;
      ctx.fillRect(ringX, -collarW * 0.5, ringThick, collarW);
      ctx.restore();
      break;
    }

    case 'DEC-08': {
      // 天钩抓取臂：四根机械抓爪向外张开 45°，露出中央捕获缓冲顶头
      const spreadRad = ((45 * Math.PI) / 180) * deployP;
      const pivotY = -0.02;
      const clawConfigs: { px: number; sign: number; scale: number; dim: boolean }[] = [
        { px: -0.22, sign: 1, scale: 0.82, dim: true },  // 内层左爪
        { px: 0.22, sign: -1, scale: 0.82, dim: true },  // 内层右爪
        { px: -0.40, sign: 1, scale: 1.0, dim: false },  // 外层左主爪
        { px: 0.40, sign: -1, scale: 1.0, dim: false },  // 外层右主爪
      ];

      ctx.save();
      // 中央捕获万向球头顶杆
      ctx.fillStyle = MATERIAL_PALETTES.goldFoil.base;
      ctx.fillRect(-0.08, pivotY, 0.16, 0.22 + 0.18 * deployP);

      for (const cfg of clawConfigs) {
        ctx.save();
        ctx.translate(cfg.px, pivotY);
        ctx.rotate(cfg.sign * spreadRad);
        const L = 0.56 * cfg.scale;
        ctx.fillStyle = cfg.dim
          ? MATERIAL_PALETTES.titaniumGrid.shadow
          : MATERIAL_PALETTES.titaniumGrid.highlight;
        ctx.beginPath();
        ctx.moveTo(-0.06, 0);
        ctx.lineTo(0.06, 0);
        ctx.lineTo(cfg.sign * 0.06, L * 0.68);
        ctx.lineTo(-cfg.sign * 0.12, L);
        ctx.lineTo(-cfg.sign * 0.08, L * 0.55);
        ctx.closePath();
        ctx.fill();
        ctx.restore();
      }
      ctx.restore();
      break;
    }

    case 'STR-06':
    case 'STR-07': {
      // 设备舱与有效载荷货舱：双侧蚌壳舱门向两侧掀开露出深色内部腔体与桁架内壁
      const ringH = SIZE_TIERS[env.variant.tier]?.ringHeight || 0.1;
      const bayBot = -geo.height / 2 + ringH * 1.1;
      const bayTop = geo.height / 2 - ringH * 1.1;
      const bayH = Math.max(0.2, bayTop - bayBot);
      const cavW = geo.width * 0.82 * Math.min(1, deployP * 1.25);

      ctx.save();
      // 敞开的深色设备货舱内壁与内部支撑桁架
      ctx.fillStyle = '#18202B';
      ctx.fillRect(-cavW / 2, bayBot, cavW, bayH);

      if (mediumAlpha > 0.08) {
        const bays = Math.max(2, Math.round(bayH / 0.65));
        const step = bayH / bays;
        ctx.strokeStyle = `rgba(148, 163, 184, ${0.42 * mediumAlpha})`;
        ctx.lineWidth = Math.max(onePx, 0.025);
        ctx.beginPath();
        ctx.moveTo(0, bayBot);
        ctx.lineTo(0, bayTop);
        for (let i = 0; i < bays; i++) {
          const y0 = bayBot + i * step;
          const y1 = y0 + step;
          ctx.moveTo(-cavW * 0.45, y0);
          ctx.lineTo(cavW * 0.45, y1);
          ctx.moveTo(cavW * 0.45, y0);
          ctx.lineTo(-cavW * 0.45, y1);
        }
        ctx.stroke();
      }

      // 向左右两侧外翻掀开的双侧白色蚌壳舱门翼缘
      const doorOut = geo.width * 0.34 * deployP;
      const doorThick = Math.max(0.06, geo.width * 0.1);
      ctx.fillStyle = MATERIAL_PALETTES.thermalWhite.base;
      ctx.strokeStyle = MATERIAL_PALETTES.thermalWhite.dark;
      ctx.lineWidth = onePx;

      // 左侧外翻门
      ctx.beginPath();
      ctx.roundRect(-geo.width / 2 - doorOut, bayBot, doorThick + doorOut * 0.35, bayH, 0.03);
      ctx.fill();
      ctx.stroke();

      // 右侧外翻门
      ctx.beginPath();
      ctx.roundRect(
        geo.width / 2 + doorOut - (doorThick + doorOut * 0.35),
        bayBot,
        doorThick + doorOut * 0.35,
        bayH,
        0.03
      );
      ctx.fill();
      ctx.stroke();
      ctx.restore();
      break;
    }
  }
}

interface ModuleDrawEnv {
  def: PartDefinition;
  variant: PartVariantConfig;
  geo: ResolvedPartGeometry;
  pxPerMeter: number;
  onePx: number;
  bleed: number;
  mirrored: boolean;
  mx: (x: number) => number;
  microAlpha: number;
  mediumAlpha: number;
  basicAlpha: number;
  deployP: number;
  timeSec: number;
  dyn: PartRenderDynamicState;
}

function drawSingleModule(ctx: CanvasRenderingContext2D, mod: DrawModule, env: ModuleDrawEnv): void {
  const { pxPerMeter, onePx, bleed, mx, microAlpha, mediumAlpha, deployP, timeSec, dyn } = env;

  switch (mod.kind) {
    case 'cylinder': {
      const cx = mx(mod.xOffset ?? 0);
      const xl = cx - mod.width / 2;
      const yb = mod.yBottom - bleed;
      const yt = mod.yTop + bleed;
      const h = yt - yb;

      ctx.save();
      ctx.beginPath();
      ctx.rect(xl, yb, mod.width, h);
      ctx.fillStyle = createCylinderFiveBandGradient(ctx, xl, mod.width, mod.material);
      ctx.fill();

      ctx.save();
      ctx.clip();
      drawSkinSurfaceDetails(ctx, {
        yBottom: mod.yBottom,
        yTop: mod.yTop,
        bottomWidth: mod.width,
        topWidth: mod.width,
        material: mod.material,
        skin: mod.skin,
        weldEveryM: mod.weldEveryM,
        stringers: mod.stringers,
        heatTintBottom: mod.heatTintBottom,
        pxPerMeter,
        microDetailAlpha: microAlpha,
        mediumDetailAlpha: mediumAlpha,
      });
      ctx.restore();

      ctx.beginPath();
      ctx.rect(xl, mod.yBottom, mod.width, mod.yTop - mod.yBottom);
      strokePartContourAndRimLight(
        ctx,
        [xl + mod.width, mod.yTop],
        [xl + mod.width, mod.yBottom],
        mod.material,
        pxPerMeter
      );
      ctx.restore();
      break;
    }

    case 'frustum': {
      const cx = mx(mod.xOffset ?? 0);
      const h = mod.yTop - mod.yBottom;
      const maxW = Math.max(mod.bottomWidth, mod.topWidth);
      const yb = mod.yBottom - bleed;
      const yt = mod.yTop + bleed;

      ctx.save();
      ctx.beginPath();
      if (mod.curve === 'smooth') {
        const steps = 10;
        for (let i = 0; i <= steps; i++) {
          const u = i / steps;
          const s = u * u * (3 - 2 * u);
          const w = mod.bottomWidth + (mod.topWidth - mod.bottomWidth) * s;
          const y = yb + u * (yt - yb);
          if (i === 0) ctx.moveTo(cx - w / 2, y);
          else ctx.lineTo(cx - w / 2, y);
        }
        for (let i = steps; i >= 0; i--) {
          const u = i / steps;
          const s = u * u * (3 - 2 * u);
          const w = mod.bottomWidth + (mod.topWidth - mod.bottomWidth) * s;
          const y = yb + u * (yt - yb);
          ctx.lineTo(cx + w / 2, y);
        }
      } else {
        ctx.moveTo(cx - mod.bottomWidth / 2, yb);
        ctx.lineTo(cx + mod.bottomWidth / 2, yb);
        ctx.lineTo(cx + mod.topWidth / 2, yt);
        ctx.lineTo(cx - mod.topWidth / 2, yt);
      }
      ctx.closePath();
      ctx.fillStyle = createCylinderFiveBandGradient(ctx, cx - maxW / 2, maxW, mod.material);
      ctx.fill();

      if (h > 0.1) {
        ctx.save();
        ctx.clip();
        drawSkinSurfaceDetails(ctx, {
          yBottom: mod.yBottom,
          yTop: mod.yTop,
          bottomWidth: mod.bottomWidth,
          topWidth: mod.topWidth,
          material: mod.material,
          skin: mod.skin,
          stringers: mod.stringers,
          pxPerMeter,
          microDetailAlpha: microAlpha,
          mediumDetailAlpha: mediumAlpha,
        });
        ctx.restore();
      }

      strokePartContourAndRimLight(
        ctx,
        [cx + mod.topWidth / 2, mod.yTop],
        [cx + mod.bottomWidth / 2, mod.yBottom],
        mod.material,
        pxPerMeter
      );
      ctx.restore();
      break;
    }

    case 'nosecone': {
      const cx = mx(mod.xOffset ?? 0);
      const D = mod.baseWidth;
      const h = mod.yTop - mod.yBottom;
      const steps = 12;

      ctx.save();
      ctx.beginPath();
      const rightPts: [number, number][] = [];
      const leftPts: [number, number][] = [];
      for (let i = 0; i <= steps; i++) {
        const u = i / steps;
        let hw: number;
        if (mod.profile === 'hemisphere') {
          hw = (D / 2) * Math.sqrt(Math.max(0, 1 - u * u));
        } else if (mod.profile === 'ogive') {
          hw = i === steps ? 0.01 * D : (D / 2) * Math.pow(1 - Math.pow(u, 1.85), 0.78);
        } else {
          hw = i === steps ? 0.08 * D : (D / 2) * (1 - 0.84 * Math.pow(u, 1.15));
        }
        const y = mod.yBottom + u * h;
        rightPts.push([cx + hw, y]);
        leftPts.push([cx - hw, y]);
      }
      rightPts.forEach(([x, y], i) => (i === 0 ? ctx.moveTo(x, y) : ctx.lineTo(x, y)));
      for (let i = leftPts.length - 1; i >= 0; i--) {
        ctx.lineTo(leftPts[i][0], leftPts[i][1]);
      }
      ctx.closePath();

      ctx.fillStyle = createCylinderFiveBandGradient(ctx, cx - D / 2, D, mod.material);
      ctx.fill();

      if (mod.heatTileBelly) {
        ctx.save();
        ctx.clip();
        ctx.fillStyle = MATERIAL_PALETTES.heatTile.base;
        const bx0 = cx + (env.mirrored ? -D * 0.08 : D * 0.08);
        const bx1 = cx + (env.mirrored ? -D * 0.58 : D * 0.58);
        ctx.fillRect(
          Math.min(bx0, bx1),
          Math.min(mod.yBottom, mod.yTop),
          Math.abs(bx1 - bx0),
          Math.abs(h)
        );
        ctx.restore();
      }

      strokePartContourAndRimLight(
        ctx,
        rightPts[rightPts.length - 1],
        rightPts[0],
        mod.material,
        pxPerMeter
      );
      ctx.restore();
      break;
    }

    case 'interfaceRing': {
      drawInterfaceRing(ctx, mx(mod.xOffset ?? 0), mod.yCenter, mod.height, mod.width, pxPerMeter);
      break;
    }

    case 'propellantBand': {
      drawPropellantBand(ctx, mod.yCenter, mod.height, mod.width, mod.propellantStyle);
      break;
    }

    case 'warningBand': {
      drawWarningBand(ctx, mod.yCenter, mod.height, mod.width, mod.bolts && mediumAlpha > 0.1);
      break;
    }

    case 'sphere': {
      const cx = mx(mod.cx);
      ctx.save();
      ctx.beginPath();
      ctx.arc(cx, mod.cy, mod.radius, 0, Math.PI * 2);
      ctx.fillStyle = createSphereRadialGradient(ctx, cx, mod.cy, mod.radius, mod.material, true);
      ctx.fill();
      if (mod.equatorSeam && mediumAlpha > 0.1) {
        ctx.strokeStyle = hexToRgba(MATERIAL_PALETTES[mod.material].dark, 0.45 * mediumAlpha);
        ctx.lineWidth = onePx;
        ctx.beginPath();
        ctx.moveTo(cx - mod.radius, mod.cy);
        ctx.lineTo(cx + mod.radius, mod.cy);
        ctx.stroke();
      }
      ctx.restore();
      break;
    }

    case 'torus': {
      const rTube = mod.tubeHeight / 2;
      const xl = -mod.outerWidth / 2;
      ctx.save();
      ctx.beginPath();
      ctx.roundRect(xl, mod.cy - rTube, mod.outerWidth, mod.tubeHeight, rTube);
      ctx.fillStyle = createCylinderFiveBandGradient(ctx, xl, mod.outerWidth, mod.material);
      ctx.fill();
      ctx.strokeStyle = hexToRgba(MATERIAL_PALETTES[mod.material].dark, 0.6);
      ctx.lineWidth = onePx;
      ctx.stroke();
      ctx.restore();
      break;
    }

    case 'box': {
      // 01 文档 2.1 节：方盒零件整体基色，顶边 1px 高光，底部 8% 阴影带
      const cx = mx(mod.cx);
      const pal = MATERIAL_PALETTES[mod.material];
      const xl = cx - mod.width / 2;
      const yb = mod.cy - mod.height / 2;
      const r = Math.min(mod.radius ?? 0.03, mod.width * 0.25, mod.height * 0.25);

      ctx.save();
      ctx.beginPath();
      ctx.roundRect(xl, yb, mod.width, mod.height, r);
      ctx.fillStyle = pal.base;
      ctx.fill();

      ctx.save();
      ctx.clip();
      ctx.fillStyle = pal.shadow;
      ctx.fillRect(xl, yb, mod.width, mod.height * 0.12);
      ctx.fillStyle = pal.highlight;
      ctx.fillRect(xl, yb + mod.height - onePx * 1.5, mod.width, onePx * 1.5);
      if (mod.panelLines && mediumAlpha > 0.1) {
        ctx.strokeStyle = hexToRgba(pal.dark, 0.35 * mediumAlpha);
        ctx.lineWidth = onePx;
        ctx.strokeRect(xl + mod.width * 0.12, yb + mod.height * 0.16, mod.width * 0.76, mod.height * 0.68);
      }
      ctx.restore();

      ctx.strokeStyle = hexToRgba(pal.dark, 0.7);
      ctx.lineWidth = onePx;
      ctx.stroke();
      ctx.restore();
      break;
    }

    case 'polygon': {
      if (mod.points.length < 3) break;
      const pal = MATERIAL_PALETTES[mod.material];
      let minX = Infinity;
      let maxX = -Infinity;
      ctx.save();
      ctx.beginPath();
      mod.points.forEach(([px, py], i) => {
        const vx = mx(px);
        minX = Math.min(minX, vx);
        maxX = Math.max(maxX, vx);
        if (i === 0) ctx.moveTo(vx, py);
        else ctx.lineTo(vx, py);
      });
      ctx.closePath();
      ctx.fillStyle = mod.flatShade
        ? pal.base
        : createCylinderFiveBandGradient(ctx, minX, Math.max(0.05, maxX - minX), mod.material);
      ctx.fill();
      ctx.strokeStyle = hexToRgba(pal.dark, 0.7);
      ctx.lineWidth = onePx;
      ctx.stroke();
      ctx.restore();
      break;
    }

    case 'nozzle': {
      // 07 文档 1.4 节：抛物线三段喷管 + 0.03m 出口加强环 + 铌延伸段 + 万向节摆动 + 余热红光
      const cx = mx(mod.xOffset);
      const len = mod.yTop - mod.yBottom;
      const gimbal = mod.gimbalable ? (dyn.gimbalAngleRad ?? 0) : 0;
      const fixedTilt = ((mod.tiltDeg ?? 0) * Math.PI) / 180 * (env.mirrored ? -1 : 1);

      ctx.save();
      ctx.translate(cx, mod.yTop);
      ctx.rotate(gimbal + fixedTilt);

      const hwThroat = mod.throatWidth / 2;
      const hwExit = mod.exitWidth / 2;

      const buildBellPath = () => {
        ctx.beginPath();
        ctx.moveTo(-hwThroat, 0);
        // 抛物线起始角 30 deg，出口角 8 deg
        ctx.bezierCurveTo(
          -hwThroat - (hwExit - hwThroat) * 0.55,
          -len * 0.28,
          -hwExit + (hwExit - hwThroat) * 0.08,
          -len * 0.72,
          -hwExit,
          -len
        );
        ctx.lineTo(hwExit, -len);
        ctx.bezierCurveTo(
          hwExit - (hwExit - hwThroat) * 0.08,
          -len * 0.72,
          hwThroat + (hwExit - hwThroat) * 0.55,
          -len * 0.28,
          hwThroat,
          0
        );
        ctx.closePath();
      };

      buildBellPath();
      ctx.fillStyle = createCylinderFiveBandGradient(ctx, -hwExit, mod.exitWidth, mod.material);
      ctx.fill();

      // 真空发动机下部 40% 铌合金延伸段 + 0.02m 连接环
      if (mod.niobiumRatio && mod.niobiumRatio > 0) {
        const splitY = -len * (1 - mod.niobiumRatio);
        ctx.save();
        buildBellPath();
        ctx.clip();
        ctx.fillStyle = createCylinderFiveBandGradient(ctx, -hwExit, mod.exitWidth, 'niobium');
        ctx.fillRect(-hwExit - 0.1, -len - 0.05, mod.exitWidth + 0.2, len * mod.niobiumRatio + 0.05);
        ctx.fillStyle = MATERIAL_PALETTES.aluminum.base;
        ctx.fillRect(-hwExit, splitY - 0.01, mod.exitWidth, 0.02);
        ctx.restore();
      }

      // 出口 0.03m 加强环与内壁深色窄边
      const rimH = Math.min(0.035, len * 0.1);
      ctx.fillStyle = MATERIAL_PALETTES.nozzleInner.dark;
      ctx.fillRect(-hwExit * 0.94, -len, mod.exitWidth * 0.94, rimH * 0.7);
      ctx.fillStyle = createCylinderFiveBandGradient(ctx, -hwExit, mod.exitWidth, 'aluminum');
      ctx.fillRect(-hwExit, -len, mod.exitWidth, rimH * 0.65);

      // 工作与关机后 8 秒喉部/铌裙边余热红光 #FF6A00（02 文档 1.7 节）
      const heatGlow = Math.max(dyn.throttle ?? 0, dyn.afterglow ?? 0);
      if (heatGlow > 0.03 && !mod.backRowDim) {
        ctx.save();
        buildBellPath();
        ctx.clip();
        ctx.globalCompositeOperation = 'lighter';
        const hg = ctx.createLinearGradient(0, 0, 0, -len);
        hg.addColorStop(0, `rgba(255, 106, 0, ${0.55 * heatGlow})`);
        hg.addColorStop(0.5, `rgba(255, 70, 0, ${0.28 * heatGlow})`);
        hg.addColorStop(1, `rgba(255, 50, 0, ${mod.niobiumRatio ? 0.35 * heatGlow : 0.05})`);
        ctx.fillStyle = hg;
        ctx.fillRect(-hwExit, -len, mod.exitWidth, len);
        ctx.restore();
      }

      // 后排交错喷管采用原生半透明暗影叠绘代替 Safari 不兼容/慢速的 ctx.filter
      if (mod.backRowDim) {
        buildBellPath();
        ctx.fillStyle = 'rgba(8, 12, 20, 0.28)';
        ctx.fill();
      }
      ctx.restore();
      break;
    }

    case 'turbopump': {
      if (mediumAlpha <= 0.05) break;
      // 07 文档 1.5 节：随 mx 水平坐标镜像映射，同时保持高光偏左上不翻转主光源
      const cx = mx(mod.xOffset);
      ctx.save();
      ctx.globalAlpha *= mediumAlpha;
      ctx.beginPath();
      ctx.roundRect(cx - mod.width / 2, mod.yCenter - mod.height / 2, mod.width, mod.height, 0.03);
      ctx.fillStyle = MATERIAL_PALETTES.aluminum.shadow;
      ctx.fill();
      const voluteR = Math.min(mod.width, mod.height) * 0.38;
      ctx.beginPath();
      ctx.arc(cx, mod.yCenter, voluteR, 0, Math.PI * 2);
      ctx.fillStyle = createSphereRadialGradient(ctx, cx, mod.yCenter, voluteR, 'aluminum', true);
      ctx.fill();
      if (mod.exhaustRight) {
        ctx.strokeStyle = MATERIAL_PALETTES.stainless.shadow;
        ctx.lineWidth = Math.max(onePx * 1.5, 0.03);
        ctx.beginPath();
        ctx.moveTo(mx(-mod.xOffset), mod.yCenter);
        ctx.lineTo(mx(-mod.xOffset + 0.05), mod.yCenter - mod.height * 0.75);
        ctx.stroke();
      }
      ctx.restore();
      break;
    }

    case 'pipe': {
      if (mediumAlpha <= 0.05 || mod.points.length < 2) break;
      ctx.save();
      ctx.globalAlpha *= mediumAlpha;
      ctx.strokeStyle = MATERIAL_PALETTES[mod.material ?? 'aluminum'].highlight;
      ctx.lineWidth = Math.max(onePx * 1.4, mod.thickness);
      ctx.lineCap = 'round';
      ctx.lineJoin = 'round';
      ctx.beginPath();
      mod.points.forEach(([px, py], i) => {
        const vx = mx(px);
        if (i === 0) ctx.moveTo(vx, py);
        else ctx.lineTo(vx, py);
      });
      ctx.stroke();
      ctx.restore();
      break;
    }

    case 'window': {
      // 07 文档 1.6 节：0.03m 铝银外框 + #1A2B3F 玻璃 + 45° 反光条 + 夜间 #FFD58A 暖光与 0.15m 柔和光晕
      const cx = mx(mod.cx);
      const nightLit = Boolean(dyn.isNightOrShadow || dyn.lightsOn);
      ctx.save();

      if (nightLit) {
        ctx.save();
        ctx.globalCompositeOperation = 'lighter';
        const haloR = Math.max(mod.width, mod.height) * 0.7 + 0.15;
        const hg = ctx.createRadialGradient(cx, mod.cy, 0.02, cx, mod.cy, haloR);
        hg.addColorStop(0, 'rgba(255, 213, 138, 0.55)');
        hg.addColorStop(1, 'rgba(255, 213, 138, 0.0)');
        ctx.fillStyle = hg;
        ctx.beginPath();
        ctx.arc(cx, mod.cy, haloR, 0, Math.PI * 2);
        ctx.fill();
        ctx.restore();
      }

      ctx.beginPath();
      if (mod.shape === 'circle') {
        ctx.arc(cx, mod.cy, mod.width / 2, 0, Math.PI * 2);
      } else if (mod.shape === 'triangle') {
        ctx.moveTo(cx - mod.width / 2, mod.cy - mod.height / 2);
        ctx.lineTo(cx + mod.width / 2, mod.cy - mod.height / 2);
        ctx.lineTo(cx, mod.cy + mod.height / 2);
        ctx.closePath();
      } else if (mod.shape === 'canopy' || mod.shape === 'cupola') {
        ctx.ellipse(cx, mod.cy, mod.width / 2, mod.height / 2, 0, 0, Math.PI);
        ctx.closePath();
      } else {
        ctx.roundRect(cx - mod.width / 2, mod.cy - mod.height / 2, mod.width, mod.height, 0.03);
      }

      ctx.fillStyle = nightLit ? '#FFD58A' : '#1A2B3F';
      ctx.fill();

      // 45° 反光条 #8FB8E0 45%
      if (!nightLit && mediumAlpha > 0.1) {
        ctx.save();
        ctx.clip();
        ctx.strokeStyle = 'rgba(143, 184, 224, 0.45)';
        ctx.lineWidth = Math.max(onePx * 1.5, mod.width * 0.18);
        ctx.beginPath();
        ctx.moveTo(cx - mod.width * 0.5, mod.cy - mod.height * 0.2);
        ctx.lineTo(cx + mod.width * 0.2, mod.cy + mod.height * 0.5);
        ctx.stroke();
        ctx.restore();
      }

      ctx.strokeStyle = MATERIAL_PALETTES.aluminum.base;
      ctx.lineWidth = Math.max(onePx, 0.03);
      ctx.stroke();
      ctx.restore();
      break;
    }

    case 'hatch': {
      if (mediumAlpha <= 0.05) break;
      const cx = mx(mod.cx);
      ctx.save();
      ctx.globalAlpha *= mediumAlpha;
      ctx.strokeStyle = 'rgba(60, 70, 84, 0.65)';
      ctx.lineWidth = Math.max(onePx, 0.02);
      ctx.beginPath();
      if (mod.round) {
        ctx.arc(cx, mod.cy, mod.width / 2, 0, Math.PI * 2);
      } else {
        ctx.roundRect(cx - mod.width / 2, mod.cy - mod.height / 2, mod.width, mod.height, 0.06);
      }
      ctx.stroke();
      // 黄色舱门把手
      ctx.fillStyle = '#F2C230';
      ctx.fillRect(cx + mod.width * 0.26, mod.cy - 0.04, 0.04, 0.08);
      ctx.restore();
      break;
    }

    case 'truss': {
      // 镂空桁架，斜撑透出背景
      const pal = MATERIAL_PALETTES[mod.material ?? 'aluminum'];
      const xl = -mod.width / 2;
      const xr = mod.width / 2;
      const h = mod.yTop - mod.yBottom;
      const bays = Math.max(1, mod.bays);
      const bayH = h / bays;
      const strutW = Math.max(onePx * 1.5, Math.min(0.07, mod.width * 0.06));

      ctx.save();
      ctx.strokeStyle = pal.base;
      ctx.lineWidth = strutW;
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.moveTo(xl + strutW / 2, mod.yBottom);
      ctx.lineTo(xl + strutW / 2, mod.yTop);
      ctx.moveTo(xr - strutW / 2, mod.yBottom);
      ctx.lineTo(xr - strutW / 2, mod.yTop);
      for (let i = 0; i < bays; i++) {
        const y0 = mod.yBottom + i * bayH;
        const y1 = y0 + bayH;
        ctx.moveTo(xl, y0);
        ctx.lineTo(xr, y0);
        ctx.moveTo(xl, y0);
        ctx.lineTo(xr, y1);
        ctx.moveTo(xr, y0);
        ctx.lineTo(xl, y1);
      }
      ctx.moveTo(xl, mod.yTop);
      ctx.lineTo(xr, mod.yTop);
      ctx.stroke();
      ctx.restore();
      break;
    }

    case 'heatShield': {
      // 07 文档 1.7 节：底面外凸 0.06D + 烧蚀三阶段变黑开裂 + 充气 6m 叠环钝锥
      const char = dyn.charLevel ?? 0;
      const mat: MaterialId = char > 0.45 ? 'ablatorCharred' : 'ablatorShield';
      const D = mod.inflatable ? mod.width + deployP * (6.0 - mod.width) : mod.width;
      const bulge = 0.06 * D;

      ctx.save();
      ctx.beginPath();
      ctx.moveTo(-D / 2, mod.yTop);
      ctx.lineTo(D / 2, mod.yTop);
      ctx.lineTo(D / 2, mod.yBottom);
      ctx.quadraticCurveTo(0, mod.yBottom - bulge * 2, -D / 2, mod.yBottom);
      ctx.closePath();
      ctx.fillStyle = createCylinderFiveBandGradient(ctx, -D / 2, D, mat);
      ctx.fill();

      if (mod.inflatable && deployP > 0.1) {
        // 多道充气环纹
        ctx.strokeStyle = 'rgba(20, 16, 14, 0.35)';
        ctx.lineWidth = onePx * 1.2;
        for (let r = 1; r <= 4; r++) {
          const rw = (D / 2) * (r / 4);
          ctx.beginPath();
          ctx.moveTo(-rw, mod.yTop - (r - 1) * 0.08);
          ctx.lineTo(rw, mod.yTop - (r - 1) * 0.08);
          ctx.stroke();
        }
      }

      if (char > 0.25 && microAlpha > 0.1) {
        ctx.strokeStyle = `rgba(12, 9, 7, ${Math.min(0.85, char)})`;
        ctx.lineWidth = onePx;
        for (let i = -3; i <= 3; i++) {
          ctx.beginPath();
          ctx.moveTo(i * D * 0.11, mod.yBottom);
          ctx.lineTo(i * D * 0.13 + 0.04, mod.yTop * 0.6);
          ctx.stroke();
        }
      }
      ctx.restore();
      break;
    }

    case 'solarArray': {
      // 02 文档 M 类 & 07 文档 2.7 节：贴片 / 手风琴折叠 / 对展双翼 / 旋转金色电池毯 / 折扇太阳翼
      const dir = env.mirrored ? -1 : 1;
      const ax = mx(mod.anchorX);
      const ay = mod.anchorY;

      ctx.save();
      if (mod.style === 'patch') {
        drawSolarPanelRect(ctx, ax - mod.stowedWidth / 2, ay - mod.stowedHeight / 2, mod.stowedWidth, mod.stowedHeight, onePx, mediumAlpha, timeSec);
      } else {
        // 底座盒
        ctx.fillStyle = MATERIAL_PALETTES.aluminum.base;
        ctx.fillRect(ax - mod.stowedWidth / 2, ay - mod.stowedHeight / 2, mod.stowedWidth, mod.stowedHeight);

        if (deployP > 0.02) {
          if (mod.style === 'fan') {
            const rad = mod.deployedSpan * deployP;
            const maxAngle = Math.PI * deployP;
            ctx.fillStyle = MATERIAL_PALETTES.solarCell.base;
            ctx.beginPath();
            ctx.moveTo(ax, ay);
            ctx.arc(ax, ay, rad, -maxAngle / 2 + (dir < 0 ? Math.PI : 0), maxAngle / 2 + (dir < 0 ? Math.PI : 0));
            ctx.closePath();
            ctx.fill();
            ctx.strokeStyle = '#C9CED6';
            ctx.lineWidth = onePx * 1.2;
            ctx.stroke();
          } else if (mod.style === 'dualWing') {
            const span = mod.deployedSpan * deployP;
            drawSolarPanelRect(ctx, ax + 0.1, ay - mod.deployedHeight / 2, span, mod.deployedHeight, onePx, mediumAlpha, timeSec);
            drawSolarPanelRect(ctx, ax - 0.1 - span, ay - mod.deployedHeight / 2, span, mod.deployedHeight, onePx, mediumAlpha, timeSec);
          } else if (mod.style === 'blanket') {
            const mastP = Math.min(1, deployP / 0.62);
            const blanketP = Math.max(0, (deployP - 0.55) / 0.45);
            const mastLen = mod.deployedSpan * mastP;
            // 中央金色桁架桅杆
            ctx.strokeStyle = MATERIAL_PALETTES.goldFoil.base;
            ctx.lineWidth = Math.max(onePx * 2, 0.08);
            ctx.beginPath();
            ctx.moveTo(ax, ay);
            ctx.lineTo(ax + dir * mastLen, ay);
            ctx.stroke();
            if (blanketP > 0.01) {
              const bw = mastLen * 0.92;
              const bh = (mod.deployedHeight * 0.44) * blanketP;
              const xl = dir > 0 ? ax + mastLen * 0.06 : ax - mastLen * 0.98;
              drawSolarPanelRect(ctx, xl, ay + 0.1, bw, bh, onePx, mediumAlpha, timeSec, true);
              drawSolarPanelRect(ctx, xl, ay - 0.1 - bh, bw, bh, onePx, mediumAlpha, timeSec, true);
            }
          } else {
            // 手风琴逐片展开
            const panels = Math.max(1, mod.panels);
            const pWidth = (mod.deployedSpan / panels) * deployP;
            for (let i = 0; i < panels; i++) {
              const px = dir > 0 ? ax + mod.stowedWidth / 2 + i * pWidth : ax - mod.stowedWidth / 2 - (i + 1) * pWidth;
              drawSolarPanelRect(ctx, px, ay - mod.deployedHeight / 2, Math.max(0.02, pWidth - 0.02), mod.deployedHeight, onePx, mediumAlpha, timeSec);
            }
          }
        }
      }
      ctx.restore();
      break;
    }

    case 'landingLeg': {
      const dir = env.mirrored ? -1 : 1;
      const ax = mx(mod.anchorX);
      const ay = mod.anchorY;
      ctx.save();
      if (mod.style === 'gearFixed' || mod.style === 'gearRetract') {
        const p = mod.style === 'gearFixed' ? 1 : deployP;
        const baseEdgeX = mx(-env.geo.width / 2);
        const housingThick = Math.min(mod.stowedWidth, 0.24);
        const hx0 = dir > 0 ? baseEdgeX : baseEdgeX - housingThick;
        const hy0 = -mod.stowedHeight * 0.44;
        const hhBox = mod.stowedHeight * 0.88;

        if (p > 0.04) {
          const wheelR = mod.footWidth * 0.5;
          const wx = ax + dir * mod.reachX * p;
          const wy = ay - mod.reachY * p;

          // 后部液压斜撑锁定连杆 (Drag Brace)
          const braceRootY = ay + mod.stowedHeight * 0.24;
          const midStrutX = ax + (wx - ax) * 0.58;
          const midStrutY = ay + (wy - ay) * 0.58;
          ctx.strokeStyle = MATERIAL_PALETTES.stainless.shadow;
          ctx.lineWidth = Math.max(onePx * 1.6, 0.042);
          ctx.lineCap = 'round';
          ctx.beginPath();
          ctx.moveTo(ax + dir * 0.04, braceRootY);
          ctx.lineTo(midStrutX, midStrutY);
          ctx.stroke();

          // 前置剪刀形防扭连杆 (Torque Scissor Links)
          const kneeX = midStrutX + dir * 0.03;
          const kneeY = midStrutY + wheelR * 0.55;
          ctx.strokeStyle = MATERIAL_PALETTES.aluminum.shadow;
          ctx.lineWidth = Math.max(onePx * 1.3, 0.03);
          ctx.beginPath();
          ctx.moveTo(midStrutX, midStrutY + 0.06);
          ctx.lineTo(kneeX, kneeY - 0.05);
          ctx.lineTo(wx - dir * 0.04, wy + wheelR * 0.35);
          ctx.stroke();

          // 主油气减震支柱外筒 + 镀铬内活塞杆
          ctx.strokeStyle = MATERIAL_PALETTES.aluminum.base;
          ctx.lineWidth = Math.max(onePx * 2.6, 0.085);
          ctx.beginPath();
          ctx.moveTo(ax, ay);
          ctx.lineTo(ax + (wx - ax) * 0.66, ay + (wy - ay) * 0.66);
          ctx.stroke();

          ctx.strokeStyle = MATERIAL_PALETTES.stainless.highlight;
          ctx.lineWidth = Math.max(onePx * 2.0, 0.058);
          ctx.beginPath();
          ctx.moveTo(ax + (wx - ax) * 0.62, ay + (wy - ay) * 0.62);
          ctx.lineTo(wx, wy);
          ctx.stroke();

          // 航空厚壁橡胶轮胎 + 铝合金轮毂 + 盘式刹车卡钳
          ctx.fillStyle = MATERIAL_PALETTES.rubber.dark;
          ctx.beginPath();
          ctx.arc(wx, wy, wheelR, 0, Math.PI * 2);
          ctx.fill();

          ctx.fillStyle = MATERIAL_PALETTES.rubber.base;
          ctx.beginPath();
          ctx.arc(wx, wy, wheelR * 0.84, 0, Math.PI * 2);
          ctx.fill();

          ctx.fillStyle = MATERIAL_PALETTES.aluminum.highlight;
          ctx.beginPath();
          ctx.arc(wx, wy, wheelR * 0.48, 0, Math.PI * 2);
          ctx.fill();

          ctx.fillStyle = MATERIAL_PALETTES.titaniumGrid.dark;
          ctx.beginPath();
          ctx.arc(wx, wy, wheelR * 0.22, 0, Math.PI * 2);
          ctx.fill();
        }

        // 紧贴机腹的流线型轮舱整流包皮 (Blister Fairing) 与黑色防热瓦舱门
        ctx.fillStyle =
          mod.style === 'gearRetract'
            ? MATERIAL_PALETTES.thermalWhite.base
            : MATERIAL_PALETTES.aluminum.base;
        ctx.beginPath();
        ctx.roundRect(hx0, hy0, housingThick, hhBox, 0.05);
        ctx.fill();
        ctx.strokeStyle = hexToRgba(MATERIAL_PALETTES.aluminum.dark, 0.65);
        ctx.lineWidth = onePx;
        ctx.stroke();

        if (mod.style === 'gearRetract') {
          const tileThick = housingThick * 0.42;
          const tx0 = dir > 0 ? hx0 + housingThick - tileThick : hx0;
          ctx.fillStyle = MATERIAL_PALETTES.heatTile.base;
          ctx.beginPath();
          ctx.roundRect(tx0, hy0 + 0.02, tileThick, hhBox - 0.04, 0.03);
          ctx.fill();

          // 放下状态下的侧掀防热轮舱折门边缘
          if (p > 0.15) {
            ctx.strokeStyle = MATERIAL_PALETTES.thermalWhite.highlight;
            ctx.lineWidth = Math.max(onePx * 1.6, 0.036);
            ctx.beginPath();
            const doorX = dir > 0 ? hx0 + housingThick + 0.05 * p : hx0 - 0.05 * p;
            ctx.moveTo(doorX, hy0 + hhBox * 0.14);
            ctx.lineTo(doorX, hy0 + hhBox * 0.78);
            ctx.stroke();
          }
        }
      } else if (mod.style === 'wheel') {
        // 探测车驱动轮（保持全地形悬挂摇臂与轮胎）
        ctx.fillStyle = MATERIAL_PALETTES.carbonBlack.base;
        ctx.fillRect(ax - mod.stowedWidth * 0.3, ay - mod.stowedHeight * 0.25, mod.stowedWidth * 0.6, mod.stowedHeight * 0.5);
        const wheelR = mod.footWidth * 0.5;
        const wx = ax + dir * mod.reachX;
        const wy = ay - mod.reachY;
        ctx.strokeStyle = MATERIAL_PALETTES.aluminum.highlight;
        ctx.lineWidth = Math.max(onePx * 2.2, 0.075);
        ctx.beginPath();
        ctx.moveTo(ax, ay);
        ctx.lineTo(wx, wy);
        ctx.stroke();
        ctx.fillStyle = MATERIAL_PALETTES.rubber.base;
        ctx.beginPath();
        ctx.arc(wx, wy, wheelR, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = MATERIAL_PALETTES.aluminum.base;
        ctx.beginPath();
        ctx.arc(wx, wy, wheelR * 0.48, 0, Math.PI * 2);
        ctx.fill();
      } else if (mod.style === 'skid') {
        // SK-15 铬镍合金耐热弓形着陆滑橇侧视图
        const p = env.def.capabilities.isDeployable ? deployP : 1;
        const fx = ax + dir * mod.reachX * p;
        const fy = ay - mod.stowedHeight * 0.3 - mod.reachY * p;
        ctx.strokeStyle = MATERIAL_PALETTES.titaniumGrid.highlight;
        ctx.lineWidth = Math.max(onePx * 2.2, 0.065);
        ctx.lineCap = 'round';
        ctx.beginPath();
        ctx.moveTo(ax, ay + mod.stowedHeight * 0.28);
        ctx.quadraticCurveTo(ax + dir * mod.reachX * 0.35, (ay + fy) * 0.5, fx, fy);
        ctx.stroke();
        // 平行机身方向的长条耐磨滑靴（沿 y 轴展开，前端微翘防绊）
        const skidLen = mod.footWidth;
        ctx.strokeStyle = MATERIAL_PALETTES.stainless.highlight;
        ctx.lineWidth = Math.max(onePx * 2.4, 0.06);
        ctx.beginPath();
        ctx.moveTo(fx, fy - skidLen * 0.45);
        ctx.lineTo(fx, fy + skidLen * 0.38);
        ctx.lineTo(fx - dir * 0.07, fy + skidLen * 0.52);
        ctx.stroke();
      } else if (mod.style === 'airbag') {
        const r = mod.stowedWidth * 0.5 + deployP * mod.reachX;
        ctx.fillStyle = createSphereRadialGradient(ctx, ax, ay, r, 'thermalWhite', true);
        for (const [ox, oy] of [[-0.35, 0], [0.35, 0], [0, -0.35], [0, 0.35]]) {
          ctx.beginPath();
          ctx.arc(ax + ox * r, ay + oy * r, r * 0.65, 0, Math.PI * 2);
          ctx.fill();
        }
      } else {
        // 伸缩着陆腿与大型折叠 A 字着陆腿
        ctx.fillStyle = MATERIAL_PALETTES.carbonBlack.base;
        ctx.fillRect(ax - mod.stowedWidth / 2, ay - mod.stowedHeight / 2, mod.stowedWidth, mod.stowedHeight);

        const fx = ax + dir * mod.reachX * deployP;
        const fy = ay - mod.stowedHeight * 0.3 - mod.reachY * deployP;
        ctx.strokeStyle = MATERIAL_PALETTES.aluminum.highlight;
        ctx.lineWidth = Math.max(onePx * 2.2, 0.08);
        ctx.lineCap = 'round';
        ctx.beginPath();
        ctx.moveTo(ax, ay + mod.stowedHeight * 0.35);
        ctx.lineTo(fx, fy);
        // 液压斜撑连杆
        ctx.moveTo(ax, ay - mod.stowedHeight * 0.35);
        ctx.lineTo((ax + fx) * 0.55, (ay + fy) * 0.52);
        ctx.stroke();

        // 圆形脚垫
        if (deployP > 0.05) {
          ctx.fillStyle = MATERIAL_PALETTES.aluminum.shadow;
          ctx.fillRect(fx - mod.footWidth / 2, fy - 0.06, mod.footWidth, 0.06);
        }
      }
      ctx.restore();
      break;
    }

    case 'antenna': {
      const dir = env.mirrored ? -1 : 1;
      const ax = mx(mod.anchorX);
      const ay = mod.anchorY;
      ctx.save();
      if (mod.style === 'whip' || mod.style === 'telescopic') {
        const p = mod.style === 'whip' ? 1 : 0.15 + 0.85 * deployP;
        const tipX = ax + dir * mod.lengthOrDiam * 0.35 * p;
        const tipY = ay + mod.lengthOrDiam * 0.9 * p;
        ctx.strokeStyle = MATERIAL_PALETTES.stainless.highlight;
        ctx.lineWidth = Math.max(onePx * 1.4, 0.03);
        ctx.beginPath();
        ctx.moveTo(ax, ay);
        ctx.lineTo(tipX, tipY);
        ctx.stroke();
        if (dyn.commTransmitting && Math.sin(timeSec * 12) > 0) {
          ctx.fillStyle = UI_COLORS.accentBlue;
          ctx.beginPath();
          ctx.arc(tipX, tipY, Math.max(onePx * 2.5, 0.06), 0, Math.PI * 2);
          ctx.fill();
        }
      } else if (mod.style === 'phasedArray') {
        ctx.fillStyle = MATERIAL_PALETTES.carbonBlack.base;
        ctx.fillRect(ax - mod.lengthOrDiam / 2, ay - mod.lengthOrDiam * 0.3, mod.lengthOrDiam, mod.lengthOrDiam * 0.6);
        ctx.strokeStyle = MATERIAL_PALETTES.aluminum.base;
        ctx.lineWidth = onePx;
        ctx.strokeRect(ax - mod.lengthOrDiam / 2, ay - mod.lengthOrDiam * 0.3, mod.lengthOrDiam, mod.lengthOrDiam * 0.6);
      } else {
        // 碟面 / 中继碟 / 伞状金色网面天线
        const p = mod.style === 'relayDish' ? 1 : Math.max(0.2, deployP);
        const dishW = mod.lengthOrDiam * p;
        const dishDepth = dishW * 0.24;
        const isGoldMesh = mod.style === 'umbrellaMesh';
        ctx.strokeStyle = isGoldMesh ? MATERIAL_PALETTES.goldFoil.highlight : MATERIAL_PALETTES.thermalWhite.base;
        ctx.fillStyle = isGoldMesh ? hexToRgba('#D3A33A', 0.65) : MATERIAL_PALETTES.thermalWhite.shadow;
        ctx.lineWidth = Math.max(onePx * 1.8, 0.05);
        ctx.beginPath();
        ctx.moveTo(ax - dishW / 2, ay + dishDepth);
        ctx.quadraticCurveTo(ax, ay - dishDepth * 0.5, ax + dishW / 2, ay + dishDepth);
        ctx.fill();
        ctx.stroke();
        // 馈源杆
        ctx.strokeStyle = MATERIAL_PALETTES.aluminum.base;
        ctx.lineWidth = Math.max(onePx, 0.03);
        ctx.beginPath();
        ctx.moveTo(ax - dishW * 0.25, ay + dishDepth * 0.5);
        ctx.lineTo(ax, ay + dishDepth * 1.9);
        ctx.lineTo(ax + dishW * 0.25, ay + dishDepth * 0.5);
        ctx.stroke();
      }
      ctx.restore();
      break;
    }

    case 'chuteCanister': {
      const cx = mx(mod.cx);
      ctx.save();
      ctx.fillStyle = createCylinderFiveBandGradient(ctx, cx - mod.width / 2, mod.width, 'thermalWhite');
      ctx.beginPath();
      ctx.roundRect(cx - mod.width / 2, mod.cy - mod.height / 2, mod.width, mod.height, 0.06);
      ctx.fill();
      if ((dyn.chuteState ?? 'stowed') === 'stowed' || dyn.chuteState === 'armed') {
        // 橙色伞盖
        ctx.fillStyle = mod.isDrogue ? '#FFB547' : '#FF7A1A';
        ctx.beginPath();
        ctx.roundRect(cx - mod.width * 0.46, mod.cy + mod.height * 0.12, mod.width * 0.92, mod.height * 0.36, 0.05);
        ctx.fill();
      }
      ctx.restore();
      break;
    }

    case 'stencil': {
      if (microAlpha <= 0.05) break;
      const sx = mx(mod.x);
      ctx.save();
      ctx.globalAlpha *= 0.6 * microAlpha;
      ctx.translate(sx, mod.y);
      if (mod.vertical) {
        ctx.rotate(Math.PI / 2);
      }
      ctx.scale(1, -1); // 文字正立

      if (mod.logo) {
        // 原创虚构“星途航天局”单色标志：圆环加三颗星（01 文档 2.3 节）
        const r = mod.sizeM * 0.9;
        ctx.strokeStyle = '#5D6670';
        ctx.lineWidth = Math.max(onePx, r * 0.14);
        ctx.beginPath();
        ctx.arc(0, -r * 1.6, r, 0, Math.PI * 2);
        ctx.stroke();
        ctx.fillStyle = '#5D6670';
        for (const [ox, oy, sr] of [[0, -r * 1.9, 0.28], [-r * 0.42, -r * 1.35, 0.2], [r * 0.42, -r * 1.35, 0.2]]) {
          ctx.beginPath();
          ctx.arc(ox, oy, r * sr, 0, Math.PI * 2);
          ctx.fill();
        }
      }

      ctx.fillStyle = '#5D6670';
      ctx.font = `700 ${mod.sizeM}px "Barlow Condensed", sans-serif`;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(mod.text.toUpperCase(), 0, 0);
      ctx.restore();
      break;
    }

    case 'indicatorLight': {
      const lx = mx(mod.x);
      let color = '#4CD884';
      let alpha = 0.9;

      if (mod.lightRole === 'probeStatus') {
        color = '#4CD884';
        alpha = 0.6 + 0.4 * Math.sin(timeSec * Math.PI);
      } else if (mod.lightRole === 'reactionWheel') {
        // 02 文档 L 类：反作用轮指示灯 #57E3D5，亮度随输出力矩变化 30%~100%
        color = '#57E3D5';
        alpha = 0.3 + 0.7 * Math.min(1, dyn.reactionWheelLoad ?? 0);
      } else if (mod.lightRole === 'battery') {
        // 02 文档 M 类：>25% 绿 #7CF27C；10%~25% 琥珀 #FFB547；<10% 红 #FF5A5F 并 1Hz 闪烁
        const br = dyn.batteryRatio ?? 1;
        if (br > 0.25) color = '#7CF27C';
        else if (br >= 0.1) color = '#FFB547';
        else {
          color = '#FF5A5F';
          alpha = Math.floor(timeSec * 2) % 2 === 0 ? 1.0 : 0.2;
        }
      } else if (mod.lightRole === 'navLight') {
        const cMap = { white: '#FFFFFF', red: '#FF5A5F', green: '#4CD884', warm: '#FFD58A' };
        color = cMap[env.variant.lightColor ?? 'red'];
        alpha = dyn.lightsOn ? (timeSec % 1.0 < 0.15 ? 1.0 : 0.2) : 0.15;
      } else if (mod.lightRole === 'rtgGlow') {
        color = '#FF5A2A';
        alpha = dyn.isNightOrShadow ? 0.65 : 0.25;
      } else if (mod.lightRole === 'science') {
        color = '#6FE3B0';
        alpha = 0.85;
      }

      ctx.save();
      ctx.globalCompositeOperation = 'lighter';
      ctx.fillStyle = hexToRgba(color, alpha * 0.4);
      ctx.beginPath();
      ctx.arc(lx, mod.y, mod.radius * 2.4, 0, Math.PI * 2);
      ctx.fill();

      ctx.fillStyle = hexToRgba(color, alpha);
      ctx.beginPath();
      ctx.arc(lx, mod.y, Math.max(onePx * 1.2, mod.radius), 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
      break;
    }

    case 'sideCockpit': {
      // 纯正 2D 正侧面飞机机头座舱（SPH 与跑道中：-x 为机背朝天，+x 为机腹朝地，+y 为机头朝右，-y 为机尾朝左）
      const D = mod.baseWidth;
      const yB = mod.yBottom;
      const yT = mod.yTop;
      const H = yT - yB;
      const nightLit = Boolean(dyn.isNightOrShadow || dyn.lightsOn);

      ctx.save();
      if (mod.style === 'fighter') {
        // CMD-05 “雷鸟”流线单人高机动喷气机机头：微下倾锐利雷达罩 + 机背高透泪滴气泡座舱盖 + 空速管
        const noseX = mx(0.09 * D);
        const buildHullPath = () => {
          ctx.beginPath();
          ctx.moveTo(mx(-0.5 * D), yB - bleed);
          ctx.lineTo(mx(-0.48 * D), yB + 0.34 * H);
          ctx.quadraticCurveTo(mx(-0.34 * D), yB + 0.66 * H, noseX, yT);
          ctx.bezierCurveTo(
            mx(0.36 * D),
            yB + 0.78 * H,
            mx(0.5 * D),
            yB + 0.38 * H,
            mx(0.5 * D),
            yB - bleed
          );
          ctx.closePath();
        };

        // 1. 先绘制机背上方隆起的泪滴形全视野气泡座舱盖 (-x 侧)
        const canRearY = yB + 0.13 * H;
        const canFrontY = yB + 0.61 * H;
        const buildCanopyPath = () => {
          ctx.beginPath();
          ctx.moveTo(mx(-0.46 * D), canRearY);
          ctx.bezierCurveTo(
            mx(-0.68 * D),
            yB + 0.24 * H,
            mx(-0.66 * D),
            yB + 0.48 * H,
            mx(-0.31 * D),
            canFrontY
          );
          ctx.lineTo(mx(-0.18 * D), yB + 0.45 * H);
          ctx.lineTo(mx(-0.22 * D), canRearY + 0.04 * H);
          ctx.closePath();
        };

        if (nightLit) {
          ctx.save();
          ctx.globalCompositeOperation = 'lighter';
          const hg = ctx.createRadialGradient(mx(-0.42 * D), yB + 0.36 * H, 0.04, mx(-0.42 * D), yB + 0.36 * H, 0.85 * D);
          hg.addColorStop(0, 'rgba(255, 213, 138, 0.48)');
          hg.addColorStop(1, 'rgba(255, 213, 138, 0)');
          ctx.fillStyle = hg;
          ctx.beginPath();
          ctx.arc(mx(-0.42 * D), yB + 0.36 * H, 0.85 * D, 0, Math.PI * 2);
          ctx.fill();
          ctx.restore();
        }

        buildCanopyPath();
        const glassGrad = ctx.createLinearGradient(mx(-0.66 * D), 0, mx(-0.18 * D), 0);
        if (nightLit) {
          glassGrad.addColorStop(0, '#FFE3A3');
          glassGrad.addColorStop(1, '#D89B48');
        } else {
          glassGrad.addColorStop(0, '#274C73');
          glassGrad.addColorStop(0.55, '#152A42');
          glassGrad.addColorStop(1, '#0D1A2B');
        }
        ctx.fillStyle = glassGrad;
        ctx.fill();

        // 座舱内部弹射座椅靠背与试飞员头盔剪影 + 弧形天空反光高光带
        ctx.save();
        buildCanopyPath();
        ctx.clip();
        if (!nightLit && mediumAlpha > 0.1) {
          // 弹射座椅倾斜头枕
          ctx.fillStyle = '#242C38';
          ctx.beginPath();
          ctx.moveTo(mx(-0.22 * D), yB + 0.24 * H);
          ctx.lineTo(mx(-0.51 * D), yB + 0.27 * H);
          ctx.lineTo(mx(-0.47 * D), yB + 0.33 * H);
          ctx.lineTo(mx(-0.2 * D), yB + 0.31 * H);
          ctx.closePath();
          ctx.fill();
          // 试飞员白色头盔与金色护目镜
          ctx.fillStyle = '#EAEEF4';
          ctx.beginPath();
          ctx.arc(mx(-0.41 * D), yB + 0.37 * H, 0.095 * D, 0, Math.PI * 2);
          ctx.fill();
          ctx.fillStyle = '#D3A33A';
          ctx.beginPath();
          ctx.arc(mx(-0.43 * D), yB + 0.395 * H, 0.055 * D, 0, Math.PI * 2);
          ctx.fill();
        }
        // 玻璃背脊弧形高光
        ctx.strokeStyle = nightLit ? 'rgba(255, 248, 220, 0.65)' : 'rgba(168, 216, 255, 0.55)';
        ctx.lineWidth = Math.max(onePx * 1.8, 0.045 * D);
        ctx.lineCap = 'round';
        ctx.beginPath();
        ctx.moveTo(mx(-0.48 * D), yB + 0.19 * H);
        ctx.quadraticCurveTo(mx(-0.62 * D), yB + 0.37 * H, mx(-0.36 * D), yB + 0.56 * H);
        ctx.stroke();

        // 前风挡弧形金属隔框
        ctx.strokeStyle = MATERIAL_PALETTES.thermalWhite.base;
        ctx.lineWidth = Math.max(onePx * 1.8, 0.036 * D);
        ctx.beginPath();
        ctx.moveTo(mx(-0.24 * D), yB + 0.44 * H);
        ctx.lineTo(mx(-0.56 * D), yB + 0.47 * H);
        ctx.stroke();
        ctx.restore();

        buildCanopyPath();
        ctx.strokeStyle = MATERIAL_PALETTES.aluminum.dark;
        ctx.lineWidth = Math.max(onePx * 1.2, 0.024);
        ctx.stroke();

        // 2. 绘制流线主机头蒙皮（遮盖座舱盖下半根部，形成严丝合缝的座舱口框边缘）
        buildHullPath();
        const hullGrad = ctx.createLinearGradient(mx(-0.52 * D), 0, mx(0.52 * D), 0);
        hullGrad.addColorStop(0, '#F7F9FC');
        hullGrad.addColorStop(0.45, '#E7ECF2');
        hullGrad.addColorStop(0.82, '#C7D0DC');
        hullGrad.addColorStop(1, '#A6B2C2');
        ctx.fillStyle = hullGrad;
        ctx.fill();

        ctx.save();
        buildHullPath();
        ctx.clip();
        // 星途蓝超音速机身侧腰掠线
        ctx.fillStyle = MATERIAL_PALETTES.brandBlue.base;
        ctx.beginPath();
        ctx.moveTo(mx(-0.18 * D), yB - bleed);
        ctx.lineTo(mx(-0.1 * D), yB - bleed);
        ctx.lineTo(mx(0.04 * D), yB + 0.75 * H);
        ctx.lineTo(mx(-0.03 * D), yB + 0.75 * H);
        ctx.closePath();
        ctx.fill();

        // 前端深炭灰透波雷达罩 (Radome Nose Cap)
        ctx.fillStyle = MATERIAL_PALETTES.carbonBlack.base;
        ctx.fillRect(-D, yB + 0.77 * H, D * 2, 0.26 * H);
        ctx.strokeStyle = MATERIAL_PALETTES.aluminum.highlight;
        ctx.lineWidth = Math.max(onePx * 1.2, 0.025);
        ctx.beginPath();
        ctx.moveTo(-D, yB + 0.77 * H);
        ctx.lineTo(D, yB + 0.77 * H);
        ctx.stroke();
        ctx.restore();

        buildHullPath();
        ctx.strokeStyle = hexToRgba(MATERIAL_PALETTES.thermalWhite.dark, 0.72);
        ctx.lineWidth = onePx * 1.1;
        ctx.stroke();

        // 3. 机鼻前端不锈钢空速管 (Pitot Probe)
        ctx.strokeStyle = MATERIAL_PALETTES.stainless.highlight;
        ctx.lineWidth = Math.max(onePx * 1.5, 0.028);
        ctx.lineCap = 'round';
        ctx.beginPath();
        ctx.moveTo(noseX, yT - 0.02);
        ctx.lineTo(noseX, yT + 0.26);
        ctx.stroke();
      } else if (mod.style === 'shuttle') {
        // CMD-06 “苍鹰”双人航天飞机轨道器侧视机头：平坦黑瓦防热机腹 + RCC 钝圆黑鼻帽 + 机背阶梯双斜风挡 + RCS 姿态孔
        const noseTipX = mx(0.16 * D);
        const buildShuttlePath = () => {
          ctx.beginPath();
          // 后部机背脊线 -> 驾驶舱顶折点 -> 斜风挡面 -> 前机鼻肩部 -> 钝圆鼻头 -> 平直机腹
          ctx.moveTo(mx(-0.5 * D), yB - bleed);
          ctx.lineTo(mx(-0.49 * D), yB + 0.42 * H);
          ctx.lineTo(mx(-0.21 * D), yB + 0.63 * H);
          ctx.quadraticCurveTo(mx(-0.08 * D), yB + 0.92 * H, noseTipX, yT);
          ctx.bezierCurveTo(
            mx(0.46 * D),
            yT - 0.03 * H,
            mx(0.5 * D),
            yB + 0.74 * H,
            mx(0.5 * D),
            yB - bleed
          );
          ctx.closePath();
        };

        buildShuttlePath();
        const hullGrad = ctx.createLinearGradient(mx(-0.5 * D), 0, mx(0.5 * D), 0);
        hullGrad.addColorStop(0, '#F8FAFC');
        hullGrad.addColorStop(0.52, '#E6EBF1');
        hullGrad.addColorStop(1, '#BFC9D6');
        ctx.fillStyle = hullGrad;
        ctx.fill();

        // 黑色二氧化硅防热瓦机腹 + 碳-碳钝圆黑鼻帽（与后方 CRW-08 / TNK-10 / STR-07 机腹黑瓦线无缝对齐！）
        ctx.save();
        buildShuttlePath();
        ctx.clip();

        ctx.fillStyle = MATERIAL_PALETTES.heatTile.base;
        ctx.beginPath();
        ctx.moveTo(mx(0.28 * D), yB - bleed);
        ctx.lineTo(mx(0.28 * D), yB + 0.68 * H);
        ctx.quadraticCurveTo(mx(0.24 * D), yB + 0.8 * H, mx(-0.28 * D), yB + 0.82 * H);
        ctx.lineTo(mx(-0.4 * D), yT + 0.2);
        ctx.lineTo(mx(0.6 * D), yT + 0.2);
        ctx.lineTo(mx(0.6 * D), yB - bleed);
        ctx.closePath();
        ctx.fill();

        // 防热瓦砖缝细线与机背载荷舱过渡折线
        if (mediumAlpha > 0.1) {
          ctx.strokeStyle = `rgba(110, 122, 138, ${0.38 * mediumAlpha})`;
          ctx.lineWidth = onePx;
          ctx.beginPath();
          for (let frac = 0.16; frac <= 0.74; frac += 0.14) {
            const ty = yB + frac * H;
            ctx.moveTo(mx(0.26 * D), ty);
            ctx.lineTo(mx(0.52 * D), ty);
          }
          ctx.stroke();

          // 前机鼻 3 枚黑色 RCS 姿态控制喷口圆孔
          ctx.fillStyle = '#14181F';
          for (const [rx, ry, rr] of [
            [-0.02, 0.72, 0.028],
            [0.05, 0.69, 0.028],
            [0.12, 0.72, 0.024],
          ]) {
            ctx.beginPath();
            ctx.arc(mx(rx * D), yB + ry * H, rr * D, 0, Math.PI * 2);
            ctx.fill();
          }
        }

        // 航天飞机侧视标志性两段式防热石英风挡（位于 -x 机背驾驶室前上侧）
        const winColor = nightLit ? '#FFD58A' : '#142638';
        ctx.fillStyle = winColor;
        ctx.strokeStyle = MATERIAL_PALETTES.aluminum.dark;
        ctx.lineWidth = Math.max(onePx * 1.2, 0.022);

        // 前主斜风挡
        ctx.beginPath();
        ctx.moveTo(mx(-0.44 * D), yB + 0.43 * H);
        ctx.lineTo(mx(-0.23 * D), yB + 0.59 * H);
        ctx.lineTo(mx(-0.15 * D), yB + 0.52 * H);
        ctx.lineTo(mx(-0.32 * D), yB + 0.42 * H);
        ctx.closePath();
        ctx.fill();
        ctx.stroke();

        // 驾驶员侧面梯形观察窗
        ctx.beginPath();
        ctx.moveTo(mx(-0.44 * D), yB + 0.25 * H);
        ctx.lineTo(mx(-0.44 * D), yB + 0.39 * H);
        ctx.lineTo(mx(-0.31 * D), yB + 0.39 * H);
        ctx.lineTo(mx(-0.29 * D), yB + 0.26 * H);
        ctx.closePath();
        ctx.fill();
        ctx.stroke();

        if (!nightLit && mediumAlpha > 0.1) {
          ctx.strokeStyle = 'rgba(155, 205, 250, 0.48)';
          ctx.lineWidth = Math.max(onePx * 1.4, 0.028 * D);
          ctx.beginPath();
          ctx.moveTo(mx(-0.39 * D), yB + 0.45 * H);
          ctx.lineTo(mx(-0.24 * D), yB + 0.56 * H);
          ctx.stroke();
        }
        ctx.restore();

        buildShuttlePath();
        ctx.strokeStyle = hexToRgba(MATERIAL_PALETTES.thermalWhite.dark, 0.75);
        ctx.lineWidth = onePx * 1.1;
        ctx.stroke();
      } else {
        // PRB-07 “猎隼”高机动隐身无人机侧视机头：棱边扁平背脊 + 背部卫通天线窗 + 机腹黑瓦与蓝宝石光电转塔视窗
        const noseX = mx(0.08 * D);
        const buildUavPath = () => {
          ctx.beginPath();
          ctx.moveTo(mx(-0.5 * D), yB - bleed);
          ctx.lineTo(mx(-0.52 * D), yB + 0.3 * H);
          ctx.quadraticCurveTo(mx(-0.38 * D), yB + 0.65 * H, noseX, yT);
          ctx.quadraticCurveTo(mx(0.45 * D), yB + 0.68 * H, mx(0.5 * D), yB - bleed);
          ctx.closePath();
        };

        buildUavPath();
        const uavGrad = ctx.createLinearGradient(mx(-0.52 * D), 0, mx(0.5 * D), 0);
        uavGrad.addColorStop(0, '#F4F7FA');
        uavGrad.addColorStop(0.55, '#DCE3EC');
        uavGrad.addColorStop(1, '#AEB9C8');
        ctx.fillStyle = uavGrad;
        ctx.fill();

        ctx.save();
        buildUavPath();
        ctx.clip();
        // 机腹黑色隐身吸波防热折边
        ctx.fillStyle = MATERIAL_PALETTES.heatTile.base;
        ctx.fillRect(Math.min(mx(0.24 * D), mx(0.55 * D)), yB - bleed, 0.32 * D, H + bleed * 2);

        // 机背嵌入式深色卫通共形天线罩
        ctx.fillStyle = '#1B2838';
        ctx.beginPath();
        ctx.moveTo(mx(-0.52 * D), yB + 0.22 * H);
        ctx.lineTo(mx(-0.38 * D), yB + 0.52 * H);
        ctx.lineTo(mx(-0.28 * D), yB + 0.44 * H);
        ctx.lineTo(mx(-0.38 * D), yB + 0.18 * H);
        ctx.closePath();
        ctx.fill();

        // 机腹前下方蓝宝石光电地形跟踪窗口
        ctx.fillStyle = '#38C8FF';
        ctx.beginPath();
        ctx.moveTo(mx(0.26 * D), yB + 0.42 * H);
        ctx.lineTo(mx(0.42 * D), yB + 0.56 * H);
        ctx.lineTo(mx(0.45 * D), yB + 0.36 * H);
        ctx.closePath();
        ctx.fill();
        ctx.restore();

        buildUavPath();
        ctx.strokeStyle = hexToRgba(MATERIAL_PALETTES.thermalWhite.dark, 0.72);
        ctx.lineWidth = onePx * 1.1;
        ctx.stroke();
      }
      ctx.restore();
      break;
    }

    case 'sideWing': {
      // 纯正 2D 正侧面水平机翼/鸭翼/升降副翼（固定 -x 朝上机背，+x 朝下机腹，+y 朝右机头前缘，-y 朝左机尾后缘）
      const L = mod.chord;
      const T = mod.thickness;
      const yLead = L * 0.5;
      const yTrail = -L * 0.5;

      ctx.save();
      if (mod.style === 'elevon') {
        // AER-09 铰链升降副翼侧剖面：前端圆形铰链套筒 + 向后尖削的铝合金楔形舵面
        const rHinge = T * 0.26;
        ctx.fillStyle = MATERIAL_PALETTES.aluminum.base;
        ctx.beginPath();
        ctx.moveTo(0, yLead - rHinge);
        ctx.arc(0, yLead - rHinge, rHinge, 0, Math.PI * 2);
        ctx.fill();

        ctx.beginPath();
        ctx.moveTo(-rHinge * 0.92, yLead - rHinge);
        ctx.lineTo(rHinge * 0.95, yLead - rHinge);
        ctx.lineTo(T * 0.12, yTrail);
        ctx.lineTo(-T * 0.05, yTrail);
        ctx.closePath();
        const elvGrad = ctx.createLinearGradient(-rHinge, 0, rHinge, 0);
        elvGrad.addColorStop(0, MATERIAL_PALETTES.aluminum.highlight);
        elvGrad.addColorStop(0.6, MATERIAL_PALETTES.aluminum.base);
        elvGrad.addColorStop(1, MATERIAL_PALETTES.aluminum.shadow);
        ctx.fillStyle = elvGrad;
        ctx.fill();
        ctx.strokeStyle = hexToRgba(MATERIAL_PALETTES.aluminum.dark, 0.75);
        ctx.lineWidth = onePx;
        ctx.stroke();
      } else {
        // 1. 近景微下反透视机翼平面（清晰区分平直翼、大三角翼、42°后掠翼与全动鸭翼，绝不向机背机腹竖起大板）
        let wingPoly: [number, number][];
        if (mod.style === 'delta') {
          wingPoly = [
            [-T * 0.16, yLead * 0.96],
            [T * 0.46, yTrail * 0.86],
            [T * 0.46, yTrail * 0.98],
            [-T * 0.12, yTrail * 0.98],
          ];
        } else if (mod.style === 'swept') {
          wingPoly = [
            [-T * 0.16, yLead * 0.96],
            [T * 0.44, -L * 0.18],
            [T * 0.44, yTrail * 0.98],
            [-T * 0.12, -L * 0.08],
          ];
        } else if (mod.style === 'canard') {
          wingPoly = [
            [-T * 0.14, yLead * 0.92],
            [T * 0.42, yTrail * 0.72],
            [T * 0.42, yTrail * 0.96],
            [-T * 0.1, yTrail * 0.92],
          ];
        } else {
          // plank 平直翼
          wingPoly = [
            [-T * 0.16, yLead * 0.95],
            [T * 0.4, yLead * 0.82],
            [T * 0.4, yTrail * 0.94],
            [-T * 0.12, yTrail * 0.96],
          ];
        }

        ctx.beginPath();
        wingPoly.forEach(([px, py], idx) => (idx === 0 ? ctx.moveTo(px, py) : ctx.lineTo(px, py)));
        ctx.closePath();
        const planGrad = ctx.createLinearGradient(-T * 0.2, 0, T * 0.48, 0);
        planGrad.addColorStop(0, '#F5F8FC');
        planGrad.addColorStop(0.55, '#DCE3EE');
        planGrad.addColorStop(1, '#B4C0D0');
        ctx.fillStyle = planGrad;
        ctx.fill();

        ctx.save();
        ctx.clip();
        // 前缘碳-碳黑色防热瓦护条
        ctx.strokeStyle = MATERIAL_PALETTES.heatTile.base;
        ctx.lineWidth = Math.max(onePx * 2.4, T * 0.16);
        ctx.lineCap = 'round';
        ctx.beginPath();
        ctx.moveTo(wingPoly[0][0], wingPoly[0][1]);
        ctx.lineTo(wingPoly[1][0], wingPoly[1][1]);
        ctx.stroke();

        // 星途蓝机翼战术涂装斜带（三角翼与后掠翼）
        if (mod.style === 'delta' || mod.style === 'swept') {
          ctx.strokeStyle = MATERIAL_PALETTES.brandBlue.base;
          ctx.lineWidth = Math.max(onePx * 1.8, T * 0.1);
          ctx.beginPath();
          ctx.moveTo(-T * 0.05, yLead * 0.45);
          ctx.lineTo(T * 0.38, yTrail * 0.78);
          ctx.stroke();
        }

        // 后缘银灰控制副翼铰链色块
        ctx.fillStyle = MATERIAL_PALETTES.aluminum.shadow;
        ctx.beginPath();
        ctx.moveTo(wingPoly[3][0], wingPoly[3][1]);
        ctx.lineTo(wingPoly[2][0], wingPoly[2][1]);
        ctx.lineTo(wingPoly[2][0], wingPoly[2][1] + L * 0.11);
        ctx.lineTo(wingPoly[3][0], wingPoly[3][1] + L * 0.13);
        ctx.closePath();
        ctx.fill();
        ctx.restore();

        ctx.beginPath();
        wingPoly.forEach(([px, py], idx) => (idx === 0 ? ctx.moveTo(px, py) : ctx.lineTo(px, py)));
        ctx.closePath();
        ctx.strokeStyle = hexToRgba(MATERIAL_PALETTES.thermalWhite.dark, 0.72);
        ctx.lineWidth = onePx;
        ctx.stroke();

        // 2. 紧贴机身的立体超临界水滴翼根整流包皮 (Airfoil Root Fairing)
        const afTop = -T * 0.24;
        const afBot = T * 0.14;
        ctx.beginPath();
        ctx.moveTo(afBot * 0.4, yLead);
        // 上表面高升力拱弧 (-x 方向)
        ctx.bezierCurveTo(afTop * 1.15, yLead * 0.85, afTop * 0.95, 0, -T * 0.04, yTrail);
        // 下表面平顺流线 (+x 方向)
        ctx.bezierCurveTo(afBot * 0.75, -L * 0.12, afBot * 1.05, yLead * 0.75, afBot * 0.4, yLead);
        ctx.closePath();
        const rootGrad = ctx.createLinearGradient(afTop, 0, afBot, 0);
        rootGrad.addColorStop(0, '#FFFFFF');
        rootGrad.addColorStop(0.55, '#E4EAF2');
        rootGrad.addColorStop(1, '#BAC5D4');
        ctx.fillStyle = rootGrad;
        ctx.fill();
        ctx.strokeStyle = hexToRgba(MATERIAL_PALETTES.aluminum.dark, 0.62);
        ctx.lineWidth = onePx;
        ctx.stroke();

        // 翼根前缘黑瓦鼻帽
        ctx.fillStyle = MATERIAL_PALETTES.heatTile.base;
        ctx.beginPath();
        ctx.arc(0, yLead - T * 0.1, T * 0.11, 0, Math.PI, true);
        ctx.fill();

        // 3. 翼尖向机背 (-x) 优雅上翘的融合式翼尖小翼立片 (Blended Winglet) 或鸭翼钛合金枢轴圆盘
        if (mod.style === 'swept' || mod.style === 'delta') {
          const tipX = wingPoly[1][0];
          const tipLeadY = wingPoly[1][1];
          const tipTrailY = wingPoly[2][1];
          const wletH = mod.style === 'swept' ? T * 0.56 : T * 0.4;
          ctx.beginPath();
          ctx.moveTo(tipX, tipLeadY);
          ctx.lineTo(tipX - wletH, tipTrailY + (tipLeadY - tipTrailY) * 0.35);
          ctx.lineTo(tipX - wletH, tipTrailY - 0.04);
          ctx.lineTo(tipX, tipTrailY);
          ctx.closePath();
          ctx.fillStyle = MATERIAL_PALETTES.brandBlue.base;
          ctx.fill();
          ctx.strokeStyle = hexToRgba(MATERIAL_PALETTES.thermalWhite.dark, 0.7);
          ctx.lineWidth = onePx;
          ctx.stroke();
        } else if (mod.style === 'canard') {
          // 全动鸭翼中央钛合金旋转扭力轴圆盘
          ctx.fillStyle = MATERIAL_PALETTES.titaniumGrid.base;
          ctx.beginPath();
          ctx.arc(-T * 0.04, L * 0.04, T * 0.13, 0, Math.PI * 2);
          ctx.fill();
          ctx.strokeStyle = MATERIAL_PALETTES.aluminum.highlight;
          ctx.lineWidth = onePx;
          ctx.stroke();
        }
      }
      ctx.restore();
      break;
    }
  }
}

function drawSolarPanelRect(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  onePx: number,
  mediumAlpha: number,
  timeSec: number,
  goldBacking = false
): void {
  if (w <= 0.01 || h <= 0.01) return;
  ctx.save();
  ctx.fillStyle = goldBacking ? '#3A2E14' : '#C9CED6';
  ctx.fillRect(x, y, w, h);

  const pad = Math.min(0.03, w * 0.08, h * 0.08);
  ctx.fillStyle = MATERIAL_PALETTES.solarCell.base;
  ctx.fillRect(x + pad, y + pad, Math.max(0.005, w - pad * 2), Math.max(0.005, h - pad * 2));

  // 01 文档 1.3 节：栅线 #8FA9D6 40% 不透明 + 阳光照射光泽缓慢滑过
  if (mediumAlpha > 0.1) {
    ctx.strokeStyle = `rgba(143, 169, 214, ${0.4 * mediumAlpha})`;
    ctx.lineWidth = onePx;
    const cols = Math.min(16, Math.max(2, Math.round(w / 0.35)));
    for (let c = 1; c < cols; c++) {
      const gx = x + (c / cols) * w;
      ctx.beginPath();
      ctx.moveTo(gx, y + pad);
      ctx.lineTo(gx, y + h - pad);
      ctx.stroke();
    }
    const rows = Math.min(6, Math.max(1, Math.round(h / 0.35)));
    for (let r = 1; r < rows; r++) {
      const gy = y + (r / rows) * h;
      ctx.beginPath();
      ctx.moveTo(x + pad, gy);
      ctx.lineTo(x + w - pad, gy);
      ctx.stroke();
    }
  }

  // 缓慢滑过的阳光反光带（02 文档 M 类）
  const sheenPhase = ((timeSec * 0.18) % 1.6) - 0.3;
  if (sheenPhase >= 0 && sheenPhase <= 1) {
    const sx = x + sheenPhase * w;
    const sg = ctx.createLinearGradient(sx - w * 0.15, y, sx + w * 0.15, y + h);
    sg.addColorStop(0, 'rgba(255, 255, 255, 0)');
    sg.addColorStop(0.5, 'rgba(180, 215, 255, 0.24)');
    sg.addColorStop(1, 'rgba(255, 255, 255, 0)');
    ctx.fillStyle = sg;
    ctx.fillRect(x + pad, y + pad, w - pad * 2, h - pad * 2);
  }
  ctx.restore();
}

/**
 * 绘制两个相接堆叠零件之间的 1px 22% 黑色接缝线（01 文档 2.3 节）
 */
export function drawPartSeamLine(
  ctx: CanvasRenderingContext2D,
  xCenter: number,
  ySeam: number,
  width: number,
  pxPerMeter: number
): void {
  if (pxPerMeter < 3) return;
  ctx.save();
  ctx.scale(1, -1);
  ctx.strokeStyle = 'rgba(0, 0, 0, 0.22)';
  ctx.lineWidth = 1 / Math.max(1, pxPerMeter);
  ctx.beginPath();
  ctx.moveTo(xCenter - width / 2, ySeam);
  ctx.lineTo(xCenter + width / 2, ySeam);
  ctx.stroke();
  ctx.restore();
}

/**
 * 渲染宇航员 EVA（严格遵循 02 文档第 5 章 & 07 文档第 4 章：身高 1.8m，头身比 1:4，金色反光面罩）
 * 原点在宇航员身体几何中心（脚底在 y = -0.9m，头顶在 y = +0.9m）
 */
export function renderAstronautEVA(
  ctx: CanvasRenderingContext2D,
  eva: Pick<AstronautEVA, 'facingRight' | 'animState' | 'animTime' | 'jetpackEnabled'>,
  pxPerMeter: number,
  isIvaOrangeSuit = false,
  isNight = false
): void {
  const onePx = 1 / Math.max(1, pxPerMeter);
  const suitMain = isIvaOrangeSuit ? '#FF7A1A' : '#F2F2F2';
  const suitShade = isIvaOrangeSuit ? '#C95A0A' : '#CFD5DE';
  const jointColor = '#9AA3AD';
  const dir = eva.facingRight ? 1 : -1;
  const t = eva.animTime;

  let legSwing = 0;
  let armSwing = 0;
  let bobY = 0;
  if (eva.animState === 'walk') {
    legSwing = Math.sin(t * Math.PI * 2) * 0.45;
    armSwing = -legSwing * 0.7;
    bobY = Math.abs(Math.cos(t * Math.PI * 2)) * 0.05;
  } else if (eva.animState === 'float' || eva.animState === 'jetpack') {
    legSwing = Math.sin(t * 1.5) * 0.12;
    armSwing = 0.35 + Math.cos(t * 1.5) * 0.1;
  } else if (eva.animState === 'jump') {
    legSwing = 0.25;
    armSwing = 0.6;
  } else if (eva.animState === 'plantFlag') {
    armSwing = 1.1;
  }

  ctx.save();
  ctx.scale(1, -1); // +y 朝上
  ctx.translate(0, bobY);

  // 1. 背部喷气背包 (0.4 x 0.5m)
  if (!isIvaOrangeSuit) {
    ctx.fillStyle = '#C9CED6';
    ctx.beginPath();
    ctx.roundRect(-dir * 0.32 - 0.12, -0.15, 0.28, 0.5, 0.05);
    ctx.fill();
  }

  // 2. 后腿与后臂
  drawLimb(ctx, 0, -0.22, -legSwing * dir, 0.34, 0.34, 0.16, suitShade, jointColor);
  drawLimb(ctx, 0, 0.24, -armSwing * dir, 0.26, 0.26, 0.13, suitShade, jointColor);

  // 3. 躯干 (0.5 x 0.6m) + 胸前星途标志
  ctx.fillStyle = suitMain;
  ctx.beginPath();
  ctx.roundRect(-0.24, -0.24, 0.48, 0.56, 0.1);
  ctx.fill();
  ctx.strokeStyle = jointColor;
  ctx.lineWidth = onePx;
  ctx.stroke();

  if (pxPerMeter >= 12) {
    ctx.strokeStyle = '#3DA5FF';
    ctx.lineWidth = Math.max(onePx, 0.02);
    ctx.beginPath();
    ctx.arc(dir * 0.06, 0.1, 0.05, 0, Math.PI * 2);
    ctx.stroke();
  }

  // 4. 前腿与前臂
  drawLimb(ctx, 0, -0.22, legSwing * dir, 0.34, 0.34, 0.17, suitMain, jointColor);
  drawLimb(ctx, 0, 0.24, armSwing * dir, 0.27, 0.27, 0.14, suitMain, jointColor);

  // 5. 头盔 (直径 0.45m) + 金色反光面罩 #D3A33A + 45° 高光 + 夜间头灯
  const headY = 0.58;
  const headR = 0.225;
  ctx.fillStyle = createSphereRadialGradient(ctx, 0, headY, headR, 'thermalWhite', true);
  ctx.beginPath();
  ctx.arc(0, headY, headR, 0, Math.PI * 2);
  ctx.fill();

  ctx.fillStyle = '#D3A33A';
  ctx.beginPath();
  ctx.ellipse(dir * 0.055, headY, headR * 0.68, headR * 0.58, 0, 0, Math.PI * 2);
  ctx.fill();

  // 45° 面罩高光
  ctx.strokeStyle = 'rgba(255, 246, 200, 0.72)';
  ctx.lineWidth = Math.max(onePx * 1.5, 0.03);
  ctx.beginPath();
  ctx.moveTo(dir * 0.055 - 0.06, headY - 0.04);
  ctx.lineTo(dir * 0.055 + 0.05, headY + 0.07);
  ctx.stroke();

  if (isNight) {
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    const beam = ctx.createLinearGradient(dir * 0.2, headY, dir * 3.2, headY - 0.8);
    beam.addColorStop(0, 'rgba(255, 235, 190, 0.35)');
    beam.addColorStop(1, 'rgba(255, 235, 190, 0.0)');
    ctx.fillStyle = beam;
    ctx.beginPath();
    ctx.moveTo(dir * 0.2, headY + 0.05);
    ctx.lineTo(dir * 3.2, headY + 0.7);
    ctx.lineTo(dir * 3.2, headY - 1.1);
    ctx.closePath();
    ctx.fill();
    ctx.restore();
  }

  ctx.restore();
}

function drawLimb(
  ctx: CanvasRenderingContext2D,
  hipX: number,
  hipY: number,
  angleRad: number,
  upperLen: number,
  lowerLen: number,
  width: number,
  color: string,
  jointColor: string
): void {
  ctx.save();
  ctx.translate(hipX, hipY);
  ctx.rotate(angleRad);
  ctx.fillStyle = color;
  ctx.beginPath();
  ctx.roundRect(-width / 2, -upperLen, width, upperLen, width * 0.4);
  ctx.fill();

  ctx.translate(0, -upperLen);
  ctx.fillStyle = jointColor;
  ctx.beginPath();
  ctx.arc(0, 0, width * 0.46, 0, Math.PI * 2);
  ctx.fill();

  ctx.rotate(-angleRad * 0.35);
  ctx.fillStyle = color;
  ctx.beginPath();
  ctx.roundRect(-width / 2, -lowerLen, width, lowerLen, width * 0.4);
  ctx.fill();

  // 靴子或手套末端
  ctx.fillStyle = jointColor;
  ctx.beginPath();
  ctx.roundRect(-width * 0.55, -lowerLen - 0.07, width * 1.25, 0.09, 0.03);
  ctx.fill();
  ctx.restore();
}

/** 离屏缩略图缓存 (dataURL)，用于零件库网格与科技树极速高清展示 */
const thumbnailCache = new Map<string, string>();

/** 航空专属零件集合：在零件库缩略图中统一采用 +90° 横置正侧面视角展示（机头朝右、机背垂尾朝上、起落架朝下展开） */
const SIDE_PROFILE_THUMB_IDS = new Set([
  'CMD-05',
  'CMD-06',
  'PRB-07',
  'CRW-08',
  'TNK-10',
  'TNK-11',
  'STR-07',
  'AIR-01',
  'AIR-02',
  'AIR-03',
  'AIR-04',
  'AIR-06',
  'AIR-07',
  'AIR-08',
  'AIR-09',
  'AIR-10',
  'AER-05',
  'AER-06',
  'AER-07',
  'AER-08',
  'AER-09',
  'AER-10',
  'LND-10',
  'LND-11',
  'LND-13',
]);

export function getPartThumbnailDataUrl(
  def: PartDefinition,
  variantOverride?: PartVariantConfig,
  sizePx = 140
): string {
  const baseV = variantOverride ?? def.defaultVariant;
  // 07 文档 3.8 节：可变燃料箱按 2m 长度显示；航空起落架在缩略图中展示展开侧视姿态以便辨识机轮
  const isSideAircraftThumb = SIDE_PROFILE_THUMB_IDS.has(def.id);
  const isAircraftGear = def.id === 'LND-10' || def.id === 'LND-11' || def.id === 'LND-13';
  const thumbVariant: PartVariantConfig = {
    ...baseV,
    length:
      def.adjustableLength && def.family === 'TNK'
        ? Math.min(2.2, Math.max(def.adjustableLength.min, 2.2))
        : baseV.length,
  };
  const cacheKey = `v4:${def.id}:${thumbVariant.tier}:${thumbVariant.topTier ?? ''}:${thumbVariant.bottomTier ?? ''}:${thumbVariant.skin ?? ''}:${sizePx}`;
  const hit = thumbnailCache.get(cacheKey);
  if (hit) return hit;

  if (typeof document === 'undefined') return '';
  const canvas = document.createElement('canvas');
  canvas.width = sizePx;
  canvas.height = sizePx;
  const ctx = canvas.getContext('2d');
  if (!ctx) return '';

  const geo = def.resolve(thumbVariant);
  const effectiveSpan = isAircraftGear ? Math.max(geo.width + geo.height * 0.85, geo.height * 1.25) : Math.max(geo.width, geo.height);
  const maxDim = Math.max(0.45, effectiveSpan);
  const pxPerMeter = (sizePx * 0.76) / maxDim;

  ctx.clearRect(0, 0, sizePx, sizePx);
  ctx.save();
  ctx.translate(sizePx / 2, sizePx / 2 + (isAircraftGear ? -sizePx * 0.16 : 0));
  if (isSideAircraftThumb) {
    ctx.rotate(Math.PI / 2);
  }
  ctx.scale(pxPerMeter, pxPerMeter);
  renderResolvedPart(ctx, def, thumbVariant, geo, pxPerMeter, {
    mirrored: def.id === 'AER-10',
    deployProgress: isAircraftGear ? 1 : 0,
    fairingAlpha: 0.85,
    batteryRatio: 1,
    timeSec: 0.25,
  });
  ctx.restore();

  const url = canvas.toDataURL('image/png');
  if (thumbnailCache.size > 450) {
    const firstKey = thumbnailCache.keys().next().value;
    if (firstKey) thumbnailCache.delete(firstKey);
  }
  thumbnailCache.set(cacheKey, url);
  return url;
}
