import {
  BiomeRegion,
  CelestialBody,
  EasterEgg,
  Landmark,
  SurfaceFlagOrDeployable,
} from '../types';
import {
  getEasterEggPositionInBodyFrame,
  sampleSurfaceColors,
  sampleSurfacePropsInArc,
  sampleTerrainElevationM,
  SurfaceColorSample,
  SurfacePropInstance,
} from '../data/celestials';
import { hexToRgba, lerpHexColor } from './shading';

const TWO_PI = Math.PI * 2;
const DEG_TO_RAD = Math.PI / 180;
const RAD_TO_DEG = 180 / Math.PI;

export interface TerrainQueryApi {
  sampleElevationM: (body: CelestialBody, angleRad: number) => number;
  sampleBiome: (body: CelestialBody, angleRad: number) => BiomeRegion;
  sampleLandmark: (body: CelestialBody, angleRad: number) => Landmark | null;
  sampleColors?: (
    body: CelestialBody,
    angleRad: number,
    elevationM: number,
    slopeDeg: number,
  ) => SurfaceColorSample;
  samplePropsInArc?: (
    body: CelestialBody,
    minAngleRad: number,
    maxAngleRad: number,
  ) => SurfacePropInstance[];
}

/** 计算角度区间 [startDeg, endDeg] 与视野弧段 [minAngleRad, maxAngleRad] 的交集弧度区间 */
function intersectDegIntervalWithViewArc(
  startDeg: number,
  endDeg: number,
  minAngleRad: number,
  maxAngleRad: number,
): [number, number] | null {
  const viewMid = 0.5 * (minAngleRad + maxAngleRad);
  const spanDeg = endDeg >= startDeg ? endDeg - startDeg : 360 - startDeg + endDeg;
  const lmMidDeg = startDeg + 0.5 * spanDeg;
  let lmMidRad = lmMidDeg * DEG_TO_RAD;
  // 将地标中心角对齐到最接近 viewMid 的 2π 周期分支
  const wraps = Math.round((viewMid - lmMidRad) / TWO_PI);
  lmMidRad += wraps * TWO_PI;
  const halfSpanRad = 0.5 * spanDeg * DEG_TO_RAD;
  const a0 = Math.max(minAngleRad, lmMidRad - halfSpanRad);
  const a1 = Math.min(maxAngleRad, lmMidRad + halfSpanRad);
  return a1 > a0 + 1e-6 ? [a0, a1] : null;
}

/**
 * 浮动原点天体、地形、水体、大气辉光、近景行星光环、奇观装饰与星球圆盘主渲染器
 * 调用时 ctx 已平移到屏幕中心（飞船浮动原点 worldOriginX, worldOriginY），并缩放了 pxPerMeter（屏幕 +y 朝下，世界 +y 朝上）
 */
export function renderCelestialAndTerrain(
  ctx: CanvasRenderingContext2D,
  opts: {
    body: CelestialBody;
    api: TerrainQueryApi;
    originX: number; // 飞船相对天体中心的世界 X (m)
    originY: number; // 飞船相对天体中心的世界 Y (m)
    pxPerMeter: number;
    canvasWidthPx: number;
    canvasHeightPx: number;
    sunDirX: number;
    sunDirY: number;
    skyHorizonColor: string;
    timeSec: number;
    quality: 'low' | 'medium' | 'high';
    launchpadLevel?: 1 | 2 | 3;
    surfaceObjects?: SurfaceFlagOrDeployable[];
    easterEggs?: EasterEgg[];
  },
): void {
  const { body, api, originX, originY, pxPerMeter, canvasWidthPx, canvasHeightPx } = opts;
  const queryColors = api.sampleColors ?? sampleSurfaceColors;
  const queryPropsInArc = api.samplePropsInArc ?? sampleSurfacePropsInArc;

  const screenBodyRadiusPx = body.radiusM * pxPerMeter;

  // 天体中心在浮动原点屏幕空间（未乘 pxPerMeter 的米制偏移，注意屏幕 +y 向下对应世界 -y）
  const cx = -originX;
  const cy = originY;

  // 1. 若星球在屏幕上完整或大部可见（半径 < 2400 px），采用远观星球圆盘 + 真实 360° 边缘地形鼓起剖面模式
  if (screenBodyRadiusPx < 2400) {
    renderOrbitalPlanetDisc(ctx, {
      body,
      api,
      cx,
      cy,
      pxPerMeter,
      sunDirX: opts.sunDirX,
      sunDirY: opts.sunDirY,
      timeSec: opts.timeSec,
    });
    return;
  }

  // 2. 近地 / 中高空高精度弧段地形渲染（彻底消除大坐标浮点抖动）
  const rVessel = Math.max(1, Math.hypot(originX, originY));
  const centerAngle = Math.atan2(originY, originX);
  const halfSpanWorldM = (Math.hypot(canvasWidthPx, canvasHeightPx) / pxPerMeter) * 0.74;
  const halfAngleSpan = Math.min(Math.PI * 0.46, (halfSpanWorldM / body.radiusM) * 1.35);

  const minAngle = centerAngle - halfAngleSpan;
  const maxAngle = centerAngle + halfAngleSpan;
  const altitudeApproxM = rVessel - body.radiusM;

  // 2.0 近景天空背景行星光环（如土星 15° A/B/C 三重环 + 卡西尼环缝、天王星 75° 细环）
  if (body.rings) {
    renderNearSkyPlanetaryRings(ctx, {
      body,
      rings: body.rings,
      originX,
      originY,
      rVessel,
      sunDirX: opts.sunDirX,
      sunDirY: opts.sunDirY,
    });
  }

  // 2.1 离地 5 km 以内绘制 2~3 层远山剪影视差（03 文档 1.5 节 & 05 文档第 9 节）
  if (altitudeApproxM < 6500 && opts.quality !== 'low' && body.kind !== 'gasGiant' && body.kind !== 'star') {
    const fade = Math.max(0, Math.min(1, 1 - (altitudeApproxM - 3500) / 3000));
    if (fade > 0.02) {
      renderDistantMountainParallax(ctx, {
        body,
        api,
        cx,
        cy,
        centerAngle,
        minAngle,
        maxAngle,
        skyColor: opts.skyHorizonColor,
        fade,
        layers: opts.quality === 'high' ? 3 : 2,
      });
    }
  }

  // 2.2 高空与低空云层（有大气天体）
  if (body.atmosphere && altitudeApproxM < body.atmosphere.heightM * 1.2) {
    renderAtmosphereClouds(ctx, {
      body,
      api,
      cx,
      cy,
      minAngle,
      maxAngle,
      sunDirX: opts.sunDirX,
      sunDirY: opts.sunDirY,
      timeSec: opts.timeSec,
      pxPerMeter,
    });
  }

  // 气态巨行星或恒星无固体地表，绘制深层渐变云海/光球弧段即可
  if (body.kind === 'gasGiant' || body.kind === 'star') {
    renderGasGiantLimbArc(ctx, body, originX, originY, minAngle, maxAngle, halfSpanWorldM);
    return;
  }

  // 2.3 采样视野弧段高精度地形点与 sampleSurfaceColors 多层色彩
  const sampleCount = opts.quality === 'high' ? 260 : opts.quality === 'medium' ? 190 : 130;
  interface SamplePt {
    theta: number;
    elev: number;
    wx: number;
    wy: number;
    sx: number; // 相对浮动原点米坐标 (屏幕 +x)
    sy: number; // 相对浮动原点米坐标 (屏幕 +y 向下)
    nx: number; // 屏幕空间外径向 X
    ny: number; // 屏幕空间外径向 Y
    slopeDeg: number;
    biome: BiomeRegion;
    landmark: Landmark | null;
    colors: SurfaceColorSample;
  }

  const pts: SamplePt[] = [];
  const dTheta = (maxAngle - minAngle) / sampleCount;
  const arcStepM = Math.max(0.1, body.radiusM * dTheta);

  for (let i = 0; i <= sampleCount; i++) {
    const theta = minAngle + i * dTheta;
    const elev = api.sampleElevationM(body, theta);
    const r = body.radiusM + elev;
    const wx = r * Math.cos(theta);
    const wy = r * Math.sin(theta);
    const sx = wx - originX;
    const sy = -(wy - originY);
    const biome = api.sampleBiome(body, theta);
    const landmark = api.sampleLandmark(body, theta);
    pts.push({
      theta,
      elev,
      wx,
      wy,
      sx,
      sy,
      nx: Math.cos(theta),
      ny: -Math.sin(theta),
      slopeDeg: 0,
      biome,
      landmark,
      colors: undefined as unknown as SurfaceColorSample,
    });
  }

  for (let i = 0; i < pts.length; i++) {
    const prev = pts[Math.max(0, i - 1)];
    const next = pts[Math.min(pts.length - 1, i + 1)];
    const dh = next.elev - prev.elev;
    const ds = arcStepM * Math.max(1, Math.min(pts.length - 1, i + 1) - Math.max(0, i - 1));
    const slopeDeg = Math.atan2(Math.abs(dh), ds) * RAD_TO_DEG;
    pts[i].slopeDeg = slopeDeg;
    pts[i].colors = queryColors(body, pts[i].theta, pts[i].elev, slopeDeg);
  }

  const deepDepthM = Math.max(4000, halfSpanWorldM * 1.85);
  const firstInnerX = (body.radiusM - deepDepthM) * Math.cos(maxAngle) - originX;
  const firstInnerY = -((body.radiusM - deepDepthM) * Math.sin(maxAngle) - originY);
  const lastInnerX = (body.radiusM - deepDepthM) * Math.cos(minAngle) - originX;
  const lastInnerY = -((body.radiusM - deepDepthM) * Math.sin(minAngle) - originY);

  // 2.4 绘制地下深部基岩、浅层风化层与弯曲/水平地层条纹（03 文档 1.2 节 & 08 文档 5.1/5.4/5.8 节）
  const centerIdx = Math.floor(pts.length / 2);
  const centerPt = pts[centerIdx];

  ctx.save();
  ctx.beginPath();
  pts.forEach((p, idx) => (idx === 0 ? ctx.moveTo(p.sx, p.sy) : ctx.lineTo(p.sx, p.sy)));
  ctx.lineTo(firstInnerX, firstInnerY);
  ctx.lineTo(lastInnerX, lastInnerY);
  ctx.closePath();

  ctx.fillStyle = centerPt.colors.deepInteriorColor;
  ctx.fill();

  // 裁剪在地下剖面内绘制顺应地形的地层条纹、浅层风化带、峡谷定制地层与珠峰黄带
  ctx.save();
  ctx.clip();

  // (a) 通用顺应地形起伏的岩层条纹 (200m 以下及中深部)
  const strataDepths = [22, 72, 165, 340, 680, 1380];
  const baseStrataCols =
    centerPt.colors.strataColors.length > 0
      ? centerPt.colors.strataColors
      : [centerPt.colors.subsurfaceShallowColor, centerPt.colors.bedrockColor, centerPt.colors.deepInteriorColor];

  for (let si = 0; si < strataDepths.length; si++) {
    const d0 = strataDepths[si] * body.heightScaleK;
    const d1 = (strataDepths[si + 1] ?? deepDepthM) * body.heightScaleK;
    if ((d1 - d0) * pxPerMeter < 1.8) continue;

    ctx.fillStyle =
      si === 0
        ? centerPt.colors.subsurfaceShallowColor
        : si % 2 === 1
          ? lerpHexColor(baseStrataCols[si % baseStrataCols.length], centerPt.colors.bedrockColor, 0.35)
          : baseStrataCols[si % baseStrataCols.length];

    ctx.beginPath();
    for (let i = 0; i < pts.length; i += 2) {
      const p = pts[i];
      const r0 = body.radiusM + p.elev * (si === 0 ? 0.96 : 0.85) - d0;
      const x = r0 * Math.cos(p.theta) - originX;
      const y = -(r0 * Math.sin(p.theta) - originY);
      if (i === 0) ctx.moveTo(x, y);
      else ctx.lineTo(x, y);
    }
    for (let i = pts.length - 1; i >= 0; i -= 2) {
      const p = pts[i];
      const r1 = body.radiusM + p.elev * (si === 0 ? 0.9 : 0.72) - d1;
      const x = r1 * Math.cos(p.theta) - originX;
      const y = -(r1 * Math.sin(p.theta) - originY);
      ctx.lineTo(x, y);
    }
    ctx.closePath();
    ctx.fill();
  }

  // (b) 随相邻地貌平滑过渡的浅层风化层带 (3 ~ 160 m，比当地地表覆盖色暗 15%)
  const shallowThickM = Math.min(160 * body.heightScaleK, Math.max(12, deepDepthM * 0.08));
  if (shallowThickM * pxPerMeter >= 2.2) {
    const chunkStep = 4;
    for (let i = 0; i < pts.length - 1; i += chunkStep) {
      const j = Math.min(pts.length - 1, i + chunkStep);
      const midP = pts[(i + j) >> 1];
      ctx.fillStyle = midP.colors.subsurfaceShallowColor;
      ctx.beginPath();
      for (let k = i; k <= j; k++) {
        const pk = pts[k];
        if (k === i) ctx.moveTo(pk.sx, pk.sy);
        else ctx.lineTo(pk.sx, pk.sy);
      }
      for (let k = j; k >= i; k--) {
        const pk = pts[k];
        const rx = pk.sx - pk.nx * shallowThickM;
        const ry = pk.sy - pk.ny * shallowThickM;
        ctx.lineTo(rx, ry);
      }
      ctx.closePath();
      ctx.fill();
    }
  }

  // (c) 视野内任何包含 customStrata 的地标水平彩色岩层（科罗拉多大峡谷 7 层岩层、火星水手号峡谷岩层）
  for (const lm of body.landmarks) {
    if (!lm.customStrata || lm.customStrata.length === 0) continue;
    const arc = intersectDegIntervalWithViewArc(lm.startDeg, lm.endDeg, minAngle, maxAngle);
    if (!arc) continue;
    const [a0, a1] = arc;
    const segs = 24;
    for (const band of lm.customStrata) {
      const rOuter = body.radiusM + band.maxM * body.heightScaleK;
      const rInner = body.radiusM + band.minM * body.heightScaleK;
      if ((rOuter - rInner) * pxPerMeter < 1.2) continue;
      ctx.fillStyle = band.color;
      ctx.beginPath();
      for (let s = 0; s <= segs; s++) {
        const th = a0 + ((a1 - a0) * s) / segs;
        const x = rOuter * Math.cos(th) - originX;
        const y = -(rOuter * Math.sin(th) - originY);
        if (s === 0) ctx.moveTo(x, y);
        else ctx.lineTo(x, y);
      }
      for (let s = segs; s >= 0; s--) {
        const th = a0 + ((a1 - a0) * s) / segs;
        const x = rInner * Math.cos(th) - originX;
        const y = -(rInner * Math.sin(th) - originY);
        ctx.lineTo(x, y);
      }
      ctx.closePath();
      ctx.fill();
    }
  }

  // (d) 珠穆朗玛峰海拔 8200~8400m（乘 heightScaleK 后）北坡著名奥陶纪黄色大理岩岩层带 (Yellow Band #D8B863)
  for (const lm of body.landmarks) {
    if (lm.decoration !== 'everestYellowBandAndBannerCloud') continue;
    const arc = intersectDegIntervalWithViewArc(lm.startDeg, lm.endDeg, minAngle, maxAngle);
    if (!arc) continue;
    const [a0, a1] = arc;
    const k = body.heightScaleK;
    const rTop = body.radiusM + 8405 * k;
    const rMid = body.radiusM + 8300 * k;
    const rBot = body.radiusM + 8195 * k;
    const segs = 24;

    ctx.fillStyle = '#D8B863';
    ctx.beginPath();
    for (let s = 0; s <= segs; s++) {
      const th = a0 + ((a1 - a0) * s) / segs;
      const dip = Math.sin((th - a0) * 18) * 12 * k;
      const rr = rTop + dip;
      const x = rr * Math.cos(th) - originX;
      const y = -(rr * Math.sin(th) - originY);
      if (s === 0) ctx.moveTo(x, y);
      else ctx.lineTo(x, y);
    }
    for (let s = segs; s >= 0; s--) {
      const th = a0 + ((a1 - a0) * s) / segs;
      const dip = Math.sin((th - a0) * 18) * 12 * k;
      const rr = rBot + dip;
      ctx.lineTo(rr * Math.cos(th) - originX, -(rr * Math.sin(th) - originY));
    }
    ctx.closePath();
    ctx.fill();

    // 黄色大理岩内部明亮层理纹
    if ((rTop - rBot) * pxPerMeter >= 3) {
      ctx.strokeStyle = '#F0D584';
      ctx.lineWidth = Math.max(1.2 / pxPerMeter, 18 * k);
      ctx.beginPath();
      for (let s = 0; s <= segs; s++) {
        const th = a0 + ((a1 - a0) * s) / segs;
        const rr = rMid + Math.sin((th - a0) * 18) * 12 * k;
        const x = rr * Math.cos(th) - originX;
        const y = -(rr * Math.sin(th) - originY);
        if (s === 0) ctx.moveTo(x, y);
        else ctx.lineTo(x, y);
      }
      ctx.stroke();
    }
  }

  // (e) 富士山 2600m 锯齿流雪沟槽下沿（在山坡剖面上画出沿放射冲沟流下的锯齿状积雪舌）
  for (const lm of body.landmarks) {
    if (lm.id !== 'lm_earth_mount_fuji') continue;
    const arc = intersectDegIntervalWithViewArc(lm.startDeg, lm.endDeg, minAngle, maxAngle);
    if (!arc) continue;
    const [a0, a1] = arc;
    const chutes = 36;
    ctx.fillStyle = 'rgba(244, 248, 251, 0.9)';
    ctx.beginPath();
    for (let s = 0; s <= chutes; s++) {
      const th = a0 + ((a1 - a0) * s) / chutes;
      const topElev = Math.max(2620, api.sampleElevationM(body, th));
      const rTop = body.radiusM + topElev;
      const x = rTop * Math.cos(th) - originX;
      const y = -(rTop * Math.sin(th) - originY);
      if (s === 0) ctx.moveTo(x, y);
      else ctx.lineTo(x, y);
    }
    for (let s = chutes; s >= 0; s--) {
      const th = a0 + ((a1 - a0) * s) / chutes;
      const saw = (s % 2 === 0 ? -240 : 120) + Math.sin(th * body.radiusM * 0.019) * 115;
      const snowBot = (2560 + saw) * body.heightScaleK;
      const rBot = body.radiusM + snowBot;
      ctx.lineTo(rBot * Math.cos(th) - originX, -(rBot * Math.sin(th) - originY));
    }
    ctx.closePath();
    ctx.fill();
  }

  ctx.restore(); // end subsoil clip

  // 2.5 地表覆盖层带（使用 sampleSurfaceColors 输出的边界混色、海滩带、坡度裸岩、雪线 + 真实坡面法线受光）
  const crustThickM = Math.max(2.2, 3.6 / Math.max(0.2, Math.min(2.2, pxPerMeter * 0.08)));
  for (let i = 0; i < pts.length - 1; i++) {
    const p0 = pts[i];
    const p1 = pts[i + 1];

    // 真实坡面世界外法线 (dy, -dx) 与太阳向量点积，呈现立体向阳坡与背阴坡
    const segDx = p1.wx - p0.wx;
    const segDy = p1.wy - p0.wy;
    const segLen = Math.max(1e-3, Math.hypot(segDx, segDy));
    const slopeNx = segDy / segLen;
    const slopeNy = -segDx / segLen;
    const slopeSunDot = slopeNx * opts.sunDirX + slopeNy * opts.sunDirY;
    const radialSunDot = Math.cos(p0.theta) * opts.sunDirX + Math.sin(p0.theta) * opts.sunDirY;

    let baseCol = p0.colors.surfaceColor;
    let litCol = p0.colors.surfaceLitColor;
    let shadeCol = p0.colors.surfaceShadeColor;

    const realElevM = body.heightScaleK > 0 ? p0.elev / body.heightScaleK : p0.elev;

    // 珠峰 8200~8400m 北坡黄色大理岩带覆盖层显露 #D8B863
    if (
      p0.landmark?.decoration === 'everestYellowBandAndBannerCloud' &&
      realElevM >= 8200 &&
      realElevM <= 8400
    ) {
      baseCol = '#D8B863';
      litCol = '#F0D584';
      shadeCol = '#A68A42';
    }

    // 富士山 2300~2760m 不规则锯齿雪舌过渡
    if (p0.landmark?.id === 'lm_earth_mount_fuji' && realElevM >= 2280 && realElevM <= 2780 && p0.slopeDeg < 55) {
      const chuteJag =
        Math.sin(p0.theta * body.radiusM * 0.024) * 165 +
        Math.cos(p0.theta * body.radiusM * 0.061 + 0.9) * 85;
      const snowThreshold = 2560 + chuteJag;
      if (realElevM >= snowThreshold) {
        const w = Math.min(1, (realElevM - snowThreshold) / 75);
        baseCol = lerpHexColor(baseCol, '#F4F8FB', w);
        litCol = lerpHexColor(litCol, '#FFFFFF', w);
        shadeCol = lerpHexColor(shadeCol, '#C9D6E3', w);
      } else {
        // 雪舌之间的火山熔岩沟槽露出深褐玄武火山岩
        const rockW = Math.min(0.85, (snowThreshold - realElevM) / 95);
        baseCol = lerpHexColor(baseCol, p0.biome.surfacePalette.base, rockW);
        litCol = lerpHexColor(litCol, p0.biome.surfacePalette.lit, rockW);
        shadeCol = lerpHexColor(shadeCol, p0.biome.surfacePalette.shade, rockW);
      }
    }

    // 乌鲁鲁日出日落燃烧红橙霞光 (#E2683A, 08 文档 5.5 节)
    if (p0.landmark?.id === 'lm_earth_uluru' && radialSunDot > -0.08 && radialSunDot < 0.28) {
      const glowW = 1 - Math.abs(radialSunDot - 0.1) / 0.18;
      litCol = lerpHexColor(litCol, '#E2683A', Math.max(0, glowW * 0.85));
      baseCol = lerpHexColor(baseCol, '#E2683A', Math.max(0, glowW * 0.55));
    }

    let surfColor = baseCol;
    if (slopeSunDot > 0.12) {
      surfColor = lerpHexColor(baseCol, litCol, Math.min(1, (slopeSunDot - 0.12) * 1.15));
    } else if (slopeSunDot < -0.04) {
      surfColor = lerpHexColor(baseCol, shadeCol, Math.min(1, (-slopeSunDot - 0.04) * 1.35));
    }

    ctx.fillStyle = surfColor;
    ctx.beginPath();
    ctx.moveTo(p0.sx, p0.sy);
    ctx.lineTo(p1.sx, p1.sy);
    ctx.lineTo(p1.sx - p1.nx * crustThickM, p1.sy - p1.ny * crustThickM);
    ctx.lineTo(p0.sx - p0.nx * crustThickM, p0.sy - p0.ny * crustThickM);
    ctx.closePath();
    ctx.fill();

    // >60° 悬崖（及乌鲁鲁 80° 陡壁）竖向风化节理裂纹
    if ((p0.colors.isSteepCliff || p0.landmark?.id === 'lm_earth_uluru') && p0.slopeDeg > 52 && pxPerMeter > 0.35) {
      ctx.strokeStyle = 'rgba(20, 18, 16, 0.44)';
      ctx.lineWidth = 1.2 / pxPerMeter;
      ctx.beginPath();
      ctx.moveTo(p0.sx, p0.sy);
      ctx.lineTo(p0.sx - p0.nx * crustThickM * 4.2, p0.sy - p0.ny * crustThickM * 4.2);
      ctx.stroke();
    }
  }

  // 2.6 透明海洋 / 甲烷湖水体渲染（03 文档 1.6 节：海浪 + 水深半透明渐变，透过海水可见海底剪影与深海信标 + 1px #CFEFFF 高光 + 浮冰）
  if (body.seaLevelM !== null) {
    const seaR = body.radiusM + body.seaLevelM;
    const isTitan = body.id === 'titan';
    const isSouthernOcean = centerPt.biome.nameZh.includes('南大洋') || centerPt.biome.nameZh.includes('德雷克');
    const waveAmp = isTitan ? 0.12 : isSouthernOcean ? 1.5 : 0.5;

    const seaPts: [number, number][] = [];
    let anyBelowSea = false;
    for (let i = 0; i <= sampleCount; i++) {
      const th = minAngle + i * dTheta;
      if (pts[i].elev < body.seaLevelM + 3) anyBelowSea = true;
      const wave = Math.sin(th * body.radiusM * 0.08 + (opts.timeSec * TWO_PI) / 6) * waveAmp;
      const rw = seaR + wave;
      seaPts.push([rw * Math.cos(th) - originX, -(rw * Math.sin(th) - originY)]);
    }

    if (anyBelowSea) {
      ctx.save();
      ctx.beginPath();
      seaPts.forEach(([wx, wy], idx) => (idx === 0 ? ctx.moveTo(wx, wy) : ctx.lineTo(wx, wy)));
      for (let i = pts.length - 1; i >= 0; i--) {
        const p = pts[i];
        const clampR = Math.min(seaR + 2, body.radiusM + p.elev);
        ctx.lineTo(clampR * Math.cos(p.theta) - originX, -(clampR * Math.sin(p.theta) - originY));
      }
      ctx.closePath();

      const isCoral = centerPt.biome.earthTheme === 'coralReef';
      const topSurfX = seaR * Math.cos(centerAngle) - originX;
      const topSurfY = -(seaR * Math.sin(centerAngle) - originY);
      const deepSurfX = (seaR - 4500) * Math.cos(centerAngle) - originX;
      const deepSurfY = -((seaR - 4500) * Math.sin(centerAngle) - originY);

      const wg = ctx.createLinearGradient(topSurfX, topSurfY, deepSurfX, deepSurfY);
      if (isTitan) {
        wg.addColorStop(0, 'rgba(38, 32, 24, 0.85)');
        wg.addColorStop(1, 'rgba(14, 11, 9, 0.96)');
      } else if (isCoral) {
        wg.addColorStop(0, 'rgba(63, 208, 201, 0.68)');
        wg.addColorStop(1, 'rgba(15, 92, 118, 0.88)');
      } else {
        wg.addColorStop(0.0, 'rgba(47, 127, 192, 0.72)');
        wg.addColorStop(0.15, 'rgba(11, 42, 74, 0.84)');
        wg.addColorStop(1.0, 'rgba(6, 22, 38, 0.92)');
      }
      ctx.fillStyle = wg;
      ctx.fill();

      // 海面 1px 高光线 #CFEFFF 60%
      ctx.strokeStyle = isTitan ? 'rgba(233, 194, 122, 0.48)' : 'rgba(207, 239, 255, 0.62)';
      ctx.lineWidth = 1.3 / pxPerMeter;
      ctx.beginPath();
      seaPts.forEach(([wx, wy], idx) => (idx === 0 ? ctx.moveTo(wx, wy) : ctx.lineTo(wx, wy)));
      ctx.stroke();

      // 太阳方向海面闪烁亮带（03 文档 1.6 节）
      const localSunUp = Math.cos(centerAngle) * opts.sunDirX + Math.sin(centerAngle) * opts.sunDirY;
      if (localSunUp > 0.03) {
        ctx.strokeStyle = isTitan ? 'rgba(255, 214, 140, 0.35)' : 'rgba(255, 252, 235, 0.42)';
        ctx.lineWidth = 2.4 / pxPerMeter;
        ctx.beginPath();
        for (let i = 3; i < seaPts.length - 3; i += 5) {
          if (pts[i].elev < body.seaLevelM - 2) {
            const shimmer = Math.sin(i * 1.9 + opts.timeSec * 3.4);
            if (shimmer > 0.35) {
              const [sx0, sy0] = seaPts[i];
              const [sx1, sy1] = seaPts[i + 1];
              ctx.moveTo(sx0, sy0);
              ctx.lineTo(sx1, sy1);
            }
          }
        }
        ctx.stroke();
      }

      // 极地冰海漂浮冰块 (#DCEAF2)
      if (!isTitan && (centerPt.biome.category === 'ice' || Math.abs(Math.sin(centerAngle)) > 0.9)) {
        ctx.fillStyle = '#DCEAF2';
        for (let i = 4; i < seaPts.length - 4; i += 14) {
          if (pts[i].elev < -15) {
            const [ix, iy] = seaPts[i];
            ctx.fillRect(ix - 6, iy - 1.5, 12, 2.8);
          }
        }
      }
      ctx.restore();
    }
  }

  // 2.7 地表全部 11 种植物/岩石/冰卵石点缀与无大气天体动态太阳长硬影（离地 3km 内，08 文档第 6 节）
  if (altitudeApproxM < 3200 && pxPerMeter >= 0.45) {
    renderSurfaceVegetationAndRocks(ctx, {
      body,
      queryPropsInArc,
      originX,
      originY,
      minAngle,
      maxAngle,
      sunDirX: opts.sunDirX,
      sunDirY: opts.sunDirY,
      pxPerMeter,
    });
  }

  // 2.8 夜晚表面暗化遮罩（太阳落山时压暗地面，放在奇观/自发光彩蛋层之前使熔岩辉光、深海信标与科考站暖窗在夜里依然明亮）
  const localSunDot = Math.cos(centerAngle) * opts.sunDirX + Math.sin(centerAngle) * opts.sunDirY;
  if (localSunDot < 0.1) {
    const nightAlpha = Math.min(0.68, (-localSunDot + 0.1) * 2.2);
    ctx.fillStyle = `rgba(6, 10, 22, ${nightAlpha})`;
    ctx.beginPath();
    pts.forEach((p, idx) => (idx === 0 ? ctx.moveTo(p.sx, p.sy) : ctx.lineTo(p.sx, p.sy)));
    ctx.lineTo(firstInnerX, firstInnerY);
    ctx.lineTo(lastInnerX, lastInnerY);
    ctx.closePath();
    ctx.fill();
  }

  // 2.9 全部 16 种奇观地标装饰层 + 全部 6 种地表隐藏彩蛋 + 宇航员部署物
  renderLandmarksAndEasterEggsDecor(ctx, {
    body,
    api,
    originX,
    originY,
    minAngle,
    maxAngle,
    pxPerMeter,
    timeSec: opts.timeSec,
    sunDirX: opts.sunDirX,
    sunDirY: opts.sunDirY,
    skyHorizonColor: opts.skyHorizonColor,
    launchpadLevel: opts.launchpadLevel ?? 2,
    surfaceObjects: opts.surfaceObjects ?? [],
    easterEggs: opts.easterEggs ?? [],
  });

  ctx.restore();
}

