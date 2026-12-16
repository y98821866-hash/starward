import {
  AtmosphereSpec,
  CelestialBody,
  PlumeType,
} from '../types';
import { hexToRgba, lerpHexColor } from './shading';
import { getProceduralCloudAtlas } from './cloudAtlas';

// 10_特效与动画参数表.md 1.3 节：各推进剂尾焰精确配色与长度系数
const PLUME_SPECS: Record<
  PlumeType,
  { lengthFactor: number; core: string; mid: string; tail: string; tailAlpha: number }
> = {
  kerolox: { lengthFactor: 4.0, core: '#FFF6D8', mid: '#FFB04D', tail: '#FF6A2B', tailAlpha: 0 },
  methalox: { lengthFactor: 3.5, core: '#E6EEFF', mid: '#6C8CFF', tail: '#E07BFF', tailAlpha: 0 },
  aerospike: { lengthFactor: 3.0, core: '#FFF6D8', mid: '#FFB04D', tail: '#FF6A2B', tailAlpha: 0 },
  solid: { lengthFactor: 5.0, core: '#FFFFFF', mid: '#FFF4D6', tail: '#FFC24D', tailAlpha: 0.2 },
  nuclear: { lengthFactor: 6.0, core: '#FFFFFF', mid: '#FFE6F0', tail: '#FFC2DC', tailAlpha: 0 },
  ion: { lengthFactor: 8.0, core: '#E8FBFF', mid: '#5FD4FF', tail: '#2A8CCF', tailAlpha: 0 },
  hall: { lengthFactor: 6.0, core: '#EEEBFF', mid: '#9A8CFF', tail: '#5A4CDF', tailAlpha: 0 },
  jetAfterburn: { lengthFactor: 3.0, core: '#FFF6D8', mid: '#FFB04D', tail: '#FF6A2B', tailAlpha: 0 },
  jetDry: { lengthFactor: 2.2, core: 'rgba(255,255,255,0.06)', mid: 'rgba(200,225,255,0.04)', tail: 'rgba(200,225,255,0)', tailAlpha: 0 },
  propeller: { lengthFactor: 0.8, core: 'rgba(255,255,255,0.1)', mid: 'rgba(255,255,255,0.03)', tail: 'rgba(255,255,255,0)', tailAlpha: 0 },
  rcs: { lengthFactor: 1.8, core: '#FFFFFF', mid: '#E8EEF7', tail: '#9AA8BD', tailAlpha: 0 },
};

/**
 * 绘制发动机动态尾焰（严格遵循 10 文档第 1 节：流动网格渐变、海平面 15° + 3~5 马赫环、真空 70° 大扇面 + 2.7x 长度、海平面真空发动机低效抖动）
 * 局部坐标系：原点在喷管出口中心，尾焰沿 -y（屏幕下方或船尾反方向）喷出
 */
export function renderEnginePlume(
  ctx: CanvasRenderingContext2D,
  opts: {
    plumeType: PlumeType;
    exitDiameterM: number;
    throttle: number; // 0 ~ 1
    pressureAtm: number; // 1.0 海平面 -> 0.0 真空
    isVacuumOptimized?: boolean;
    timeSec: number;
  }
): void {
  if (opts.throttle <= 0.01) return;
  if (opts.plumeType === 'propeller') return;

  const spec = PLUME_SPECS[opts.plumeType] ?? PLUME_SPECS.kerolox;
  const pClamped = Math.max(0, Math.min(1, opts.pressureAtm));
  const vacFactor = 1 - pClamped;

  // 10 文档 1.2 节：节流阀线性缩放（最低 20%），真空乘 2.7，张角 15° -> 70°
  const throttleScale = 0.2 + 0.8 * opts.throttle;
  let plumeLen =
    opts.exitDiameterM * spec.lengthFactor * (1 + 1.7 * vacFactor) * throttleScale;
  const spreadDeg = 15 + 55 * Math.pow(vacFactor, 1.35);
  let swayRad = 0;

  // 真空发动机在海平面 (p > 0.5) 低效分离抖动：±4°, 6 Hz, 长度缩短 40%
  if (opts.isVacuumOptimized && pClamped > 0.5) {
    swayRad = ((4 * Math.PI) / 180) * Math.sin(opts.timeSec * Math.PI * 2 * 6);
    plumeLen *= 0.6;
  }

  // 8~12 Hz 4% 亮度与长度高频微闪
  const flicker = 1 + 0.04 * Math.sin(opts.timeSec * 62.8) * Math.cos(opts.timeSec * 41.3);
  plumeLen *= flicker;

  const halfStart = opts.exitDiameterM / 2;
  const halfEnd = halfStart + plumeLen * Math.tan((spreadDeg * Math.PI) / 360);

  ctx.save();
  ctx.scale(1, -1); // 使 -y 向下喷射与零件 +y 向上一致
  ctx.rotate(swayRad);

  if (opts.plumeType === 'jetDry') {
    // 普通喷气：半透明热浪微扰锥
    const g = ctx.createLinearGradient(0, 0, 0, -plumeLen);
    g.addColorStop(0, 'rgba(255, 220, 180, 0.14)');
    g.addColorStop(1, 'rgba(200, 230, 255, 0)');
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.moveTo(-halfStart, 0);
    ctx.lineTo(-halfStart * 1.3, -plumeLen);
    ctx.lineTo(halfStart * 1.3, -plumeLen);
    ctx.lineTo(halfStart, 0);
    ctx.closePath();
    ctx.fill();
    ctx.restore();
    return;
  }

  ctx.globalCompositeOperation = 'lighter';

  // 外焰扇面（带流动正弦边缘微浪）
  const outerGrad = ctx.createLinearGradient(0, 0, 0, -plumeLen);
  outerGrad.addColorStop(0.0, hexToRgba(spec.core, 0.92 * opts.throttle));
  outerGrad.addColorStop(0.32, hexToRgba(spec.mid, 0.72 * opts.throttle));
  outerGrad.addColorStop(0.75, hexToRgba(spec.tail, 0.35 * opts.throttle));
  outerGrad.addColorStop(1.0, hexToRgba(spec.tail, spec.tailAlpha * opts.throttle));

  ctx.fillStyle = outerGrad;
  ctx.beginPath();
  ctx.moveTo(-halfStart, 0);
  const segs = 8;
  for (let i = 1; i <= segs; i++) {
    const u = i / segs;
    const wave = Math.sin(u * 9 - opts.timeSec * 28) * 0.04 * opts.exitDiameterM * u;
    const hw = halfStart + (halfEnd - halfStart) * Math.pow(u, 0.82) * (1 - 0.18 * u * vacFactor);
    ctx.lineTo(-hw + wave, -u * plumeLen);
  }
  for (let i = segs; i >= 1; i--) {
    const u = i / segs;
    const wave = Math.cos(u * 9 - opts.timeSec * 28) * 0.04 * opts.exitDiameterM * u;
    const hw = halfStart + (halfEnd - halfStart) * Math.pow(u, 0.82) * (1 - 0.18 * u * vacFactor);
    ctx.lineTo(hw + wave, -u * plumeLen);
  }
  ctx.lineTo(halfStart, 0);
  ctx.closePath();
  ctx.fill();

  // 焰心（总长度的 35%，高亮发光核心）
  const coreLen = plumeLen * 0.35;
  const coreGrad = ctx.createLinearGradient(0, 0, 0, -coreLen);
  coreGrad.addColorStop(0, hexToRgba('#FFFFFF', 0.95 * opts.throttle));
  coreGrad.addColorStop(0.6, hexToRgba(spec.core, 0.75 * opts.throttle));
  coreGrad.addColorStop(1, hexToRgba(spec.mid, 0));
  ctx.fillStyle = coreGrad;
  ctx.beginPath();
  ctx.moveTo(-halfStart * 0.72, 0);
  ctx.quadraticCurveTo(-halfStart * 0.45, -coreLen * 0.6, 0, -coreLen);
  ctx.quadraticCurveTo(halfStart * 0.45, -coreLen * 0.6, halfStart * 0.72, 0);
  ctx.closePath();
  ctx.fill();

  // 马赫环（10 文档 1.2 节：海平面 3~5 个亮菱形 #FFFFFF，间距 1.1D，逐个缩小 15%，气压 <0.3 淡出，<0.1 消失）
  const supportsMachDiamonds =
    opts.plumeType === 'kerolox' ||
    opts.plumeType === 'methalox' ||
    opts.plumeType === 'jetAfterburn' ||
    opts.plumeType === 'aerospike';
  if (supportsMachDiamonds && pClamped > 0.1) {
    const machAlpha = Math.min(1, (pClamped - 0.1) / 0.2) * 0.78 * opts.throttle;
    const diamondCount = 4;
    const spacing = opts.exitDiameterM * 1.1 * throttleScale;
    let dScale = 1.0;
    for (let i = 0; i < diamondCount; i++) {
      const cy = -(i + 0.75) * spacing;
      if (Math.abs(cy) > plumeLen * 0.88) break;
      const dw = halfStart * 0.58 * dScale;
      const dh = spacing * 0.36 * dScale;
      ctx.fillStyle = `rgba(255, 255, 255, ${machAlpha * dScale})`;
      ctx.beginPath();
      ctx.moveTo(0, cy + dh);
      ctx.lineTo(dw, cy);
      ctx.lineTo(0, cy - dh);
      ctx.lineTo(-dw, cy);
      ctx.closePath();
      ctx.fill();
      dScale *= 0.85;
    }
  }

  ctx.restore();
}

