import {
  Blueprint,
  BuildingId,
  BuildingLevel,
  PartDefinition,
  UI_COLORS,
} from '../types';
import { renderResolvedPart } from './partRenderer';
import { renderStarfield } from './fxRenderer';
import { lerpHexColor } from './shading';

export interface SpaceCenterBuildingHitBox {
  id: BuildingId;
  centerWorldX: number;
  screenX: number;
  screenY: number;
  widthPx: number;
  heightPx: number;
  level: BuildingLevel;
}

/**
 * 06 文档第 2~3 章：赤道星港（Space Center）3 屏宽 2D 视差全景主场景渲染器
 * 含昼夜实时天空、海浪与回收船、远山云层、9 座建筑三级差异化外观、追踪站天线摆动、道路工程车、台上待发火箭低温白雾、升级脚手架动画
 */
export function renderSpaceCenterPanorama(
  ctx: CanvasRenderingContext2D,
  opts: {
    canvasW: number;
    canvasH: number;
    scrollX: number; // 0 ~ worldWidth - canvasW
    worldWidth: number;
    buildings: Record<BuildingId, BuildingLevel>;
    hoveredOrSelectedId: BuildingId | null;
    upgradingBuilding?: { id: BuildingId; progress: number } | null;
    padBlueprint?: Blueprint | null;
    partCatalog?: Record<string, PartDefinition>;
    utSec: number;
    realTimeSec: number;
    weather: 'clear' | 'partlyCloudy' | 'overcast';
  }
): SpaceCenterBuildingHitBox[] {
  const { canvasW, canvasH, scrollX, worldWidth, buildings, utSec, realTimeSec } = opts;
  const hitBoxes: SpaceCenterBuildingHitBox[] = [];

  // 1. 计算当地太阳高度与昼夜时间（地球自转周期 21600s = 6 小时游戏日，开局默认清晨朝阳）
  const dayPhase = ((utSec / 21600 + 0.28) % 1 + 1) % 1; // 0.25 日出, 0.5 正午, 0.75 日落, 0 午夜
  const sunElev = Math.sin((dayPhase - 0.25) * Math.PI * 2);
  const dayFactor = Math.max(0, Math.min(1, (sunElev + 0.16) / 0.36));
  const isNight = dayFactor < 0.35;
  const isDuskOrDawn = sunElev > -0.15 && sunElev < 0.25;

  // 天空渐变
  let skyTop = lerpHexColor('#050A1B', '#2F78C4', dayFactor);
  let skyHor = lerpHexColor('#0D1833', '#85CCF5', dayFactor);
  if (opts.weather === 'overcast') {
    skyTop = lerpHexColor(skyTop, '#3B4859', 0.45);
    skyHor = lerpHexColor(skyHor, '#6A788A', 0.45);
  }
  const skyGrad = ctx.createLinearGradient(0, 0, 0, canvasH * 0.76);
  skyGrad.addColorStop(0, skyTop);
  skyGrad.addColorStop(0.75, skyHor);
  skyGrad.addColorStop(1, isDuskOrDawn ? lerpHexColor(skyHor, '#FFA866', 0.65) : skyHor);
  ctx.fillStyle = skyGrad;
  ctx.fillRect(0, 0, canvasW, canvasH);

  // 夜间星空
  if (dayFactor < 0.65) {
    renderStarfield(ctx, canvasW, canvasH * 0.72, scrollX * 0.0005, (1 - dayFactor) * 0.9, true);
  }

  // 太阳或月亮
  const celestialArcX = canvasW * (0.15 + 0.7 * ((dayPhase + 0.5) % 1));
  const celestialArcY = canvasH * (0.58 - 0.42 * Math.abs(sunElev));
  if (sunElev > -0.05) {
    const sg = ctx.createRadialGradient(celestialArcX, celestialArcY, 6, celestialArcX, celestialArcY, 68);
    sg.addColorStop(0, '#FFFDF0');
    sg.addColorStop(0.3, 'rgba(255, 220, 140, 0.55)');
    sg.addColorStop(1, 'rgba(255, 180, 90, 0)');
    ctx.fillStyle = sg;
    ctx.beginPath();
    ctx.arc(celestialArcX, celestialArcY, 68, 0, Math.PI * 2);
    ctx.fill();
  }

  const groundY = canvasH * 0.78;

  // 2. 远景层（视差 0.2）：远山、东侧远海与海上回收平台船、漂浮云朵
  ctx.save();
  const farShift = -scrollX * 0.2;
  // 远山剪影
  ctx.fillStyle = lerpHexColor('#111B2E', '#4F7FA8', dayFactor);
  ctx.beginPath();
  ctx.moveTo(0, groundY);
  for (let x = 0; x <= canvasW; x += 40) {
    const wx = x - farShift;
    const h = 48 + Math.sin(wx * 0.004) * 28 + Math.cos(wx * 0.011) * 16;
    ctx.lineTo(x, groundY - Math.max(8, h));
  }
  ctx.lineTo(canvasW, groundY);
  ctx.closePath();
  ctx.fill();

  // 右侧赤道大洋与缓慢航行的海上回收船
  const seaStart = canvasW * 0.58 + farShift * 0.6;
  ctx.fillStyle = lerpHexColor('#0B223D', '#2670B0', dayFactor);
  ctx.fillRect(Math.max(0, seaStart), groundY - 14, canvasW, 20);
  const droneShipX = seaStart + 260 + Math.sin(realTimeSec * 0.15) * 35;
  if (droneShipX > 0 && droneShipX < canvasW) {
    ctx.fillStyle = '#3A3F47';
    ctx.fillRect(droneShipX - 24, groundY - 16, 48, 4);
    ctx.fillStyle = '#CFD5DD';
    ctx.fillRect(droneShipX + 12, groundY - 23, 6, 7);
  }

  // 云层
  const cloudCount = opts.weather === 'overcast' ? 14 : opts.weather === 'partlyCloudy' ? 8 : 4;
  ctx.fillStyle = isNight
    ? 'rgba(42, 58, 86, 0.45)'
    : isDuskOrDawn
      ? 'rgba(255, 195, 145, 0.65)'
      : 'rgba(255, 255, 255, 0.72)';
  for (let i = 0; i < cloudCount; i++) {
    const cx = (((i * 290 + realTimeSec * 12 + farShift) % (canvasW + 320)) + canvasW + 320) % (canvasW + 320) - 160;
    const cy = canvasH * (0.14 + (i % 3) * 0.09);
    ctx.beginPath();
    ctx.ellipse(cx, cy, 74, 18, 0, 0, Math.PI * 2);
    ctx.ellipse(cx - 24, cy - 8, 42, 16, 0, 0, Math.PI * 2);
    ctx.ellipse(cx + 22, cy - 6, 36, 14, 0, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.restore();

  // 3. 中景地面基座与园区主干道（视差 1.0）
  ctx.save();
  ctx.fillStyle = lerpHexColor('#14241B', '#3E6E3B', dayFactor);
  ctx.fillRect(0, groundY - 4, canvasW, canvasH - groundY + 4);
  ctx.fillStyle = lerpHexColor('#1B2028', '#3A3F46', dayFactor);
  ctx.fillRect(0, groundY + 10, canvasW, 18);

  // 道路上往返行驶的工程小车剪影（06 文档 2.3 节）
  for (let c = 0; c < 3; c++) {
    const dir = c % 2 === 0 ? 1 : -1;
    const carWorldX =
      (((c * 750 + dir * realTimeSec * 36) % worldWidth) + worldWidth) % worldWidth;
    const carSx = carWorldX - scrollX;
    if (carSx > -30 && carSx < canvasW + 30) {
      ctx.fillStyle = c === 1 ? '#E8C66A' : '#D9E1EC';
      ctx.fillRect(carSx - 9, groundY + 7, 18, 7);
      if (isNight) {
        ctx.fillStyle = 'rgba(255, 235, 170, 0.45)';
        ctx.beginPath();
        ctx.moveTo(carSx + dir * 9, groundY + 10);
        ctx.lineTo(carSx + dir * 36, groundY + 5);
        ctx.lineTo(carSx + dir * 36, groundY + 16);
        ctx.closePath();
        ctx.fill();
      }
    }
  }

  // 4. 绘制从左到右排列的 9 座航天中心建筑（06 文档 2.2 & 3.2 节）
  const layout: { id: BuildingId; fracX: number; baseW: number; baseH: number }[] = [
    { id: 'runway', fracX: 0.08, baseW: 210, baseH: 38 },
    { id: 'sph', fracX: 0.18, baseW: 170, baseH: 96 },
    { id: 'vab', fracX: 0.31, baseW: 155, baseH: 210 },
    { id: 'rnd', fracX: 0.43, baseW: 165, baseH: 105 },
    { id: 'missionControl', fracX: 0.54, baseW: 145, baseH: 92 },
    { id: 'astronautComplex', fracX: 0.64, baseW: 145, baseH: 88 },
    { id: 'archives', fracX: 0.73, baseW: 130, baseH: 84 },
    { id: 'launchpad', fracX: 0.84, baseW: 160, baseH: 185 },
    { id: 'trackingStation', fracX: 0.94, baseW: 165, baseH: 112 },
  ];

  for (const item of layout) {
    const level = buildings[item.id] ?? 1;
    const worldX = item.fracX * worldWidth;
    const sx = worldX - scrollX;
    const scaleL = level === 1 ? 0.66 : level === 2 ? 0.88 : 1.12;
    const bw = item.baseW * scaleL;
    const bh = item.id === 'runway' ? item.baseH : item.baseH * scaleL;

    if (sx + bw < -80 || sx - bw > canvasW + 80) continue;

    const isSelected = opts.hoveredOrSelectedId === item.id;
    ctx.save();

    drawBuildingByLevel(ctx, {
      id: item.id,
      level,
      cx: sx,
      groundY,
      bw,
      bh,
      dayFactor,
      isNight,
      realTimeSec,
      padBlueprint: item.id === 'launchpad' ? opts.padBlueprint : null,
      partCatalog: opts.partCatalog,
    });

    // 选中 / 按下 2px 航天蓝高亮外框 + 柔光提亮（不用 ctx.filter，100% 满帧兼容 iPad Safari！）
    if (isSelected) {
      ctx.fillStyle = 'rgba(98, 184, 255, 0.09)';
      ctx.strokeStyle = UI_COLORS.accentBlue;
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.roundRect(sx - bw / 2 - 6, groundY - bh - 8, bw + 12, bh + 12, 8);
      ctx.fill();
      ctx.stroke();
    }

    // 建筑升级 2.5s 脚手架与起重机升降动画（06 文档 3.3 节）
    if (opts.upgradingBuilding?.id === item.id) {
      const up = opts.upgradingBuilding.progress;
      ctx.strokeStyle = '#FFB547';
      ctx.lineWidth = 1.4;
      const cols = 5;
      const rows = 5;
      for (let c = 0; c <= cols; c++) {
        const x = sx - bw / 2 + (c / cols) * bw;
        ctx.beginPath();
        ctx.moveTo(x, groundY);
        ctx.lineTo(x, groundY - bh * 1.1);
        ctx.stroke();
      }
      for (let r = 1; r <= rows; r++) {
        const y = groundY - (r / rows) * bh * 1.1;
        ctx.beginPath();
        ctx.moveTo(sx - bw / 2, y);
        ctx.lineTo(sx + bw / 2, y);
        ctx.stroke();
      }
      // 起重机吊臂
      const craneY = groundY - bh * (0.4 + 0.7 * up);
      ctx.strokeStyle = '#F2C230';
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.moveTo(sx + bw / 2 + 12, groundY);
      ctx.lineTo(sx + bw / 2 + 12, groundY - bh * 1.3);
      ctx.lineTo(sx - bw * 0.2, groundY - bh * 1.3);
      ctx.moveTo(sx, groundY - bh * 1.3);
      ctx.lineTo(sx, craneY);
      ctx.stroke();
    }

    ctx.restore();

    hitBoxes.push({
      id: item.id,
      centerWorldX: worldX,
      screenX: sx - bw / 2,
      screenY: groundY - bh,
      widthPx: bw,
      heightPx: bh,
      level,
    });
  }

  // 5. 前景层（视差 1.3）：道路路灯、围栏、飘扬星途旗帜
  const fgShift = -scrollX * 1.25;
  for (let lx = 80; lx < worldWidth * 1.25; lx += 220) {
    const sx = lx + fgShift;
    if (sx < -20 || sx > canvasW + 20) continue;
    ctx.strokeStyle = '#5D6670';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(sx, groundY + 26);
    ctx.lineTo(sx, groundY - 12);
    ctx.lineTo(sx + 6, groundY - 14);
    ctx.stroke();
    if (isNight) {
      const lg = ctx.createRadialGradient(sx + 6, groundY - 13, 1, sx + 6, groundY + 8, 28);
      lg.addColorStop(0, 'rgba(255, 213, 138, 0.65)');
      lg.addColorStop(1, 'rgba(255, 213, 138, 0)');
      ctx.fillStyle = lg;
      ctx.beginPath();
      ctx.arc(sx + 6, groundY, 28, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  ctx.restore();
  return hitBoxes;
}

function drawBuildingByLevel(
  ctx: CanvasRenderingContext2D,
  opts: {
    id: BuildingId;
    level: BuildingLevel;
    cx: number;
    groundY: number;
    bw: number;
    bh: number;
    dayFactor: number;
    isNight: boolean;
    realTimeSec: number;
    padBlueprint?: Blueprint | null;
    partCatalog?: Record<string, PartDefinition>;
  }
): void {
  const { id, level, cx, groundY, bw, bh, dayFactor, isNight, realTimeSec } = opts;
  const wallLight = lerpHexColor('#4B5566', '#E4E9F0', dayFactor);
  const wallMid = lerpHexColor('#353D4B', '#C4CCD6', dayFactor);
  const wallDark = lerpHexColor('#1F2530', '#8A94A2', dayFactor);
  const winCol = isNight ? '#FFD58A' : '#1E334D';

  const drawWindows = (x0: number, y0: number, w: number, h: number, cols: number, rows: number) => {
    ctx.fillStyle = winCol;
    const cw = w / (cols * 2 + 1);
    const rh = h / (rows * 2 + 1);
    for (let r = 0; r < rows; r++) {
      for (let c = 0; c < cols; c++) {
        ctx.fillRect(x0 + cw * (1 + c * 2), y0 + rh * (1 + r * 2), cw, rh);
      }
    }
  };

  if (id === 'vab') {
    if (level === 1) {
      // 1级：钢架棚 + 帆布顶
      ctx.fillStyle = '#7D8794';
      ctx.fillRect(cx - bw * 0.42, groundY - bh, bw * 0.84, bh);
      ctx.fillStyle = '#C9B28B';
      ctx.beginPath();
      ctx.moveTo(cx - bw * 0.48, groundY - bh + 12);
      ctx.lineTo(cx, groundY - bh - 14);
      ctx.lineTo(cx + bw * 0.48, groundY - bh + 12);
      ctx.closePath();
      ctx.fill();
      ctx.fillStyle = '#262E3B';
      ctx.fillRect(cx - bw * 0.18, groundY - bh * 0.78, bw * 0.36, bh * 0.78);
    } else {
      // 2级/3级：巨型组装大楼 + 竖向高门 + 蓝色顶带 + 星途环星标志
      ctx.fillStyle = wallLight;
      ctx.fillRect(cx - bw * 0.45, groundY - bh, bw * 0.58, bh);
      ctx.fillStyle = wallMid;
      ctx.fillRect(cx + bw * 0.13, groundY - bh * 0.92, bw * 0.34, bh * 0.92);
      ctx.fillStyle = '#1D2533';
      ctx.fillRect(cx - bw * 0.12, groundY - bh * 0.84, bw * 0.22, bh * 0.84);
      ctx.fillStyle = '#2C5FAE';
      ctx.fillRect(cx - bw * 0.45, groundY - bh + 8, bw * 0.58, 7);
      if (level === 3) {
        ctx.fillStyle = '#C8372D';
        ctx.fillRect(cx - bw * 0.45, groundY - bh + 18, bw * 0.58, 3);
        ctx.strokeStyle = isNight ? '#62B8FF' : '#2C5FAE';
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.arc(cx - bw * 0.3, groundY - bh * 0.68, 11, 0, Math.PI * 2);
        ctx.stroke();
      }
      drawWindows(cx + bw * 0.16, groundY - bh * 0.82, bw * 0.28, bh * 0.7, 2, 6);
    }
  } else if (id === 'sph') {
    // 拱形机库（3级为双联大型机库）
    const bays = level === 3 ? 2 : 1;
    const subW = bw / bays;
    for (let i = 0; i < bays; i++) {
      const bx = cx - bw / 2 + (i + 0.5) * subW;
      ctx.fillStyle = level === 1 ? '#8B8E88' : wallLight;
      ctx.fillRect(bx - subW * 0.46, groundY - bh * 0.65, subW * 0.92, bh * 0.65);
      ctx.fillStyle = level === 1 ? '#6A706A' : '#2C5FAE';
      ctx.beginPath();
      ctx.ellipse(bx, groundY - bh * 0.65, subW * 0.48, bh * 0.35, 0, Math.PI, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#202836';
      ctx.fillRect(bx - subW * 0.32, groundY - bh * 0.52, subW * 0.64, bh * 0.52);
    }
  } else if (id === 'runway') {
    // 1级碎石跑道 / 2级沥青标线 / 3级加长跑道灯
    ctx.fillStyle = level === 1 ? '#8C7F6A' : '#32363E';
    ctx.beginPath();
    ctx.moveTo(cx - bw * 0.52, groundY);
    ctx.lineTo(cx - bw * 0.38, groundY - 18);
    ctx.lineTo(cx + bw * 0.38, groundY - 18);
    ctx.lineTo(cx + bw * 0.52, groundY);
    ctx.closePath();
    ctx.fill();
    if (level >= 2) {
      ctx.strokeStyle = '#E6E9ED';
      ctx.setLineDash([8, 6]);
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(cx - bw * 0.38, groundY - 9);
      ctx.lineTo(cx + bw * 0.38, groundY - 9);
      ctx.stroke();
      ctx.setLineDash([]);
    }
    if (level === 3 && isNight) {
      ctx.fillStyle = '#4CD884';
      for (let x = -0.42; x <= 0.42; x += 0.14) {
        ctx.beginPath();
        ctx.arc(cx + bw * x, groundY - 2, 2, 0, Math.PI * 2);
        ctx.fill();
      }
    }
  } else if (id === 'launchpad') {
    // 1级砂石钢板 / 2级混凝土台+红白发射塔 / 3级双塔+水塔+避雷塔
    ctx.fillStyle = level === 1 ? '#706C64' : '#8A8E94';
    ctx.beginPath();
    ctx.moveTo(cx - bw * 0.48, groundY);
    ctx.lineTo(cx - bw * 0.34, groundY - 16);
    ctx.lineTo(cx + bw * 0.34, groundY - 16);
    ctx.lineTo(cx + bw * 0.48, groundY);
    ctx.closePath();
    ctx.fill();

    if (level >= 2) {
      const towerX = cx - bw * 0.22;
      const towerH = bh * 0.88;
      for (let s = 0; s < 8; s++) {
        ctx.strokeStyle = s % 2 === 0 ? '#C8372D' : '#E6E9ED';
        ctx.lineWidth = 2;
        ctx.strokeRect(towerX - 8, groundY - 16 - ((s + 1) * towerH) / 8, 16, towerH / 8);
      }
      // 顶部 1Hz 闪烁红色航行灯
      if (Math.floor(realTimeSec * 2) % 2 === 0) {
        ctx.fillStyle = '#FF5A5F';
        ctx.beginPath();
        ctx.arc(towerX, groundY - 20 - towerH, 3.5, 0, Math.PI * 2);
        ctx.fill();
      }
    }
    if (level === 3) {
      // 水塔与避雷针细塔
      ctx.strokeStyle = '#9AA8BD';
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.moveTo(cx + bw * 0.38, groundY);
      ctx.lineTo(cx + bw * 0.38, groundY - bh * 0.96);
      ctx.stroke();
      ctx.fillStyle = '#E6E9ED';
      ctx.beginPath();
      ctx.arc(cx - bw * 0.42, groundY - bh * 0.55, 10, 0, Math.PI * 2);
      ctx.fill();
    }

    // 在发射台上实时展示玩家最近造好的火箭缩影 + 低温下沉白雾（06 文档 2.2 & 2.3 节）
    if (opts.padBlueprint && opts.partCatalog && opts.padBlueprint.parts.length > 0) {
      let minY = Infinity;
      let maxY = -Infinity;
      for (const p of opts.padBlueprint.parts) {
        const d = opts.partCatalog[p.partId];
        if (!d) continue;
        const g = d.resolve(p.variant);
        minY = Math.min(minY, p.y - g.height / 2);
        maxY = Math.max(maxY, p.y + g.height / 2);
      }
      const rocketH = Math.max(2, maxY - minY);
      const pxPerM = Math.min(8, (bh * 0.78) / rocketH);
      ctx.save();
      ctx.translate(cx + 8, groundY - 16);
      ctx.scale(pxPerM, pxPerM);
      for (const p of opts.padBlueprint.parts) {
        const d = opts.partCatalog[p.partId];
        if (!d) continue;
        const g = d.resolve(p.variant);
        ctx.save();
        ctx.translate(p.x, -(p.y - minY));
        ctx.rotate(-p.rotation);
        renderResolvedPart(ctx, d, p.variant, g, pxPerM, {
          mirrored: p.mirrored,
          isNightOrShadow: isNight,
          frostLevel: 0.7,
        });
        ctx.restore();
      }
      ctx.restore();

      // 缓慢下沉白雾
      ctx.fillStyle = 'rgba(244, 248, 251, 0.25)';
      for (let m = 0; m < 4; m++) {
        const my = groundY - 18 - rocketH * pxPerM * 0.6 + ((realTimeSec * 8 + m * 14) % 45);
        ctx.beginPath();
        ctx.arc(cx + 12 + Math.sin(realTimeSec + m) * 6, my, 6 + m * 2, 0, Math.PI * 2);
        ctx.fill();
      }
    }
  } else if (id === 'trackingStation') {
    // 1级单小碟 / 2级三中碟 / 3级五碟+巨型深空碟（每 20s 缓慢摆动）
    ctx.fillStyle = wallMid;
    ctx.fillRect(cx - bw * 0.32, groundY - 26, bw * 0.64, 26);
    drawWindows(cx - bw * 0.26, groundY - 22, bw * 0.52, 16, 3, 1);

    const dishOffsets = level === 1 ? [0] : level === 2 ? [-0.32, 0, 0.32] : [-0.42, -0.2, 0.05, 0.35];
    const tilt = Math.sin((realTimeSec * Math.PI * 2) / 20) * 0.35;
    dishOffsets.forEach((off, idx) => {
      const dx = cx + off * bw;
      const isBig = level === 3 && idx === 2;
      const dishR = isBig ? 32 : level === 1 ? 16 : 22;
      const pedH = isBig ? 46 : 32;
      ctx.strokeStyle = wallDark;
      ctx.lineWidth = 4;
      ctx.beginPath();
      ctx.moveTo(dx, groundY - 24);
      ctx.lineTo(dx, groundY - 24 - pedH);
      ctx.stroke();

      ctx.save();
      ctx.translate(dx, groundY - 24 - pedH);
      ctx.rotate(-0.55 + tilt * (idx % 2 === 0 ? 1 : -1));
      ctx.strokeStyle = wallLight;
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.arc(0, 0, dishR, Math.PI * 1.1, Math.PI * 1.9);
      ctx.stroke();
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.moveTo(0, 0);
      ctx.lineTo(0, -dishR * 0.8);
      ctx.stroke();
      ctx.restore();
    });
  } else if (id === 'rnd') {
    // 研发中心：1级集装箱 / 2级实验楼 / 3级玻璃穹顶研究院
    ctx.fillStyle = level === 1 ? '#5D7B93' : wallLight;
    ctx.fillRect(cx - bw * 0.44, groundY - bh * 0.68, bw * 0.88, bh * 0.68);
    if (level === 3) {
      ctx.fillStyle = isNight ? 'rgba(87, 184, 255, 0.45)' : 'rgba(111, 184, 255, 0.55)';
      ctx.beginPath();
      ctx.arc(cx, groundY - bh * 0.68, bw * 0.28, Math.PI, Math.PI * 2);
      ctx.fill();
    }
    drawWindows(cx - bw * 0.38, groundY - bh * 0.6, bw * 0.76, bh * 0.5, 4, level === 1 ? 1 : 3);
  } else {
    // 任务中心 / 宇航员中心 / 档案馆（带随风飘动星途旗帜）
    ctx.fillStyle = level === 1 ? '#7B7468' : wallLight;
    ctx.fillRect(cx - bw * 0.42, groundY - bh * 0.72, bw * 0.84, bh * 0.72);
    ctx.fillStyle = id === 'missionControl' ? '#2C5FAE' : id === 'astronautComplex' ? '#FFB547' : '#E8C66A';
    ctx.fillRect(cx - bw * 0.42, groundY - bh * 0.72, bw * 0.84, 5);
    drawWindows(cx - bw * 0.34, groundY - bh * 0.6, bw * 0.68, bh * 0.46, 3, level === 1 ? 1 : 2);

    // 随风飘动的旗帜
    const flagX = cx + bw * 0.48;
    ctx.strokeStyle = '#C9CDD1';
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.moveTo(flagX, groundY);
    ctx.lineTo(flagX, groundY - 38);
    ctx.stroke();
    const wave = Math.sin(realTimeSec * 4) * 2.5;
    ctx.fillStyle = '#2C5FAE';
    ctx.beginPath();
    ctx.moveTo(flagX, groundY - 38);
    ctx.quadraticCurveTo(flagX + 8, groundY - 38 + wave, flagX + 16, groundY - 37 - wave * 0.6);
    ctx.lineTo(flagX + 16, groundY - 27 - wave * 0.6);
    ctx.quadraticCurveTo(flagX + 8, groundY - 28 + wave, flagX, groundY - 28);
    ctx.closePath();
    ctx.fill();
  }
}