/**
 * 近景天空背景中的壮丽倾斜行星光环弧带与卡西尼环缝（土星 15° A/B/C 环、天王星 75° 细环）
 * 采用双精度相对飞船浮动原点折线采样，零大坐标浮点抖动；高空与远观圆盘无缝衔接，低空在天穹壮丽展开。
 */
function renderNearSkyPlanetaryRings(
  ctx: CanvasRenderingContext2D,
  opts: {
    body: CelestialBody;
    rings: NonNullable<CelestialBody['rings']>;
    originX: number;
    originY: number;
    rVessel: number;
    sunDirX: number;
    sunDirY: number;
  },
): void {
  const { body, rings, originX, originY, rVessel, sunDirX, sunDirY } = opts;
  const R = body.radiusM;
  const tiltRad = -(rings.tiltDeg * DEG_TO_RAD);
  const cosTilt = Math.cos(tiltRad);
  const sinTilt = Math.sin(tiltRad);

  // 高空保持 0.28 椭圆视角与圆盘无缝衔接；低空平滑展开短轴让任何纬度抬头都能仰望横跨天穹的倾斜光环拱桥
  const lowAltBlend = Math.max(0, Math.min(1, (R * 1.38 - rVessel) / (R * 0.34)));
  const flatten = 0.28 + 0.58 * lowAltBlend;

  // 细分 A 环（含恩克细缝）、卡西尼环缝（留空透出深空）、B 环（多层明亮冰晶细环纹）与 C 纱环
  const cIn = rings.innerRadiusRatio * 0.85;
  const bIn = rings.innerRadiusRatio;
  const casIn = rings.cassiniDivisionRatio[0];
  const casOut = rings.cassiniDivisionRatio[1];
  const aOut = rings.outerRadiusRatio;
  const enckeIn = casOut + (aOut - casOut) * 0.72;
  const enckeOut = casOut + (aOut - casOut) * 0.77;

  const ringSubBands: { r0: number; r1: number; color: string; alpha: number }[] = [
    // C 环（内侧半透明暗纱环）
    { r0: cIn, r1: bIn, color: rings.colors[2], alpha: 0.22 },
    // B 环（最宽最亮，分 3 道冰晶密度条带呈现精细环纹）
    { r0: bIn, r1: bIn + (casIn - bIn) * 0.32, color: rings.colors[1], alpha: 0.52 },
    { r0: bIn + (casIn - bIn) * 0.33, r1: bIn + (casIn - bIn) * 0.68, color: '#FFF6DC', alpha: 0.68 },
    { r0: bIn + (casIn - bIn) * 0.69, r1: casIn, color: rings.colors[1], alpha: 0.62 },
    // [casIn, casOut] 为著名的 4,800 km 卡西尼环缝（完全镂空露出背景深空与星光！）
    // A 环（卡西尼环缝外侧，夹一道纤细的恩克环缝）
    { r0: casOut, r1: enckeIn, color: rings.colors[0], alpha: 0.48 },
    { r0: enckeOut, r1: aOut, color: rings.colors[0], alpha: 0.40 },
  ];

  const steps = 160;
  ctx.save();

  for (const band of ringSubBands) {
    const rInner = band.r0 * R;
    const rOuter = band.r1 * R;

    // 分两段（左/右半环）着色，使行星背阳侧投下柔和行星本影
    for (let half = 0; half < 2; half++) {
      const phiStart = half * Math.PI;
      const phiEnd = (half + 1) * Math.PI;
      const phiMid = 0.5 * (phiStart + phiEnd);
      const midEx = Math.cos(phiMid);
      const midEy = flatten * Math.sin(phiMid);
      const midWx = midEx * cosTilt + midEy * sinTilt;
      const midWy = -midEx * sinTilt + midEy * cosTilt;
      const sunDot = midWx * sunDirX + midWy * sunDirY;
      // 背阳侧且位于行星本体遮挡锥附近时压暗光环亮度
      const shadowFactor = sunDot < -0.55 ? 0.35 : 1.0;

      ctx.fillStyle = hexToRgba(band.color, band.alpha * shadowFactor);
      ctx.beginPath();
      for (let i = 0; i <= steps / 2; i++) {
        const phi = phiStart + ((phiEnd - phiStart) * i) / (steps / 2);
        const ex = rOuter * Math.cos(phi);
        const ey = rOuter * flatten * Math.sin(phi);
        const wx = ex * cosTilt + ey * sinTilt;
        const wy = -ex * sinTilt + ey * cosTilt;
        const sx = wx - originX;
        const sy = -(wy - originY);
        if (i === 0) ctx.moveTo(sx, sy);
        else ctx.lineTo(sx, sy);
      }
      for (let i = steps / 2; i >= 0; i--) {
        const phi = phiStart + ((phiEnd - phiStart) * i) / (steps / 2);
        const ex = rInner * Math.cos(phi);
        const ey = rInner * flatten * Math.sin(phi);
        const wx = ex * cosTilt + ey * sinTilt;
        const wy = -ex * sinTilt + ey * cosTilt;
        const sx = wx - originX;
        const sy = -(wy - originY);
        ctx.lineTo(sx, sy);
      }
      ctx.closePath();
      ctx.fill();
    }
  }

  ctx.restore();
}