/**
 * 绘制跨音速白色水汽锥（04 文档 3.1 节：Mach 0.94 ~ 1.08 时出现在箭体中部）
 */
export function renderTransonicVaporCone(
  ctx: CanvasRenderingContext2D,
  vesselWidthM: number,
  mach: number,
  pressureAtm: number
): void {
  if (pressureAtm < 0.08 || mach < 0.93 || mach > 1.08) return;
  const peak = 1 - Math.abs(mach - 1.0) / 0.08;
  const alpha = Math.max(0, Math.min(1, peak)) * Math.min(1, pressureAtm * 1.5) * 0.55;
  if (alpha <= 0.02) return;

  const coneW = vesselWidthM * 3.2;
  const coneL = vesselWidthM * 2.4;

  ctx.save();
  ctx.scale(1, -1);
  const g = ctx.createLinearGradient(0, coneL * 0.2, 0, -coneL * 0.8);
  g.addColorStop(0, `rgba(255, 255, 255, ${alpha})`);
  g.addColorStop(0.5, `rgba(235, 245, 255, ${alpha * 0.55})`);
  g.addColorStop(1, 'rgba(235, 245, 255, 0)');
  ctx.fillStyle = g;
  ctx.beginPath();
  ctx.moveTo(0, coneL * 0.22);
  ctx.lineTo(-coneW / 2, -coneL * 0.78);
  ctx.lineTo(coneW / 2, -coneL * 0.78);
  ctx.closePath();
  ctx.fill();
  ctx.restore();
}

/**
 * 绘制弓形再入高温激波光罩（严格遵守 04 文档 10 节禁忌与 10 文档第 3 节：光罩必须朝向速度方向！）
 * 调用时 ctx 原点位于飞船中心，尚未旋转到飞船角，直接传入速度方向角 velAngleRad
 */
export function renderReentryPlasmaSheath(
  ctx: CanvasRenderingContext2D,
  opts: {
    velAngleRad: number;
    airSpeedMS: number;
    heatingIntensity: number; // 0 ~ 1
    vesselWidthM: number;
    vesselLengthM: number;
    timeSec: number;
  }
): void {
  const intensity = opts.heatingIntensity;
  if (intensity < 0.08) return;

  let baseColor = '#8B1A00';
  if (intensity < 0.6) {
    baseColor = lerpHexColor('#8B1A00', '#FF6A2B', (intensity - 0.08) / 0.52);
  } else {
    baseColor = lerpHexColor('#FF6A2B', '#FFB46B', (intensity - 0.6) / 0.4);
  }
  const outerColor = opts.airSpeedMS > 9000 ? '#FF5FA2' : '#FF5A1F';
  const alpha = Math.min(0.85, intensity * 0.85);

  const bowRadius = opts.vesselWidthM * 0.85 + intensity * opts.vesselWidthM * 0.6;
  const wakeLen = Math.max(opts.vesselLengthM * 1.1, intensity * opts.vesselLengthM * 2.8);
  const frontThickness = Math.max(0.25, intensity * opts.vesselWidthM * 0.6);

  ctx.save();
  // 旋转使得 +x 指向真实气流迎风速度方向！
  ctx.rotate(opts.velAngleRad);
  ctx.globalCompositeOperation = 'lighter';

  const frontX = opts.vesselLengthM * 0.5 + frontThickness;
  const grad = ctx.createLinearGradient(frontX, 0, frontX - wakeLen, 0);
  grad.addColorStop(0.0, hexToRgba('#FFF4D6', alpha));
  grad.addColorStop(0.15, hexToRgba(baseColor, alpha * 0.92));
  grad.addColorStop(0.55, hexToRgba(outerColor, alpha * 0.45));
  grad.addColorStop(1.0, hexToRgba(outerColor, 0));

  const wave = Math.sin(opts.timeSec * 35) * 0.08 * bowRadius;
  ctx.fillStyle = grad;
  ctx.beginPath();
  ctx.moveTo(frontX, 0);
  ctx.quadraticCurveTo(frontX - bowRadius * 0.2, bowRadius * 1.15, frontX - wakeLen, bowRadius * 1.7 + wave);
  ctx.lineTo(frontX - wakeLen * 0.75, 0);
  ctx.lineTo(frontX - wakeLen, -bowRadius * 1.7 - wave);
  ctx.quadraticCurveTo(frontX - bowRadius * 0.2, -bowRadius * 1.15, frontX, 0);
  ctx.closePath();
  ctx.fill();
  ctx.restore();
}

