import {
  AstronautEVA,
  CelestialBody,
  EasterEgg,
  ManeuverNode,
  OrbitElements,
  SurfaceFlagOrDeployable,
  UI_COLORS,
  VesselData,
} from '../types';
import {
  computeManeuverOrbit,
  getCelestialWorldState,
  orbitToState,
  predictNextSoiPatch,
  sampleOrbitPoints,
  stateToOrbit,
} from '../engine/orbit';
import { getEasterEggPositionInBodyFrame, sampleTerrainElevationM } from '../data/celestials';
import { formatDistance } from '../utils/format';
import { renderStarfield } from './fxRenderer';
import { hexToRgba } from './shading';
import { renderPlanetDiscInteriorArt } from './planetDiscArt';

export interface MapCameraState {
  /** 聚焦的天体 ID（若为 null 则聚焦当前飞船世界位置） */
  focusBodyId: string | null;
  /** 相对聚焦目标的平移偏移 (m) */
  panX: number;
  panY: number;
  /** 屏幕上每米对应的像素数（例如地球低轨地图约 0.00025 px/m，全太阳系约 3e-9 px/m） */
  pxPerMeter: number;
}

export interface ManeuverHandleScreenHit {
  handle: 'prograde' | 'retrograde' | 'radialOut' | 'radialIn' | 'center';
  sx: number;
  sy: number;
  /** 该手柄沿其正方向的屏幕空间单位向量（供手指/鼠标任意角度轨道位置拖拽时做精确点积投影） */
  ux: number;
  uy: number;
}

export interface MapRenderInteractiveTargets {
  bodyHits: { bodyId: string; sx: number; sy: number; hitRadiusPx: number }[];
  vesselHits: { vesselId: string; sx: number; sy: number }[];
  maneuverHandles: ManeuverHandleScreenHit[];
  activeOrbitScreenPolyline: { sx: number; sy: number; utGuessSec: number }[];
}

/**
 * 01 文档 7.4 节 & 05 文档第 7 节 & 09 文档第 6 节：轨道地图视图全功能渲染器
 */