/** 轨道远观星球圆盘（转换至屏幕像素级局部矩阵彻底避免超小 pxPerMeter 下 Skia stroke 奇异矩阵下溢！） */
function renderOrbitalPlanetDisc(
  ctx: CanvasRenderingContext2D,
  opts: {
    body: CelestialBody;
    api: TerrainQueryApi;
    cx: number;
    cy: number;
    pxPerMeter: number;
    sunDirX: number;
    sunDirY: number;
    timeSec: number;
  },
): void {
  const { body, api, cx, cy, pxPerMeter, sunDirX, sunDirY, timeSec } = opts;
  const R = body.radiusM * pxPerMeter;
  const sunAngle = Math.atan2(-sunDirY, sunDirX); // 屏幕空间太阳方向

  ctx.save();
  ctx.translate(cx, cy);
  ctx.scale(1 / pxPerMeter, 1 / pxPerMeter);

  // 1. 土星/天王星环的后半圈（在星球背面）
  if (body.rings) {
    drawPlanetaryRingsHalf(ctx, 0, 0, R, body.rings, true);
  }

  // 2. 恒星日冕或行星大气边缘辉光（04 文档 5.5 节）
  if (body.kind === 'star') {
    const coronaG = ctx.createRadialGradient(0, 0, R * 0.95, 0, 0, R * 2.4);
    coronaG.addColorStop(0, 'rgba(255, 224, 140, 0.65)');
    coronaG.addColorStop(0.35, 'rgba(255, 154, 60, 0.22)');
    coronaG.addColorStop(1, 'rgba(255, 120, 30, 0)');
    ctx.fillStyle = coronaG;
    ctx.beginPath();
    ctx.arc(0, 0, R * 2.4, 0, TWO_PI);
    ctx.fill();
  } else if (body.atmosphere) {
    const atmoR = R + body.atmosphere.heightM * pxPerMeter * 1.25;
    const glowCol = body.atmosphere.limbGlowColor || body.themeColor;
    const ag = ctx.createRadialGradient(0, 0, R * 0.98, 0, 0, Math.max(R * 1.03, atmoR));
    ag.addColorStop(0, hexToRgba(glowCol, 0.58));
    ag.addColorStop(0.55, hexToRgba(glowCol, 0.22));
    ag.addColorStop(1, hexToRgba(glowCol, 0));
    ctx.fillStyle = ag;
    ctx.beginPath();
    ctx.arc(0, 0, Math.max(R * 1.03, atmoR), 0, TWO_PI);
    ctx.fill();
  }

  // 3. 构建真实 360° 地形边缘轮廓（从轨道上可清晰看见珠峰、奥林帕斯山、赤道脊鼓起）
  const rimSteps = 360;
  ctx.beginPath();
  for (let i = 0; i <= rimSteps; i++) {
    const th = (i / rimSteps) * TWO_PI;
    let elev = body.kind === 'gasGiant' || body.kind === 'star' ? 0 : api.sampleElevationM(body, th);
    if (body.seaLevelM !== null) elev = Math.max(body.seaLevelM, elev);
    const rr = R + elev * pxPerMeter;
    const px = rr * Math.cos(th);
    const py = -rr * Math.sin(th);
    if (i === 0) ctx.moveTo(px, py);
    else ctx.lineTo(px, py);
  }
  ctx.closePath();

  if (body.kind === 'star') {
    const sg = ctx.createRadialGradient(0, 0, R * 0.1, 0, 0, R);
    sg.addColorStop(0, '#FFFDF2');
    sg.addColorStop(0.65, '#FFE08A');
    sg.addColorStop(1, '#FF9A3C');
    ctx.fillStyle = sg;
    ctx.fill();
    ctx.restore();
    return;
  }

  ctx.fillStyle = body.seaLevelM !== null && body.id === 'earth' ? '#1F63A6' : body.themeColor;
  ctx.fill();

  // 4. 裁剪在圆盘轮廓内绘制 08 文档第 7 节规定的各天体标志性圆盘视觉特征
  ctx.save();
  ctx.clip();

  if (body.id === 'earth') {
    for (const b of body.biomes) {
      if (b.category === 'ocean') continue;
      const a0 = -b.endDeg * DEG_TO_RAD;
      const a1 = -b.startDeg * DEG_TO_RAD;
      ctx.fillStyle = b.surfacePalette.base;
      ctx.beginPath();
      ctx.moveTo(0, 0);
      ctx.arc(0, 0, R * 1.03, a0, a1);
      ctx.closePath();
      ctx.fill();
    }
    ctx.fillStyle = '#1B5A99';
    ctx.beginPath();
    ctx.arc(-R * 0.15, R * 0.05, R * 0.52, 0, TWO_PI);
    ctx.fill();
    ctx.fillStyle = '#3E7A3A';
    ctx.beginPath();
    ctx.ellipse(R * 0.2, -R * 0.12, R * 0.34, R * 0.24, 0.4, 0, TWO_PI);
    ctx.fill();
    ctx.fillStyle = '#D9B26F';
    ctx.beginPath();
    ctx.ellipse(R * 0.15, -R * 0.28, R * 0.28, R * 0.1, 0.1, 0, TWO_PI);
    ctx.fill();
    ctx.fillStyle = '#EEF5FA';
    ctx.beginPath();
    ctx.ellipse(0, -R * 0.92, R * 0.48, R * 0.16, 0, 0, TWO_PI);
    ctx.ellipse(0, R * 0.92, R * 0.52, R * 0.18, 0, 0, TWO_PI);
    ctx.fill();
    ctx.fillStyle = 'rgba(255, 255, 255, 0.42)';
    const cloudShift = (timeSec * 0.004) % 1;
    for (let c = -1; c <= 2; c++) {
      ctx.beginPath();
      ctx.ellipse((c * 0.55 + cloudShift * 0.5 - 0.3) * R, -R * 0.35, R * 0.32, R * 0.07, -0.15, 0, TWO_PI);
      ctx.ellipse((c * 0.6 - cloudShift * 0.4) * R, R * 0.26, R * 0.38, R * 0.08, 0.12, 0, TWO_PI);
      ctx.fill();
    }
  } else if (body.id === 'jupiter' || body.id === 'saturn') {
    const bands =
      body.id === 'jupiter'
        ? ['#D9B894', '#C48A5C', '#F2E6D3', '#B87852', '#E3C9A6', '#9C6B4A', '#D9B894']
        : ['#E8D7A6', '#D2B57F', '#EFE2BA', '#C8A96E', '#E3CF97'];
    const bh = (2 * R) / bands.length;
    bands.forEach((col, idx) => {
      ctx.fillStyle = col;
      ctx.fillRect(-R, -R + idx * bh, R * 2, bh + R * 0.01);
    });
    if (body.id === 'jupiter') {
      ctx.fillStyle = '#C1553B';
      ctx.beginPath();
      ctx.ellipse(-R * 0.24, R * 0.28, R * 0.18, R * 0.11, 0.08, 0, TWO_PI);
      ctx.fill();
    }
  } else if (body.id === 'neptune') {
    // 08 文档第 7 节：海王星深蓝 + 白色卷云和一个暗斑
    ctx.fillStyle = '#1B2E78';
    ctx.beginPath();
    ctx.ellipse(-R * 0.22, R * 0.18, R * 0.18, R * 0.1, 0.05, 0, TWO_PI);
    ctx.fill();
    ctx.fillStyle = 'rgba(240, 248, 255, 0.72)';
    ctx.beginPath();
    ctx.ellipse(-R * 0.18, R * 0.08, R * 0.22, R * 0.025, 0.06, 0, TWO_PI);
    ctx.ellipse(R * 0.25, -R * 0.32, R * 0.3, R * 0.025, -0.04, 0, TWO_PI);
    ctx.fill();
  } else if (body.id === 'mars') {
    ctx.fillStyle = '#7E3A22';
    ctx.beginPath();
    ctx.ellipse(R * 0.18, R * 0.08, R * 0.35, R * 0.2, -0.2, 0, TWO_PI);
    ctx.fill();
    ctx.strokeStyle = '#4A2112';
    ctx.lineWidth = R * 0.035;
    ctx.beginPath();
    ctx.moveTo(-R * 0.45, R * 0.05);
    ctx.quadraticCurveTo(-R * 0.1, R * 0.12, R * 0.25, R * 0.04);
    ctx.stroke();
    ctx.fillStyle = '#F2EEE8';
    ctx.beginPath();
    ctx.ellipse(0, -R * 0.94, R * 0.36, R * 0.11, 0, 0, TWO_PI);
    ctx.ellipse(0, R * 0.95, R * 0.32, R * 0.1, 0, 0, TWO_PI);
    ctx.fill();
  } else if (body.id === 'moon') {
    ctx.fillStyle = '#5E5D5C';
    for (const [ox, oy, rr] of [[-0.25, -0.18, 0.28], [0.22, -0.12, 0.24], [-0.15, 0.18, 0.22], [0.1, -0.32, 0.18]]) {
      ctx.beginPath();
      ctx.arc(ox * R, oy * R, rr * R, 0, TWO_PI);
      ctx.fill();
    }
  } else if (body.id === 'pluto') {
    ctx.fillStyle = '#5A2E22';
    ctx.beginPath();
    ctx.ellipse(-R * 0.38, R * 0.18, R * 0.38, R * 0.18, 0.2, 0, TWO_PI);
    ctx.fill();
    ctx.fillStyle = '#F1E6D6';
    ctx.beginPath();
    ctx.arc(R * 0.08, R * 0.1, R * 0.18, 0, TWO_PI);
    ctx.arc(R * 0.28, R * 0.1, R * 0.18, 0, TWO_PI);
    ctx.fill();
  } else if (body.id === 'io') {
    for (const [ox, oy, rr, col] of [
      [-0.3, -0.2, 0.16, '#D98A3A'],
      [0.25, 0.15, 0.2, '#B8432F'],
      [0.05, -0.35, 0.1, '#2A1F1A'],
    ]) {
      ctx.fillStyle = col as string;
      ctx.beginPath();
      ctx.arc((ox as number) * R, (oy as number) * R, (rr as number) * R, 0, TWO_PI);
      ctx.fill();
    }
  } else if (body.id === 'europa') {
    ctx.strokeStyle = 'rgba(160, 100, 63, 0.55)';
    ctx.lineWidth = R * 0.018;
    ctx.beginPath();
    ctx.moveTo(-R * 0.8, -R * 0.3);
    ctx.quadraticCurveTo(0, R * 0.2, R * 0.85, -R * 0.1);
    ctx.moveTo(-R * 0.6, R * 0.5);
    ctx.quadraticCurveTo(R * 0.1, -R * 0.2, R * 0.7, R * 0.4);
    ctx.stroke();
  } else if (body.id === 'enceladus') {
    // 08 文档第 7 节：恩克拉多斯纯白，南极有蓝色虎纹
    ctx.strokeStyle = 'rgba(95, 175, 230, 0.72)';
    ctx.lineWidth = R * 0.025;
    for (const ox of [-0.24, -0.08, 0.08, 0.24]) {
      ctx.beginPath();
      ctx.moveTo(ox * R, R * 0.62);
      ctx.lineTo((ox + 0.05) * R, R * 0.92);
      ctx.stroke();
    }
  } else if (body.id === 'ceres') {
    // 奥卡托坑纯白亮斑
    ctx.fillStyle = '#FFFFFF';
    ctx.beginPath();
    ctx.arc(R * 0.28, -R * 0.22, R * 0.055, 0, TWO_PI);
    ctx.fill();
  }

  // 5. 晨昏线暗面遮罩（太阳照射方向亮，背光夜面暗）
  const lx = Math.cos(sunAngle) * R;
  const ly = Math.sin(sunAngle) * R;
  const shadowGrad = ctx.createLinearGradient(lx, ly, -lx, -ly);
  shadowGrad.addColorStop(0.0, 'rgba(0, 0, 0, 0.0)');
  shadowGrad.addColorStop(0.46, 'rgba(5, 10, 24, 0.08)');
  shadowGrad.addColorStop(0.56, 'rgba(5, 10, 24, 0.76)');
  shadowGrad.addColorStop(1.0, 'rgba(3, 6, 16, 0.91)');
  ctx.fillStyle = shadowGrad;
  ctx.fillRect(-R * 1.2, -R * 1.2, R * 2.4, R * 2.4);

  // 6. 地球夜面城市暖黄色灯光 (#FFC66B)
  if (body.id === 'earth') {
    for (const b of body.biomes) {
      if (!b.hasCityLights) continue;
      const midRad = ((b.startDeg + b.endDeg) / 2) * DEG_TO_RAD;
      const sunDot = Math.cos(midRad) * sunDirX + Math.sin(midRad) * sunDirY;
      if (sunDot < -0.05) {
        for (let k = -2; k <= 2; k++) {
          const th = midRad + k * 0.012;
          const rr = R * (0.97 - Math.abs(k) * 0.01);
          ctx.fillStyle = 'rgba(255, 198, 107, 0.85)';
          ctx.beginPath();
          ctx.arc(rr * Math.cos(th), -rr * Math.sin(th), Math.max(1.5, R * 0.006), 0, TWO_PI);
          ctx.fill();
        }
      }
    }
  }

  ctx.restore(); // end disc clip

  // 地球极区夜面高空 90~200km 飘动绿紫极光
  if (body.id === 'earth') {
    for (const poleRad of [Math.PI / 2, (3 * Math.PI) / 2]) {
      const sunDot = Math.cos(poleRad) * sunDirX + Math.sin(poleRad) * sunDirY;
      if (sunDot < 0.15) {
        ctx.save();
        ctx.globalCompositeOperation = 'lighter';
        const rAurora = R + 130_000 * pxPerMeter;
        const ag = ctx.createRadialGradient(0, 0, R + 80_000 * pxPerMeter, 0, 0, R + 210_000 * pxPerMeter);
        ag.addColorStop(0, 'rgba(108, 255, 176, 0.35)');
        ag.addColorStop(0.6, 'rgba(196, 108, 255, 0.18)');
        ag.addColorStop(1, 'rgba(196, 108, 255, 0)');
        ctx.strokeStyle = ag;
        ctx.lineWidth = Math.max(2, 85_000 * pxPerMeter);
        const wave = Math.sin(timeSec * 0.8) * 0.04;
        ctx.beginPath();
        ctx.arc(0, 0, rAurora, -poleRad - 0.32 + wave, -poleRad + 0.32 + wave);
        ctx.stroke();
        ctx.restore();
      }
    }
  }

  // 艾奥培雷火山 300km 伞形羽流 / 恩克拉多斯南极间歇泉羽流
  if (body.id === 'io' || body.id === 'enceladus') {
    const plumeRad = body.id === 'io' ? 121 * DEG_TO_RAD : 270 * DEG_TO_RAD;
    const plumeH = (body.id === 'io' ? 120_000 : 18_000) * pxPerMeter;
    const px0 = R * Math.cos(plumeRad);
    const py0 = -R * Math.sin(plumeRad);
    const px1 = (R + plumeH) * Math.cos(plumeRad);
    const py1 = -(R + plumeH) * Math.sin(plumeRad);
    const pg = ctx.createRadialGradient(px1, py1, plumeH * 0.05, px1, py1, Math.max(2, plumeH * 0.75));
    pg.addColorStop(0, body.id === 'io' ? 'rgba(165, 215, 255, 0.42)' : 'rgba(255, 255, 255, 0.48)');
    pg.addColorStop(1, 'rgba(200, 230, 255, 0)');
    ctx.fillStyle = pg;
    ctx.beginPath();
    ctx.arc((px0 + px1) * 0.5, (py0 + py1) * 0.5, Math.max(2, plumeH * 0.75), 0, TWO_PI);
    ctx.fill();
  }

  // 7. 土星/天王星环的前半圈（盖在星球前面）
  if (body.rings) {
    drawPlanetaryRingsHalf(ctx, 0, 0, R, body.rings, false);
  }

  ctx.restore();
}

function drawPlanetaryRingsHalf(
  ctx: CanvasRenderingContext2D,
  cx: number,
  cy: number,
  R: number,
  rings: NonNullable<CelestialBody['rings']>,
  backHalf: boolean,
): void {
  const tilt = rings.tiltDeg * DEG_TO_RAD;
  const flatten = 0.28;
  ctx.save();
  ctx.translate(cx, cy);
  ctx.rotate(-tilt);
  ctx.scale(1, flatten);

  const startA = backHalf ? Math.PI : 0;
  const endA = backHalf ? TWO_PI : Math.PI;

  const bands: [number, number, string, number][] = rings.cassiniDivisionRatio
    ? [
        [rings.innerRadiusRatio, rings.cassiniDivisionRatio[0], rings.colors[1] ?? rings.colors[0], 0.72], // B 环（最亮最宽）
        [rings.cassiniDivisionRatio[1], rings.outerRadiusRatio, rings.colors[0], 0.56], // A 环（卡西尼缝外侧）
        [rings.innerRadiusRatio * 0.84, rings.innerRadiusRatio, rings.colors[2] ?? rings.colors[0], 0.28], // C 纱环
      ]
    : [[rings.innerRadiusRatio, rings.outerRadiusRatio, rings.colors[0], 0.45]];

  for (const [rIn, rOut, col, alpha] of bands) {
    const rMid = ((rIn + rOut) / 2) * R;
    const thick = Math.max(1.2, (rOut - rIn) * R);
    ctx.strokeStyle = hexToRgba(col, alpha);
    ctx.lineWidth = thick;
    ctx.beginPath();
    ctx.arc(0, 0, rMid, startA, endA);
    ctx.stroke();
  }

  ctx.restore();
}

function renderDistantMountainParallax(
  ctx: CanvasRenderingContext2D,
  opts: {
    body: CelestialBody;
    api: TerrainQueryApi;
    cx: number;
    cy: number;
    centerAngle: number;
    minAngle: number;
    maxAngle: number;
    skyColor: string;
    fade: number;
    layers: number;
  },
): void {
  const specs = [
    { skyMix: 0.75, parallax: 0.15, heightBoost: 240, phase: 0.025 },
    { skyMix: 0.55, parallax: 0.3, heightBoost: 130, phase: -0.015 },
    { skyMix: 0.3, parallax: 0.5, heightBoost: 55, phase: 0.007 },
  ].slice(3 - opts.layers);

  const biome = opts.api.sampleBiome(opts.body, opts.centerAngle);
  for (const sp of specs) {
    const col = lerpHexColor(biome.surfacePalette.shade, opts.skyColor, sp.skyMix);
    ctx.save();
    ctx.globalAlpha *= opts.fade;
    ctx.fillStyle = col;
    ctx.beginPath();
    const steps = 48;
    for (let i = 0; i <= steps; i++) {
      const th = opts.minAngle + ((opts.maxAngle - opts.minAngle) * i) / steps;
      const sampleTh = th * sp.parallax + sp.phase;
      const h =
        opts.api.sampleElevationM(opts.body, th) +
        sp.heightBoost +
        Math.abs(Math.sin(sampleTh * 1400)) * sp.heightBoost * 1.1;
      const rr = opts.body.radiusM + Math.max(opts.body.seaLevelM ?? -Infinity, h);
      const px = opts.cx + rr * Math.cos(th);
      const py = opts.cy - rr * Math.sin(th);
      if (i === 0) ctx.moveTo(px, py);
      else ctx.lineTo(px, py);
    }
    const rDeep = opts.body.radiusM - 1500;
    ctx.lineTo(opts.cx + rDeep * Math.cos(opts.maxAngle), opts.cy - rDeep * Math.sin(opts.maxAngle));
    ctx.lineTo(opts.cx + rDeep * Math.cos(opts.minAngle), opts.cy - rDeep * Math.sin(opts.minAngle));
    ctx.closePath();
    ctx.fill();
    ctx.restore();
  }
}

function renderAtmosphereClouds(
  ctx: CanvasRenderingContext2D,
  opts: {
    body: CelestialBody;
    api: TerrainQueryApi;
    cx: number;
    cy: number;
    minAngle: number;
    maxAngle: number;
    sunDirX: number;
    sunDirY: number;
    timeSec: number;
    pxPerMeter: number;
  },
): void {
  const weather = opts.body.atmosphere?.hasWeatherDustOrHaze;
  if (!weather || weather === 'plutoBlueHaze') return;

  const isVenus = weather === 'venusSulfuric';
  const isMars = weather === 'marsDust';
  const isTitan = weather === 'titanHazeRain';

  const stepRad = 0.0025;
  const drift = opts.timeSec * 0.000015;
  const startIdx = Math.floor((opts.minAngle - drift) / stepRad);
  const endIdx = Math.ceil((opts.maxAngle - drift) / stepRad);

  for (let idx = startIdx; idx <= endIdx; idx++) {
    const hSeed = Math.abs(Math.sin(idx * 12.9898 + 78.233) * 43758.5453) % 1;
    const th = idx * stepRad + drift;
    const biome = opts.api.sampleBiome(opts.body, th);
    const density = isVenus ? 0.95 : isTitan ? 0.75 : isMars ? 0.25 : (biome.cloudDensity ?? 0.45);
    if (hSeed > density) continue;

    const altCloud = isVenus
      ? 35_000 + hSeed * 15_000
      : isTitan
        ? 18_000 + hSeed * 12_000
        : isMars
          ? 6_000 + hSeed * 5_000
          : hSeed < density * 0.3
            ? 9_500
            : 1_600 + hSeed * 1_400;

    const rCloud = opts.body.radiusM + altCloud;
    const px = opts.cx + rCloud * Math.cos(th);
    const py = opts.cy - rCloud * Math.sin(th);

    const sunDot = Math.cos(th) * opts.sunDirX + Math.sin(th) * opts.sunDirY;
    let topCol = '#FFFFFF';
    let botCol = '#B9C6D8';
    if (isVenus) {
      topCol = '#E8D6A8';
      botCol = '#C2A066';
    } else if (isTitan) {
      topCol = '#D99B4E';
      botCol = '#9E6624';
    } else if (isMars) {
      topCol = '#D9A27A';
      botCol = '#A86E48';
    } else if (sunDot > -0.1 && sunDot < 0.22) {
      topCol = '#FFB27A';
      botCol = '#A65446';
    } else if (sunDot <= -0.1) {
      topCol = '#2A3854';
      botCol = '#162036';
    }

    const cw = 380 + ((idx * 97) % 420);
    const ch = altCloud > 8000 ? 45 : 140 + ((idx * 53) % 110);
    if (cw * opts.pxPerMeter < 2) continue;

    ctx.save();
    ctx.translate(px, py);
    ctx.rotate(Math.PI / 2 - th);
    ctx.globalAlpha = altCloud > 8000 ? 0.35 : isMars ? 0.28 : 0.78;

    ctx.fillStyle = botCol;
    ctx.beginPath();
    ctx.ellipse(0, 0, cw * 0.5, ch * 0.32, 0, 0, TWO_PI);
    ctx.fill();

    ctx.fillStyle = topCol;
    ctx.beginPath();
    ctx.ellipse(-cw * 0.16, -ch * 0.18, cw * 0.32, ch * 0.38, 0, 0, TWO_PI);
    ctx.ellipse(cw * 0.14, -ch * 0.14, cw * 0.28, ch * 0.32, 0, 0, TWO_PI);
    ctx.fill();
    ctx.restore();
  }
}