export type ParticleKind =
  | 'smoke'
  | 'spark'
  | 'fireball'
  | 'shockwave'
  | 'debrisShard'
  | 'dust'
  | 'splash'
  | 'frostFlake'
  | 'cryoMist';

export interface WorldParticle {
  kind: ParticleKind;
  x: number;
  y: number;
  vx: number;
  vy: number;
  age: number;
  maxAge: number;
  sizeStart: number;
  sizeEnd: number;
  colorStart: string;
  colorEnd: string;
  alphaStart: number;
  alphaEnd: number;
  additive: boolean;
  affectedByGravity: boolean;
  rotation: number;
  rotSpeed: number;
  shardPoly?: [number, number][];
}

/**
 * 高性能世界空间粒子管理器（遵循 04 文档第 9/10 节与 05 文档第 9 节：桌面 3000 / iPad 1500 上限，真空绝无烟雾与火球！）
 */
export class ParticleSystem {
  public particles: WorldParticle[] = [];
  private maxParticles = 2400;
  private padSideFlip = 1;

  public setBudget(maxCount: number): void {
    this.maxParticles = Math.max(300, maxCount);
  }

  public clear(): void {
    this.particles.length = 0;
  }

  private push(p: WorldParticle): void {
    if (this.particles.length >= this.maxParticles) {
      // 优先淘汰最老的烟雾粒子
      const idx = this.particles.findIndex((item) => item.kind === 'smoke' || item.kind === 'cryoMist');
      if (idx >= 0) this.particles.splice(idx, 1);
      else this.particles.shift();
    }
    this.particles.push(p);
  }

