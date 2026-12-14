import {
  BiomeRegion,
  CelestialBody,
  EasterEgg,
  Landmark,
  SurfaceFlagOrDeployable,
} from '../types';
import { hexToRgba, lerpHexColor } from './shading';

export interface TerrainQueryApi {
  sampleElevationM: (body: CelestialBody, angleRad: number) => number;
  sampleBiome: (body: CelestialBody, angleRad: number) => BiomeRegion;
  sampleLandmark: (body: CelestialBody, angleRad: number) => Landmark | null;
}

/**
 * 浮动原点天体、地形、水体、大气辉光、奇观装饰与星球圆盘主渲染器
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
  }
): void {
  const { body, api, originX, originY, pxPerMeter, canvasWidthPx, canvasHeightPx } = opts;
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

  // 2. 近地 / 中高空高精度弧段地形渲染（彻底消除 637km 大坐标浮点抖动！）
  const rVessel = Math.max(1, Math.hypot(originX, originY));
  const centerAngle = Math.atan2(originY, originX);
  const halfSpanWorldM = (Math.hypot(canvasWidthPx, canvasHeightPx) / pxPerMeter) * 0.72;
  const halfAngleSpan = Math.min(Math.PI * 0.45, (halfSpanWorldM / body.radiusM) * 1.35);

  const minAngle = centerAngle - halfAngleSpan;
  const maxAngle = centerAngle + halfAngleSpan;
  const altitudeApproxM = rVessel - body.radiusM;

  // 本地向上方向（指向天顶）在屏幕空间中的旋转角，用于低空远山视差与云层
  const localUpScreenAngle = Math.atan2(-originY, originX); // 世界 (originX, originY) -> 屏幕 (originX, -originY)

  // 2.1 离地 5 km 以内绘制 2~3 层远山剪影视差（03 文档 1.5 节 & 05 文档第 9 节）
  if (altitudeApproxM < 6500 && opts.quality !== 'low' && body.kind !== 'gasGiant') {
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

  // 气态巨行星无固体地表，绘制深层渐变云海即可
  if (body.kind === 'gasGiant') {
    renderGasGiantLimbArc(ctx, body, cx, cy, minAngle, maxAngle);
    return;
  }

  // 2.3 采样视野弧段高精度地形点
  const sampleCount = opts.quality === 'high' ? 260 : opts.quality === 'medium' ? 190 : 130;
  interface SamplePt {
    theta: number;
    elev: number;
    sx: number; // 相对浮动原点米坐标 (屏幕 +x)
    sy: number; // 相对浮动原点米坐标 (屏幕 +y 向下)
    nx: number;
    ny: number;
    slopeDeg: number;
    biome: BiomeRegion;
    landmark: Landmark | null;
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
      sx,
      sy,
      nx: Math.cos(theta),
      ny: -Math.sin(theta),
      slopeDeg: 0,
      biome,
      landmark,
    });
  }

  for (let i = 0; i < pts.length; i++) {
    const prev = pts[Math.max(0, i - 1)];
    const next = pts[Math.min(pts.length - 1, i + 1)];
    const dh = next.elev - prev.elev;
    const ds = arcStepM * Math.max(1, Math.min(pts.length - 1, i + 1) - Math.max(0, i - 1));
    pts[i].slopeDeg = (Math.atan2(Math.abs(dh), ds) * 180) / Math.PI;
  }

  const deepDepthM = Math.max(4000, halfSpanWorldM * 1.8);
  const firstInnerX = (body.radiusM - deepDepthM) * Math.cos(maxAngle) - originX;
  const firstInnerY = -((body.radiusM - deepDepthM) * Math.sin(maxAngle) - originY);
  const lastInnerX = (body.radiusM - deepDepthM) * Math.cos(minAngle) - originX;
  const lastInnerY = -((body.radiusM - deepDepthM) * Math.sin(minAngle) - originY);

  // 2.4 绘制地下深部岩层与水平弯曲地层条纹（03 文档 1.2 节 & 08 文档 5.4 节大峡谷 7 层岩层）
  const centerBiome = api.sampleBiome(body, centerAngle);
  const centerLandmark = api.sampleLandmark(body, centerAngle);

  ctx.save();
  ctx.beginPath();
  pts.forEach((p, idx) => (idx === 0 ? ctx.moveTo(p.sx, p.sy) : ctx.lineTo(p.sx, p.sy)));
  ctx.lineTo(firstInnerX, firstInnerY);
  ctx.lineTo(lastInnerX, lastInnerY);
  ctx.closePath();

  const baseSubsoil = lerpHexColor(centerBiome.surfacePalette.shade, '#15181F', 0.48);
  ctx.fillStyle = baseSubsoil;
  ctx.fill();

  // 裁剪在地下剖面内画浅层风化带与弯曲地层条纹（或大峡谷 7 层彩色岩层）
  ctx.save();
  ctx.clip();

  if (centerLandmark?.customStrata && centerLandmark.customStrata.length > 0) {
    for (const band of centerLandmark.customStrata) {
      const rOuter = body.radiusM + band.maxM * body.heightScaleK;
      const rInner = body.radiusM + band.minM * body.heightScaleK;
      ctx.fillStyle = band.color;
      ctx.beginPath();
      for (let i = 0; i <= 32; i++) {
        const th = minAngle + ((maxAngle - minAngle) * i) / 32;
        const x = rOuter * Math.cos(th) - originX;
        const y = -(rOuter * Math.sin(th) - originY);
        if (i === 0) ctx.moveTo(x, y);
        else ctx.lineTo(x, y);
      }
      for (let i = 32; i >= 0; i--) {
        const th = minAngle + ((maxAngle - minAngle) * i) / 32;
        const x = rInner * Math.cos(th) - originX;
        const y = -(rInner * Math.sin(th) - originY);
        ctx.lineTo(x, y);
      }
      ctx.closePath();
      ctx.fill();
    }
  } else {
    // 通用顺应地形弯曲的地下浅层与岩层条纹
    const strataDepths = [18, 65, 160, 340, 700, 1400];
    const strataCols = centerBiome.surfacePalette.strata ?? [
      lerpHexColor(centerBiome.surfacePalette.base, '#2B2825', 0.25),
      lerpHexColor(centerBiome.surfacePalette.shade, '#3D352E', 0.35),
      lerpHexColor(centerBiome.surfacePalette.shade, '#1E2026', 0.55),
    ];
    for (let si = 0; si < strataDepths.length; si++) {
      const d0 = strataDepths[si];
      const d1 = strataDepths[si + 1] ?? deepDepthM;
      if ((d1 - d0) * pxPerMeter < 2) continue;
      ctx.fillStyle = strataCols[si % strataCols.length];
      ctx.beginPath();
      for (let i = 0; i < pts.length; i += 2) {
        const p = pts[i];
        const r0 = body.radiusM + p.elev * 0.85 - d0;
        const x = r0 * Math.cos(p.theta) - originX;
        const y = -(r0 * Math.sin(p.theta) - originY);
        if (i === 0) ctx.moveTo(x, y);
        else ctx.lineTo(x, y);
      }
      for (let i = pts.length - 1; i >= 0; i -= 2) {
        const p = pts[i];
        const r1 = body.radiusM + p.elev * 0.7 - d1;
        const x = r1 * Math.cos(p.theta) - originX;
        const y = -(r1 * Math.sin(p.theta) - originY);
        ctx.lineTo(x, y);
      }
      ctx.closePath();
      ctx.fill();
    }
  }

  // 珠穆朗玛峰 8200~8400m 北坡标志性黄色岩带 #C9B27A（08 文档 5.1 节）
  if (centerLandmark?.decoration === 'everestYellowBandAndBannerCloud') {
    const rTop = body.radiusM + 8420;
    const rBot = body.radiusM + 8180;
    ctx.fillStyle = '#C9B27A';
    ctx.beginPath();
    for (let i = 0; i <= 24; i++) {
      const th = minAngle + ((maxAngle - minAngle) * i) / 24;
      ctx.lineTo(rTop * Math.cos(th) - originX, -(rTop * Math.sin(th) - originY));
    }
    for (let i = 24; i >= 0; i--) {
      const th = minAngle + ((maxAngle - minAngle) * i) / 24;
      ctx.lineTo(rBot * Math.cos(th) - originX, -(rBot * Math.sin(th) - originY));
    }
    ctx.closePath();
    ctx.fill();
  }

  ctx.restore(); // end subsoil clip

  // 2.5 地表覆盖层带（0.5 ~ 3.5 m 厚，按坡度 <35° 地貌色、35~60° 裸岩、>60° 悬崖裂纹 + 纬度雪线 #F4F8FB 着色）
  const crustThickM = Math.max(2.2, 3.5 / Math.max(0.2, Math.min(2, pxPerMeter * 0.08)));
  for (let i = 0; i < pts.length - 1; i++) {
    const p0 = pts[i];
    const p1 = pts[i + 1];
    const deg = (((p0.theta * 180) / Math.PI) % 360 + 360) % 360;
    // 纬度：0/180 为赤道(0°)，90/270 为极地(90°)
    const latRatio = Math.abs(Math.sin(p0.theta)); // 0 赤道 -> 1 极地
    const snowLineM = (5000 * (1 - latRatio) + 0 * latRatio) * body.heightScaleK;

    let surfColor = p0.biome.surfacePalette.base;
    // 根据局部表面切线朝向太阳计算受光/背光色
    const sunDot = Math.cos(p0.theta) * opts.sunDirX + Math.sin(p0.theta) * opts.sunDirY;
    if (sunDot > 0.15) {
      surfColor = lerpHexColor(p0.biome.surfacePalette.base, p0.biome.surfacePalette.lit, Math.min(1, sunDot));
    } else if (sunDot < -0.05) {
      surfColor = lerpHexColor(p0.biome.surfacePalette.base, p0.biome.surfacePalette.shade, Math.min(1, -sunDot * 1.4));
    }

    if (p0.slopeDeg > 35) {
      surfColor = p0.biome.surfacePalette.rock ?? '#6E685F';
    } else if (
      body.id === 'earth' &&
      p0.elev >= snowLineM &&
      p0.elev > 5 &&
      p0.biome.category !== 'volcano'
    ) {
      surfColor = sunDot >= 0 ? '#F4F8FB' : '#C9D6E3';
    } else if (body.id === 'earth' && p0.elev > -4 && p0.elev < 14 && p0.biome.category === 'ocean') {
      surfColor = '#E8D7A8'; // 海岸沙滩带 (08 文档 2.2 节)
    }
    void deg;

    ctx.fillStyle = surfColor;
    ctx.beginPath();
    ctx.moveTo(p0.sx, p0.sy);
    ctx.lineTo(p1.sx, p1.sy);
    ctx.lineTo(p1.sx - p1.nx * crustThickM, p1.sy - p1.ny * crustThickM);
    ctx.lineTo(p0.sx - p0.nx * crustThickM, p0.sy - p0.ny * crustThickM);
    ctx.closePath();
    ctx.fill();

    // >60° 悬崖竖向裂纹
    if (p0.slopeDeg > 60 && pxPerMeter > 0.4) {
      ctx.strokeStyle = 'rgba(20, 18, 16, 0.42)';
      ctx.lineWidth = 1.2 / pxPerMeter;
      ctx.beginPath();
      ctx.moveTo(p0.sx, p0.sy);
      ctx.lineTo(p0.sx - p0.nx * crustThickM * 4, p0.sy - p0.ny * crustThickM * 4);
      ctx.stroke();
    }
  }

  // 2.6 透明海洋 / 甲烷湖水体渲染（03 文档 1.6 节：海浪 + 水深半透明渐变，透过海水可见马里亚纳海底剪影 + 1px #CFEFFF 高光 + 浮冰）
  if (body.seaLevelM !== null) {
    const seaR = body.radiusM + body.seaLevelM;
    const isTitan = body.id === 'titan';
    const isSouthernOcean = centerBiome.nameZh.includes('南大洋') || centerBiome.nameZh.includes('德雷克');
    const waveAmp = isTitan ? 0.15 : isSouthernOcean ? 1.5 : 0.5;

    const seaPts: [number, number][] = [];
    let anyBelowSea = false;
    for (let i = 0; i <= sampleCount; i++) {
      const th = minAngle + i * dTheta;
      if (pts[i].elev < body.seaLevelM + 3) anyBelowSea = true;
      const wave = Math.sin(th * body.radiusM * 0.08 + (opts.timeSec * Math.PI * 2) / 6) * waveAmp;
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

      const isCoral = centerBiome.earthTheme === 'coralReef';
      const topSurfX = seaR * Math.cos(centerAngle) - originX;
      const topSurfY = -(seaR * Math.sin(centerAngle) - originY);
      const deepSurfX = (seaR - 4500) * Math.cos(centerAngle) - originX;
      const deepSurfY = -((seaR - 4500) * Math.sin(centerAngle) - originY);

      const wg = ctx.createLinearGradient(topSurfX, topSurfY, deepSurfX, deepSurfY);
      if (isTitan) {
        wg.addColorStop(0, 'rgba(38, 32, 24, 0.86)');
        wg.addColorStop(1, 'rgba(18, 15, 12, 0.96)');
      } else if (isCoral) {
        wg.addColorStop(0, 'rgba(63, 208, 201, 0.68)');
        wg.addColorStop(1, 'rgba(15, 92, 118, 0.88)');
      } else {
        wg.addColorStop(0.0, 'rgba(47, 127, 192, 0.72)');
        wg.addColorStop(0.15, 'rgba(11, 42, 74, 0.84)');
        wg.addColorStop(1.0, 'rgba(6, 22, 38, 0.94)');
      }
      ctx.fillStyle = wg;
      ctx.fill();

      // 海面 1px 高光线 #CFEFFF 60%
      ctx.strokeStyle = isTitan ? 'rgba(233, 194, 122, 0.45)' : 'rgba(207, 239, 255, 0.62)';
      ctx.lineWidth = 1.3 / pxPerMeter;
      ctx.beginPath();
      seaPts.forEach(([wx, wy], idx) => (idx === 0 ? ctx.moveTo(wx, wy) : ctx.lineTo(wx, wy)));
      ctx.stroke();

      // 极地冰海漂浮冰块 (#DCEAF2)
      if (!isTitan && (centerBiome.category === 'ice' || Math.abs(Math.sin(centerAngle)) > 0.9)) {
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

  // 2.7 地表植物/长影岩石点缀（离地 3km 内，08 文档第 6 节）
  if (altitudeApproxM < 3200 && pxPerMeter >= 1.2) {
    renderSurfaceVegetationAndRocks(ctx, {
      body,
      api,
      originX,
      originY,
      minAngle,
      maxAngle,
      sunDirX: opts.sunDirX,
      sunDirY: opts.sunDirY,
      pxPerMeter,
    });
  }

  // 2.8 奇观地标装饰层（发射场、金字塔、天生桥、瀑布彩虹、珠峰旗云、天文台、阿波罗/玉兔/黑色方碑等）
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
    launchpadLevel: opts.launchpadLevel ?? 2,
    surfaceObjects: opts.surfaceObjects ?? [],
    easterEggs: opts.easterEggs ?? [],
  });

  // 2.9 夜晚表面暗化遮罩（太阳落山时压暗地面，保留发光熔岩与建筑灯光）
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

  ctx.restore();
  void localUpScreenAngle;
}

/** 轨道远观星球圆盘（含大气辉光、土星前后三环、360° 真实地形边缘突起、球面大陆/云团/大红斑/心形平原、晨昏线与夜面城市灯光+极光） */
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
  }
): void {
  const { body, api, cx, cy, pxPerMeter, sunDirX, sunDirY, timeSec } = opts;
  const R = body.radiusM;
  const sunAngle = Math.atan2(-sunDirY, sunDirX); // 屏幕空间太阳方向

  ctx.save();

  // 1. 土星/天王星环的后半圈（在星球背面）
  if (body.rings) {
    drawPlanetaryRingsHalf(ctx, cx, cy, R, body.rings, true);
  }

  // 2. 恒星日冕或行星大气边缘辉光（04 文档 5.5 节）
  if (body.kind === 'star') {
    const coronaG = ctx.createRadialGradient(cx, cy, R * 0.95, cx, cy, R * 2.4);
    coronaG.addColorStop(0, 'rgba(255, 224, 140, 0.65)');
    coronaG.addColorStop(0.35, 'rgba(255, 154, 60, 0.22)');
    coronaG.addColorStop(1, 'rgba(255, 120, 30, 0)');
    ctx.fillStyle = coronaG;
    ctx.beginPath();
    ctx.arc(cx, cy, R * 2.4, 0, Math.PI * 2);
    ctx.fill();
  } else if (body.atmosphere) {
    const atmoR = R + body.atmosphere.heightM * 1.25;
    const glowCol = body.atmosphere.limbGlowColor || body.themeColor;
    const ag = ctx.createRadialGradient(cx, cy, R * 0.98, cx, cy, atmoR);
    ag.addColorStop(0, hexToRgba(glowCol, 0.58));
    ag.addColorStop(0.55, hexToRgba(glowCol, 0.22));
    ag.addColorStop(1, hexToRgba(glowCol, 0));
    ctx.fillStyle = ag;
    ctx.beginPath();
    ctx.arc(cx, cy, atmoR, 0, Math.PI * 2);
    ctx.fill();
  }

  // 3. 构建真实 360° 地形边缘轮廓（720 点，从轨道上可清晰看见珠峰、奥林帕斯山、赤道脊鼓起！）
  const rimSteps = 360;
  ctx.beginPath();
  for (let i = 0; i <= rimSteps; i++) {
    const th = (i / rimSteps) * Math.PI * 2;
    let elev = body.kind === 'gasGiant' || body.kind === 'star' ? 0 : api.sampleElevationM(body, th);
    if (body.seaLevelM !== null) elev = Math.max(body.seaLevelM, elev);
    const rr = R + elev;
    const px = cx + rr * Math.cos(th);
    const py = cy - rr * Math.sin(th);
    if (i === 0) ctx.moveTo(px, py);
    else ctx.lineTo(px, py);
  }
  ctx.closePath();

  // 底色填充
  if (body.kind === 'star') {
    const sg = ctx.createRadialGradient(cx, cy, R * 0.1, cx, cy, R);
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
    // 沿圆周真实生物群系分布绘制大陆块与两极白色冰盖
    for (const b of body.biomes) {
      if (b.category === 'ocean') continue;
      const a0 = -(b.endDeg * Math.PI) / 180;
      const a1 = -(b.startDeg * Math.PI) / 180;
      ctx.fillStyle = b.surfacePalette.base;
      ctx.beginPath();
      ctx.moveTo(cx, cy);
      ctx.arc(cx, cy, R * 1.03, a0, a1);
      ctx.closePath();
      ctx.fill();
    }
    // 中央海洋与大陆球面融合斑块 + 两极冰盖 + 螺旋漂移白云
    ctx.fillStyle = '#1B5A99';
    ctx.beginPath();
    ctx.arc(cx - R * 0.15, cy + R * 0.05, R * 0.52, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#3E7A3A';
    ctx.beginPath();
    ctx.ellipse(cx + R * 0.2, cy - R * 0.12, R * 0.34, R * 0.24, 0.4, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#D9B26F';
    ctx.beginPath();
    ctx.ellipse(cx + R * 0.15, cy - R * 0.28, R * 0.28, R * 0.1, 0.1, 0, Math.PI * 2);
    ctx.fill();
    // 北极与南极冰盖
    ctx.fillStyle = '#EEF5FA';
    ctx.beginPath();
    ctx.ellipse(cx, cy - R * 0.92, R * 0.48, R * 0.16, 0, 0, Math.PI * 2);
    ctx.ellipse(cx, cy + R * 0.92, R * 0.52, R * 0.18, 0, 0, Math.PI * 2);
    ctx.fill();
    // 漂移云带
    ctx.fillStyle = 'rgba(255, 255, 255, 0.42)';
    const cloudShift = (timeSec * 0.004) % 1;
    for (let c = -1; c <= 2; c++) {
      ctx.beginPath();
      ctx.ellipse(cx + (c * 0.55 + cloudShift * 0.5 - 0.3) * R, cy - R * 0.35, R * 0.32, R * 0.07, -0.15, 0, Math.PI * 2);
      ctx.ellipse(cx + (c * 0.6 - cloudShift * 0.4) * R, cy + R * 0.26, R * 0.38, R * 0.08, 0.12, 0, Math.PI * 2);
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
      ctx.fillRect(cx - R, cy - R + idx * bh, R * 2, bh + R * 0.01);
    });
    if (body.id === 'jupiter') {
      // 大红斑 #C1553B
      ctx.fillStyle = '#C1553B';
      ctx.beginPath();
      ctx.ellipse(cx - R * 0.24, cy + R * 0.28, R * 0.18, R * 0.11, 0.08, 0, Math.PI * 2);
      ctx.fill();
    }
  } else if (body.id === 'mars') {
    ctx.fillStyle = '#7E3A22';
    ctx.beginPath();
    ctx.ellipse(cx + R * 0.18, cy + R * 0.08, R * 0.35, R * 0.2, -0.2, 0, Math.PI * 2);
    ctx.fill();
    // 水手号峡谷长裂痕
    ctx.strokeStyle = '#4A2112';
    ctx.lineWidth = R * 0.035;
    ctx.beginPath();
    ctx.moveTo(cx - R * 0.45, cy + R * 0.05);
    ctx.quadraticCurveTo(cx - R * 0.1, cy + R * 0.12, cx + R * 0.25, cy + R * 0.04);
    ctx.stroke();
    // 两极冰冠
    ctx.fillStyle = '#F2EEE8';
    ctx.beginPath();
    ctx.ellipse(cx, cy - R * 0.94, R * 0.36, R * 0.11, 0, 0, Math.PI * 2);
    ctx.ellipse(cx, cy + R * 0.95, R * 0.32, R * 0.1, 0, 0, Math.PI * 2);
    ctx.fill();
  } else if (body.id === 'moon') {
    ctx.fillStyle = '#5E5D5C';
    for (const [ox, oy, rr] of [[-0.25, -0.18, 0.28], [0.22, -0.12, 0.24], [-0.15, 0.18, 0.22], [0.1, -0.32, 0.18]]) {
      ctx.beginPath();
      ctx.arc(cx + ox * R, cy + oy * R, rr * R, 0, Math.PI * 2);
      ctx.fill();
    }
  } else if (body.id === 'pluto') {
    // 汤博白色心形斯普特尼克平原 + 克苏鲁暗红斑
    ctx.fillStyle = '#5A2E22';
    ctx.beginPath();
    ctx.ellipse(cx - R * 0.38, cy + R * 0.18, R * 0.38, R * 0.18, 0.2, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#F1E6D6';
    ctx.beginPath();
    ctx.arc(cx + R * 0.08, cy + R * 0.1, R * 0.18, 0, Math.PI * 2);
    ctx.arc(cx + R * 0.28, cy + R * 0.1, R * 0.18, 0, Math.PI * 2);
    ctx.fill();
  } else if (body.id === 'io') {
    for (const [ox, oy, rr, col] of [[-0.3, -0.2, 0.16, '#D98A3A'], [0.25, 0.15, 0.2, '#B8432F'], [0.05, -0.35, 0.1, '#2A1F1A']]) {
      ctx.fillStyle = col as string;
      ctx.beginPath();
      ctx.arc(cx + (ox as number) * R, cy + (oy as number) * R, (rr as number) * R, 0, Math.PI * 2);
      ctx.fill();
    }
  } else if (body.id === 'europa') {
    ctx.strokeStyle = 'rgba(160, 100, 63, 0.55)';
    ctx.lineWidth = R * 0.018;
    ctx.beginPath();
    ctx.moveTo(cx - R * 0.8, cy - R * 0.3);
    ctx.quadraticCurveTo(cx, cy + R * 0.2, cx + R * 0.85, cy - R * 0.1);
    ctx.moveTo(cx - R * 0.6, cy + R * 0.5);
    ctx.quadraticCurveTo(cx + R * 0.1, cy - R * 0.2, cx + R * 0.7, cy + R * 0.4);
    ctx.stroke();
  }

  // 5. 晨昏线暗面遮罩（太阳照射方向亮，背光夜面暗）
  const lx = Math.cos(sunAngle) * R;
  const ly = Math.sin(sunAngle) * R;
  const shadowGrad = ctx.createLinearGradient(cx + lx, cy + ly, cx - lx, cy - ly);
  shadowGrad.addColorStop(0.0, 'rgba(0, 0, 0, 0.0)');
  shadowGrad.addColorStop(0.46, 'rgba(5, 10, 24, 0.08)');
  shadowGrad.addColorStop(0.56, 'rgba(5, 10, 24, 0.76)');
  shadowGrad.addColorStop(1.0, 'rgba(3, 6, 16, 0.91)');
  ctx.fillStyle = shadowGrad;
  ctx.fillRect(cx - R * 1.2, cy - R * 1.2, R * 2.4, R * 2.4);

  // 6. 地球夜面城市暖黄色灯光 (#FFC66B) 与极区夜面绿紫极光（03 文档 1.9 节 & 04 文档 5.7 节）
  if (body.id === 'earth') {
    for (const b of body.biomes) {
      if (!b.hasCityLights) continue;
      const midRad = (((b.startDeg + b.endDeg) / 2) * Math.PI) / 180;
      const sunDot = Math.cos(midRad) * sunDirX + Math.sin(midRad) * sunDirY;
      if (sunDot < -0.05) {
        for (let k = -2; k <= 2; k++) {
          const th = midRad + k * 0.012;
          const rr = R * (0.97 - Math.abs(k) * 0.01);
          ctx.fillStyle = 'rgba(255, 198, 107, 0.85)';
          ctx.beginPath();
          ctx.arc(cx + rr * Math.cos(th), cy - rr * Math.sin(th), Math.max(1.5 / pxPerMeter, R * 0.006), 0, Math.PI * 2);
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
        const rAurora = R + 130_000;
        const ag = ctx.createRadialGradient(cx, cy, R + 80_000, cx, cy, R + 210_000);
        ag.addColorStop(0, 'rgba(108, 255, 176, 0.35)');
        ag.addColorStop(0.6, 'rgba(196, 108, 255, 0.18)');
        ag.addColorStop(1, 'rgba(196, 108, 255, 0)');
        ctx.strokeStyle = ag;
        ctx.lineWidth = 85_000;
        const wave = Math.sin(timeSec * 0.8) * 0.04;
        ctx.beginPath();
        ctx.arc(cx, cy, rAurora, -poleRad - 0.32 + wave, -poleRad + 0.32 + wave);
        ctx.stroke();
        ctx.restore();
      }
    }
  }

  // 艾奥培雷火山 300km 伞形羽流 / 恩克拉多斯南极间歇泉羽流
  if (body.id === 'io' || body.id === 'enceladus') {
    const plumeRad = body.id === 'io' ? 1.1 : (3 * Math.PI) / 2;
    const plumeH = body.id === 'io' ? 120_000 : 18_000;
    const px0 = cx + R * Math.cos(plumeRad);
    const py0 = cy - R * Math.sin(plumeRad);
    const px1 = cx + (R + plumeH) * Math.cos(plumeRad);
    const py1 = cy - (R + plumeH) * Math.sin(plumeRad);
    const pg = ctx.createRadialGradient(px1, py1, plumeH * 0.05, px1, py1, plumeH * 0.75);
    pg.addColorStop(0, body.id === 'io' ? 'rgba(190, 220, 255, 0.38)' : 'rgba(255, 255, 255, 0.45)');
    pg.addColorStop(1, 'rgba(200, 230, 255, 0)');
    ctx.fillStyle = pg;
    ctx.beginPath();
    ctx.arc((px0 + px1) * 0.5, (py0 + py1) * 0.5, plumeH * 0.75, 0, Math.PI * 2);
    ctx.fill();
  }

  // 7. 土星/天王星环的前半圈（盖在星球前面）
  if (body.rings) {
    drawPlanetaryRingsHalf(ctx, cx, cy, R, body.rings, false);
  }

  ctx.restore();
}

function drawPlanetaryRingsHalf(
  ctx: CanvasRenderingContext2D,
  cx: number,
  cy: number,
  R: number,
  rings: NonNullable<CelestialBody['rings']>,
  backHalf: boolean
): void {
  const tilt = (rings.tiltDeg * Math.PI) / 180;
  const flatten = 0.28;
  ctx.save();
  ctx.translate(cx, cy);
  ctx.rotate(-tilt * 0.4);
  ctx.scale(1, flatten);

  const startA = backHalf ? Math.PI : 0;
  const endA = backHalf ? Math.PI * 2 : Math.PI;

  const bands: [number, number, string, number][] = [
    [rings.innerRadiusRatio, rings.cassiniDivisionRatio[0], rings.colors[1], 0.68], // B 环（最亮最宽）
    [rings.cassiniDivisionRatio[1], rings.outerRadiusRatio, rings.colors[0], 0.5], // A 环（卡西尼缝外侧）
    [rings.innerRadiusRatio * 0.84, rings.innerRadiusRatio, rings.colors[2], 0.24], // C 纱环
  ];

  for (const [rIn, rOut, col, alpha] of bands) {
    const rMid = ((rIn + rOut) / 2) * R;
    const thick = (rOut - rIn) * R;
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
  }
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
  }
): void {
  const weather = opts.body.atmosphere?.hasWeatherDustOrHaze;
  if (!weather || weather === 'plutoBlueHaze') return;

  const isVenus = weather === 'venusSulfuric';
  const isMars = weather === 'marsDust';
  const isTitan = weather === 'titanHazeRain';

  // 按固定圆周角步进生成确定性云团，随时间轻微漂移
  const stepRad = 0.0025; // ~1.6 km 间距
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
      ? 35_000 + (hSeed * 15_000)
      : isTitan
        ? 18_000 + hSeed * 12_000
        : isMars
          ? 6_000 + hSeed * 5_000
          : hSeed < density * 0.3
            ? 9_500 // 卷云 8~12 km
            : 1_600 + (hSeed * 1_400); // 积云 1~3 km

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
      // 日出日落云层染成橙红（04 文档 6.1 节）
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
    ctx.ellipse(0, 0, cw * 0.5, ch * 0.32, 0, 0, Math.PI * 2);
    ctx.fill();

    ctx.fillStyle = topCol;
    ctx.beginPath();
    ctx.ellipse(-cw * 0.16, -ch * 0.18, cw * 0.32, ch * 0.38, 0, 0, Math.PI * 2);
    ctx.ellipse(cw * 0.14, -ch * 0.14, cw * 0.28, ch * 0.32, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }
}

function renderGasGiantLimbArc(
  ctx: CanvasRenderingContext2D,
  body: CelestialBody,
  cx: number,
  cy: number,
  minAngle: number,
  maxAngle: number
): void {
  ctx.save();
  ctx.fillStyle = body.themeColor;
  ctx.beginPath();
  for (let i = 0; i <= 64; i++) {
    const th = minAngle + ((maxAngle - minAngle) * i) / 64;
    const x = cx + body.radiusM * Math.cos(th);
    const y = cy - body.radiusM * Math.sin(th);
    if (i === 0) ctx.moveTo(x, y);
    else ctx.lineTo(x, y);
  }
  ctx.lineTo(cx + body.radiusM * 0.8 * Math.cos(maxAngle), cy - body.radiusM * 0.8 * Math.sin(maxAngle));
  ctx.lineTo(cx + body.radiusM * 0.8 * Math.cos(minAngle), cy - body.radiusM * 0.8 * Math.sin(minAngle));
  ctx.closePath();
  ctx.fill();
  ctx.restore();
}

function renderSurfaceVegetationAndRocks(
  ctx: CanvasRenderingContext2D,
  opts: {
    body: CelestialBody;
    api: TerrainQueryApi;
    originX: number;
    originY: number;
    minAngle: number;
    maxAngle: number;
    sunDirX: number;
    sunDirY: number;
    pxPerMeter: number;
  }
): void {
  const stepM = 32; // 每 32m 一个确定性采样槽位
  const dRad = stepM / opts.body.radiusM;
  const iStart = Math.floor(opts.minAngle / dRad);
  const iEnd = Math.ceil(opts.maxAngle / dRad);

  if (iEnd - iStart > 280) return; // 镜头拉太远时不画微小单棵树

  for (let idx = iStart; idx <= iEnd; idx++) {
    const hash = Math.abs(Math.sin(idx * 91.3458 + 17.13) * 43758.5453) % 1;
    const th = idx * dRad;
    const elev = opts.api.sampleElevationM(opts.body, th);
    if (opts.body.seaLevelM !== null && elev <= opts.body.seaLevelM + 1.5) continue;
    // 跳过赤道星港核心平坦发射台区 (0.0° ~ 0.9°)
    const deg = (((th * 180) / Math.PI) % 360 + 360) % 360;
    if (opts.body.id === 'earth' && deg < 1.1) continue;

    const biome = opts.api.sampleBiome(opts.body, th);
    const r = opts.body.radiusM + elev;
    const sx = r * Math.cos(th) - opts.originX;
    const sy = -(r * Math.sin(th) - opts.originY);

    ctx.save();
    ctx.translate(sx, sy);
    ctx.rotate(Math.PI / 2 - th); // 局部 +y 指向上方地面法线 (-y 在屏幕默认朝上)

    if (opts.body.id === 'earth') {
      const theme = biome.earthTheme;
      if ((theme === 'rainforest' || theme === 'temperateForest') && hash < 0.72) {
        const hTree = theme === 'rainforest' ? 18 + hash * 16 : 12 + hash * 10;
        if (hTree * opts.pxPerMeter >= 3) {
          ctx.fillStyle = '#4A3525';
          ctx.fillRect(-0.6, -hTree * 0.45, 1.2, hTree * 0.45);
          ctx.fillStyle = biome.surfacePalette.lit;
          ctx.beginPath();
          ctx.arc(-1.2, -hTree * 0.68, hTree * 0.3, 0, Math.PI * 2);
          ctx.fill();
          ctx.fillStyle = biome.surfacePalette.shade;
          ctx.beginPath();
          ctx.arc(1.4, -hTree * 0.64, hTree * 0.28, 0, Math.PI * 2);
          ctx.fill();
        }
      } else if (theme === 'taiga' && hash < 0.78) {
        const hSpruce = 14 + hash * 14;
        if (hSpruce * opts.pxPerMeter >= 3) {
          ctx.fillStyle = '#1A3A28';
          ctx.beginPath();
          ctx.moveTo(0, -hSpruce);
          ctx.lineTo(hSpruce * 0.24, -1.5);
          ctx.lineTo(-hSpruce * 0.24, -1.5);
          ctx.closePath();
          ctx.fill();
        }
      } else if (theme === 'savanna' && hash < 0.25) {
        // 金合欢平顶伞形树 (8~12m)
        const hAcacia = 8 + hash * 14;
        ctx.strokeStyle = '#5E442C';
        ctx.lineWidth = 0.8;
        ctx.beginPath();
        ctx.moveTo(0, 0);
        ctx.lineTo(0, -hAcacia * 0.75);
        ctx.stroke();
        ctx.fillStyle = '#5C7A34';
        ctx.beginPath();
        ctx.ellipse(0, -hAcacia * 0.82, hAcacia * 0.65, hAcacia * 0.18, 0, 0, Math.PI * 2);
        ctx.fill();
      }
    } else if (!opts.body.atmosphere || opts.body.id === 'mars') {
      // 无大气天体与火星地表散布石块，投下太阳方向长影（03 文档 1.4 节）
      if (hash < 0.32) {
        const rockW = 0.8 + hash * 4.5;
        const rockH = rockW * 0.62;
        if (rockW * opts.pxPerMeter >= 2) {
          if (!opts.body.atmosphere) {
            ctx.fillStyle = '#05070C';
            ctx.fillRect(0, -0.3, rockW * 2.2, 0.35);
          }
          ctx.fillStyle = biome.surfacePalette.shade;
          ctx.beginPath();
          ctx.moveTo(-rockW / 2, 0);
          ctx.lineTo(-rockW * 0.3, -rockH);
          ctx.lineTo(rockW * 0.35, -rockH * 0.82);
          ctx.lineTo(rockW / 2, 0);
          ctx.closePath();
          ctx.fill();
        }
      }
    }
    ctx.restore();
  }
}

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
    launchpadLevel: 1 | 2 | 3;
    surfaceObjects: SurfaceFlagOrDeployable[];
    easterEggs: EasterEgg[];
  }
): void {
  const placeOnSurface = (deg: number, offsetElev = 0, drawFn: () => void) => {
    const th = (deg * Math.PI) / 180;
    // 检查是否在当前视野弧段内（兼容 0/2PI 跨越）
    let diff = (th - (opts.minAngle + opts.maxAngle) / 2) % (Math.PI * 2);
    if (diff > Math.PI) diff -= Math.PI * 2;
    if (diff < -Math.PI) diff += Math.PI * 2;
    if (Math.abs(diff) > (opts.maxAngle - opts.minAngle) * 0.65) return;

    const elev = opts.api.sampleElevationM(opts.body, th) + offsetElev;
    const r = opts.body.radiusM + elev;
    const sx = r * Math.cos(th) - opts.originX;
    const sy = -(r * Math.sin(th) - opts.originY);

    ctx.save();
    ctx.translate(sx, sy);
    ctx.rotate(Math.PI / 2 - th);
    drawFn();
    ctx.restore();
  };

  // 1. 地标专属装饰奇观（04 文档第 7 节 & 08 文档第 5 节）
  for (const lm of opts.body.landmarks) {
    if (!lm.decoration) continue;
    const midDeg = (lm.startDeg + lm.endDeg) / 2;

    if (lm.decoration === 'spaceport') {
      // 赤道星港发射台 (0.5 deg) 与背景组装大楼
      placeOnSurface(0.5, 0, () => {
        // 发射台混凝土导流槽平台
        ctx.fillStyle = '#8A8E94';
        ctx.beginPath();
        ctx.moveTo(-26, 0);
        ctx.lineTo(-18, -4.2);
        ctx.lineTo(18, -4.2);
        ctx.lineTo(26, 0);
        ctx.closePath();
        ctx.fill();
        ctx.fillStyle = '#2A2E35';
        ctx.fillRect(-8, -2.5, 16, 2.5);

        if (opts.launchpadLevel >= 2) {
          // 红白桁架发射服务塔 + 顶部 1Hz 航行灯
          const towerH = opts.launchpadLevel === 3 ? 64 : 38;
          const segs = 8;
          const sh = towerH / segs;
          for (let i = 0; i < segs; i++) {
            ctx.strokeStyle = i % 2 === 0 ? '#C8372D' : '#E6E9ED';
            ctx.lineWidth = 0.7;
            ctx.strokeRect(-16, -4.2 - (i + 1) * sh, 4.5, sh);
          }
          if (Math.floor(opts.timeSec * 2) % 2 === 0) {
            ctx.fillStyle = '#FF5A5F';
            ctx.beginPath();
            ctx.arc(-13.7, -4.2 - towerH - 1, 0.9, 0, Math.PI * 2);
            ctx.fill();
          }
        }

        // 远处背景组装大楼剪影 (-140m 处)
        const vabH = opts.launchpadLevel === 3 ? 95 : opts.launchpadLevel === 2 ? 58 : 28;
        ctx.fillStyle = '#CFD5DD';
        ctx.fillRect(-155, -vabH, 48, vabH);
        ctx.fillStyle = '#2A3342';
        ctx.fillRect(-139, -vabH * 0.82, 16, vabH * 0.82);
        ctx.fillStyle = '#2C5FAE';
        ctx.fillRect(-155, -vabH + 4, 48, 3.5);
      });
    } else if (lm.decoration === 'pyramids') {
      // 吉萨三座金字塔 (高 139 / 136 / 65m)
      placeOnSurface(midDeg, 0, () => {
        const specs = [
          [-260, 230, 139],
          [20, 215, 136],
          [240, 103, 65],
        ];
        for (const [ox, bw, ph] of specs) {
          ctx.fillStyle = '#E5CE99';
          ctx.beginPath();
          ctx.moveTo(ox - bw / 2, 0);
          ctx.lineTo(ox, -ph);
          ctx.lineTo(ox + bw * 0.08, 0);
          ctx.closePath();
          ctx.fill();
          ctx.fillStyle = '#B59B65';
          ctx.beginPath();
          ctx.moveTo(ox + bw * 0.08, 0);
          ctx.lineTo(ox, -ph);
          ctx.lineTo(ox + bw / 2, 0);
          ctx.closePath();
          ctx.fill();
        }
      });
    } else if (lm.decoration === 'everestYellowBandAndBannerCloud') {
      // 珠峰峰顶 2.5 km 旗云
      placeOnSurface(34.81, 0, () => {
        const cg = ctx.createLinearGradient(0, -40, 2200, -120);
        cg.addColorStop(0, 'rgba(255, 255, 255, 0.72)');
        cg.addColorStop(1, 'rgba(255, 255, 255, 0)');
        ctx.fillStyle = cg;
        ctx.beginPath();
        ctx.moveTo(0, -10);
        ctx.quadraticCurveTo(900, -180, 2300, -90);
        ctx.quadraticCurveTo(1000, 40, 0, 20);
        ctx.closePath();
        ctx.fill();
      });
    } else if (lm.decoration === 'naturalArch') {
      // 张家界 130m 天然穿山石拱
      placeOnSurface(midDeg, 0, () => {
        ctx.strokeStyle = '#7D7468';
        ctx.lineWidth = 26;
        ctx.beginPath();
        ctx.arc(0, 0, 115, Math.PI, Math.PI * 2);
        ctx.stroke();
      });
    } else if (lm.decoration === 'waterfallRainbow') {
      // 维多利亚瀑布流动水幕 + 400m 水雾 + 彩虹弧
      placeOnSurface(midDeg, 0, () => {
        ctx.fillStyle = 'rgba(225, 246, 255, 0.85)';
        ctx.fillRect(-18, 0, 36, 108);
        const mist = ctx.createRadialGradient(0, 20, 15, 0, -160, 280);
        mist.addColorStop(0, 'rgba(255, 255, 255, 0.48)');
        mist.addColorStop(1, 'rgba(255, 255, 255, 0)');
        ctx.fillStyle = mist;
        ctx.beginPath();
        ctx.arc(0, -120, 280, 0, Math.PI * 2);
        ctx.fill();

        const rainbowCols = ['#FF5A5F', '#FFB547', '#F2E14C', '#4CD884', '#3DA5FF', '#B98CFF'];
        rainbowCols.forEach((rc, idx) => {
          ctx.strokeStyle = hexToRgba(rc, 0.24);
          ctx.lineWidth = 4;
          ctx.beginPath();
          ctx.arc(0, 0, 145 - idx * 4, Math.PI * 1.1, Math.PI * 1.9);
          ctx.stroke();
        });
      });
    } else if (lm.decoration === 'observatoryDomes') {
      // 冒纳凯阿天文台白色圆顶群
      placeOnSurface(midDeg, 0, () => {
        for (const ox of [-38, 0, 42]) {
          ctx.fillStyle = '#F2F5F8';
          ctx.fillRect(ox - 10, -10, 20, 10);
          ctx.beginPath();
          ctx.arc(ox, -10, 10, Math.PI, Math.PI * 2);
          ctx.fill();
        }
      });
    }
  }

  // 2. 隐藏航天彩蛋地表实体（如玉兔月球车、欧罗巴 1:4:9 黑色方碑、静海阿波罗下降级、南极科考站）
  for (const egg of opts.easterEggs) {
    if (egg.bodyId !== opts.body.id || egg.surfaceDeg === undefined) continue;
    placeOnSurface(egg.surfaceDeg, 0, () => {
      if (egg.visualKind === 'europaMonolith') {
        // 1m x 4m x 9m 纯黑光滑方碑
        ctx.fillStyle = '#08090C';
        ctx.fillRect(-2, -9, 4, 9);
        ctx.strokeStyle = 'rgba(255,255,255,0.22)';
        ctx.lineWidth = 0.15;
        ctx.strokeRect(-2, -9, 4, 9);
      } else if (egg.visualKind === 'yutuRover') {
        ctx.fillStyle = '#D3A33A';
        ctx.fillRect(-0.8, -1.1, 1.6, 0.7);
        ctx.fillStyle = '#1C3A78';
        ctx.fillRect(-1.8, -1.0, 1.0, 0.15);
        ctx.fillRect(0.8, -1.0, 1.0, 0.15);
        ctx.fillStyle = '#8B95A1';
        for (const wx of [-0.65, 0, 0.65]) {
          ctx.beginPath();
          ctx.arc(wx, -0.22, 0.22, 0, Math.PI * 2);
          ctx.fill();
        }
      } else if (egg.visualKind === 'tranquilityPlaque') {
        ctx.fillStyle = '#D3A33A';
        ctx.fillRect(-1.6, -1.8, 3.2, 1.1);
        ctx.strokeStyle = '#B7BFC8';
        ctx.lineWidth = 0.16;
        ctx.beginPath();
        ctx.moveTo(-1.4, -0.8);
        ctx.lineTo(-2.4, 0);
        ctx.moveTo(1.4, -0.8);
        ctx.lineTo(2.4, 0);
        ctx.moveTo(3.6, 0);
        ctx.lineTo(3.6, -2.2);
        ctx.stroke();
        ctx.fillStyle = '#E6E9ED';
        ctx.fillRect(3.6, -2.2, 1.1, 0.65);
      } else if (egg.visualKind === 'southPoleStation') {
        ctx.fillStyle = '#C8372D';
        ctx.fillRect(-10, -5.5, 20, 4.5);
        ctx.fillStyle = '#FFD58A';
        for (const wx of [-6, -2, 2, 6]) {
          ctx.fillRect(wx - 0.8, -4.2, 1.6, 1.4);
        }
      }
    });
  }

  // 3. 玩家宇航员亲手插下的旗帜与地表实验站
  for (const obj of opts.surfaceObjects) {
    if (obj.bodyId !== opts.body.id) continue;
    const deg = (obj.angleRad * 180) / Math.PI;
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
        ctx.arc(0.66, -1.71, 0.22, 0, Math.PI * 2);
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