function renderGasGiantLimbArc(
  ctx: CanvasRenderingContext2D,
  body: CelestialBody,
  originX: number,
  originY: number,
  minAngle: number,
  maxAngle: number,
  halfSpanWorldM: number,
): void {
  const R = body.radiusM;
  const deepM = Math.max(80_000, halfSpanWorldM * 1.8);
  const steps = 80;
  ctx.save();

  const bandColors =
    body.id === 'sun'
      ? ['#FFF7DC', '#FFD97D', '#FF9A3C']
      : body.id === 'jupiter'
        ? ['#E8D2B5', '#C48A5C', '#7D4E2D']
        : body.id === 'saturn'
          ? ['#EFE2BE', '#D2B57F', '#7A653E']
          : body.id === 'uranus'
            ? ['#B5ECEE', '#85C8CC', '#36686E']
            : ['#5882F2', '#3A5FCD', '#162766'];

  const layerDepths = [0, deepM * 0.16, deepM * 0.45, deepM];
  for (let li = 0; li < 3; li++) {
    const rOuter = R - layerDepths[li];
    const rInner = R - layerDepths[li + 1];
    ctx.fillStyle = bandColors[li];
    ctx.beginPath();
    for (let i = 0; i <= steps; i++) {
      const th = minAngle + ((maxAngle - minAngle) * i) / steps;
      const sx = rOuter * Math.cos(th) - originX;
      const sy = -(rOuter * Math.sin(th) - originY);
      if (i === 0) ctx.moveTo(sx, sy);
      else ctx.lineTo(sx, sy);
    }
    for (let i = steps; i >= 0; i--) {
      const th = minAngle + ((maxAngle - minAngle) * i) / steps;
      const sx = rInner * Math.cos(th) - originX;
      const sy = -(rInner * Math.sin(th) - originY);
      ctx.lineTo(sx, sy);
    }
    ctx.closePath();
    ctx.fill();
  }

  ctx.restore();
}

// ============================================================================
// 任务 2：接通 sampleSurfacePropsInArc 并精细绘制全部 11 种 SurfacePropKind + 动态硬阴影
// ============================================================================

function renderSurfaceVegetationAndRocks(
  ctx: CanvasRenderingContext2D,
  opts: {
    body: CelestialBody;
    queryPropsInArc: (body: CelestialBody, minAngleRad: number, maxAngleRad: number) => SurfacePropInstance[];
    originX: number;
    originY: number;
    minAngle: number;
    maxAngle: number;
    sunDirX: number;
    sunDirY: number;
    pxPerMeter: number;
  },
): void {
  const props = opts.queryPropsInArc(opts.body, opts.minAngle, opts.maxAngle);
  if (props.length === 0) return;

  for (let i = 0; i < props.length; i++) {
    const prop = props[i];
    if (Math.max(prop.heightM, prop.widthM) * opts.pxPerMeter < 1.8) continue;

    const th = prop.angleRad;
    const r = opts.body.radiusM + prop.elevationM;
    const sx = r * Math.cos(th) - opts.originX;
    const sy = -(r * Math.sin(th) - opts.originY);

    // 转换到局部地面切线空间：原点为地表接触点，-Y 为天顶外法线 U，+X 为顺时针切线 T_right
    // U_world = (cos(th), sin(th)), T_right_world = (sin(th), -cos(th))
    const sunUp = opts.sunDirX * Math.cos(th) + opts.sunDirY * Math.sin(th);
    const sunRight = opts.sunDirX * Math.sin(th) - opts.sunDirY * Math.cos(th);

    ctx.save();
    ctx.translate(sx, sy);
    ctx.rotate(Math.PI / 2 - th);

    // 无大气天体表面石块/冰块：动态计算硬阴影方向与长度（太阳在地平线以下即夜面时不投射直射硬阴影）
    if (prop.castsLongShadow && sunUp > 0.01) {
      const shadowDir = sunRight >= 0 ? -1 : 1; // 背离太阳方向
      const cotElev = Math.abs(sunRight) / Math.max(0.055, sunUp);
      const shadowLen = Math.min(prop.heightM * 14.0, Math.max(prop.widthM * 0.45, prop.heightM * cotElev));
      const shadowThick = Math.max(0.18, Math.min(0.75, prop.heightM * 0.16));

      ctx.fillStyle = 'rgba(3, 5, 10, 0.88)';
      ctx.beginPath();
      ctx.moveTo(0, 0.08);
      ctx.lineTo(shadowDir * shadowLen, 0.08);
      ctx.lineTo(shadowDir * shadowLen * 0.94, -shadowThick * 0.35);
      ctx.lineTo(-shadowDir * prop.widthM * 0.25, -shadowThick);
      ctx.closePath();
      ctx.fill();
    }

    drawSurfacePropInstance(ctx, prop, sunRight, sunUp);
    ctx.restore();
  }
}

function drawSurfacePropInstance(
  ctx: CanvasRenderingContext2D,
  prop: SurfacePropInstance,
  sunRight: number,
  sunUp: number,
): void {
  const h = prop.heightM;
  const w = prop.widthM;
  // litSide = 1 表示右侧(+X)向阳，-1 表示左侧(-X)向阳
  const litSide = sunRight >= 0 ? 1 : -1;
  const isDay = sunUp > -0.05;
  const lit = isDay ? prop.litColor : lerpHexColor(prop.shadeColor, '#0D1322', 0.35);
  const shade = isDay ? prop.shadeColor : lerpHexColor(prop.shadeColor, '#080C18', 0.55);

  switch (prop.kind) {
    case 'broadleafTree': {
      // 阔叶乔木（雨林 25-40m / 温带森林 15-25m）：树干分枝 + 多团双色饱满树冠
      const trunkW = Math.max(0.35, w * 0.09);
      ctx.fillStyle = '#4A3525';
      ctx.beginPath();
      ctx.moveTo(-trunkW * 0.75, 0.1);
      ctx.lineTo(-trunkW * 0.42, -h * 0.48);
      ctx.lineTo(trunkW * 0.42, -h * 0.48);
      ctx.lineTo(trunkW * 0.75, 0.1);
      ctx.closePath();
      ctx.fill();

      // 背光侧底冠
      ctx.fillStyle = shade;
      ctx.beginPath();
      ctx.arc(-litSide * w * 0.16, -h * 0.62, w * 0.34, 0, TWO_PI);
      ctx.arc(0, -h * 0.54, w * 0.30, 0, TWO_PI);
      ctx.fill();

      // 向阳侧蓬松亮冠
      ctx.fillStyle = lit;
      ctx.beginPath();
      ctx.arc(litSide * w * 0.14, -h * 0.68, w * 0.33, 0, TWO_PI);
      ctx.arc(0, -h * 0.78, w * 0.27, 0, TWO_PI);
      ctx.fill();
      break;
    }

    case 'palmTree': {
      // 热带/海滩棕榈与椰子树 (10-26m)：微弯树干 + 垂落羽状长叶冠
      const lean = litSide * w * 0.16;
      const topX = lean;
      const topY = -h * 0.86;

      ctx.strokeStyle = '#6E533B';
      ctx.lineWidth = Math.max(0.3, h * 0.032);
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.moveTo(0, 0.1);
      ctx.quadraticCurveTo(lean * 0.35, -h * 0.45, topX, topY);
      ctx.stroke();

      // 6 片放射状弧形棕榈叶
      const fronds: [number, number, string][] = [
        [-w * 0.58, h * 0.16, litSide < 0 ? lit : shade],
        [-w * 0.48, -h * 0.08, litSide < 0 ? lit : shade],
        [-w * 0.22, -h * 0.16, lit],
        [w * 0.22, -h * 0.16, lit],
        [w * 0.48, -h * 0.08, litSide > 0 ? lit : shade],
        [w * 0.58, h * 0.16, litSide > 0 ? lit : shade],
      ];
      for (const [dx, dy, col] of fronds) {
        ctx.fillStyle = col;
        ctx.beginPath();
        ctx.moveTo(topX, topY);
        ctx.quadraticCurveTo(topX + dx * 0.55, topY + dy - h * 0.1, topX + dx, topY + dy);
        ctx.quadraticCurveTo(topX + dx * 0.48, topY + dy * 0.45, topX, topY + h * 0.02);
        ctx.closePath();
        ctx.fill();
      }
      break;
    }

    case 'acaciaTree': {
      // 非洲稀树草原平顶伞形金合欢 (8-12m)：Y 形斜展枝桠 + 双层平顶扁冠
      ctx.strokeStyle = '#59402A';
      ctx.lineWidth = Math.max(0.26, h * 0.042);
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.moveTo(0, 0.1);
      ctx.lineTo(0, -h * 0.45);
      ctx.lineTo(-w * 0.24, -h * 0.78);
      ctx.moveTo(0, -h * 0.48);
      ctx.lineTo(w * 0.26, -h * 0.8);
      ctx.stroke();

      ctx.fillStyle = shade;
      ctx.beginPath();
      ctx.ellipse(-litSide * w * 0.05, -h * 0.79, w * 0.48, h * 0.11, 0, 0, TWO_PI);
      ctx.fill();

      ctx.fillStyle = lit;
      ctx.beginPath();
      ctx.ellipse(litSide * w * 0.04, -h * 0.85, w * 0.45, h * 0.10, 0, 0, TWO_PI);
      ctx.fill();
      break;
    }

    case 'spruceTree': {
      // 针叶林尖塔形云杉 (15-30m)：短桩 + 三层左右受光对半劈分锯齿锥冠
      const trunkW = Math.max(0.28, w * 0.14);
      ctx.fillStyle = '#3B2A1E';
      ctx.fillRect(-trunkW * 0.5, -h * 0.16, trunkW, h * 0.18);

      const tiers: [number, number, number][] = [
        [-h * 0.12, -h * 0.55, w * 0.52],
        [-h * 0.38, -h * 0.80, w * 0.40],
        [-h * 0.64, -h, w * 0.28],
      ];
      const leftCol = litSide < 0 ? lit : shade;
      const rightCol = litSide > 0 ? lit : shade;

      for (const [yBot, yTop, halfW] of tiers) {
        // 左半坡
        ctx.fillStyle = leftCol;
        ctx.beginPath();
        ctx.moveTo(0, yTop);
        ctx.lineTo(-halfW, yBot);
        ctx.lineTo(0, yBot - h * 0.02);
        ctx.closePath();
        ctx.fill();
        // 右半坡
        ctx.fillStyle = rightCol;
        ctx.beginPath();
        ctx.moveTo(0, yTop);
        ctx.lineTo(halfW, yBot);
        ctx.lineTo(0, yBot - h * 0.02);
        ctx.closePath();
        ctx.fill();
      }
      break;
    }

    case 'cactus': {
      // 美洲沙漠巨人柱仙人掌 (Saguaro, 3.5-8m)：圆顶直立主柱 + 左右错落上弯双侧臂
      const stemR = Math.max(0.18, w * 0.22);
      const armR = stemR * 0.74;

      // 背光底色轮廓
      const drawSaguaroBody = (color: string, xShift: number) => {
        ctx.strokeStyle = color;
        ctx.lineCap = 'round';
        ctx.lineJoin = 'round';
        // 主干
        ctx.lineWidth = stemR * 2;
        ctx.beginPath();
        ctx.moveTo(xShift, 0);
        ctx.lineTo(xShift, -h + stemR);
        ctx.stroke();
        // 左侧臂
        ctx.lineWidth = armR * 2;
        ctx.beginPath();
        ctx.moveTo(xShift, -h * 0.46);
        ctx.lineTo(-w * 0.46 + xShift, -h * 0.46);
        ctx.lineTo(-w * 0.46 + xShift, -h * 0.74);
        // 右侧臂
        ctx.moveTo(xShift, -h * 0.58);
        ctx.lineTo(w * 0.44 + xShift, -h * 0.58);
        ctx.lineTo(w * 0.44 + xShift, -h * 0.84);
        ctx.stroke();
      };

      drawSaguaroBody(shade, 0);
      // 向阳侧棱线高光
      ctx.save();
      ctx.beginPath();
      ctx.rect(litSide > 0 ? -0.02 : -w, -h - 0.5, w + 0.02, h + 0.6);
      ctx.clip();
      drawSaguaroBody(lit, litSide * stemR * 0.18);
      ctx.restore();
      break;
    }

    case 'shrub': {
      // 荒漠/苔原/草原灌丛草簇 (0.6-2.8m)
      ctx.fillStyle = shade;
      ctx.beginPath();
      ctx.arc(-w * 0.22, -h * 0.35, h * 0.38, Math.PI, TWO_PI);
      ctx.arc(w * 0.2, -h * 0.32, h * 0.35, Math.PI, TWO_PI);
      ctx.closePath();
      ctx.fill();

      ctx.fillStyle = lit;
      ctx.beginPath();
      ctx.arc(litSide * w * 0.08, -h * 0.42, h * 0.44, Math.PI, TWO_PI);
      ctx.closePath();
      ctx.fill();
      break;
    }

    case 'pineDwarf': {
      // 张家界石柱顶 / 喀斯特峰顶苍劲迎客矮松 (5-11m)
      const reach = litSide * w * 0.38;
      ctx.strokeStyle = '#4A3526';
      ctx.lineWidth = Math.max(0.24, h * 0.048);
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.moveTo(-reach * 0.25, 0.1);
      ctx.quadraticCurveTo(-reach * 0.1, -h * 0.52, reach * 0.55, -h * 0.68);
      ctx.moveTo(0, -h * 0.45);
      ctx.lineTo(-reach * 0.45, -h * 0.78);
      ctx.stroke();

      // 云片状扁平松针团
      ctx.fillStyle = shade;
      ctx.beginPath();
      ctx.ellipse(reach * 0.55, -h * 0.68, w * 0.36, h * 0.11, 0, 0, TWO_PI);
      ctx.ellipse(-reach * 0.38, -h * 0.80, w * 0.32, h * 0.10, 0, 0, TWO_PI);
      ctx.fill();

      ctx.fillStyle = lit;
      ctx.beginPath();
      ctx.ellipse(reach * 0.58, -h * 0.73, w * 0.33, h * 0.09, 0, 0, TWO_PI);
      ctx.ellipse(-reach * 0.35, -h * 0.85, w * 0.30, h * 0.09, 0, 0, TWO_PI);
      ctx.ellipse(0, -h * 0.93, w * 0.26, h * 0.08, 0, 0, TWO_PI);
      ctx.fill();
      break;
    }

    case 'rock': {
      // 无大气天体 / 火星 / 高山多面体切面岩石 (0.5-6.5m)
      const hw = w * 0.5;
      const ridgeX = -litSide * hw * 0.12;
      // 背阳折面
      ctx.fillStyle = shade;
      ctx.beginPath();
      ctx.moveTo(-hw, 0.06);
      ctx.lineTo(-hw * 0.72, -h * 0.74);
      ctx.lineTo(ridgeX, -h);
      ctx.lineTo(hw * 0.68, -h * 0.78);
      ctx.lineTo(hw, 0.06);
      ctx.closePath();
      ctx.fill();

      // 向阳亮折面
      ctx.fillStyle = lit;
      ctx.beginPath();
      if (litSide > 0) {
        ctx.moveTo(ridgeX, -h);
        ctx.lineTo(hw * 0.68, -h * 0.78);
        ctx.lineTo(hw, 0.06);
        ctx.lineTo(ridgeX + hw * 0.15, 0.06);
      } else {
        ctx.moveTo(ridgeX, -h);
        ctx.lineTo(-hw * 0.72, -h * 0.74);
        ctx.lineTo(-hw, 0.06);
        ctx.lineTo(ridgeX - hw * 0.15, 0.06);
      }
      ctx.closePath();
      ctx.fill();
      break;
    }

    case 'volcanicBoulder': {
      // 金星 / 活火山暗黑玄武岩巨砾 (0.8-4.2m)
      const hw = w * 0.5;
      ctx.fillStyle = shade;
      ctx.beginPath();
      ctx.moveTo(-hw, 0.08);
      ctx.lineTo(-hw * 0.85, -h * 0.58);
      ctx.lineTo(-hw * 0.2, -h);
      ctx.lineTo(hw * 0.45, -h * 0.9);
      ctx.lineTo(hw, -h * 0.32);
      ctx.lineTo(hw * 0.92, 0.08);
      ctx.closePath();
      ctx.fill();

      // 向阳棱面
      ctx.fillStyle = lit;
      ctx.beginPath();
      ctx.moveTo(-hw * 0.2, -h);
      ctx.lineTo(hw * 0.45, -h * 0.9);
      ctx.lineTo(litSide > 0 ? hw : -hw * 0.85, litSide > 0 ? -h * 0.32 : -h * 0.58);
      ctx.lineTo(0, -h * 0.42);
      ctx.closePath();
      ctx.fill();
      break;
    }

    case 'iceBlock': {
      // 极地 / 冰卫星锋利几何水冰晶块 (0.5-6.5m)
      const hw = w * 0.5;
      ctx.fillStyle = shade;
      ctx.beginPath();
      ctx.moveTo(-hw, 0.06);
      ctx.lineTo(-hw * 0.62, -h * 0.86);
      ctx.lineTo(hw * 0.1, -h);
      ctx.lineTo(hw * 0.76, -h * 0.68);
      ctx.lineTo(hw, 0.06);
      ctx.closePath();
      ctx.fill();

      ctx.fillStyle = lit;
      ctx.beginPath();
      ctx.moveTo(hw * 0.1, -h);
      if (litSide > 0) {
        ctx.lineTo(hw * 0.76, -h * 0.68);
        ctx.lineTo(hw, 0.06);
        ctx.lineTo(0, 0.06);
      } else {
        ctx.lineTo(-hw * 0.62, -h * 0.86);
        ctx.lineTo(-hw, 0.06);
        ctx.lineTo(0, 0.06);
      }
      ctx.closePath();
      ctx.fill();

      // 冰晶高光棱线
      ctx.strokeStyle = 'rgba(255, 255, 255, 0.72)';
      ctx.lineWidth = Math.max(0.06, h * 0.04);
      ctx.beginPath();
      ctx.moveTo(hw * 0.1, -h);
      ctx.lineTo(0, 0);
      ctx.stroke();
      break;
    }

    case 'icePebble': {
      // 泰坦甲烷河冲刷打磨的浑圆水冰鹅卵石 (0.4-2.0m)
      ctx.fillStyle = shade;
      ctx.beginPath();
      ctx.ellipse(0, -h * 0.44, w * 0.5, h * 0.48, 0, 0, TWO_PI);
      ctx.fill();

      ctx.fillStyle = lit;
      ctx.beginPath();
      ctx.ellipse(litSide * w * 0.1, -h * 0.52, w * 0.34, h * 0.32, litSide * -0.18, 0, TWO_PI);
      ctx.fill();
      break;
    }
  }
}

// ============================================================================
// 任务 3：全部 16 种地标奇观装饰 (LandmarkDecoration) + 6 种地表隐藏彩蛋绘制
// ============================================================================