  /** 发射发动机尾烟与火星（高于 25km 或无大气时绝不产生烟雾；导流槽白烟仅在喷口临近地面 <16m 时生成在地面冲击点！） */
  public emitEngineExhaust(opts: {
    worldX: number;
    worldY: number;
    dirX: number;
    dirY: number;
    vesselVx: number;
    vesselVy: number;
    atmoVx?: number;
    atmoVy?: number;
    plumeType: PlumeType;
    exitDiameterM: number;
    throttle: number;
    altitudeM: number;
    nozzleGroundAltM?: number;
    groundRadiusM?: number;
    nozzleShare?: number;
    hasAtmosphere: boolean;
    isOnPad: boolean;
    dt: number;
  }): void {
    if (opts.throttle <= 0.02) return;
    const airVx = opts.atmoVx ?? 0;
    const airVy = opts.atmoVy ?? 0;
    const share = Math.max(0.2, Math.min(1, opts.nozzleShare ?? 1));

    const rNoz = Math.max(1, Math.hypot(opts.worldX, opts.worldY));
    const upX = opts.worldX / rNoz;
    const upY = opts.worldY / rNoz;
    const tanX = upY;
    const tanY = -upX;
    const nozGroundAlt =
      opts.nozzleGroundAltM ??
      (opts.groundRadiusM ? Math.max(0, rNoz - opts.groundRadiusM) : opts.isOnPad ? 2 : 999);
    const downDot = -(opts.dirX * upX + opts.dirY * upY);

    // 1. 发射台导流槽与近地尾流冲击白烟（仅当喷口距地面 < 16m 且尾流朝向地面时，生成在【地面撞击点】向两侧贴地翻滚扩散！）
    if (opts.hasAtmosphere && nozGroundAlt < 16 && downDot > 0.35) {
      const groundFactor = Math.max(0, 1 - nozGroundAlt / 16) * downDot;
      const gR = opts.groundRadiusM ?? rNoz - nozGroundAlt;
      // 喷流沿 dirX, dirY 射向地面的交点估算
      const hitDist = nozGroundAlt / Math.max(0.35, downDot);
      const rawHitX = opts.worldX + opts.dirX * hitDist;
      const rawHitY = opts.worldY + opts.dirY * hitDist;
      const hitNorm = Math.max(1, Math.hypot(rawHitX, rawHitY));
      const groundHitX = (rawHitX / hitNorm) * (gR + 0.9);
      const groundHitY = (rawHitY / hitNorm) * (gR + 0.9);

      const rawCount = 78 * opts.throttle * groundFactor * share * opts.dt;
      const count = Math.min(
        8,
        Math.floor(rawCount + (Math.random() < rawCount % 1 ? 1 : 0))
      );
      for (let i = 0; i < count; i++) {
        this.padSideFlip = -this.padSideFlip;
        const side = this.padSideFlip;
        const spd = (14 + Math.random() * 16) * (0.55 + 0.45 * groundFactor);
        const subT = Math.random() * opts.dt;
        const pvx = airVx + tanX * side * spd + upX * (1.2 + Math.random() * 2.4);
        const pvy = airVy + tanY * side * spd + upY * (1.2 + Math.random() * 2.4);
        this.push({
          kind: 'smoke',
          x: groundHitX + tanX * side * (0.6 + Math.random() * 1.6) + pvx * subT,
          y: groundHitY + tanY * side * (0.6 + Math.random() * 1.6) + pvy * subT,
          vx: pvx,
          vy: pvy,
          age: subT,
          maxAge: 3.8 + Math.random() * 2.6,
          sizeStart: 2.2 + opts.exitDiameterM * 0.58,
          sizeEnd: 13.5 + opts.exitDiameterM * 3.8 + Math.random() * 5.5,
          colorStart: '#F7F8FA',
          colorEnd: '#CFD5DF',
          alphaStart: 0.74 * (0.48 + 0.52 * groundFactor),
          alphaEnd: 0,
          additive: false,
          affectedByGravity: false,
          rotation: Math.random() * Math.PI * 2,
          rotSpeed: (Math.random() - 0.5) * 1.15,
        });
      }
    }

    // 2. 大气层 25 km 以下连续体积尾烟柱（起点置于明亮尾焰中后段 + 亚帧轨迹插值，彻底消除断续泥点串！）
    if (
      opts.hasAtmosphere &&
      opts.altitudeM < 25_000 &&
      (opts.plumeType === 'kerolox' ||
        opts.plumeType === 'methalox' ||
        opts.plumeType === 'solid' ||
        opts.plumeType === 'aerospike' ||
        opts.plumeType === 'jetAfterburn')
    ) {
      const isSolid = opts.plumeType === 'solid';
      const isMethalox = opts.plumeType === 'methalox';
      const isJet = opts.plumeType === 'jetAfterburn';
      const altFade = Math.max(0.15, 1 - opts.altitudeM / 25_000);
      const rate = (isSolid ? 86 : isJet ? 72 : isMethalox ? 48 : 68) * opts.throttle * share;
      const expected = rate * opts.dt;
      const count = Math.min(
        14,
        Math.floor(expected + (Math.random() < expected % 1 ? 1 : 0))
      );

      // 尾烟凝结起点位于喷管外明亮焰心之后，避免盖在喷口金属圈上
      const flameLeadM = opts.exitDiameterM * (1.35 + 1.15 * opts.throttle);
      const baseSpawnX = opts.worldX + opts.dirX * flameLeadM;
      const baseSpawnY = opts.worldY + opts.dirY * flameLeadM;
      const perpJetX = -opts.dirY;
      const perpJetY = opts.dirX;

      for (let i = 0; i < count; i++) {
        const subT = ((i + Math.random() * 0.85) / Math.max(1, count)) * opts.dt;
        const jetSpd = (isSolid ? 28 : isJet ? 18 : 22) * (0.55 + 0.45 * opts.throttle);
        const lateralJitter = (Math.random() - 0.5) * (isJet ? 1.4 + opts.exitDiameterM * 0.5 : 2.6 + opts.exitDiameterM * 0.85);
        const inheritFactor = isJet ? 0.42 : 0.26;
        let pvx =
          airVx +
          (opts.vesselVx - airVx) * inheritFactor +
          opts.dirX * jetSpd +
          perpJetX * lateralJitter;
        let pvy =
          airVy +
          (opts.vesselVy - airVy) * inheritFactor +
          opts.dirY * jetSpd +
          perpJetY * lateralJitter;

        let sx =
          baseSpawnX +
          perpJetX * (Math.random() - 0.5) * opts.exitDiameterM * 0.45 +
          (pvx - opts.vesselVx) * subT;
        let sy =
          baseSpawnY +
          perpJetY * (Math.random() - 0.5) * opts.exitDiameterM * 0.45 +
          (pvy - opts.vesselVy) * subT;

        // 若刚离地时火焰尾端触及地面，自动抬回地表之上并转为左右贴地扩散，绝不钻进地下泥土！
        if (opts.groundRadiusM) {
          const sr = Math.hypot(sx, sy);
          const floorR = opts.groundRadiusM + 0.6;
          if (sr < floorR && sr > 1) {
            const snx = sx / sr;
            const sny = sy / sr;
            sx = snx * floorR;
            sy = sny * floorR;
            const vDown = pvx * snx + pvy * sny;
            if (vDown < 0) {
              const side = Math.random() < 0.5 ? -1 : 1;
              pvx = pvx - snx * vDown + sny * side * Math.abs(vDown) * 0.65;
              pvy = pvy - sny * vDown - snx * side * Math.abs(vDown) * 0.65;
            }
          }
        }

        this.push({
          kind: 'smoke',
          x: sx,
          y: sy,
          vx: pvx,
          vy: pvy,
          age: subT * 0.5,
          maxAge: isSolid ? 5.5 + Math.random() * 2.5 : isJet ? 2.1 + Math.random() * 1.1 : isMethalox ? 2.6 + Math.random() * 1.4 : 4.4 + Math.random() * 2.2,
          sizeStart: Math.max(0.85, opts.exitDiameterM * (isSolid ? 1.35 : isJet ? 1.05 : 1.12)),
          sizeEnd: Math.max(3.6, opts.exitDiameterM * (isSolid ? 7.8 : isJet ? 4.4 : isMethalox ? 4.6 : 6.4)),
          colorStart: isSolid ? '#FAF7F0' : isMethalox ? '#EFF5FF' : '#F2F0EA',
          colorEnd: isSolid ? '#CFCBC2' : isMethalox ? '#CBD6E6' : '#C8CFD9',
          alphaStart: (isSolid ? 0.76 : isJet ? 0.34 : isMethalox ? 0.34 : 0.56) * altFade,
          alphaEnd: 0,
          additive: false,
          affectedByGravity: false,
          rotation: Math.random() * 6.28,
          rotSpeed: (Math.random() - 0.5) * 0.95,
        });
      }
    }

    // 固体助推器夹带火星（大气与真空中均有）
    if (opts.plumeType === 'solid') {
      const sc = Math.floor(25 * opts.dt + (Math.random() < 0.4 ? 1 : 0));
      for (let i = 0; i < sc; i++) {
        const spread = (Math.random() - 0.5) * 0.5;
        const cs = Math.cos(spread);
        const sn = Math.sin(spread);
        const dx = opts.dirX * cs - opts.dirY * sn;
        const dy = opts.dirX * sn + opts.dirY * cs;
        this.push({
          kind: 'spark',
          x: opts.worldX,
          y: opts.worldY,
          vx: opts.vesselVx + dx * (45 + Math.random() * 25),
          vy: opts.vesselVy + dy * (45 + Math.random() * 25),
          age: 0,
          maxAge: 0.5 + Math.random() * 0.6,
          sizeStart: 0.16,
          sizeEnd: 0.04,
          colorStart: '#FFE9A8',
          colorEnd: '#FF6A00',
          alphaStart: 0.95,
          alphaEnd: 0,
          additive: true,
          affectedByGravity: false,
          rotation: 0,
          rotSpeed: 0,
        });
      }
    }
  }