export function renderOrbitalMap(
  ctx: CanvasRenderingContext2D,
  opts: {
    canvasW: number;
    canvasH: number;
    camera: MapCameraState;
    bodyMap: Record<string, CelestialBody>;
    vessels: VesselData[];
    activeVesselId: string | null;
    evaList: AstronautEVA[];
    surfaceObjects: SurfaceFlagOrDeployable[];
    easterEggs: EasterEgg[];
    discoveredIds: Record<string, unknown>;
    utSec: number;
    isTouchDevice: boolean;
    trackingStationLevel: 1 | 2 | 3;
    lang: 'zh' | 'en';
  }
): MapRenderInteractiveTargets {
  const { canvasW, canvasH, camera, bodyMap, utSec } = opts;
  const targets: MapRenderInteractiveTargets = {
    bodyHits: [],
    vesselHits: [],
    maneuverHandles: [],
    activeOrbitScreenPolyline: [],
  };

  // 1. #03050C 深空背景 + 三层星空 + 淡淡银河带
  ctx.fillStyle = '#03050C';
  ctx.fillRect(0, 0, canvasW, canvasH);
  renderStarfield(ctx, canvasW, canvasH, camera.panX * 1e-8, 0.95, true);

  // 计算所有天体在当前时刻 utSec 的太阳系全局坐标
  const worldPosMap: Record<string, { x: number; y: number }> = {};
  for (const b of Object.values(bodyMap)) {
    const st = getCelestialWorldState(b, bodyMap, utSec);
    worldPosMap[b.id] = { x: st.x, y: st.y };
  }

  const activeVessel = opts.vessels.find((v) => v.id === opts.activeVesselId) ?? null;

  let originWorldX = 0;
  let originWorldY = 0;
  if (camera.focusBodyId && worldPosMap[camera.focusBodyId]) {
    originWorldX = worldPosMap[camera.focusBodyId].x + camera.panX;
    originWorldY = worldPosMap[camera.focusBodyId].y + camera.panY;
  } else if (activeVessel && worldPosMap[activeVessel.soiBodyId]) {
    const bp = worldPosMap[activeVessel.soiBodyId];
    originWorldX = bp.x + activeVessel.x + camera.panX;
    originWorldY = bp.y + activeVessel.y + camera.panY;
  }

  const toScreen = (wx: number, wy: number): [number, number] => [
    canvasW / 2 + (wx - originWorldX) * camera.pxPerMeter,
    canvasH / 2 - (wy - originWorldY) * camera.pxPerMeter,
  ];

  // 2. 绘制各天体自然公转轨道线（1px 半透明）与 25% 主题色虚线引力范围圈 SOI
  for (const b of Object.values(bodyMap)) {
    if (!b.parentId || !b.orbit) continue;
    const parentPos = worldPosMap[b.parentId];
    if (!parentPos) continue;
    const orbPixelRadius = b.orbit.semiMajorAxisM * camera.pxPerMeter;
    if (orbPixelRadius < 6) continue;

    const natOrbit: OrbitElements = {
      bodyId: b.parentId,
      semiMajorAxisM: b.orbit.semiMajorAxisM,
      eccentricity: b.orbit.eccentricity,
      argOfPeriapsisRad: b.orbit.argOfPeriapsisRad,
      meanAnomalyAtEpochRad: b.orbit.meanAnomalyAtEpochRad,
      epochTimeSec: 0,
      direction: 1,
      periapsisAltM: 0,
      apoapsisAltM: 0,
      periodSec: 1,
    };
    const pts = sampleOrbitPoints(natOrbit, bodyMap[b.parentId], 96);
    ctx.save();
    ctx.strokeStyle = hexToRgba(b.themeColor, 0.24);
    ctx.lineWidth = 1.1;
    ctx.beginPath();
    pts.forEach(([ox, oy], idx) => {
      const [sx, sy] = toScreen(parentPos.x + ox, parentPos.y + oy);
      if (idx === 0) ctx.moveTo(sx, sy);
      else ctx.lineTo(sx, sy);
    });
    ctx.stroke();

    // 引力范围 SOI 虚线圆 (1px, 25% 不透明)
    const bPos = worldPosMap[b.id];
    const soiPx = b.soiRadiusM * camera.pxPerMeter;
    if (Number.isFinite(soiPx) && soiPx > 14 && soiPx < canvasW * 2.5) {
      const [bsx, bsy] = toScreen(bPos.x, bPos.y);
      ctx.strokeStyle = hexToRgba(b.themeColor, 0.25);
      ctx.setLineDash([5, 5]);
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.arc(bsx, bsy, soiPx, 0, Math.PI * 2);
      ctx.stroke();
      ctx.setLineDash([]);
    }
    ctx.restore();
  }

  // 3. 绘制所有天体圆盘、晨昏线、名称与放大后的弧形地貌/金色地标标签
  for (const b of Object.values(bodyMap)) {
    const bPos = worldPosMap[b.id];
    const [sx, sy] = toScreen(bPos.x, bPos.y);
    const realRadiusPx = b.radiusM * camera.pxPerMeter;
    // 若卫星离行星屏幕距离极近且缩放极小，隐藏重叠微点，放大后再显示
    if (b.kind === 'moon' || b.kind === 'irregular') {
      const pPos = b.parentId ? worldPosMap[b.parentId] : null;
      if (pPos) {
        const [psx, psy] = toScreen(pPos.x, pPos.y);
        if (Math.hypot(sx - psx, sy - psy) < 12) continue;
      }
    }

    const drawR = Math.max(b.kind === 'star' ? 9 : 4.5, realRadiusPx);
    if (sx < -drawR - 120 || sx > canvasW + drawR + 120 || sy < -drawR - 120 || sy > canvasH + drawR + 120) {
      continue;
    }

    ctx.save();
    // 大气柔光圈
    if (b.atmosphere && realRadiusPx > 10) {
      const atmoR = (b.radiusM + b.atmosphere.heightM) * camera.pxPerMeter;
      const ag = ctx.createRadialGradient(sx, sy, realRadiusPx * 0.98, sx, sy, Math.max(realRadiusPx + 3, atmoR));
      ag.addColorStop(0, hexToRgba(b.atmosphere.limbGlowColor, 0.45));
      ag.addColorStop(1, hexToRgba(b.atmosphere.limbGlowColor, 0));
      ctx.fillStyle = ag;
      ctx.beginPath();
      ctx.arc(sx, sy, Math.max(realRadiusPx + 3, atmoR), 0, Math.PI * 2);
      ctx.fill();
    }

    // 行星环后半圈（位于星球圆盘背面，按真实 rings.tiltDeg 倾斜）
    const ringTiltRad = b.rings ? -(b.rings.tiltDeg * Math.PI) / 180 : 0;
    if (b.rings && drawR > 6) {
      ctx.save();
      ctx.translate(sx, sy);
      ctx.rotate(ringTiltRad);
      ctx.scale(1, 0.28);
      ctx.strokeStyle = hexToRgba(b.rings.colors[1] ?? b.rings.colors[0], 0.65);
      ctx.lineWidth = Math.max(1.5, drawR * 0.32);
      ctx.beginPath();
      ctx.arc(0, 0, drawR * 1.85, Math.PI, Math.PI * 2);
      ctx.stroke();
      ctx.restore();
    }

    // 星球本体圆盘 + 放大时的 3D 七大洲海岸线地球仪与各行星专属黑白天文线稿
    ctx.fillStyle = b.themeColor;
    ctx.beginPath();
    ctx.arc(sx, sy, drawR, 0, Math.PI * 2);
    ctx.fill();

    if (b.kind !== 'star' && drawR >= 6) {
      const sunAngle = Math.atan2(-bPos.y, -bPos.x); // 指向太阳(0,0)的世界角
      const screenSunAngle = -sunAngle;
      ctx.save();
      ctx.beginPath();
      ctx.arc(sx, sy, drawR, 0, Math.PI * 2);
      ctx.clip();
      if (drawR >= 18) {
        ctx.translate(sx, sy);
        renderPlanetDiscInteriorArt(ctx, {
          body: b,
          R: drawR,
          sunAngleScreenRad: screenSunAngle,
          upScreenAngleRad: -Math.PI * 0.5,
          timeSec: utSec * 0.15,
          drawClouds: drawR >= 38,
        });
      } else {
        // 小图标星球晨昏压暗 (alpha < 0.34 不触发轮廓描边竖切线)
        ctx.fillStyle = 'rgba(0, 0, 0, 0.28)';
        ctx.beginPath();
        ctx.arc(sx, sy, drawR + 1, screenSunAngle + Math.PI / 2, screenSunAngle + (Math.PI * 3) / 2);
        ctx.closePath();
        ctx.fill();
      }
      ctx.restore();
    }

    // 行星环前半圈（跨过星球正面，遮挡正确）
    if (b.rings && drawR > 6) {
      ctx.save();
      ctx.translate(sx, sy);
      ctx.rotate(ringTiltRad);
      ctx.scale(1, 0.28);
      ctx.strokeStyle = hexToRgba(b.rings.colors[1] ?? b.rings.colors[0], 0.72);
      ctx.lineWidth = Math.max(1.5, drawR * 0.32);
      ctx.beginPath();
      ctx.arc(0, 0, drawR * 1.85, 0, Math.PI);
      ctx.stroke();
      ctx.restore();
    }

    // 目标粉色方框
    if (activeVessel?.targetType === 'body' && activeVessel.targetId === b.id) {
      ctx.strokeStyle = UI_COLORS.orbitTarget;
      ctx.lineWidth = 1.6;
      const box = drawR + 6;
      ctx.strokeRect(sx - box, sy - box, box * 2, box * 2);
    }

    // 天体名标签
    ctx.fillStyle = UI_COLORS.textPrimary;
    ctx.font = '600 12px "Noto Sans SC", sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText(opts.lang === 'zh' ? b.nameZh : b.nameEn, sx, sy + drawR + 15);

    // 01 文档 7.4 节：放大后（drawR > 130px）沿天体边缘弧形排列地貌区名（白 60% 12px）与知名地标名（金色）
    if (realRadiusPx > 140) {
      const labelStep = realRadiusPx > 360 ? 1 : realRadiusPx > 220 ? 2 : 4;
      b.biomes.forEach((bm, idx) => {
        if (idx % labelStep !== 0) return;
        const midRad = (((bm.startDeg + bm.endDeg) / 2) * Math.PI) / 180;
        const lx = sx + (realRadiusPx + 14) * Math.cos(midRad);
        const ly = sy - (realRadiusPx + 14) * Math.sin(midRad);
        if (lx < 20 || lx > canvasW - 20 || ly < 20 || ly > canvasH - 20) return;
        ctx.fillStyle = 'rgba(232, 238, 247, 0.58)';
        ctx.font = '500 11px "Noto Sans SC", sans-serif';
        ctx.fillText(opts.lang === 'zh' ? bm.nameZh : bm.nameEn, lx, ly);
      });

      for (const lm of b.landmarks) {
        const midRad = (((lm.startDeg + lm.endDeg) / 2) * Math.PI) / 180;
        const lx = sx + (realRadiusPx + 28) * Math.cos(midRad);
        const ly = sy - (realRadiusPx + 28) * Math.sin(midRad);
        if (lx < 20 || lx > canvasW - 20 || ly < 20 || ly > canvasH - 20) continue;
        ctx.fillStyle = UI_COLORS.milestoneGold;
        ctx.font = '600 11.5px "Noto Sans SC", sans-serif';
        ctx.fillText(`★ ${opts.lang === 'zh' ? lm.nameZh : lm.nameEn}`, lx, ly);
      }
    }

    ctx.restore();
    targets.bodyHits.push({
      bodyId: b.id,
      sx,
      sy,
      hitRadiusPx: Math.max(22, drawR + 8),
    });
  }

  // 4. 绘制所有载具轨道线、近拱点/远拱点三角标记、拼接圆锥轨道与机动节点
  const baseLineW = opts.isTouchDevice ? 2.5 : 2.0;

  for (const v of opts.vessels) {
    const body = bodyMap[v.soiBodyId];
    const bPos = worldPosMap[v.soiBodyId];
    if (!body || !bPos) continue;
    const isAct = v.id === opts.activeVesselId;
    const isTarget = activeVessel?.targetType === 'vessel' && activeVessel.targetId === v.id;

    // 载具实时轨道（生涯 1 级追踪站即可清晰查看实时轨道线与近/远拱点 Ap/Pe；2 级及以上解锁跨天体 SOI 拼接圆锥预测；3 级解锁最近交会点与深空未知异常信标！）
    const showFullOrbit =
      v.situation !== 'prelaunch' &&
      v.situation !== 'landed' &&
      v.situation !== 'splashed';

    if (showFullOrbit) {
      const orb = v.orbit ?? stateToOrbit(v.x, v.y, v.vx, v.vy, body, utSec);
      const segments = isAct ? 160 : 80;
      const pts = sampleOrbitPoints(orb, body, segments);
      const twoPi = Math.PI * 2;
      const meanMotion =
        orb.eccentricity < 1 && Number.isFinite(orb.periodSec) && orb.periodSec > 0
          ? twoPi / orb.periodSec
          : 0;
      const meanAnomalyNow =
        meanMotion > 0
          ? orb.meanAnomalyAtEpochRad + meanMotion * (utSec - orb.epochTimeSec)
          : 0;

      const hypMeanMotion =
        orb.eccentricity >= 1 && Math.abs(orb.semiMajorAxisM) > 1
          ? Math.sqrt(body.mu / Math.pow(Math.abs(orb.semiMajorAxisM), 3))
          : 0;
      const hypMeanNow =
        hypMeanMotion > 0
          ? orb.meanAnomalyAtEpochRad + hypMeanMotion * (utSec - orb.epochTimeSec)
          : 0;

      ctx.save();
      ctx.strokeStyle = isAct
        ? UI_COLORS.accentBlue
        : isTarget
          ? UI_COLORS.orbitTarget
          : v.category === 'debris'
            ? UI_COLORS.textDisabled
            : UI_COLORS.textSecondary;
      ctx.lineWidth = isAct ? baseLineW : 1.1;
      ctx.beginPath();
      pts.forEach(([ox, oy], idx) => {
        const [sx, sy] = toScreen(bPos.x + ox, bPos.y + oy);
        if (idx === 0) ctx.moveTo(sx, sy);
        else ctx.lineTo(sx, sy);
        if (isAct && meanMotion > 0) {
          // sampleOrbitPoints 按偏近点角 E = (idx / segments) * 2π 采样，通过开普勒方程 M = E - e*sin(E) 精确映射点击处的未来到达时刻！
          const E = (idx / segments) * twoPi;
          const meanAnomalyPt = E - orb.eccentricity * Math.sin(E);
          const deltaM = (((meanAnomalyPt - meanAnomalyNow) % twoPi) + twoPi) % twoPi;
          targets.activeOrbitScreenPolyline.push({
            sx,
            sy,
            utGuessSec: utSec + deltaM / meanMotion,
          });
        } else if (isAct && hypMeanMotion > 0) {
          // 双曲线飞掠轨道同样计算真近点角 -> 双曲近点角 H -> 未来时刻，支持飞掠月球/行星时点击双曲线创建制动入轨节点！
          const nuPt = wrapAngleLocal(orb.direction * (Math.atan2(oy, ox) - orb.argOfPeriapsisRad));
          const factor = Math.sqrt((orb.eccentricity - 1) / (orb.eccentricity + 1)) * Math.tan(nuPt / 2);
          if (Math.abs(factor) < 0.9999) {
            const H = 2 * Math.atanh(factor);
            const mhPt = orb.eccentricity * Math.sinh(H) - H;
            if (mhPt >= hypMeanNow - 1e-4) {
              targets.activeOrbitScreenPolyline.push({
                sx,
                sy,
                utGuessSec: utSec + Math.max(5, (mhPt - hypMeanNow) / hypMeanMotion),
              });
            }
          }
        }
      });
      ctx.stroke();
      ctx.restore();

      if (isAct) {
        // 绘制近拱点 Pe ▼ 与远拱点 Ap ▲（01 文档 7.4 节）
        drawApsisMarkers(ctx, orb, body, bPos, toScreen, UI_COLORS.accentBlue, opts.lang);

        // 拼接圆锥曲线预测（2 级及以上追踪站显示下一段 SOI 紫色 #B98CFF 点划线）
        const targetBodyId = v.targetType === 'body' ? v.targetId : null;
        const { patch, closestApproach } =
          opts.trackingStationLevel >= 2
            ? predictNextSoiPatch(orb, body, bodyMap, utSec, targetBodyId)
            : { patch: null, closestApproach: undefined };

        if (patch && worldPosMap[patch.targetBodyId]) {
          const nextBody = bodyMap[patch.targetBodyId];
          const nbPos = worldPosMap[patch.targetBodyId];
          const nextPts = sampleOrbitPoints(patch.nextOrbit, nextBody, 110);
          ctx.save();
          ctx.strokeStyle = UI_COLORS.orbitNextPatch;
          ctx.lineWidth = baseLineW;
          ctx.setLineDash([8, 4, 2, 4]);
          ctx.beginPath();
          nextPts.forEach(([nx, ny], idx) => {
            const [sx, sy] = toScreen(nbPos.x + nx, nbPos.y + ny);
            if (idx === 0) ctx.moveTo(sx, sy);
            else ctx.lineTo(sx, sy);
          });
          ctx.stroke();
          ctx.setLineDash([]);
          ctx.restore();
        }

        // 最近交会点菱形对（01 文档 7.4 节）
        if (closestApproach && opts.trackingStationLevel >= 3) {
          const [vxS, vyS] = toScreen(
            bPos.x + closestApproach.vesselPos[0],
            bPos.y + closestApproach.vesselPos[1]
          );
          const [txS, tyS] = toScreen(
            bPos.x + closestApproach.targetPos[0],
            bPos.y + closestApproach.targetPos[1]
          );
          drawDiamond(ctx, vxS, vyS, 5, UI_COLORS.orbitTarget);
          drawDiamond(ctx, txS, tyS, 5, UI_COLORS.orbitTarget);
          ctx.save();
          ctx.strokeStyle = hexToRgba(UI_COLORS.orbitTarget, 0.5);
          ctx.setLineDash([3, 3]);
          ctx.beginPath();
          ctx.moveTo(vxS, vyS);
          ctx.lineTo(txS, tyS);
          ctx.stroke();
          ctx.fillStyle = UI_COLORS.orbitTarget;
          ctx.font = '500 11px "JetBrains Mono", monospace';
          ctx.fillText(
            `${opts.lang === 'zh' ? '交会 ' : 'CA '}${formatDistance(closestApproach.distanceM)}`,
            (vxS + txS) / 2 + 8,
            (vyS + tyS) / 2 - 6
          );
          ctx.restore();
        }

        // 机动节点与机动后琥珀色虚线预测轨道
        if (v.maneuverNode) {
          const manOrb = computeManeuverOrbit(orb, v.maneuverNode, body);
          const manPts = sampleOrbitPoints(manOrb, body, 140);
          ctx.save();
          ctx.strokeStyle = UI_COLORS.accentAmber;
          ctx.lineWidth = baseLineW;
          ctx.setLineDash([7, 5]);
          ctx.beginPath();
          manPts.forEach(([mx, my], idx) => {
            const [sx, sy] = toScreen(bPos.x + mx, bPos.y + my);
            if (idx === 0) ctx.moveTo(sx, sy);
            else ctx.lineTo(sx, sy);
          });
          ctx.stroke();
          ctx.setLineDash([]);
          ctx.restore();

          drawApsisMarkers(ctx, manOrb, body, bPos, toScreen, UI_COLORS.accentAmber, opts.lang);
          drawManeuverGizmo(ctx, orb, v.maneuverNode, body, bPos, toScreen, targets.maneuverHandles);

          // 机动后轨道跨天体 SOI 捕获预测（如地球低轨拉机动节点去月球时实时渲染月球捕获紫线与近月点 Pe！）
          if (opts.trackingStationLevel >= 2) {
            const manPatchRes = predictNextSoiPatch(
              manOrb,
              body,
              bodyMap,
              v.maneuverNode.utSec,
              targetBodyId
            );
            if (manPatchRes.patch && worldPosMap[manPatchRes.patch.targetBodyId]) {
              const nextBody = bodyMap[manPatchRes.patch.targetBodyId];
              const nbPos = worldPosMap[manPatchRes.patch.targetBodyId];
              const nextPts = sampleOrbitPoints(manPatchRes.patch.nextOrbit, nextBody, 110);
              ctx.save();
              ctx.strokeStyle = UI_COLORS.orbitNextPatch;
              ctx.lineWidth = baseLineW;
              ctx.setLineDash([8, 4, 2, 4]);
              ctx.beginPath();
              nextPts.forEach(([nx, ny], idx) => {
                const [sx, sy] = toScreen(nbPos.x + nx, nbPos.y + ny);
                if (idx === 0) ctx.moveTo(sx, sy);
                else ctx.lineTo(sx, sy);
              });
              ctx.stroke();
              ctx.setLineDash([]);
              ctx.restore();
              drawApsisMarkers(
                ctx,
                manPatchRes.patch.nextOrbit,
                nextBody,
                nbPos,
                toScreen,
                UI_COLORS.orbitNextPatch,
                opts.lang
              );
            }
          }
        }
      }
    }

    // 5. 绘制载具 16/24px 线形图标（09 文档第 6 节）
    const [vsx, vsy] = toScreen(bPos.x + v.x, bPos.y + v.y);
    drawMapVesselIcon(ctx, vsx, vsy, v.category, isAct, isTarget, utSec);
    targets.vesselHits.push({ vesselId: v.id, sx: vsx, sy: vsy });
  }

  // 6. 绘制宇航员 EVA、旗帜与已开启追踪的轨道深空彩蛋（樱桃红敞篷跑车、旅行者金唱片）
  for (const eva of opts.evaList) {
    const bp = worldPosMap[eva.soiBodyId];
    if (!bp) continue;
    const [ex, ey] = toScreen(bp.x + eva.x, bp.y + eva.y);
    ctx.strokeStyle = '#FFFFFF';
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.arc(ex, ey - 3, 3, 0, Math.PI * 2);
    ctx.moveTo(ex - 4, ey + 5);
    ctx.arc(ex, ey + 5, 4, Math.PI, Math.PI * 2);
    ctx.stroke();
  }

  for (const fl of opts.surfaceObjects) {
    const body = bodyMap[fl.bodyId];
    const bp = worldPosMap[fl.bodyId];
    if (!body || !bp || body.radiusM * camera.pxPerMeter < 35) continue;
    const r = body.radiusM + fl.elevationM;
    const [fx, fy] = toScreen(bp.x + r * Math.cos(fl.angleRad), bp.y + r * Math.sin(fl.angleRad));
    ctx.strokeStyle = UI_COLORS.milestoneGold;
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.moveTo(fx, fy + 5);
    ctx.lineTo(fx, fy - 6);
    ctx.lineTo(fx + 7, fy - 3);
    ctx.lineTo(fx, fy);
    ctx.stroke();
  }

  if (opts.trackingStationLevel >= 3) {
    for (const egg of opts.easterEggs) {
      const eggBody = bodyMap[egg.bodyId];
      const bp = worldPosMap[egg.bodyId];
      if (!eggBody || !bp) continue;

      const pos = getEasterEggPositionInBodyFrame(egg, eggBody, sampleTerrainElevationM, utSec);
      // 地表彩蛋仅在放大查看该星球时显示问号标记，避免全局太阳系视图重叠；轨道彩蛋在轨道可辨时始终显示
      if (!pos.isOrbital && eggBody.radiusM * camera.pxPerMeter < 55) continue;
      if (pos.isOrbital && (egg.orbitRadiusM ?? 0) * camera.pxPerMeter < 6) continue;

      const [ex, ey] = toScreen(bp.x + pos.x, bp.y + pos.y);
      if (ex < -80 || ex > canvasW + 80 || ey < -40 || ey > canvasH + 40) continue;

      drawDiamond(ctx, ex, ey, 5, UI_COLORS.milestoneGold);
      ctx.save();
      ctx.fillStyle = UI_COLORS.milestoneGold;
      ctx.font = '500 11px "Noto Sans SC", sans-serif';
      ctx.textAlign = 'left';
      const discovered = Boolean(opts.discoveredIds[`egg:${egg.id}`]);
      const label = discovered
        ? opts.lang === 'zh'
          ? egg.nameZh
          : egg.nameEn
        : pos.isOrbital
          ? opts.lang === 'zh'
            ? '未知深空信标 ?'
            : 'Deep-Space Anomaly ?'
          : opts.lang === 'zh'
            ? '地表异常信号 ?'
            : 'Surface Anomaly ?';
      ctx.fillText(label, ex + 9, ey + 4);
      ctx.restore();
    }
  }

  return targets;
}