function renderLandmarksAndEasterEggsDecor(
  ctx: CanvasRenderingContext2D,
  opts: {
    body: CelestialBody;
    api: TerrainQueryApi;
    originX: number;
    originY: number;
    minAngle: number;
    maxAngle: number;
    pxPerMeter: number;
    timeSec: number;
    sunDirX: number;
    sunDirY: number;
    skyHorizonColor: string;
    launchpadLevel: 1 | 2 | 3;
    surfaceObjects: SurfaceFlagOrDeployable[];
    easterEggs: EasterEgg[];
  },
): void {
  const viewCenter = 0.5 * (opts.minAngle + opts.maxAngle);
  const viewHalfSpan = 0.5 * (opts.maxAngle - opts.minAngle);

  const placeOnSurface = (
    deg: number,
    offsetElev: number,
    drawFn: (sunUp: number, sunRight: number) => void,
    extraMarginFactor = 1.35,
  ) => {
    const th = deg * DEG_TO_RAD;
    let diff = (th - viewCenter) % TWO_PI;
    if (diff > Math.PI) diff -= TWO_PI;
    if (diff < -Math.PI) diff += TWO_PI;
    if (Math.abs(diff) > viewHalfSpan * extraMarginFactor) return;

    const elev = opts.api.sampleElevationM(opts.body, th) + offsetElev;
    const r = opts.body.radiusM + elev;
    const sx = r * Math.cos(th) - opts.originX;
    const sy = -(r * Math.sin(th) - opts.originY);

    const sunUp = opts.sunDirX * Math.cos(th) + opts.sunDirY * Math.sin(th);
    const sunRight = opts.sunDirX * Math.sin(th) - opts.sunDirY * Math.cos(th);

    ctx.save();
    ctx.translate(sx, sy);
    ctx.rotate(Math.PI / 2 - th);
    drawFn(sunUp, sunRight);
    ctx.restore();
  };

  const degAtLandmarkT = (lm: Landmark, t: number): number => {
    const span = lm.endDeg >= lm.startDeg ? lm.endDeg - lm.startDeg : 360 - lm.startDeg + lm.endDeg;
    return (lm.startDeg + span * t) % 360;
  };

  // 1. 全部 16 种 Landmark.decoration 精美矢量绘制
  for (const lm of opts.body.landmarks) {
    if (!lm.decoration) continue;
    const midDeg = degAtLandmarkT(lm, 0.5);

    switch (lm.decoration) {
      case 'spaceport': {
        // 赤道星港：发射台 (0.5°)、红白发射塔、组装大楼、白色液氧球罐、追踪站天线与沥青跑道 (04 文档第 7 节)
        placeOnSurface(0.5, 0, () => {
          // 混凝土导流槽平台
          ctx.fillStyle = '#8A8E94';
          ctx.beginPath();
          ctx.moveTo(-28, 0.2);
          ctx.lineTo(-19, -4.2);
          ctx.lineTo(19, -4.2);
          ctx.lineTo(28, 0.2);
          ctx.closePath();
          ctx.fill();
          ctx.fillStyle = '#2A2E35';
          ctx.fillRect(-8.5, -2.6, 17, 2.6);

          if (opts.launchpadLevel >= 2) {
            const towerH = opts.launchpadLevel === 3 ? 64 : 38;
            const segs = 8;
            const sh = towerH / segs;
            const tx0 = -16.5;
            const tx1 = -11.9;
            const yBase = -4.2;
            // 细线桁架塔：两根立柱 + 每节横梁 + 交叉斜撑（线宽 0.12 m，不再是整块粗框）
            ctx.strokeStyle = '#E6E9ED';
            ctx.lineWidth = 0.14;
            ctx.beginPath();
            ctx.moveTo(tx0, yBase);
            ctx.lineTo(tx0, yBase - towerH);
            ctx.moveTo(tx1, yBase);
            ctx.lineTo(tx1, yBase - towerH);
            ctx.stroke();
            ctx.lineWidth = 0.09;
            ctx.beginPath();
            for (let i = 0; i <= segs; i++) {
              const y = yBase - i * sh;
              ctx.moveTo(tx0, y);
              ctx.lineTo(tx1, y);
            }
            for (let i = 0; i < segs; i++) {
              const y0 = yBase - i * sh;
              const y1 = yBase - (i + 1) * sh;
              if (i % 2 === 0) {
                ctx.moveTo(tx0, y0);
                ctx.lineTo(tx1, y1);
              } else {
                ctx.moveTo(tx1, y0);
                ctx.lineTo(tx0, y1);
              }
            }
            ctx.stroke();
            // 通向火箭的脐带臂（两条细线）
            ctx.lineWidth = 0.1;
            ctx.beginPath();
            const armY = yBase - sh * 5;
            ctx.moveTo(tx1, armY);
            ctx.lineTo(-6.5, armY);
            ctx.moveTo(tx1, armY - 0.9);
            ctx.lineTo(-6.5, armY - 0.9);
            ctx.stroke();
            if (Math.floor(opts.timeSec * 2) % 2 === 0) {
              ctx.fillStyle = '#FF5A5F';
              ctx.beginPath();
              ctx.arc(-14.2, -4.2 - towerH - 1.1, 1.0, 0, TWO_PI);
              ctx.fill();
            }
          }

          // 右侧两座白色低温推进剂球罐与避雷细塔
          for (const tx of [42, 56]) {
            ctx.strokeStyle = '#9AA2AC';
            ctx.lineWidth = 0.6;
            ctx.beginPath();
            ctx.moveTo(tx - 3, 0);
            ctx.lineTo(tx - 2, -4);
            ctx.moveTo(tx + 3, 0);
            ctx.lineTo(tx + 2, -4);
            ctx.stroke();
            ctx.fillStyle = '#EEF2F6';
            ctx.beginPath();
            ctx.arc(tx, -7.5, 4.8, 0, TWO_PI);
            ctx.fill();
          }

          // 左侧背景组装大楼 VAB (-155m 处)
          const vabH = opts.launchpadLevel === 3 ? 95 : opts.launchpadLevel === 2 ? 58 : 28;
          ctx.fillStyle = '#CFD5DD';
          ctx.fillRect(-158, -vabH, 50, vabH);
          ctx.fillStyle = '#2A3342';
          ctx.fillRect(-141, -vabH * 0.82, 16, vabH * 0.82);
          ctx.fillStyle = '#2C5FAE';
          ctx.fillRect(-158, -vabH + 4, 50, 3.6);

          // 远处深空追踪站抛物面大天线 (+110m 处)
          ctx.strokeStyle = '#B8C0CC';
          ctx.lineWidth = 0.9;
          ctx.beginPath();
          ctx.moveTo(106, 0);
          ctx.lineTo(110, -9);
          ctx.lineTo(114, 0);
          ctx.stroke();
          ctx.strokeStyle = '#E8EDF3';
          ctx.lineWidth = 1.2;
          ctx.beginPath();
          ctx.arc(110, -14, 7.5, Math.PI * 0.15, Math.PI * 0.85);
          ctx.stroke();
        });
        break;
      }

      case 'pyramids': {
        // 吉萨三座金字塔 (139 / 136 / 65 m) + 旁侧狮身人面像剪影 (08 文档 5.11)
        placeOnSurface(midDeg, 0, (_sunUp, sunRight) => {
          const litRight = sunRight >= 0;
          const specs = [
            [-260, 230, 139],
            [20, 215, 136],
            [240, 103, 65],
          ];
          for (const [ox, bw, ph] of specs) {
            ctx.fillStyle = litRight ? '#B59B65' : '#E5CE99';
            ctx.beginPath();
            ctx.moveTo(ox - bw / 2, 0.5);
            ctx.lineTo(ox, -ph);
            ctx.lineTo(ox + bw * 0.08, 0.5);
            ctx.closePath();
            ctx.fill();
            ctx.fillStyle = litRight ? '#E5CE99' : '#B59B65';
            ctx.beginPath();
            ctx.moveTo(ox + bw * 0.08, 0.5);
            ctx.lineTo(ox, -ph);
            ctx.lineTo(ox + bw / 2, 0.5);
            ctx.closePath();
            ctx.fill();
          }
          // 狮身人面像迷你剪影 (高 20m, 长 73m)
          ctx.fillStyle = '#CDB37D';
          ctx.fillRect(325, -11, 52, 11.5);
          ctx.beginPath();
          ctx.arc(372, -16, 6.5, 0, TWO_PI);
          ctx.fill();
          ctx.fillRect(376, -6, 18, 6.5);
        });
        break;
      }

      case 'everestYellowBandAndBannerCloud': {
        // 珠峰 8848m 峰顶 (t = 0.38 -> 34.808°) 飘动的乳白旗云（黄带 #D8B863 已嵌入山体剖面与覆盖层）
        const summitDeg = degAtLandmarkT(lm, 0.38);
        placeOnSurface(summitDeg, 0, () => {
          const wave1 = Math.sin(opts.timeSec * 0.9) * 28;
          const wave2 = Math.cos(opts.timeSec * 0.65) * 42;
          const cg = ctx.createLinearGradient(0, -35, 2500, -110);
          cg.addColorStop(0, 'rgba(255, 255, 255, 0.84)');
          cg.addColorStop(0.45, 'rgba(244, 248, 253, 0.52)');
          cg.addColorStop(1, 'rgba(240, 246, 255, 0)');
          ctx.fillStyle = cg;
          ctx.beginPath();
          ctx.moveTo(10, -18);
          ctx.bezierCurveTo(650, -195 + wave1, 1550, -140 + wave2, 2550, -75 + wave1);
          ctx.bezierCurveTo(1650, 25 + wave2, 720, 45 + wave1 * 0.5, 5, 16);
          ctx.closePath();
          ctx.fill();
        }, 1.8);
        break;
      }

      case 'naturalArch': {
        // 张家界位置 t = 0.8 处 130m 天然穿山石拱 + 腰间 800m 缭绕云雾 (08 文档 5.9 节)
        const archDeg = degAtLandmarkT(lm, 0.8);
        placeOnSurface(archDeg, 0, () => {
          // 拱下云海薄雾
          const mistG = ctx.createRadialGradient(0, -45, 15, 0, -45, 260);
          mistG.addColorStop(0, 'rgba(240, 246, 252, 0.38)');
          mistG.addColorStop(1, 'rgba(240, 246, 252, 0)');
          ctx.fillStyle = mistG;
          ctx.beginPath();
          ctx.ellipse(0, -40, 260, 65, 0, 0, TWO_PI);
          ctx.fill();

          // 石拱主体与明暗岩壁厚度
          ctx.fillStyle = '#6E655A';
          ctx.beginPath();
          ctx.moveTo(-138, 4);
          ctx.lineTo(-122, -136);
          ctx.quadraticCurveTo(0, -162, 122, -136);
          ctx.lineTo(138, 4);
          ctx.lineTo(86, 4);
          ctx.quadraticCurveTo(82, -108, 0, -112);
          ctx.quadraticCurveTo(-82, -108, -86, 4);
          ctx.closePath();
          ctx.fill();

          // 石拱上缘受光亮岩与翠绿植被冠
          ctx.strokeStyle = '#9C9284';
          ctx.lineWidth = 6;
          ctx.beginPath();
          ctx.moveTo(-122, -136);
          ctx.quadraticCurveTo(0, -162, 122, -136);
          ctx.stroke();

          ctx.fillStyle = '#3F7A3B';
          for (const px of [-92, -55, -18, 22, 64, 96]) {
            ctx.beginPath();
            ctx.arc(px, -146 - Math.cos(px * 0.014) * 9, 9, Math.PI, TWO_PI);
            ctx.fill();
          }
        });
        break;
      }

      case 'waterfallRainbow': {
        // 维多利亚瀑布位置 t = 0.395 处：108m 流动水幕 + 升腾 400m 水雾 + 彩虹弧 (08 文档 5.10 节)
        const fallsDeg = degAtLandmarkT(lm, 0.395);
        placeOnSurface(fallsDeg, 0, (sunUp) => {
          // 108m 峡谷跌水幕主底色
          const waterG = ctx.createLinearGradient(0, -4, 0, 108);
          waterG.addColorStop(0, 'rgba(220, 245, 255, 0.92)');
          waterG.addColorStop(1, 'rgba(180, 228, 250, 0.72)');
          ctx.fillStyle = waterG;
          ctx.fillRect(-22, -2, 44, 110);

          // 向下流动的白色竖向水幕条纹动画
          const flowOffset = (opts.timeSec * 42) % 24;
          ctx.strokeStyle = 'rgba(255, 255, 255, 0.78)';
          ctx.lineWidth = 2.2;
          for (let sx = -18; sx <= 18; sx += 6) {
            for (let sy = -2 + ((flowOffset + Math.abs(sx) * 3) % 24); sy < 96; sy += 24) {
              ctx.beginPath();
              ctx.moveTo(sx, sy);
              ctx.lineTo(sx, Math.min(106, sy + 13));
              ctx.stroke();
            }
          }

          // 升起 400m 的翻滚水雾云团
          const mist = ctx.createRadialGradient(0, 35, 18, 0, -185, 360);
          mist.addColorStop(0, 'rgba(255, 255, 255, 0.56)');
          mist.addColorStop(0.55, 'rgba(242, 250, 255, 0.24)');
          mist.addColorStop(1, 'rgba(255, 255, 255, 0)');
          ctx.fillStyle = mist;
          ctx.beginPath();
          ctx.arc(0, -165, 360, 0, TWO_PI);
          ctx.fill();

          // 白天阳光照射水雾时浮现绚丽彩虹弧
          if (sunUp > 0.02) {
            const rainbowCols = ['#FF5A5F', '#FFB547', '#F2E14C', '#4CD884', '#3DA5FF', '#B98CFF'];
            rainbowCols.forEach((rc, idx) => {
              ctx.strokeStyle = hexToRgba(rc, 0.28);
              ctx.lineWidth = 4.5;
              ctx.beginPath();
              ctx.arc(0, 15, 165 - idx * 4.5, Math.PI * 1.08, Math.PI * 1.92);
              ctx.stroke();
            });
          }
        });
        break;
      }

      case 'observatoryDomes': {
        // 冒纳凯阿峰顶 (t = 0.52, 海拔 4207m) 白色天文台圆顶群
        const peakDeg = degAtLandmarkT(lm, 0.52);
        placeOnSurface(peakDeg, 0, () => {
          const domes: [number, number][] = [
            [-46, 10.5],
            [-14, 13.0],
            [22, 12.5],
            [54, 9.0],
          ];
          for (const [ox, rad] of domes) {
            ctx.fillStyle = '#D8E0E8';
            ctx.fillRect(ox - rad, -rad * 0.9, rad * 2, rad * 0.95);
            ctx.fillStyle = '#F5F8FC';
            ctx.beginPath();
            ctx.arc(ox, -rad * 0.9, rad, Math.PI, TWO_PI);
            ctx.fill();
            // 望远镜观测天窗暗缝
            ctx.strokeStyle = '#3A4659';
            ctx.lineWidth = Math.max(1.2, rad * 0.16);
            ctx.beginPath();
            ctx.arc(ox, -rad * 0.9, rad * 0.96, Math.PI * 1.32, Math.PI * 1.62);
            ctx.stroke();
          }
        });
        break;
      }

      case 'lavaGlow': {
        // 火山口炽热橙红熔岩辉光与热气微光（金星玛阿特山 t=0.50、夏威夷基拉韦厄 t=0.45、艾奥洛基熔岩湖 t=0.31 & 0.69）
        const ventsT =
          lm.id === 'lm_io_loki_patera'
            ? [0.31, 0.69]
            : lm.id === 'lm_earth_kilauea'
              ? [0.45]
              : [0.5];
        const glowRadius = lm.id === 'lm_io_loki_patera' ? 950 : lm.id === 'lm_venus_maat_mons' ? 680 : 320;

        for (const vt of ventsT) {
          placeOnSurface(degAtLandmarkT(lm, vt), 0, () => {
            const pulse = 0.86 + 0.14 * Math.sin(opts.timeSec * 2.6 + vt * 10);
            ctx.save();
            ctx.globalCompositeOperation = 'lighter';

            // 破火山口上方弥漫的炽热橙红热辐射辉光罩
            const rg = ctx.createRadialGradient(0, -12, glowRadius * 0.06, 0, -glowRadius * 0.28, glowRadius);
            rg.addColorStop(0, `rgba(255, 210, 95, ${0.72 * pulse})`);
            rg.addColorStop(0.28, `rgba(255, 90, 31, ${0.52 * pulse})`);
            rg.addColorStop(0.65, `rgba(195, 38, 12, ${0.22 * pulse})`);
            rg.addColorStop(1, 'rgba(140, 20, 5, 0)');
            ctx.fillStyle = rg;
            ctx.beginPath();
            ctx.arc(0, -glowRadius * 0.2, glowRadius, 0, TWO_PI);
            ctx.fill();

            // 火山口底部沸腾熔岩池亮带与金黄裂隙
            const poolW = glowRadius * 0.52;
            ctx.fillStyle = '#FF5A1F';
            ctx.beginPath();
            ctx.ellipse(0, 0, poolW, Math.max(4, poolW * 0.045), 0, 0, TWO_PI);
            ctx.fill();

            ctx.strokeStyle = '#FFE48F';
            ctx.lineWidth = Math.max(1.2 / opts.pxPerMeter, poolW * 0.02);
            ctx.beginPath();
            ctx.moveTo(-poolW * 0.72, 0);
            ctx.lineTo(-poolW * 0.25, -2.5);
            ctx.lineTo(poolW * 0.18, 1.2);
            ctx.lineTo(poolW * 0.68, -1.5);
            ctx.stroke();

            // 袅袅上升的炽热火星与热浪微光团
            for (let k = 0; k < 6; k++) {
              const rise = ((opts.timeSec * 0.32 + k * 0.17) % 1);
              const px = Math.sin(k * 2.4 + opts.timeSec * 1.3) * poolW * 0.45;
              const py = -rise * glowRadius * 0.62;
              const alpha = (1 - rise) * 0.65;
              ctx.fillStyle = `rgba(255, 168, 76, ${alpha})`;
              ctx.beginPath();
              ctx.arc(px, py, Math.max(1.4 / opts.pxPerMeter, glowRadius * 0.016 * (1 - rise * 0.5)), 0, TWO_PI);
              ctx.fill();
            }

            ctx.restore();
          }, 1.5);
        }
        break;
      }

      case 'mirrorReflection': {
        // 乌尤尼盐沼 (3656m) 与泰坦克拉肯海/蓬加海/丽姬亚海 (0m) “天空之镜”半透明天空倒影高光带
        const arc = intersectDegIntervalWithViewArc(lm.startDeg, lm.endDeg, opts.minAngle, opts.maxAngle);
        if (!arc) break;
        const [a0, a1] = arc;
        const isTitan = opts.body.id === 'titan';
        const mirrorElev = isTitan ? (opts.body.seaLevelM ?? 0) : 3656 * opts.body.heightScaleK;
        const rSurf = opts.body.radiusM + mirrorElev;
        const bandDepthM = Math.max(6 / opts.pxPerMeter, isTitan ? 24 : 16);
        const segs = 36;

        ctx.save();
        ctx.beginPath();
        for (let s = 0; s <= segs; s++) {
          const th = a0 + ((a1 - a0) * s) / segs;
          const x = (rSurf + 0.6) * Math.cos(th) - opts.originX;
          const y = -((rSurf + 0.6) * Math.sin(th) - opts.originY);
          if (s === 0) ctx.moveTo(x, y);
          else ctx.lineTo(x, y);
        }
        for (let s = segs; s >= 0; s--) {
          const th = a0 + ((a1 - a0) * s) / segs;
          const x = (rSurf - bandDepthM) * Math.cos(th) - opts.originX;
          const y = -((rSurf - bandDepthM) * Math.sin(th) - opts.originY);
          ctx.lineTo(x, y);
        }
        ctx.closePath();

        const midTh = 0.5 * (a0 + a1);
        const gx0 = rSurf * Math.cos(midTh) - opts.originX;
        const gy0 = -(rSurf * Math.sin(midTh) - opts.originY);
        const gx1 = (rSurf - bandDepthM) * Math.cos(midTh) - opts.originX;
        const gy1 = -((rSurf - bandDepthM) * Math.sin(midTh) - opts.originY);
        const mg = ctx.createLinearGradient(gx0, gy0, gx1, gy1);
        if (isTitan) {
          mg.addColorStop(0, 'rgba(245, 190, 105, 0.55)');
          mg.addColorStop(0.45, hexToRgba(opts.skyHorizonColor || '#C98A3A', 0.28));
          mg.addColorStop(1, 'rgba(30, 22, 14, 0)');
        } else {
          mg.addColorStop(0, 'rgba(255, 255, 255, 0.82)');
          mg.addColorStop(0.4, hexToRgba(opts.skyHorizonColor || '#9AD8FF', 0.48));
          mg.addColorStop(1, 'rgba(220, 240, 255, 0)');
        }
        ctx.fillStyle = mg;
        ctx.fill();

        // 镜面极亮水平丝光反射线
        ctx.strokeStyle = isTitan ? 'rgba(255, 218, 148, 0.72)' : 'rgba(255, 255, 255, 0.9)';
        ctx.lineWidth = 1.6 / opts.pxPerMeter;
        ctx.beginPath();
        for (let s = 0; s <= segs; s++) {
          const th = a0 + ((a1 - a0) * s) / segs;
          const x = (rSurf + 0.5) * Math.cos(th) - opts.originX;
          const y = -((rSurf + 0.5) * Math.sin(th) - opts.originY);
          if (s === 0) ctx.moveTo(x, y);
          else ctx.lineTo(x, y);
        }
        ctx.stroke();
        ctx.restore();
        break;
      }

      case 'sulfurVolcanoPlume': {
        // 木卫一艾奥高耸的半透明蓝黄伞形二氧化硫火山喷流 (培雷火山 121° / 普罗米修斯火山 202°)
        const plumeH = lm.id === 'lm_io_pele' ? 14_500 : 8_500;
        const umbrellaW = plumeH * 1.15;
        placeOnSurface(midDeg, 0, () => {
          ctx.save();
          ctx.globalCompositeOperation = 'lighter';

          // 底部喷口金黄硫磺热光核
          const coreG = ctx.createRadialGradient(0, -40, 10, 0, -plumeH * 0.12, plumeH * 0.22);
          coreG.addColorStop(0, 'rgba(255, 236, 130, 0.75)');
          coreG.addColorStop(0.5, 'rgba(232, 185, 72, 0.32)');
          coreG.addColorStop(1, 'rgba(140, 195, 255, 0)');
          ctx.fillStyle = coreG;
          ctx.beginPath();
          ctx.ellipse(0, -plumeH * 0.1, plumeH * 0.12, plumeH * 0.22, 0, 0, TWO_PI);
          ctx.fill();

          // 中央直冲太空的电离二氧化硫蓝白主喷柱
          const colG = ctx.createLinearGradient(0, 0, 0, -plumeH);
          colG.addColorStop(0, 'rgba(255, 232, 135, 0.58)');
          colG.addColorStop(0.28, 'rgba(150, 210, 255, 0.46)');
          colG.addColorStop(0.85, 'rgba(120, 188, 255, 0.34)');
          colG.addColorStop(1, 'rgba(120, 188, 255, 0.05)');
          ctx.fillStyle = colG;
          ctx.beginPath();
          ctx.moveTo(-plumeH * 0.025, 0);
          ctx.quadraticCurveTo(-plumeH * 0.045, -plumeH * 0.55, -umbrellaW * 0.22, -plumeH * 0.92);
          ctx.quadraticCurveTo(0, -plumeH * 1.05, umbrellaW * 0.22, -plumeH * 0.92);
          ctx.quadraticCurveTo(plumeH * 0.045, -plumeH * 0.55, plumeH * 0.025, 0);
          ctx.closePath();
          ctx.fill();

          // 顶部向两侧沿弹道抛物线散落回地面的宏伟伞形冠盖 (Umbrella Canopy)
          const umbG = ctx.createRadialGradient(0, -plumeH * 0.85, plumeH * 0.08, 0, -plumeH * 0.52, umbrellaW);
          umbG.addColorStop(0, 'rgba(170, 222, 255, 0.44)');
          umbG.addColorStop(0.55, 'rgba(130, 192, 255, 0.22)');
          umbG.addColorStop(0.85, 'rgba(232, 211, 106, 0.10)');
          umbG.addColorStop(1, 'rgba(232, 211, 106, 0)');
          ctx.fillStyle = umbG;
          ctx.beginPath();
          ctx.moveTo(0, -plumeH * 0.78);
          ctx.bezierCurveTo(-umbrellaW * 0.45, -plumeH * 0.96, -umbrellaW * 0.92, -plumeH * 0.55, -umbrellaW, -plumeH * 0.05);
          ctx.quadraticCurveTo(-umbrellaW * 0.58, -plumeH * 0.62, -plumeH * 0.06, -plumeH * 0.72);
          ctx.lineTo(plumeH * 0.06, -plumeH * 0.72);
          ctx.quadraticCurveTo(umbrellaW * 0.58, -plumeH * 0.62, umbrellaW, -plumeH * 0.05);
          ctx.bezierCurveTo(umbrellaW * 0.92, -plumeH * 0.55, umbrellaW * 0.45, -plumeH * 0.96, 0, -plumeH * 0.78);
          ctx.closePath();
          ctx.fill();

          // 沿抛物线飘落的动态硫霜微粒流
          for (let p = 0; p < 12; p++) {
            const side = p % 2 === 0 ? 1 : -1;
            const u = ((opts.timeSec * 0.14 + p * 0.083) % 1);
            const px = side * u * umbrellaW * 0.92;
            const py = -plumeH * (0.94 - 0.82 * u * u);
            ctx.fillStyle = `rgba(195, 232, 255, ${(1 - u) * 0.45})`;
            ctx.beginPath();
            ctx.arc(px, py, Math.max(2 / opts.pxPerMeter, plumeH * 0.012), 0, TWO_PI);
            ctx.fill();
          }

          ctx.restore();
        }, 2.2);
        break;
      }

      case 'geyserPlume': {
        // 土卫二南极纯白水冰间歇泉羽流 / 海卫一黑色氮气折弯羽流 (04 文档 6.2 节)
        if (opts.body.id === 'triton') {
          // 海卫一特里同：冲上 8km 高空后在高空风切变层直角/弧形折弯顺风平流的暗黑碳尘氮气间歇泉
          for (const [vt, scaleH] of [
            [0.28, 5200],
            [0.52, 6800],
            [0.74, 4600],
          ] as [number, number][]) {
            placeOnSurface(degAtLandmarkT(lm, vt), 0, () => {
              const driftW = scaleH * 1.45;
              const sway = Math.sin(opts.timeSec * 0.7 + vt * 8) * 120;
              const dg = ctx.createLinearGradient(0, 0, driftW, -scaleH);
              dg.addColorStop(0, 'rgba(32, 24, 28, 0.72)');
              dg.addColorStop(0.35, 'rgba(46, 36, 42, 0.50)');
              dg.addColorStop(1, 'rgba(58, 46, 52, 0)');

              ctx.fillStyle = dg;
              ctx.beginPath();
              ctx.moveTo(-22, 0);
              // 垂直窄柱直冲风切变高度
              ctx.lineTo(-48, -scaleH * 0.88);
              // 突然向右折弯顺风水平拖曳数公里
              ctx.quadraticCurveTo(scaleH * 0.12, -scaleH * 1.04, driftW, -scaleH * 0.92 + sway);
              ctx.lineTo(driftW, -scaleH * 0.72 + sway);
              ctx.quadraticCurveTo(scaleH * 0.16, -scaleH * 0.82, 42, -scaleH * 0.74);
              ctx.lineTo(22, 0);
              ctx.closePath();
              ctx.fill();
            }, 2.0);
          }
        } else {
          // 土卫二恩克拉多斯：南极四条幽蓝虎纹裂谷 (t = 0.20, 0.38, 0.58, 0.78) 喷涌纯白微蓝水冰晶粒间歇泉
          for (const [vt, jetH] of [
            [0.20, 2600],
            [0.38, 3400],
            [0.58, 3800],
            [0.78, 2800],
          ] as [number, number][]) {
            placeOnSurface(degAtLandmarkT(lm, vt), 0, () => {
              ctx.save();
              ctx.globalCompositeOperation = 'lighter';
              const jg = ctx.createLinearGradient(0, 0, 0, -jetH);
              jg.addColorStop(0, 'rgba(235, 248, 255, 0.78)');
              jg.addColorStop(0.4, 'rgba(215, 240, 255, 0.42)');
              jg.addColorStop(1, 'rgba(195, 232, 255, 0)');

              const fanW = jetH * 0.22;
              ctx.fillStyle = jg;
              ctx.beginPath();
              ctx.moveTo(-14, 0);
              ctx.quadraticCurveTo(-fanW * 0.35, -jetH * 0.5, -fanW, -jetH);
              ctx.lineTo(fanW, -jetH);
              ctx.quadraticCurveTo(fanW * 0.35, -jetH * 0.5, 14, 0);
              ctx.closePath();
              ctx.fill();

              // 裂谷口冰蓝微光与上升冰晶闪烁点
              for (let k = 0; k < 5; k++) {
                const u = ((opts.timeSec * 0.28 + k * 0.2 + vt) % 1);
                const px = (k - 2) * fanW * 0.22 * u;
                const py = -u * jetH * 0.9;
                ctx.fillStyle = `rgba(255, 255, 255, ${(1 - u) * 0.75})`;
                ctx.beginPath();
                ctx.arc(px, py, Math.max(1.5 / opts.pxPerMeter, 8), 0, TWO_PI);
                ctx.fill();
              }
              ctx.restore();
            }, 2.0);
          }
        }
        break;
      }

      case 'brightSpot': {
        // 谷神星奥卡托坑塞雷利亚 #FFFFFF 璀璨碳酸钠盐斑 / 年轻亮斑射纹坑核心
        const spots: [number, number][] = [
          [0.5, 1.0],
          [0.44, 0.45],
          [0.57, 0.52],
        ];
        for (const [vt, scale] of spots) {
          placeOnSurface(degAtLandmarkT(lm, vt), 0, () => {
            const rGlow = (opts.body.id === 'ceres' ? 240 : 320) * scale;
            ctx.save();
            ctx.globalCompositeOperation = 'lighter';

            const bg = ctx.createRadialGradient(0, -4, rGlow * 0.05, 0, -4, rGlow);
            bg.addColorStop(0, 'rgba(255, 255, 255, 0.95)');
            bg.addColorStop(0.32, 'rgba(245, 250, 255, 0.52)');
            bg.addColorStop(1, 'rgba(220, 240, 255, 0)');
            ctx.fillStyle = bg;
            ctx.beginPath();
            ctx.ellipse(0, -2, rGlow, rGlow * 0.38, 0, 0, TWO_PI);
            ctx.fill();

            // 地表纯白 #FFFFFF 碳酸钠盐穹结晶层
            ctx.fillStyle = '#FFFFFF';
            ctx.beginPath();
            ctx.ellipse(0, 0, rGlow * 0.42, Math.max(2.5, rGlow * 0.06), 0, Math.PI, TWO_PI);
            ctx.fill();
            ctx.restore();
          });
        }
        break;
      }

      case 'polarIceCrystal': {
        // 水星普罗科菲耶夫暗坑 & 月球南极沙克尔顿暗坑底永久阴影水冰晶簇
        for (const vt of [0.38, 0.45, 0.50, 0.55, 0.62]) {
          placeOnSurface(degAtLandmarkT(lm, vt), 0, () => {
            const hBase = vt === 0.5 ? 16 : 11;
            // 冷蓝色微弱冰晶折射光晕
            const ig = ctx.createRadialGradient(0, -hBase * 0.5, 1, 0, -hBase * 0.5, hBase * 2.4);
            ig.addColorStop(0, 'rgba(180, 235, 255, 0.42)');
            ig.addColorStop(1, 'rgba(120, 200, 255, 0)');
            ctx.fillStyle = ig;
            ctx.beginPath();
            ctx.arc(0, -hBase * 0.5, hBase * 2.4, 0, TWO_PI);
            ctx.fill();

            // 三簇六棱尖锥水冰晶柱
            const prongs: [number, number, number, string][] = [
              [-hBase * 0.45, hBase * 0.72, -0.28, '#9AD8F5'],
              [hBase * 0.42, hBase * 0.78, 0.25, '#BCE8FA'],
              [0, hBase, 0, '#F0FAFF'],
            ];
            for (const [ox, ph, tilt, col] of prongs) {
              ctx.save();
              ctx.translate(ox, 0.2);
              ctx.rotate(tilt);
              ctx.fillStyle = col;
              ctx.beginPath();
              ctx.moveTo(-ph * 0.22, 0);
              ctx.lineTo(-ph * 0.14, -ph * 0.75);
              ctx.lineTo(0, -ph);
              ctx.lineTo(ph * 0.14, -ph * 0.75);
              ctx.lineTo(ph * 0.22, 0);
              ctx.closePath();
              ctx.fill();
              ctx.restore();
            }
          });
        }
        break;
      }

      case 'marsRover': {
        // 精致六轮摇臂转向架火星车剪影（好奇号/毅力号核能 MMRTG 尾舱，祝融号/机遇号太阳能蓝翼）
        const roverT = lm.id === 'lm_mars_mount_sharp' ? 0.28 : lm.id === 'lm_mars_jezero_crater' ? 0.45 : 0.5;
        const isNuclear = lm.id === 'lm_mars_mount_sharp' || lm.id === 'lm_mars_jezero_crater';
        placeOnSurface(degAtLandmarkT(lm, roverT), 0, () => {
          drawDetailedMarsRover(ctx, isNuclear);
        });
        break;
      }

      case 'change3Base': {
        // 月球雨海广寒宫：嫦娥三号金色着陆器 + 玉兔号巡视器
        placeOnSurface(midDeg, 0, () => {
          drawChangeLanderAndYutu(ctx, false);
        });
        break;
      }

      case 'change4Yutu': {
        // 月球背面冯·卡门坑天河基地：嫦娥四号（含顶部低频射电三偶极子长天线）+ 玉兔二号巡视器
        placeOnSurface(midDeg, 0, () => {
          drawChangeLanderAndYutu(ctx, true);
        });
        break;
      }

      case 'apolloLanderBase': {
        // 月球静海基地：阿波罗登月舱金色下降级着陆架 + 扶梯 + 激光反射器
        placeOnSurface(midDeg, 0, () => {
          drawApolloDescentStage(ctx, false);
        });
        break;
      }
    }
  }

  // 2. 全部 6 种地表隐藏航天彩蛋实体（与 getEasterEggPositionInBodyFrame 坐标单一真源 100% 同步）
  for (const egg of opts.easterEggs) {
    if (egg.bodyId !== opts.body.id || egg.surfaceDeg === undefined) continue;
    const pos = getEasterEggPositionInBodyFrame(egg, opts.body, opts.api.sampleElevationM, 0);
    const deg = pos.angleRad * RAD_TO_DEG;

    placeOnSurface(deg, 0, (sunUp, sunRight) => {
      switch (egg.visualKind) {
        case 'europaMonolith': {
          // 1m x 4m x 9m 纯黑无霜几何方碑 (1 : 4 : 9)
          const rg = ctx.createRadialGradient(0, -4.5, 0.5, 0, -4.5, 11);
          rg.addColorStop(0, 'rgba(130, 195, 255, 0.16)');
          rg.addColorStop(1, 'rgba(130, 195, 255, 0)');
          ctx.fillStyle = rg;
          ctx.beginPath();
          ctx.arc(0, -4.5, 11, 0, TWO_PI);
          ctx.fill();

          ctx.fillStyle = '#050608';
          ctx.fillRect(-2, -9, 4, 9.05);
          ctx.strokeStyle = 'rgba(220, 236, 255, 0.28)';
          ctx.lineWidth = Math.max(0.08, 1.0 / opts.pxPerMeter);
          ctx.strokeRect(-2, -9, 4, 9);
          break;
        }

        case 'yutuRover': {
          // 冯·卡门坑车辙尽头凝望银河的玉兔二号月球车
          drawYutuRoverUnit(ctx, 0);
          break;
        }

        case 'tranquilityPlaque': {
          // 静海基地阿波罗下降级与前起落架梯级不锈钢和平铭牌
          drawApolloDescentStage(ctx, true);
          break;
        }

        case 'southPoleStation': {
          // 南纬 90° 液压高架暖窗极地科考站 + 镜面南极仪式球与环绕彩旗
          // 液压高架支柱
          ctx.strokeStyle = '#6E7885';
          ctx.lineWidth = 0.55;
          for (const sx of [-11, -5.5, 0, 5.5, 11]) {
            ctx.beginPath();
            ctx.moveTo(sx, 0.2);
            ctx.lineTo(sx, -2.4);
            ctx.stroke();
          }
          // 流线型保温科考站主楼
          ctx.fillStyle = '#24364F';
          ctx.fillRect(-13, -7.4, 26, 5.0);
          ctx.fillStyle = '#C8372D';
          ctx.fillRect(-13.4, -7.8, 26.8, 1.1);

          // 窗户琥珀色暖光与雪地漫射暖晕
          ctx.save();
          ctx.globalCompositeOperation = 'lighter';
          const wg = ctx.createRadialGradient(0, -3.5, 1.5, 0, -2.0, 18);
          wg.addColorStop(0, 'rgba(255, 198, 105, 0.36)');
          wg.addColorStop(1, 'rgba(255, 180, 80, 0)');
          ctx.fillStyle = wg;
          ctx.beginPath();
          ctx.ellipse(0, -2.0, 18, 7, 0, 0, TWO_PI);
          ctx.fill();
          ctx.restore();

          ctx.fillStyle = '#FFD584';
          for (const wx of [-9.5, -5.7, -1.9, 1.9, 5.7, 9.5]) {
            ctx.fillRect(wx - 1.0, -5.6, 2.0, 1.5);
          }

          // 门前南极点仪式红白斜纹柱 + 顶端镜面银球 + 两侧彩旗
          ctx.strokeStyle = '#E8ECF2';
          ctx.lineWidth = 0.22;
          ctx.beginPath();
          ctx.moveTo(18, 0);
          ctx.lineTo(18, -2.2);
          ctx.stroke();
          ctx.fillStyle = '#DCE8F5';
          ctx.beginPath();
          ctx.arc(18, -2.45, 0.35, 0, TWO_PI);
          ctx.fill();
          const flagCols = ['#C8372D', '#2C6FD6', '#E5B23A', '#3BA868'];
          flagCols.forEach((fc, fi) => {
            const fx = 15.2 + fi * 1.85;
            ctx.strokeStyle = '#CFD6DF';
            ctx.lineWidth = 0.1;
            ctx.beginPath();
            ctx.moveTo(fx, 0);
            ctx.lineTo(fx, -1.5);
            ctx.stroke();
            ctx.fillStyle = fc;
            ctx.fillRect(fx, -1.5, 0.7, 0.42);
          });
          break;
        }

        case 'cydoniaFace': {
          // 火星塞东尼亚神秘风蚀层状岩丘（低斜阳光下明暗雕塑感勾勒出仰望星空的面庞轮廓）
          const litSide = sunRight >= 0 ? 1 : -1;
          const mesaW = 360;
          const mesaH = 78;
          const litRock = '#DE8D60';
          const midRock = '#AD5835';
          const deepShadow = sunUp > -0.05 ? '#3E1A0E' : '#1E0E0A';

          // 桌山外廓缓坡基座
          ctx.fillStyle = midRock;
          ctx.beginPath();
          ctx.moveTo(-mesaW * 0.5, 3);
          ctx.lineTo(-mesaW * 0.38, -mesaH * 0.72);
          ctx.quadraticCurveTo(-mesaW * 0.2, -mesaH * 0.96, 0, -mesaH);
          ctx.quadraticCurveTo(mesaW * 0.2, -mesaH * 0.96, mesaW * 0.38, -mesaH * 0.72);
          ctx.lineTo(mesaW * 0.5, 3);
          ctx.closePath();
          ctx.fill();

          // 向阳半坡风化层状亮岩面
          ctx.fillStyle = litRock;
          ctx.beginPath();
          ctx.moveTo(0, -mesaH);
          ctx.quadraticCurveTo(litSide * mesaW * 0.2, -mesaH * 0.96, litSide * mesaW * 0.38, -mesaH * 0.72);
          ctx.lineTo(litSide * mesaW * 0.5, 3);
          ctx.lineTo(litSide * mesaW * 0.04, 3);
          ctx.lineTo(0, -mesaH * 0.65);
          ctx.closePath();
          ctx.fill();

          // 背阳半坡及眼窝、鼻脊、唇沟形状的自然风蚀断层阴影（产生著名的光影空想视错觉）
          ctx.fillStyle = deepShadow;
          ctx.beginPath();
          ctx.moveTo(0, -mesaH);
          ctx.quadraticCurveTo(-litSide * mesaW * 0.2, -mesaH * 0.96, -litSide * mesaW * 0.38, -mesaH * 0.72);
          ctx.lineTo(-litSide * mesaW * 0.5, 3);
          ctx.lineTo(-litSide * mesaW * 0.08, 3);
          ctx.closePath();
          ctx.fill();

          // 桌山顶部浮雕节理洼地（双目岩凹、中央鼻梁高脊与横裂沟槽）
          ctx.fillStyle = deepShadow;
          ctx.beginPath();
          ctx.ellipse(-mesaW * 0.13, -mesaH * 0.62, mesaW * 0.055, mesaH * 0.11, -0.08, 0, TWO_PI);
          ctx.ellipse(mesaW * 0.13, -mesaH * 0.62, mesaW * 0.055, mesaH * 0.11, 0.08, 0, TWO_PI);
          ctx.ellipse(0, -mesaH * 0.26, mesaW * 0.11, mesaH * 0.065, 0, 0, TWO_PI);
          ctx.fill();

          // 中央隆起岩脊受光高光（似仰望苍穹的鼻梁与额脊）
          ctx.fillStyle = '#F0A87D';
          ctx.beginPath();
          ctx.moveTo(-mesaW * 0.025, -mesaH * 0.82);
          ctx.lineTo(litSide * mesaW * 0.038, -mesaH * 0.44);
          ctx.lineTo(0, -mesaH * 0.38);
          ctx.closePath();
          ctx.fill();

          // 水平地质风蚀岩层细条纹（抵近观察展现自然地质断层质感）
          ctx.strokeStyle = 'rgba(72, 28, 15, 0.45)';
          ctx.lineWidth = Math.max(0.8, 1.1 / opts.pxPerMeter);
          for (const hFrac of [0.22, 0.45, 0.70]) {
            const y = -mesaH * hFrac;
            const span = mesaW * (0.46 - hFrac * 0.14);
            ctx.beginPath();
            ctx.moveTo(-span, y);
            ctx.lineTo(span, y);
            ctx.stroke();
          }
          break;
        }

        case 'ancientBeacon': {
          // 大西洋中脊 -3420m 深渊质数信标：热液黑烟囱旁周期脉动 (2, 3, 5, 7, 11) 的青蓝色几何方尖碑与钛合金测绘晶球
          // 旁侧深海热液黑烟囱矿锥 (-11m 处)
          ctx.fillStyle = '#181E26';
          ctx.beginPath();
          ctx.moveTo(-14, 0.4);
          ctx.lineTo(-11.8, -8.5);
          ctx.lineTo(-9.8, -8.5);
          ctx.lineTo(-7.5, 0.4);
          ctx.closePath();
          ctx.fill();

          // 质数脉冲节拍计算：周期 14 秒内依次在 t = 1, 3(+2), 6(+3), 11(+5) 及高频子拍触发青蓝微光
          const primeBeats = [0.8, 2.0, 3.8, 6.8, 11.2];
          const cyc = opts.timeSec % 14.0;
          let pulseBoost = 0.28;
          for (const bt of primeBeats) {
            const dt = Math.abs(cyc - bt);
            if (dt < 0.55) {
              pulseBoost = Math.max(pulseBoost, 1 - dt / 0.55);
            }
          }

          // 暗钛合金几何方尖碑基座 (高 14m)
          ctx.fillStyle = '#152230';
          ctx.beginPath();
          ctx.moveTo(-3.4, 0.4);
          ctx.lineTo(-1.8, -13.2);
          ctx.lineTo(0, -15.4);
          ctx.lineTo(1.8, -13.2);
          ctx.lineTo(3.4, 0.4);
          ctx.closePath();
          ctx.fill();

          // 碑身青蓝色发光几何导光刻槽
          ctx.strokeStyle = `rgba(56, 242, 255, ${0.45 + 0.55 * pulseBoost})`;
          ctx.lineWidth = Math.max(0.22, 1.3 / opts.pxPerMeter);
          ctx.beginPath();
          ctx.moveTo(0, -1.5);
          ctx.lineTo(0, -13.6);
          ctx.moveTo(-1.8, -4.5);
          ctx.lineTo(0, -6.5);
          ctx.lineTo(1.8, -4.5);
          ctx.moveTo(-1.3, -9.2);
          ctx.lineTo(0, -11.0);
          ctx.lineTo(1.3, -9.2);
          ctx.stroke();

          // 碑顶悬浮钛合金声学测绘核心球与扩散青蓝声呐环
          ctx.save();
          ctx.globalCompositeOperation = 'lighter';
          const bg = ctx.createRadialGradient(0, -17.2, 0.6, 0, -17.2, 28 + pulseBoost * 18);
          bg.addColorStop(0, `rgba(120, 250, 255, ${0.75 * pulseBoost + 0.2})`);
          bg.addColorStop(0.35, `rgba(36, 214, 245, ${0.42 * pulseBoost + 0.1})`);
          bg.addColorStop(1, 'rgba(16, 160, 210, 0)');
          ctx.fillStyle = bg;
          ctx.beginPath();
          ctx.arc(0, -17.2, 28 + pulseBoost * 18, 0, TWO_PI);
          ctx.fill();

          // 向深海扩散的青蓝色声呐脉冲波纹圈
          const ringPhase = (opts.timeSec * 0.65) % 1;
          ctx.strokeStyle = `rgba(72, 242, 255, ${(1 - ringPhase) * 0.58})`;
          ctx.lineWidth = Math.max(0.35, 1.5 / opts.pxPerMeter);
          ctx.beginPath();
          ctx.arc(0, -17.2, 2.2 + ringPhase * 26, 0, TWO_PI);
          ctx.stroke();
          ctx.restore();

          ctx.fillStyle = '#CCF9FF';
          ctx.beginPath();
          ctx.arc(0, -17.2, 1.35, 0, TWO_PI);
          ctx.fill();
          break;
        }
      }
    }, egg.visualKind === 'cydoniaFace' ? 1.6 : 1.35);
  }

  // 3. 玩家宇航员亲手插下的旗帜与地表实验站
  for (const obj of opts.surfaceObjects) {
    if (obj.bodyId !== opts.body.id) continue;
    const deg = obj.angleRad * RAD_TO_DEG;
    placeOnSurface(deg, 0, () => {
      if (obj.kind === 'flag') {
        ctx.strokeStyle = '#E4E9EE';
        ctx.lineWidth = 0.08;
        ctx.beginPath();
        ctx.moveTo(0, 0);
        ctx.lineTo(0, -2.1);
        ctx.stroke();
        ctx.fillStyle = '#142E63';
        ctx.fillRect(0.04, -2.1, 1.25, 0.78);
        ctx.strokeStyle = '#3DA5FF';
        ctx.lineWidth = 0.07;
        ctx.beginPath();
        ctx.arc(0.66, -1.71, 0.22, 0, TWO_PI);
        ctx.stroke();
      } else {
        ctx.fillStyle = '#D3A33A';
        ctx.fillRect(-0.6, -0.55, 1.2, 0.45);
        ctx.fillStyle = '#1C3A78';
        ctx.fillRect(-1.3, -0.45, 0.65, 0.12);
        ctx.fillRect(0.65, -0.45, 0.65, 0.12);
      }
    });
  }
}