  /** 发射台低温白雾或起飞脱落冰屑（10 文档第 2 节） */
  public emitCryoMistOrFrost(
    worldX: number,
    worldY: number,
    downX: number,
    downY: number,
    isLiftoffFlakes: boolean,
    dt: number,
    baseVx = 0,
    baseVy = 0
  ): void {
    const rate = isLiftoffFlakes ? 16 : 6;
    if (Math.random() > rate * dt) return;
    if (isLiftoffFlakes) {
      this.push({
        kind: 'frostFlake',
        x: worldX + (Math.random() - 0.5) * 1.5,
        y: worldY + (Math.random() - 0.5) * 2.5,
        vx: baseVx + downX * (2 + Math.random() * 3),
        vy: baseVy + downY * (2 + Math.random() * 3),
        age: 0,
        maxAge: 2.2,
        sizeStart: 0.18,
        sizeEnd: 0.08,
        colorStart: '#FFFFFF',
        colorEnd: '#DCEAF2',
        alphaStart: 0.88,
        alphaEnd: 0,
        additive: false,
        affectedByGravity: true,
        rotation: Math.random() * 6,
        rotSpeed: (Math.random() - 0.5) * 4,
      });
    } else {
      this.push({
        kind: 'cryoMist',
        x: worldX + (Math.random() - 0.5) * 1.4,
        y: worldY + (Math.random() - 0.5) * 2.0,
        vx: baseVx + downX * 1.1 + (Math.random() - 0.5) * 0.4,
        vy: baseVy + downY * 1.1 + (Math.random() - 0.5) * 0.4,
        age: 0,
        maxAge: 3.8,
        sizeStart: 0.5,
        sizeEnd: 2.8,
        colorStart: '#F4F8FB',
        colorEnd: '#E8EEF7',
        alphaStart: 0.34,
        alphaEnd: 0,
        additive: false,
        affectedByGravity: false,
        rotation: 0,
        rotSpeed: 0,
      });
    }
  }

  /** 着陆扬尘或钻机粉尘（无大气天体沿抛物线落回地面，不悬浮！） */
  public emitSurfaceDust(opts: {
    worldX: number;
    worldY: number;
    upX: number;
    upY: number;
    surfaceColor: string;
    inVacuum: boolean;
    intensity: number;
    dt: number;
    baseVx?: number;
    baseVy?: number;
  }): void {
    const count = Math.floor(45 * opts.intensity * opts.dt + (Math.random() < 0.5 ? 1 : 0));
    const tanX = opts.upY;
    const tanY = -opts.upX;
    const bvx = opts.baseVx ?? 0;
    const bvy = opts.baseVy ?? 0;
    for (let i = 0; i < count; i++) {
      const side = Math.random() < 0.5 ? -1 : 1;
      const spd = 8 + Math.random() * 12;
      this.push({
        kind: 'dust',
        x: opts.worldX,
        y: opts.worldY,
        vx: bvx + tanX * side * spd + opts.upX * (opts.inVacuum ? 3.5 : 1.5),
        vy: bvy + tanY * side * spd + opts.upY * (opts.inVacuum ? 3.5 : 1.5),
        age: 0,
        maxAge: opts.inVacuum ? 1.2 : 2.8,
        sizeStart: opts.inVacuum ? 0.35 : 0.9,
        sizeEnd: opts.inVacuum ? 0.55 : 4.8,
        colorStart: opts.surfaceColor,
        colorEnd: opts.surfaceColor,
        alphaStart: 0.62,
        alphaEnd: 0,
        additive: false,
        affectedByGravity: opts.inVacuum,
        rotation: 0,
        rotSpeed: 0,
      });
    }
  }

  /** 分离器释放白烟与火花 */
  public emitStageSeparation(worldX: number, worldY: number, baseVx: number, baseVy: number, inVacuum: boolean): void {
    for (let i = 0; i < 18; i++) {
      const ang = (i / 18) * Math.PI * 2 + Math.random() * 0.2;
      const spd = 4 + Math.random() * 6;
      this.push({
        kind: inVacuum ? 'spark' : 'smoke',
        x: worldX,
        y: worldY,
        vx: baseVx + Math.cos(ang) * spd,
        vy: baseVy + Math.sin(ang) * spd,
        age: 0,
        maxAge: inVacuum ? 0.55 : 1.3,
        sizeStart: 0.25,
        sizeEnd: inVacuum ? 0.08 : 1.4,
        colorStart: '#FFFFFF',
        colorEnd: '#D9E2EC',
        alphaStart: 0.72,
        alphaEnd: 0,
        additive: inVacuum,
        affectedByGravity: false,
        rotation: 0,
        rotSpeed: 0,
      });
    }
  }

  /** 海面溅落水花（10 文档第 2 节） */
  public emitSplashdown(worldX: number, worldY: number, upX: number, upY: number): void {
    const tanX = upY;
    const tanY = -upX;
    for (let i = 0; i < 30; i++) {
      const spread = (Math.random() - 0.5) * 1.3;
      const spd = 9 + Math.random() * 12;
      this.push({
        kind: 'splash',
        x: worldX,
        y: worldY,
        vx: (upX * Math.cos(spread) + tanX * Math.sin(spread)) * spd,
        vy: (upY * Math.cos(spread) + tanY * Math.sin(spread)) * spd,
        age: 0,
        maxAge: 0.9 + Math.random() * 0.6,
        sizeStart: 0.32,
        sizeEnd: 0.85,
        colorStart: '#E8F6FF',
        colorEnd: '#7EC8F2',
        alphaStart: 0.9,
        alphaEnd: 0,
        additive: false,
        affectedByGravity: true,
        rotation: 0,
        rotSpeed: 0,
      });
    }
  }