function wrapAngleLocal(rad: number): number {
  let a = rad % (Math.PI * 2);
  if (a <= -Math.PI) a += Math.PI * 2;
  if (a > Math.PI) a -= Math.PI * 2;
  return a;
}

function drawApsisMarkers(
  ctx: CanvasRenderingContext2D,
  orb: OrbitElements,
  body: CelestialBody,
  bPos: { x: number; y: number },
  toScreen: (wx: number, wy: number) => [number, number],
  color: string,
  lang: 'zh' | 'en'
): void {
  const peR = body.radiusM + orb.periapsisAltM;
  if (orb.periapsisAltM > 0) {
    const [px, py] = toScreen(
      bPos.x + peR * Math.cos(orb.argOfPeriapsisRad),
      bPos.y + peR * Math.sin(orb.argOfPeriapsisRad)
    );
    ctx.save();
    ctx.fillStyle = color;
    ctx.beginPath();
    ctx.moveTo(px, py + 5);
    ctx.lineTo(px - 4.5, py - 4);
    ctx.lineTo(px + 4.5, py - 4);
    ctx.closePath();
    ctx.fill();
    ctx.font = '500 11px "JetBrains Mono", monospace';
    ctx.fillText(`${lang === 'zh' ? '近 ' : 'Pe '}${formatDistance(orb.periapsisAltM)}`, px + 8, py + 4);
    ctx.restore();
  }

  if (Number.isFinite(orb.apoapsisAltM) && orb.eccentricity < 1.0) {
    const apR = body.radiusM + orb.apoapsisAltM;
    const apAngle = orb.argOfPeriapsisRad + Math.PI;
    const [ax, ay] = toScreen(
      bPos.x + apR * Math.cos(apAngle),
      bPos.y + apR * Math.sin(apAngle)
    );
    ctx.save();
    ctx.fillStyle = color;
    ctx.beginPath();
    ctx.moveTo(ax, ay - 5);
    ctx.lineTo(ax - 4.5, ay + 4);
    ctx.lineTo(ax + 4.5, ay + 4);
    ctx.closePath();
    ctx.fill();
    ctx.font = '500 11px "JetBrains Mono", monospace';
    ctx.fillText(`${lang === 'zh' ? '远 ' : 'Ap '}${formatDistance(orb.apoapsisAltM)}`, ax + 8, ay + 4);
    ctx.restore();
  }
}

