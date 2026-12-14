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

  for (const mod of geo.drawModules) {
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
        ctx.fillRect(cx + D * 0.08, Math.min(mod.yBottom, mod.yTop), D * 0.5, Math.abs(h));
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

      if (mod.backRowDim) {
        ctx.filter = 'brightness(0.75)';
      }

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
      ctx.fillRect(-hwExit * 0.94, -len, mod.exitWidth * 0.94 * 2, rimH * 0.7);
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

      ctx.filter = 'none';
      ctx.restore();
      break;
    }

    case 'turbopump': {
      if (mediumAlpha <= 0.05) break;
      // 07 文档 1.5 节：偏左受光侧圆角块 + 圆形涡壳（注意泵块固定在受光侧，也可跟随 mx）
      const cx = mod.xOffset; // 固定在左侧受光侧
      ctx.save();
      ctx.globalAlpha *= mediumAlpha;
      ctx.beginPath();
      ctx.roundRect(cx - mod.width / 2, mod.yCenter - mod.height / 2, mod.width, mod.height, 0.03);
      ctx.fillStyle = MATERIAL_PALETTES.aluminum.shadow;
      ctx.fill();
      ctx.beginPath();
      ctx.arc(cx, mod.yCenter, Math.min(mod.width, mod.height) * 0.38, 0, Math.PI * 2);
      ctx.fillStyle = MATERIAL_PALETTES.aluminum.highlight;
      ctx.fill();
      if (mod.exhaustRight) {
        ctx.strokeStyle = MATERIAL_PALETTES.stainless.shadow;
        ctx.lineWidth = Math.max(onePx * 1.5, 0.03);
        ctx.beginPath();
        ctx.moveTo(-cx, mod.yCenter);
        ctx.lineTo(-cx + 0.05, mod.yCenter - mod.height * 0.75);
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
      mod.points.forEach(([px, py], i) => (i === 0 ? ctx.moveTo(px, py) : ctx.lineTo(px, py)));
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
      if (mod.style === 'wheel' || mod.style === 'gearFixed' || mod.style === 'gearRetract') {
        const p = mod.style === 'gearFixed' || mod.style === 'wheel' ? 1 : deployP;
        // 舱门外壳
        ctx.fillStyle = MATERIAL_PALETTES.aluminum.base;
        ctx.fillRect(ax - mod.stowedWidth / 2, ay - mod.stowedHeight / 2, mod.stowedWidth, mod.stowedHeight);
        if (p > 0.05) {
          const wheelR = mod.footWidth * 0.5;
          const wx = ax + dir * mod.reachX * p;
          const wy = ay - mod.reachY * p;
          ctx.strokeStyle = MATERIAL_PALETTES.aluminum.highlight;
          ctx.lineWidth = Math.max(onePx * 2, 0.07);
          ctx.beginPath();
          ctx.moveTo(ax, ay);
          ctx.lineTo(wx, wy);
          ctx.stroke();
          // 橡胶轮胎 + 轮毂
          ctx.fillStyle = MATERIAL_PALETTES.rubber.base;
          ctx.beginPath();
          ctx.arc(wx, wy, wheelR, 0, Math.PI * 2);
          ctx.fill();
          ctx.fillStyle = MATERIAL_PALETTES.aluminum.base;
          ctx.beginPath();
          ctx.arc(wx, wy, wheelR * 0.45, 0, Math.PI * 2);
          ctx.fill();
        }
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

export function getPartThumbnailDataUrl(
  def: PartDefinition,
  variantOverride?: PartVariantConfig,
  sizePx = 140
): string {
  const baseV = variantOverride ?? def.defaultVariant;
  // 07 文档 3.8 节：可变燃料箱按 2m 长度显示；可展开零件按收起状态显示
  const thumbVariant: PartVariantConfig = {
    ...baseV,
    length: def.adjustableLength ? Math.min(2.0, Math.max(def.adjustableLength.min, 2.0)) : baseV.length,
  };
  const cacheKey = `${def.id}:${thumbVariant.tier}:${thumbVariant.topTier ?? ''}:${thumbVariant.bottomTier ?? ''}:${thumbVariant.skin ?? ''}:${sizePx}`;
  const hit = thumbnailCache.get(cacheKey);
  if (hit) return hit;

  if (typeof document === 'undefined') return '';
  const canvas = document.createElement('canvas');
  canvas.width = sizePx;
  canvas.height = sizePx;
  const ctx = canvas.getContext('2d');
  if (!ctx) return '';

  const geo = def.resolve(thumbVariant);
  const maxDim = Math.max(0.4, geo.width, geo.height);
  const pxPerMeter = (sizePx * 0.76) / maxDim;

  ctx.clearRect(0, 0, sizePx, sizePx);
  ctx.save();
  ctx.translate(sizePx / 2, sizePx / 2);
  ctx.scale(pxPerMeter, pxPerMeter);
  renderResolvedPart(ctx, def, thumbVariant, geo, pxPerMeter, {
    deployProgress: 0,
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