  /**
   * 零件爆炸（严格遵守 04 文档 4.1/4.2 & 10 节禁忌：
   * - 大气内：闪光 + 火球 + 黑灰烟团 + 冲击波环 + 原零件颜色多边形切块碎片！
   * - 真空中：绝不画火球和烟团！只有闪光、火星和按惯性飞散的原色切块碎片！）
   */
  public emitExplosion(opts: {
    worldX: number;
    worldY: number;
    baseVx: number;
    baseVy: number;
    partSizeM: number;
    partColors: string[];
    inVacuum: boolean;
  }): void {
    const sz = Math.max(0.8, opts.partSizeM);

    if (!opts.inVacuum) {
      this.push({
        kind: 'fireball',
        x: opts.worldX,
        y: opts.worldY,
        vx: opts.baseVx * 0.3,
        vy: opts.baseVy * 0.3,
        age: 0,
        maxAge: 0.65,
        sizeStart: sz * 0.35,
        sizeEnd: sz * 2.6,
        colorStart: '#FFF6D8',
        colorEnd: '#8B1A00',
        alphaStart: 0.96,
        alphaEnd: 0,
        additive: true,
        affectedByGravity: false,
        rotation: 0,
        rotSpeed: 0,
      });

      this.push({
        kind: 'shockwave',
        x: opts.worldX,
        y: opts.worldY,
        vx: 0,
        vy: 0,
        age: 0,
        maxAge: 0.42,
        sizeStart: sz * 0.2,
        sizeEnd: sz * 6.0,
        colorStart: '#FFFFFF',
        colorEnd: '#FFFFFF',
        alphaStart: 0.45,
        alphaEnd: 0,
        additive: true,
        affectedByGravity: false,
        rotation: 0,
        rotSpeed: 0,
      });

      for (let i = 0; i < 12; i++) {
        const ang = Math.random() * Math.PI * 2;
        const spd = 2 + Math.random() * 6;
        this.push({
          kind: 'smoke',
          x: opts.worldX + Math.cos(ang) * sz * 0.3,
          y: opts.worldY + Math.sin(ang) * sz * 0.3,
          vx: opts.baseVx * 0.2 + Math.cos(ang) * spd,
          vy: opts.baseVy * 0.2 + Math.sin(ang) * spd,
          age: 0,
          maxAge: 3.0 + Math.random() * 2.0,
          sizeStart: sz * 0.9,
          sizeEnd: sz * 2.9,
          colorStart: '#3A3330',
          colorEnd: '#6E6862',
          alphaStart: 0.8,
          alphaEnd: 0,
          additive: false,
          affectedByGravity: false,
          rotation: Math.random() * 6,
          rotSpeed: (Math.random() - 0.5) * 1.2,
        });
      }
    }

    // 火星（大气与真空均有）
    for (let i = 0; i < 36; i++) {
      const ang = Math.random() * Math.PI * 2;
      const spd = 18 + Math.random() * 42;
      this.push({
        kind: 'spark',
        x: opts.worldX,
        y: opts.worldY,
        vx: opts.baseVx + Math.cos(ang) * spd,
        vy: opts.baseVy + Math.sin(ang) * spd,
        age: 0,
        maxAge: 0.5 + Math.random() * 1.0,
        sizeStart: 0.14,
        sizeEnd: 0.04,
        colorStart: '#FFE9A8',
        colorEnd: '#FF6A00',
        alphaStart: 0.95,
        alphaEnd: 0,
        additive: true,
        affectedByGravity: false,
        rotation: 0,
        rotSpeed: 0,
      });
    }

    // 零件原色切块多边形碎片 (4~6 块)
    const colors = opts.partColors.length > 0 ? opts.partColors : ['#E6E9ED', '#B7BFC8', '#3A3F47'];
    for (let i = 0; i < 6; i++) {
      const ang = (i / 6) * Math.PI * 2 + Math.random() * 0.5;
      const spd = 6 + Math.random() * 18;
      const rShard = sz * (0.18 + Math.random() * 0.2);
      const col = colors[i % colors.length];
      this.push({
        kind: 'debrisShard',
        x: opts.worldX,
        y: opts.worldY,
        vx: opts.baseVx + Math.cos(ang) * spd,
        vy: opts.baseVy + Math.sin(ang) * spd,
        age: 0,
        maxAge: 6 + Math.random() * 6,
        sizeStart: rShard,
        sizeEnd: rShard,
        colorStart: col,
        colorEnd: col,
        alphaStart: 1.0,
        alphaEnd: 0,
        additive: false,
        affectedByGravity: true,
        rotation: Math.random() * 6,
        rotSpeed: (Math.random() - 0.5) * 9,
        shardPoly: [
          [-rShard, -rShard * 0.6],
          [rShard * 0.9, -rShard * 0.4],
          [rShard * 0.4, rShard * 0.85],
          [-rShard * 0.7, rShard * 0.5],
        ],
      });
    }
  }

  public step(
    dt: number,
    gravX: number,
    gravY: number,
    hasAtmosphere: boolean,
    atmoVx = 0,
    atmoVy = 0,
    groundRadiusM?: number
  ): void {
    for (let i = this.particles.length - 1; i >= 0; i--) {
      const p = this.particles[i];
      p.age += dt;
      if (p.age >= p.maxAge) {
        this.particles.splice(i, 1);
        continue;
      }
      if (p.affectedByGravity) {
        p.vx += gravX * dt;
        p.vy += gravY * dt;
      }
      if (hasAtmosphere && (p.kind === 'spark' || p.kind === 'smoke' || p.kind === 'cryoMist' || p.kind === 'dust')) {
        const drag = p.kind === 'smoke' || p.kind === 'cryoMist' ? 0.85 : 0.45;
        const damp = Math.max(0, 1 - drag * dt);
        p.vx = atmoVx + (p.vx - atmoVx) * damp;
        p.vy = atmoVy + (p.vy - atmoVy) * damp;
      }
      p.x += p.vx * dt;
      p.y += p.vy * dt;

      // 地表阻挡与贴地气流偏转：杜绝任何尾烟、火花或扬尘穿透绿草地钻进地下泥土层！
      if (groundRadiusM && groundRadiusM > 0) {
        const rP = Math.hypot(p.x, p.y);
        const u = Math.min(1, p.age / Math.max(0.01, p.maxAge));
        const curSize = p.sizeStart + (p.sizeEnd - p.sizeStart) * u;
        const floorR = groundRadiusM + Math.max(0.12, curSize * 0.16);
        if (rP < floorR && rP > 1) {
          const nx = p.x / rP;
          const ny = p.y / rP;
          p.x = nx * floorR;
          p.y = ny * floorR;
          const vRad = p.vx * nx + p.vy * ny;
          if (vRad < 0) {
            const tx = ny;
            const ty = -nx;
            const vTan = p.vx * tx + p.vy * ty;
            const spreadDir = Math.abs(vTan) > 0.4 ? Math.sign(vTan) : i % 2 === 0 ? 1 : -1;
            const deflectedTan = vTan + spreadDir * Math.abs(vRad) * 0.55;
            p.vx = tx * deflectedTan + nx * 0.35;
            p.vy = ty * deflectedTan + ny * 0.35;
          }
        }
      }

      p.rotation += p.rotSpeed * dt;
    }
  }