function drawManeuverGizmo(
  ctx: CanvasRenderingContext2D,
  orb: OrbitElements,
  node: ManeuverNode,
  body: CelestialBody,
  bPos: { x: number; y: number },
  toScreen: (wx: number, wy: number) => [number, number],
  outHandles: ManeuverHandleScreenHit[]
): void {
  const st = orbitToState(orb, body.mu, node.utSec);
  const [cx, cy] = toScreen(bPos.x + st.x, bPos.y + st.y);

  // 屏幕切向速度方向与径向外方向
  const vMag = Math.max(1e-3, Math.hypot(st.vx, st.vy));
  const proSx = st.vx / vMag;
  const proSy = -st.vy / vMag;
  const rMag = Math.max(1, Math.hypot(st.x, st.y));
  const radSx = st.x / rMag;
  const radSy = -st.y / rMag;

  const armPx = 38;
  const handles: {
    id: ManeuverHandleScreenHit['handle'];
    dx: number;
    dy: number;
    ux: number;
    uy: number;
    color: string;
  }[] = [
    { id: 'prograde', dx: proSx * armPx, dy: proSy * armPx, ux: proSx, uy: proSy, color: UI_COLORS.attitudePrograde },
    { id: 'retrograde', dx: -proSx * armPx, dy: -proSy * armPx, ux: -proSx, uy: -proSy, color: UI_COLORS.attitudePrograde },
    { id: 'radialOut', dx: radSx * armPx, dy: radSy * armPx, ux: radSx, uy: radSy, color: UI_COLORS.attitudeRadial },
    { id: 'radialIn', dx: -radSx * armPx, dy: -radSy * armPx, ux: -radSx, uy: -radSy, color: UI_COLORS.attitudeRadial },
  ];

  ctx.save();
  // 外圈时间拖拽环
  ctx.strokeStyle = UI_COLORS.accentAmber;
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.arc(cx, cy, 10, 0, Math.PI * 2);
  ctx.stroke();
  outHandles.push({ handle: 'center', sx: cx, sy: cy, ux: proSx, uy: proSy });

  for (const h of handles) {
    const hx = cx + h.dx;
    const hy = cy + h.dy;
    ctx.strokeStyle = hexToRgba(h.color, 0.55);
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.moveTo(cx + h.dx * 0.28, cy + h.dy * 0.28);
    ctx.lineTo(hx, hy);
    ctx.stroke();

    ctx.fillStyle = '#0E1626';
    ctx.strokeStyle = h.color;
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.arc(hx, hy, 7, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();

    if (h.id === 'retrograde' || h.id === 'radialIn') {
      ctx.beginPath();
      ctx.moveTo(hx - 3, hy - 3);
      ctx.lineTo(hx + 3, hy + 3);
      ctx.moveTo(hx + 3, hy - 3);
      ctx.lineTo(hx - 3, hy + 3);
      ctx.stroke();
    } else {
      ctx.fillStyle = h.color;
      ctx.beginPath();
      ctx.arc(hx, hy, 2, 0, Math.PI * 2);
      ctx.fill();
    }

    outHandles.push({ handle: h.id, sx: hx, sy: hy, ux: h.ux, uy: h.uy });
  }
  ctx.restore();
}

function drawDiamond(ctx: CanvasRenderingContext2D, x: number, y: number, r: number, color: string): void {
  ctx.save();
  ctx.strokeStyle = color;
  ctx.lineWidth = 1.6;
  ctx.beginPath();
  ctx.moveTo(x, y - r);
  ctx.lineTo(x + r, y);
  ctx.lineTo(x, y + r);
  ctx.lineTo(x - r, y);
  ctx.closePath();
  ctx.stroke();
  ctx.restore();
}

function drawMapVesselIcon(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  cat: VesselData['category'],
  isActive: boolean,
  isTarget: boolean,
  timeSec: number
): void {
  const c =
    cat === 'debris'
      ? UI_COLORS.textDisabled
      : isActive
        ? UI_COLORS.accentBlue
        : UI_COLORS.textSecondary;

  ctx.save();
  ctx.translate(x, y);

  if (isActive) {
    ctx.save();
    ctx.rotate(timeSec * 0.8);
    ctx.strokeStyle = UI_COLORS.accentBlue;
    ctx.lineWidth = 1.3;
    ctx.setLineDash([3, 3]);
    ctx.beginPath();
    ctx.arc(0, 0, 13, 0, Math.PI * 2);
    ctx.stroke();
    ctx.restore();
  }

  if (isTarget) {
    ctx.strokeStyle = UI_COLORS.orbitTarget;
    ctx.lineWidth = 1.5;
    ctx.strokeRect(-11, -11, 22, 22);
  }

  ctx.strokeStyle = c;
  ctx.fillStyle = '#0B1220';
  ctx.lineWidth = 1.5;
  ctx.lineJoin = 'round';

  if (cat === 'probe') {
    ctx.fillRect(-3.5, -3.5, 7, 7);
    ctx.strokeRect(-3.5, -3.5, 7, 7);
    ctx.beginPath();
    ctx.moveTo(-8.5, 0);
    ctx.lineTo(-3.5, 0);
    ctx.moveTo(3.5, 0);
    ctx.lineTo(8.5, 0);
    ctx.stroke();
  } else if (cat === 'station') {
    ctx.beginPath();
    ctx.moveTo(0, -8);
    ctx.lineTo(0, 8);
    ctx.moveTo(-8, 0);
    ctx.lineTo(8, 0);
    ctx.stroke();
    ctx.strokeRect(-9, -4, 3.5, 8);
    ctx.strokeRect(5.5, -4, 3.5, 8);
  } else if (cat === 'lander') {
    ctx.strokeRect(-4, -5, 8, 6);
    ctx.beginPath();
    ctx.moveTo(-4, 1);
    ctx.lineTo(-7, 6);
    ctx.moveTo(4, 1);
    ctx.lineTo(7, 6);
    ctx.moveTo(0, 1);
    ctx.lineTo(0, 6);
    ctx.stroke();
  } else if (cat === 'rover') {
    ctx.strokeRect(-6, -4, 12, 5);
    ctx.beginPath();
    ctx.arc(-4, 3.5, 2.2, 0, Math.PI * 2);
    ctx.arc(4, 3.5, 2.2, 0, Math.PI * 2);
    ctx.stroke();
  } else if (cat === 'plane') {
    ctx.beginPath();
    ctx.moveTo(0, -7);
    ctx.lineTo(7, 6);
    ctx.lineTo(0, 3);
    ctx.lineTo(-7, 6);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
  } else if (cat === 'debris') {
    ctx.beginPath();
    ctx.moveTo(-4, -3);
    ctx.lineTo(5, -1);
    ctx.lineTo(1, 5);
    ctx.closePath();
    ctx.stroke();
  } else {
    // 钝锥载人飞船
    ctx.beginPath();
    ctx.moveTo(-2.5, -6);
    ctx.lineTo(2.5, -6);
    ctx.lineTo(6, 5);
    ctx.lineTo(-6, 5);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
  }

  ctx.restore();
}