/** 精细绘制六轮摇臂转向架火星车（支持核能 MMRTG 与太阳能双翼两种构型） */
function drawDetailedMarsRover(ctx: CanvasRenderingContext2D, isNuclear: boolean): void {
  // 身后延伸的沙地车辙痕
  ctx.strokeStyle = 'rgba(65, 32, 18, 0.42)';
  ctx.lineWidth = 0.18;
  ctx.beginPath();
  ctx.moveTo(-14, 0.05);
  ctx.lineTo(-1.2, 0.05);
  ctx.stroke();

  // 六轮铝合金防滑齿轮
  const wheelXs = [-1.15, -0.05, 1.1];
  for (const wx of wheelXs) {
    ctx.fillStyle = '#2B2F36';
    ctx.beginPath();
    ctx.arc(wx, -0.26, 0.26, 0, TWO_PI);
    ctx.fill();
    ctx.strokeStyle = '#9EA6B2';
    ctx.lineWidth = 0.06;
    ctx.beginPath();
    ctx.arc(wx, -0.26, 0.13, 0, TWO_PI);
    ctx.stroke();
  }

  // Rocker-Bogie 钛合金折线摇臂悬架
  ctx.strokeStyle = '#C8CFD8';
  ctx.lineWidth = 0.11;
  ctx.beginPath();
  ctx.moveTo(-1.15, -0.26);
  ctx.lineTo(-0.58, -0.78);
  ctx.lineTo(-0.05, -0.26);
  ctx.moveTo(-0.58, -0.78);
  ctx.lineTo(0.32, -1.02);
  ctx.lineTo(1.1, -0.26);
  ctx.stroke();

  // 暖白与金箔保温车体底盘
  ctx.fillStyle = '#EAE6DF';
  ctx.fillRect(-1.05, -1.38, 2.1, 0.56);
  ctx.fillStyle = '#D4A338';
  ctx.fillRect(-0.85, -1.3, 1.1, 0.4);

  if (isNuclear) {
    // 好奇号/毅力号尾部上翘白色 MMRTG 核热电散热翅片舱
    ctx.save();
    ctx.translate(-1.05, -1.25);
    ctx.rotate(-0.42);
    ctx.fillStyle = '#F2F5F8';
    ctx.fillRect(-0.72, -0.24, 0.75, 0.48);
    ctx.strokeStyle = '#8E97A4';
    ctx.lineWidth = 0.06;
    ctx.strokeRect(-0.72, -0.24, 0.75, 0.48);
    ctx.restore();
  } else {
    // 祝融号/机遇号展翼深蓝太阳能电池板
    ctx.fillStyle = '#1B3B75';
    ctx.fillRect(-1.75, -1.46, 3.3, 0.14);
    ctx.strokeStyle = '#6FA3E8';
    ctx.lineWidth = 0.04;
    ctx.strokeRect(-1.75, -1.46, 3.3, 0.14);
  }

  // 前端遥感桅杆与 ChemCam/MastCam 双目云台
  ctx.strokeStyle = '#DCE2EA';
  ctx.lineWidth = 0.13;
  ctx.beginPath();
  ctx.moveTo(0.72, -1.38);
  ctx.lineTo(0.78, -2.18);
  ctx.stroke();

  ctx.fillStyle = '#F4F6F9';
  ctx.fillRect(0.54, -2.38, 0.52, 0.26);
  ctx.fillStyle = '#1E2430';
  ctx.beginPath();
  ctx.arc(0.72, -2.25, 0.07, 0, TWO_PI);
  ctx.arc(0.94, -2.25, 0.08, 0, TWO_PI);
  ctx.fill();
  // 激光光谱仪红点
  ctx.fillStyle = '#FF5A5F';
  ctx.beginPath();
  ctx.arc(0.94, -2.25, 0.035, 0, TWO_PI);
  ctx.fill();

  // 前端采样机械臂
  ctx.strokeStyle = '#B8C0CC';
  ctx.lineWidth = 0.09;
  ctx.beginPath();
  ctx.moveTo(1.05, -1.12);
  ctx.lineTo(1.62, -1.28);
  ctx.lineTo(1.75, -0.62);
  ctx.stroke();
}