  /** 使用浮动原点 (originX, originY) 渲染所有粒子 */
  public render(
    ctx: CanvasRenderingContext2D,
    originX: number,
    originY: number,
    pxPerMeter: number
  ): void {
    const atlas = getProceduralCloudAtlas();
    const smokeSprites = atlas?.smokePuffs ?? null;

    for (const p of this.particles) {
      const u = p.age / p.maxAge;
      const isVolumetricCloudlet = p.kind === 'smoke' || p.kind === 'cryoMist' || p.kind === 'dust';
      // 真实湍流射流初段快速卷吸膨胀曲线 R(t) ~ 1 - (1-u)^2.1，使尾烟迅速衔接成连续翻滚的云柱而非断续圆点串
      const sizeU = isVolumetricCloudlet ? 1 - Math.pow(Math.max(0, 1 - u), 2.1) : u;
      const size = p.sizeStart + (p.sizeEnd - p.sizeStart) * sizeU;
      if (size * pxPerMeter < 0.6) continue;
      const alphaFade = isVolumetricCloudlet ? Math.pow(Math.max(0, 1 - u), 1.25) : 1 - u;
      const alpha = p.alphaEnd + (p.alphaStart - p.alphaEnd) * alphaFade;
      const col = p.colorStart === p.colorEnd ? p.colorStart : lerpHexColor(p.colorStart, p.colorEnd, u);

      const rx = p.x - originX;
      const ry = -(p.y - originY); // 屏幕 +y 向下

      ctx.save();
      if (p.additive) ctx.globalCompositeOperation = 'lighter';

      if (p.kind === 'shockwave') {
        ctx.strokeStyle = hexToRgba(col, alpha);
        ctx.lineWidth = Math.max(2 / pxPerMeter, size * 0.06);
        ctx.beginPath();
        ctx.arc(rx, ry, size, 0, Math.PI * 2);
        ctx.stroke();
      } else if (p.kind === 'debrisShard' && p.shardPoly) {
        ctx.translate(rx, ry);
        ctx.rotate(p.rotation);
        ctx.fillStyle = hexToRgba(col, alpha);
        ctx.beginPath();
        p.shardPoly.forEach(([sx, sy], idx) => (idx === 0 ? ctx.moveTo(sx, sy) : ctx.lineTo(sx, sy)));
        ctx.closePath();
        ctx.fill();
      } else if (isVolumetricCloudlet && smokeSprites && smokeSprites.length > 0) {
        const variantIdx = Math.floor(Math.abs(p.sizeEnd * 37.3 + p.maxAge * 19.7)) % smokeSprites.length;
        const sp = smokeSprites[variantIdx];
        const drawDiam = size * 2.45;
        let physScale = pxPerMeter;
        if (typeof ctx.getTransform === 'function') {
          const m = ctx.getTransform();
          if (m && typeof m.a === 'number' && typeof m.b === 'number') {
            physScale = Math.max(pxPerMeter, Math.hypot(m.a, m.b));
          }
        }
        const logicDiamPx = drawDiam * pxPerMeter;
        const physDiamPx = drawDiam * physScale;
        // 严防高倍特写下膨胀到 >650px 的老烟团被过度拉伸放大成巨型白斑（超大扩散烟团在现实中自然消散淡出）
        if (logicDiamPx > 760) {
          ctx.restore();
          continue;
        }
        const overExpandFade = logicDiamPx > 380 ? Math.max(0, 1 - (logicDiamPx - 380) / 380) : 1;
        const mipIdx: 0 | 1 | 2 = physDiamPx < 96 ? 0 : physDiamPx < 210 ? 1 : 2;
        const mipLevels = sp.getMip(mipIdx).levels;

        // 解析粒子当前颜色感知亮度 -> 映射为白点疏密度等级 (爆炸黑烟稀疏微点，蒸汽白烟浓密白点并随冷却渐疏)
        let colLum = 0.85;
        if (col.startsWith('#') && col.length >= 7) {
          const cr = parseInt(col.slice(1, 3), 16) / 255;
          const cg = parseInt(col.slice(3, 5), 16) / 255;
          const cb = parseInt(col.slice(5, 7), 16) / 255;
          colLum = 0.299 * cr + 0.587 * cg + 0.114 * cb;
        }
        const effectiveLum = p.kind === 'dust' ? Math.min(0.45, colLum) : colLum * (1 - u * 0.24);
        const maxIdx = mipLevels.length - 1;
        const lvlPos = Math.max(0, Math.min(maxIdx, ((effectiveLum - 0.16) / 0.78) * maxIdx));
        const loIdx = Math.floor(lvlPos);
        const hiIdx = Math.min(maxIdx, loIdx + 1);
        const frac = lvlPos - loIdx;
        const baseA = Math.min(1, alpha * 1.15 * overExpandFade);

        ctx.translate(rx, ry);
        ctx.rotate(p.rotation);
        if (hiIdx === loIdx || frac < 0.02) {
          ctx.globalAlpha = baseA;
          ctx.drawImage(mipLevels[loIdx], -drawDiam * 0.5, -drawDiam * 0.5, drawDiam, drawDiam);
        } else if (frac > 0.98) {
          ctx.globalAlpha = baseA;
          ctx.drawImage(mipLevels[hiIdx], -drawDiam * 0.5, -drawDiam * 0.5, drawDiam, drawDiam);
        } else {
          ctx.globalAlpha = baseA * (1 - frac);
          ctx.drawImage(mipLevels[loIdx], -drawDiam * 0.5, -drawDiam * 0.5, drawDiam, drawDiam);
          ctx.globalAlpha = baseA * frac;
          ctx.drawImage(mipLevels[hiIdx], -drawDiam * 0.5, -drawDiam * 0.5, drawDiam, drawDiam);
        }
      } else {
        const grad = ctx.createRadialGradient(rx, ry, size * 0.1, rx, ry, size);
        grad.addColorStop(0, hexToRgba(col, alpha));
        grad.addColorStop(1, hexToRgba(col, 0));
        ctx.fillStyle = grad;
        ctx.beginPath();
        ctx.arc(rx, ry, size, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.restore();
    }
  }
}

/**
 * 按大气压插值计算当前天空地平线色、天顶色与星空不透明度（04 文档 5.1~5.3 节 & 10 文档第 4 节）
 */
export function computeSkyColors(
  body: CelestialBody,
  pressureAtm: number,
  sunElevationRad: number
): { horizonColor: string; zenithColor: string; starAlpha: number; sunsetWarmAlpha: number } {
  if (!body.atmosphere || pressureAtm <= 1e-6) {
    return {
      horizonColor: '#03050C',
      zenithColor: '#02030A',
      starAlpha: 1.0,
      sunsetWarmAlpha: 0,
    };
  }

  const atmo: AtmosphereSpec = body.atmosphere;
  const pRatio = Math.max(0, Math.min(1, pressureAtm / Math.max(1e-4, atmo.seaLevelPressureAtm)));

  // 默认地球大气天空曲线（若天体自定义 skyStops 则使用自定义曲线）
  const stops =
    atmo.skyStops && atmo.skyStops.length >= 2
      ? atmo.skyStops
      : [
          { pressureRatio: 1.0, horizonColor: '#7EC8F2', zenithColor: '#3E8FD6' },
          { pressureRatio: 0.08, horizonColor: '#4A8FD0', zenithColor: '#2E6DB8' },
          { pressureRatio: 0.002, horizonColor: '#1E4A8A', zenithColor: '#142E63' },
          { pressureRatio: 0.0, horizonColor: '#02030A', zenithColor: '#02030A' },
        ];

  let horizonColor = stops[stops.length - 1].horizonColor;
  let zenithColor = stops[stops.length - 1].zenithColor;
  for (let i = 0; i < stops.length - 1; i++) {
    const hi = stops[i];
    const lo = stops[i + 1];
    if (pRatio <= hi.pressureRatio && pRatio >= lo.pressureRatio) {
      const span = Math.max(1e-6, hi.pressureRatio - lo.pressureRatio);
      const t = (hi.pressureRatio - pRatio) / span;
      horizonColor = lerpHexColor(hi.horizonColor, lo.horizonColor, t);
      zenithColor = lerpHexColor(hi.zenithColor, lo.zenithColor, t);
      break;
    }
  }

  // 昼夜亮度调节：太阳低于地平线时天空过渡到夜空 #0A1430 / #040816
  const sunDeg = (sunElevationRad * 180) / Math.PI;
  const dayFactor = Math.max(0, Math.min(1, (sunDeg + 8) / 18));
  horizonColor = lerpHexColor('#0A1430', horizonColor, dayFactor);
  zenithColor = lerpHexColor('#040816', zenithColor, dayFactor);

  // 日出日落暖色带：太阳高度角在 -6° ~ +10° 之间时最强
  let sunsetWarmAlpha = 0;
  if (sunDeg > -7 && sunDeg < 12) {
    sunsetWarmAlpha = (1 - Math.abs(sunDeg - 1.5) / 9.5) * Math.min(1, pRatio * 3);
    sunsetWarmAlpha = Math.max(0, Math.min(0.75, sunsetWarmAlpha));
  }

  // 星空不透明度：10 文档第 4 节 1 - P / 0.01，夜间地面也可见星空
  const pressureStarAlpha = Math.max(0, Math.min(1, 1 - pressureAtm / 0.012));
  const nightStarAlpha = (1 - dayFactor) * 0.88;
  const starAlpha = Math.max(pressureStarAlpha, nightStarAlpha);

  return { horizonColor, zenithColor, starAlpha, sunsetWarmAlpha };
}

/** 绘制三层视差星空与柔和银河带（04 文档 5.3 节） */
export function renderStarfield(
  ctx: CanvasRenderingContext2D,
  canvasW: number,
  canvasH: number,
  cameraAngleRad: number,
  alpha: number,
  showMilkyWay = false
): void {
  if (alpha <= 0.02) return;
  ctx.save();
  ctx.globalAlpha *= alpha;

  if (showMilkyWay) {
    ctx.save();
    ctx.translate(canvasW * 0.5, canvasH * 0.5);
    ctx.rotate(-0.42 - cameraAngleRad * 0.15);
    const mg = ctx.createLinearGradient(0, -canvasH * 0.22, 0, canvasH * 0.22);
    mg.addColorStop(0, 'rgba(35, 55, 95, 0)');
    mg.addColorStop(0.5, 'rgba(65, 95, 150, 0.16)');
    mg.addColorStop(1, 'rgba(35, 55, 95, 0)');
    ctx.fillStyle = mg;
    ctx.fillRect(-canvasW, -canvasH * 0.22, canvasW * 2, canvasH * 0.44);
    ctx.restore();
  }

  const layers = [
    { count: 90, size: 1.0, brightness: 0.42, parallax: 0.08 },
    { count: 55, size: 1.5, brightness: 0.68, parallax: 0.16 },
    { count: 22, size: 2.2, brightness: 0.95, parallax: 0.26 },
  ];

  let seed = 918273;
  for (let li = 0; li < layers.length; li++) {
    const layer = layers[li];
    const shiftX = ((cameraAngleRad * 400 * layer.parallax) % canvasW + canvasW) % canvasW;
    for (let i = 0; i < layer.count; i++) {
      seed = (seed * 16807) % 2147483647;
      const sx = ((seed % 10000) / 10000 * canvasW + shiftX) % canvasW;
      seed = (seed * 16807) % 2147483647;
      const sy = ((seed % 10000) / 10000) * canvasH;

      ctx.fillStyle = `rgba(232, 238, 247, ${layer.brightness})`;
      ctx.beginPath();
      ctx.arc(sx, sy, layer.size, 0, Math.PI * 2);
      ctx.fill();

      // 最亮星带微十字星芒
      if (li === 2 && i % 4 === 0) {
        ctx.strokeStyle = 'rgba(232, 238, 247, 0.45)';
        ctx.lineWidth = 1;
        ctx.beginPath();
        ctx.moveTo(sx - 5, sy);
        ctx.lineTo(sx + 5, sy);
        ctx.moveTo(sx, sy - 5);
        ctx.lineTo(sx, sy + 5);
        ctx.stroke();
      }
    }
  }

  ctx.restore();
}