/** 绘制玉兔号/玉兔二号巡视器单体 */
function drawYutuRoverUnit(ctx: CanvasRenderingContext2D, offsetX: number): void {
  ctx.save();
  ctx.translate(offsetX, 0);

  // 月尘平行车辙
  ctx.strokeStyle = 'rgba(40, 42, 48, 0.45)';
  ctx.lineWidth = 0.12;
  ctx.beginPath();
  ctx.moveTo(-7.5, 0.04);
  ctx.lineTo(-0.7, 0.04);
  ctx.stroke();

  // 六轮
  ctx.fillStyle = '#9EA6B2';
  for (const wx of [-0.68, 0, 0.68]) {
    ctx.beginPath();
    ctx.arc(wx, -0.2, 0.2, 0, TWO_PI);
    ctx.fill();
  }
  // 金箔车体
  ctx.fillStyle = '#D9A73A';
  ctx.fillRect(-0.78, -1.02, 1.56, 0.64);
  // 两侧展开蓝色太阳翼
  ctx.fillStyle = '#1C3A78';
  ctx.fillRect(-1.85, -0.96, 1.05, 0.14);
  ctx.fillRect(0.8, -0.96, 1.05, 0.14);
  // 全景相机桅杆与顶端双目相机
  ctx.strokeStyle = '#E6EBF2';
  ctx.lineWidth = 0.1;
  ctx.beginPath();
  ctx.moveTo(0.45, -1.02);
  ctx.lineTo(0.45, -1.62);
  ctx.stroke();
  ctx.fillStyle = '#F2F5F8';
  ctx.fillRect(0.28, -1.76, 0.36, 0.18);

  ctx.restore();
}

/** 精细绘制嫦娥三号 / 嫦娥四号着陆器 + 玉兔巡视器组合 */
function drawChangeLanderAndYutu(ctx: CanvasRenderingContext2D, isChange4: boolean): void {
  // 四腿缓冲着陆架与圆形足垫
  ctx.strokeStyle = '#C4CCD6';
  ctx.lineWidth = 0.16;
  ctx.beginPath();
  ctx.moveTo(-1.45, -0.95);
  ctx.lineTo(-2.55, 0);
  ctx.moveTo(-0.8, -0.65);
  ctx.lineTo(-2.35, 0);
  ctx.moveTo(1.45, -0.95);
  ctx.lineTo(2.55, 0);
  ctx.moveTo(0.8, -0.65);
  ctx.lineTo(2.35, 0);
  ctx.stroke();

  ctx.fillStyle = '#D9A73A';
  ctx.fillRect(-2.85, -0.14, 0.65, 0.16);
  ctx.fillRect(2.2, -0.14, 0.65, 0.16);

  // 底部发动机喷管
  ctx.fillStyle = '#4A525E';
  ctx.beginPath();
  ctx.moveTo(-0.42, -0.75);
  ctx.lineTo(-0.62, -0.22);
  ctx.lineTo(0.62, -0.22);
  ctx.lineTo(0.42, -0.75);
  ctx.closePath();
  ctx.fill();

  // 金色多层隔热组件八边形主体舱
  ctx.fillStyle = '#D9A73A';
  ctx.fillRect(-1.55, -2.25, 3.1, 1.5);
  ctx.fillStyle = '#B38322';
  ctx.fillRect(0.2, -2.25, 1.35, 1.5);

  // 两侧展开太阳翼
  ctx.fillStyle = '#1C3A78';
  ctx.fillRect(-3.45, -1.95, 1.9, 0.22);
  ctx.fillRect(1.55, -1.95, 1.9, 0.22);

  // 顶部定向天线与相机桅杆
  ctx.strokeStyle = '#E8EDF3';
  ctx.lineWidth = 0.12;
  ctx.beginPath();
  ctx.moveTo(-0.45, -2.25);
  ctx.lineTo(-0.45, -3.05);
  ctx.stroke();
  ctx.fillStyle = '#F2F6FA';
  ctx.beginPath();
  ctx.arc(-0.45, -3.15, 0.36, 0, Math.PI);
  ctx.fill();

  // 嫦娥四号专属特征：顶部三根 5 米长低频射电频谱仪偶极子细天线
  if (isChange4) {
    ctx.strokeStyle = '#DCE4EE';
    ctx.lineWidth = 0.06;
    ctx.beginPath();
    ctx.moveTo(0.2, -2.25);
    ctx.lineTo(-2.4, -5.6);
    ctx.moveTo(0.2, -2.25);
    ctx.lineTo(0.35, -6.1);
    ctx.moveTo(0.2, -2.25);
    ctx.lineTo(2.8, -5.4);
    ctx.stroke();
  }

  // 右前方 9m 处驶出的玉兔巡视器
  drawYutuRoverUnit(ctx, 9.0);
}

/** 精细绘制阿波罗登月舱金色下降级着陆架（可选突出显示前支腿不锈钢和平铭牌） */
function drawApolloDescentStage(ctx: CanvasRenderingContext2D, highlightPlaque: boolean): void {
  // 着陆支腿桁架与金色碟形足垫
  ctx.strokeStyle = '#C2C9D2';
  ctx.lineWidth = 0.16;
  ctx.beginPath();
  ctx.moveTo(-1.85, -1.75);
  ctx.lineTo(-3.25, 0);
  ctx.moveTo(-1.6, -0.82);
  ctx.lineTo(-3.05, -0.05);
  ctx.moveTo(1.85, -1.75);
  ctx.lineTo(3.25, 0);
  ctx.moveTo(1.6, -0.82);
  ctx.lineTo(3.05, -0.05);
  ctx.moveTo(0, -1.65);
  ctx.lineTo(0, 0);
  ctx.stroke();

  ctx.fillStyle = '#D9A534';
  for (const px of [-3.25, 0, 3.25]) {
    ctx.beginPath();
    ctx.ellipse(px, -0.06, 0.46, 0.12, 0, 0, TWO_PI);
    ctx.fill();
  }

  // 下降级发动机暗色裙罩
  ctx.fillStyle = '#2A2F38';
  ctx.beginPath();
  ctx.moveTo(-0.62, -0.85);
  ctx.lineTo(-0.85, -0.25);
  ctx.lineTo(0.85, -0.25);
  ctx.lineTo(0.62, -0.85);
  ctx.closePath();
  ctx.fill();

  // Kapton 聚酰亚胺金箔包裹的八边形下降级主体
  ctx.fillStyle = '#E0AE3C';
  ctx.fillRect(-1.85, -2.35, 2.1, 1.5);
  ctx.fillStyle = '#A87C1F';
  ctx.fillRect(0.25, -2.35, 1.6, 1.5);
  // 银黑色隔热拼板细节
  ctx.fillStyle = '#363C46';
  ctx.fillRect(-0.55, -2.15, 0.9, 1.1);

  // 中央前支腿 9 级登月扶梯与不锈钢和平铭牌
  ctx.strokeStyle = '#DCE2EA';
  ctx.lineWidth = 0.08;
  for (let r = 0; r < 6; r++) {
    const ry = -0.35 - r * 0.24;
    ctx.beginPath();
    ctx.moveTo(-0.22, ry);
    ctx.lineTo(0.22, ry);
    ctx.stroke();
  }

  if (highlightPlaque) {
    // 闪耀金属光泽的不锈钢铭牌（刻有东西两半球）
    ctx.fillStyle = '#F2F6FA';
    ctx.fillRect(-0.26, -1.32, 0.52, 0.34);
    ctx.strokeStyle = '#5E6B7A';
    ctx.lineWidth = 0.03;
    ctx.beginPath();
    ctx.arc(-0.1, -1.15, 0.08, 0, TWO_PI);
    ctx.arc(0.1, -1.15, 0.08, 0, TWO_PI);
    ctx.stroke();
  }

  // 右侧纪念旗与月面激光后向反射器 (LRRR)
  ctx.strokeStyle = '#E6ECF2';
  ctx.lineWidth = 0.09;
  ctx.beginPath();
  ctx.moveTo(4.6, 0);
  ctx.lineTo(4.6, -2.35);
  ctx.stroke();
  ctx.fillStyle = '#EAEFF5';
  ctx.fillRect(4.6, -2.35, 1.25, 0.74);
  ctx.fillStyle = '#2C5FAE';
  ctx.fillRect(4.6, -2.35, 0.52, 0.4);
  ctx.fillStyle = '#C8372D';
  ctx.fillRect(5.12, -2.22, 0.73, 0.14);
  ctx.fillRect(4.6, -1.82, 1.25, 0.14);

  // 激光反射器小阵列 (6.8m 处)
  ctx.fillStyle = '#CFD8E3';
  ctx.save();
  ctx.translate(6.8, -0.25);
  ctx.rotate(-0.35);
  ctx.fillRect(-0.35, -0.12, 0.7, 0.24);
  ctx.restore();
}

// ============================================================================
// 任务 3.5：导出太空公转彩蛋渲染器 renderOrbitalEasterEggs (< 5000 m 精细绘制)
// ============================================================================

/**
 * 在太阳（或对应母天体）附近距离 < 5000 m 时，精细绘制深空轨道漂浮彩蛋：
 * - `starmanRoadster`: 樱桃红 #C81D25 敞篷跑车 + 驾驶座白色宇航服假人 + 仪表盘微缩 "DON'T PANIC" 字样
 * - `voyagerGoldenRecord`: 旅行者号十边形母舱 + 3.7m 白色高增益抛物面碟形天线 + 磁力计长杆 + 舱侧闪耀的 #E8C66A 镀金铜唱片
 * 调用时 ctx 处于浮动原点米制空间（已平移到飞船屏幕中心并 scale(pxPerMeter, pxPerMeter)）。
 */
export function renderOrbitalEasterEggs(
  ctx: CanvasRenderingContext2D,
  opts: {
    body: CelestialBody;
    easterEggs: EasterEgg[];
    originX: number;
    originY: number;
    pxPerMeter: number;
    utSec: number;
    timeSec: number;
  },
): void {
  const { body, easterEggs, originX, originY, pxPerMeter, utSec, timeSec } = opts;

  for (let i = 0; i < easterEggs.length; i++) {
    const egg = easterEggs[i];
    if (egg.bodyId !== body.id) continue;

    const pos = getEasterEggPositionInBodyFrame(egg, body, sampleTerrainElevationM, utSec);
    if (!pos.isOrbital) continue;

    const dx = pos.x - originX;
    const dy = pos.y - originY;
    const distM = Math.hypot(dx, dy);
    if (distM >= 5000) continue;

    const sx = dx;
    const sy = -dy; // 屏幕 +y 向下

    ctx.save();
    ctx.translate(sx, sy);

    // 远距离 (< 5000m 但镜头未拉近时) 绘制克制优雅的星芒光学闪光点，方便玩家目视交会抵近；拉近放大后星芒自动隐去展现 1:1 精密细节
    const approxScreenPx = 5.0 * pxPerMeter;
    if (approxScreenPx < 16) {
      const fade = Math.max(0, Math.min(1, 1 - (approxScreenPx - 4) / 12));
      const glintR = (7.5 + 1.8 * Math.sin(timeSec * 3.2)) / pxPerMeter;
      const glintCol = egg.visualKind === 'starmanRoadster' ? '#FF5E66' : '#E8C66A';
      ctx.save();
      ctx.globalAlpha = fade * 0.85;
      ctx.strokeStyle = glintCol;
      ctx.lineWidth = 1.3 / pxPerMeter;
      ctx.beginPath();
      ctx.moveTo(-glintR, 0);
      ctx.lineTo(glintR, 0);
      ctx.moveTo(0, -glintR);
      ctx.lineTo(0, glintR);
      ctx.stroke();
      ctx.fillStyle = '#FFFFFF';
      ctx.beginPath();
      ctx.arc(0, 0, 2.0 / pxPerMeter, 0, TWO_PI);
      ctx.fill();
      ctx.restore();
    }

    if (egg.visualKind === 'starmanRoadster') {
      drawStarmanRoadster(ctx, timeSec, pxPerMeter);
    } else if (egg.visualKind === 'voyagerGoldenRecord') {
      // 旅行者号高增益抛物面天线精准回望太阳 (0, 0) 方向
      const toSunAngleScreen = Math.atan2(pos.y, -pos.x);
      drawVoyagerGoldenRecordProbe(ctx, toSunAngleScreen, timeSec, pxPerMeter);
    }

    ctx.restore();
  }
}

/** 樱桃红 #C81D25 深空敞篷跑车 + 白色宇航服假人 Starman + 仪表盘 "DON'T PANIC" */
function drawStarmanRoadster(
  ctx: CanvasRenderingContext2D,
  timeSec: number,
  pxPerMeter: number,
): void {
  ctx.save();
  // 在行星际深空中缓慢优雅翻滚
  ctx.rotate(timeSec * 0.14);

  // 尾部连接二级火箭上级白色载荷适配器底座
  ctx.fillStyle = '#DCE2EA';
  ctx.beginPath();
  ctx.moveTo(-2.35, -0.18);
  ctx.lineTo(-1.95, -0.32);
  ctx.lineTo(-1.95, 0.42);
  ctx.lineTo(-2.35, 0.28);
  ctx.closePath();
  ctx.fill();

  // 座舱内部靠背、方向盘与亮着 "DON'T PANIC" 的中控仪表屏
  ctx.fillStyle = '#1E222B';
  ctx.fillRect(-0.72, -0.56, 1.15, 0.45);

  // 驾驶座白色宇航服假人 (Starman)
  // 躯干与左臂搭在方向盘上
  ctx.fillStyle = '#F2F6FA';
  ctx.beginPath();
  ctx.moveTo(-0.42, -0.15);
  ctx.lineTo(-0.32, -0.76);
  ctx.lineTo(0.02, -0.74);
  ctx.lineTo(0.08, -0.15);
  ctx.closePath();
  ctx.fill();

  // 白色流线头盔与深黑反光面罩
  ctx.fillStyle = '#FFFFFF';
  ctx.beginPath();
  ctx.arc(-0.14, -0.96, 0.23, 0, TWO_PI);
  ctx.fill();
  ctx.fillStyle = '#101622';
  ctx.beginPath();
  ctx.ellipse(-0.06, -0.97, 0.14, 0.10, -0.1, 0, TWO_PI);
  ctx.fill();
  // 头盔面罩星光高光点
  ctx.fillStyle = 'rgba(255, 255, 255, 0.85)';
  ctx.beginPath();
  ctx.arc(-0.02, -1.01, 0.032, 0, TWO_PI);
  ctx.fill();

  // 搭向方向盘的手臂与黑色方向盘
  ctx.strokeStyle = '#E8EEF5';
  ctx.lineWidth = 0.11;
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.moveTo(-0.12, -0.66);
  ctx.lineTo(0.32, -0.58);
  ctx.stroke();

  ctx.strokeStyle = '#2A303B';
  ctx.lineWidth = 0.06;
  ctx.beginPath();
  ctx.moveTo(0.36, -0.72);
  ctx.lineTo(0.28, -0.44);
  ctx.stroke();

  // 中控仪表盘发光屏幕与微缩 "DON'T PANIC" 字样（外侧加一角浅蓝银河漫游毛巾）
  ctx.fillStyle = '#0A2226';
  ctx.fillRect(0.35, -0.68, 0.46, 0.24);
  ctx.strokeStyle = '#38E8B0';
  ctx.lineWidth = Math.max(0.02, 0.6 / pxPerMeter);
  ctx.strokeRect(0.35, -0.68, 0.46, 0.24);

  ctx.save();
  ctx.fillStyle = '#4CFFD2';
  ctx.font = '700 0.085px "JetBrains Mono", monospace';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText("DON'T", 0.58, -0.605);
  ctx.fillText('PANIC', 0.58, -0.51);
  ctx.restore();

  // 手套箱边搭着的一角毛巾
  ctx.fillStyle = '#5FA8E8';
  ctx.fillRect(0.16, -0.46, 0.16, 0.08);

  // 倾斜透明挡风玻璃与防滚架
  ctx.strokeStyle = 'rgba(200, 236, 255, 0.75)';
  ctx.lineWidth = 0.07;
  ctx.beginPath();
  ctx.moveTo(0.84, -0.38);
  ctx.lineTo(0.42, -0.92);
  ctx.stroke();
  ctx.strokeStyle = '#323844';
  ctx.lineWidth = 0.07;
  ctx.beginPath();
  ctx.moveTo(-0.48, -0.38);
  ctx.lineTo(-0.44, -0.78);
  ctx.stroke();

  // 樱桃红 (#C81D25) 空气动力学敞篷跑车车身主体 (长约 4.0m)
  ctx.fillStyle = '#C81D25';
  ctx.beginPath();
  ctx.moveTo(-1.98, -0.22);
  ctx.lineTo(-1.82, -0.52); // 性感上翘车尾扰流沿
  ctx.quadraticCurveTo(-1.15, -0.56, -0.52, -0.40); // 后备箱盖至敞篷座舱口
  ctx.lineTo(0.76, -0.40); // 敞篷车门低腰线
  ctx.quadraticCurveTo(1.52, -0.42, 1.98, -0.14); // 流畅下倾前引擎盖
  ctx.quadraticCurveTo(2.06, 0.08, 1.90, 0.26); // 前保险杠扰流唇
  ctx.lineTo(-1.86, 0.28);
  ctx.closePath();
  ctx.fill();

  // 车身肩线受光鲜红高光带 (#EE3E46) 与底裙碳纤维暗边
  ctx.strokeStyle = '#EE3E46';
  ctx.lineWidth = 0.07;
  ctx.beginPath();
  ctx.moveTo(-1.78, -0.46);
  ctx.quadraticCurveTo(-0.4, -0.34, 1.88, -0.14);
  ctx.stroke();

  ctx.fillStyle = '#750D12';
  ctx.fillRect(-1.75, 0.16, 3.5, 0.12);

  // 车头 LED 锐利大灯与车尾红灯
  ctx.fillStyle = '#FFF6D6';
  ctx.beginPath();
  ctx.ellipse(1.88, -0.08, 0.11, 0.045, 0.2, 0, TWO_PI);
  ctx.fill();
  ctx.fillStyle = '#FF3B3F';
  ctx.fillRect(-1.96, -0.44, 0.09, 0.12);

  // 前后运动型黑色轮胎与银色五辐轮毂
  for (const wx of [-1.22, 1.24]) {
    ctx.fillStyle = '#14171D';
    ctx.beginPath();
    ctx.arc(wx, 0.26, 0.34, 0, TWO_PI);
    ctx.fill();
    ctx.fillStyle = '#C9D1DC';
    ctx.beginPath();
    ctx.arc(wx, 0.26, 0.21, 0, TWO_PI);
    ctx.fill();
    ctx.fillStyle = '#C81D25'; // 樱桃红刹车卡钳细节
    ctx.beginPath();
    ctx.arc(wx - 0.06, 0.24, 0.06, 0, TWO_PI);
    ctx.fill();
  }

  ctx.restore();
}

/** 旅行者号深空探测器：十边形母舱 + 3.7m 白色高增益抛物面碟形天线 + 7.5m 磁力计长杆 + RTG 核电池臂 + #E8C66A 镀金铜唱片 */
function drawVoyagerGoldenRecordProbe(
  ctx: CanvasRenderingContext2D,
  toSunAngleScreen: number,
  timeSec: number,
  pxPerMeter: number,
): void {
  ctx.save();
  // 让直径 3.7m 的白色高增益碟形天线 (+X 方向) 始终回望遥远的太阳，叠加极微弱姿态微调呼吸
  ctx.rotate(toSunAngleScreen + Math.sin(timeSec * 0.25) * 0.03);

  // 1. 左侧超长三角桁架磁力计长杆 (Magnetometer Boom, 延伸 7.5m)
  ctx.strokeStyle = '#9AA4B2';
  ctx.lineWidth = Math.max(0.05, 0.8 / pxPerMeter);
  ctx.beginPath();
  ctx.moveTo(-0.85, -0.15);
  ctx.lineTo(-8.2, -2.1);
  ctx.moveTo(-0.85, 0.02);
  ctx.lineTo(-8.2, -2.1);
  ctx.stroke();
  // 桁架横撑细节与末端磁力计传感器探头
  for (let s = 1; s <= 8; s++) {
    const t = s / 9;
    const bx = -0.85 - t * 7.35;
    const byTop = -0.15 - t * 1.95;
    const byBot = 0.02 - t * 2.12;
    ctx.beginPath();
    ctx.moveTo(bx, byTop);
    ctx.lineTo(bx, byBot);
    ctx.stroke();
  }
  ctx.fillStyle = '#D9A73A';
  ctx.fillRect(-8.42, -2.24, 0.28, 0.26);

  // 2. 等离子体波与行星射电天文学两条 10m 细长十字鞭状天线
  ctx.strokeStyle = 'rgba(210, 220, 235, 0.65)';
  ctx.lineWidth = Math.max(0.03, 0.6 / pxPerMeter);
  ctx.beginPath();
  ctx.moveTo(-0.7, 0.35);
  ctx.lineTo(-5.8, 3.9);
  ctx.moveTo(-0.7, 0.25);
  ctx.lineTo(-6.2, 2.2);
  ctx.stroke();

  // 3. 下侧斜伸的三节串联放射性同位素热电机臂 (RTG Boom)
  ctx.strokeStyle = '#7E8896';
  ctx.lineWidth = 0.1;
  ctx.beginPath();
  ctx.moveTo(-0.55, 0.55);
  ctx.lineTo(-2.55, 2.85);
  ctx.stroke();
  ctx.save();
  ctx.translate(-2.55, 2.85);
  ctx.rotate(0.85);
  ctx.fillStyle = '#2B303A';
  ctx.fillRect(-0.85, -0.18, 1.5, 0.36);
  ctx.strokeStyle = '#687280';
  ctx.lineWidth = 0.05;
  ctx.strokeRect(-0.85, -0.18, 1.5, 0.36);
  ctx.restore();

  // 4. 上侧科学仪器可动扫描平台长臂（含窄角/广角 ISS 相机与紫外光谱仪）
  ctx.strokeStyle = '#AEB7C4';
  ctx.lineWidth = 0.11;
  ctx.beginPath();
  ctx.moveTo(-0.45, -0.55);
  ctx.lineTo(-1.85, -2.25);
  ctx.stroke();
  ctx.fillStyle = '#39414F';
  ctx.fillRect(-2.22, -2.56, 0.68, 0.48);
  ctx.fillStyle = '#E6ECF4';
  ctx.fillRect(-2.38, -2.44, 0.2, 0.22);

  // 5. 十边形科学电子母舱主体 (10-sided Bus, 宽约 1.78m)
  ctx.fillStyle = '#4B5360';
  ctx.beginPath();
  ctx.moveTo(-1.12, -0.68);
  ctx.lineTo(-0.15, -0.88);
  ctx.lineTo(0.18, -0.65);
  ctx.lineTo(0.18, 0.65);
  ctx.lineTo(-0.15, 0.88);
  ctx.lineTo(-1.12, 0.68);
  ctx.lineTo(-1.28, 0);
  ctx.closePath();
  ctx.fill();
  ctx.strokeStyle = '#8F99A8';
  ctx.lineWidth = 0.06;
  ctx.stroke();

  // 6. 直径 3.7 m 的标志性白色高增益抛物面碟形天线 (朝向 +X 太阳方向)
  const dishHalfR = 1.85; // 3.70 m / 2
  const dishGrad = ctx.createLinearGradient(0, -dishHalfR, 0, dishHalfR);
  dishGrad.addColorStop(0, '#FFFFFF');
  dishGrad.addColorStop(0.55, '#E9EEF5');
  dishGrad.addColorStop(1, '#BAC4D1');
  ctx.fillStyle = dishGrad;
  ctx.beginPath();
  ctx.moveTo(0.12, -dishHalfR);
  ctx.quadraticCurveTo(0.82, 0, 0.12, dishHalfR);
  ctx.quadraticCurveTo(0.52, 0, 0.12, -dishHalfR);
  ctx.closePath();
  ctx.fill();
  ctx.strokeStyle = '#D0D8E2';
  ctx.lineWidth = 0.06;
  ctx.stroke();

  // 抛物面天线中心三脚馈源支架与副反射器圆锥帽
  ctx.strokeStyle = '#CFD6E0';
  ctx.lineWidth = 0.06;
  ctx.beginPath();
  ctx.moveTo(0.24, -dishHalfR * 0.58);
  ctx.lineTo(1.18, 0);
  ctx.moveTo(0.24, dishHalfR * 0.58);
  ctx.lineTo(1.18, 0);
  ctx.moveTo(0.46, 0);
  ctx.lineTo(1.18, 0);
  ctx.stroke();
  ctx.fillStyle = '#F2F6FA';
  ctx.beginPath();
  ctx.arc(1.22, 0, 0.16, 0, TWO_PI);
  ctx.fill();

  // 7. 镶嵌在十边形母舱正侧面的 12 英寸 #E8C66A 镀金铜唱片 (Voyager Golden Record)！
  const recX = -0.62;
  const recY = 0.02;
  const recR = 0.24;

  // 金唱片柔和闪耀光晕
  const shimmer = 0.72 + 0.28 * Math.sin(timeSec * 2.4);
  ctx.save();
  ctx.globalCompositeOperation = 'lighter';
  const gg = ctx.createRadialGradient(recX, recY, recR * 0.2, recX, recY, recR * 3.4);
  gg.addColorStop(0, `rgba(255, 232, 140, ${0.55 * shimmer})`);
  gg.addColorStop(1, 'rgba(232, 198, 106, 0)');
  ctx.fillStyle = gg;
  ctx.beginPath();
  ctx.arc(recX, recY, recR * 3.4, 0, TWO_PI);
  ctx.fill();
  ctx.restore();

  // #E8C66A 镀金铜唱片圆盘与外圈金属压环
  ctx.fillStyle = '#E8C66A';
  ctx.beginPath();
  ctx.arc(recX, recY, recR, 0, TWO_PI);
  ctx.fill();
  ctx.strokeStyle = '#FFF2B2';
  ctx.lineWidth = 0.03;
  ctx.stroke();

  // 唱片护套标志性蚀刻图案：脉冲星放射定位图与氢原子超精细跃迁双圆
  ctx.strokeStyle = '#9E7B2B';
  ctx.lineWidth = 0.018;
  for (let a = 0; a < 9; a++) {
    const ang = a * 0.68 + 0.2;
    const len = recR * (0.42 + (a % 3) * 0.14);
    ctx.beginPath();
    ctx.moveTo(recX - recR * 0.06, recY + recR * 0.05);
    ctx.lineTo(recX - recR * 0.06 + Math.cos(ang) * len, recY + recR * 0.05 + Math.sin(ang) * len);
    ctx.stroke();
  }
  ctx.beginPath();
  ctx.arc(recX + recR * 0.1, recY - recR * 0.42, recR * 0.09, 0, TWO_PI);
  ctx.arc(recX + recR * 0.3, recY - recR * 0.42, recR * 0.09, 0, TWO_PI);
  ctx.stroke();

  ctx.restore();
}
