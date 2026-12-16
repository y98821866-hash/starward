import { describe, expect, it } from 'vitest';
import {
  CELESTIAL_MAP,
  EARTH_BODY,
  MOON_BODY,
  sampleBiomeAtAngle,
  sampleLandmarkAtAngle,
  sampleTerrainElevationM,
} from '../src/data/celestials';
import { ParticleSystem, computeSkyColors } from '../src/renderer/fxRenderer';
import {
  renderCelestialAndTerrain,
  renderForegroundCloudsOverVessel,
} from '../src/renderer/terrainRenderer';
import { hexToRgba, lerpHexColor } from '../src/renderer/shading';

describe('Renderer Shading, Sky Scattering & Vacuum Particle Invariants', () => {
  it('interpolates colors and computes atmospheric sky scattering accurately', () => {
    expect(lerpHexColor('#000000', '#ffffff', 0.5).toLowerCase()).toBe('#808080');
    expect(hexToRgba('#3DA5FF', 0.5)).toBe('rgba(61, 165, 255, 0.5)');

    // 地球正午海平面：亮蓝天空，星空透明
    const noonSea = computeSkyColors(EARTH_BODY, 1.0, Math.PI / 3);
    expect(noonSea.starAlpha).toBe(0);

    // 地球日出地平线：激发日出暖霞且渐显暮星
    const dawnSea = computeSkyColors(EARTH_BODY, 1.0, 0.02);
    expect(dawnSea.sunsetWarmAlpha).toBeGreaterThan(0.2);

    // 月球真空表面：深邃漆黑太空，满天繁星 starAlpha === 1
    const lunarSky = computeSkyColors(MOON_BODY, 0, Math.PI / 4);
    expect(lunarSky.starAlpha).toBe(1);
  });

  it('strictly forbids fireballs and smoke clouds during vacuum explosions (04 Art Spec Sec 10)', () => {
    const ps = new ParticleSystem();
    ps.emitExplosion({
      worldX: 0,
      worldY: 1_800_000,
      baseVx: 0,
      baseVy: 0,
      partSizeM: 3.0,
      partColors: ['#E6E9ED', '#3A3F47'],
      inVacuum: true,
    });

    const hasFireball = ps.particles.some((p) => p.kind === 'fireball');
    const hasSmoke = ps.particles.some((p) => p.kind === 'smoke');
    const hasShards = ps.particles.some((p) => p.kind === 'debrisShard');
    expect(hasFireball).toBe(false);
    expect(hasSmoke).toBe(false);
    expect(hasShards).toBe(true);

    // 对比：大气内爆炸包含火球与冲击波
    ps.clear();
    ps.emitExplosion({
      worldX: 0,
      worldY: 637_500,
      baseVx: 0,
      baseVy: 0,
      partSizeM: 3.0,
      partColors: ['#E6E9ED'],
      inVacuum: false,
    });
    expect(ps.particles.some((p) => p.kind === 'fireball')).toBe(true);
    expect(ps.particles.some((p) => p.kind === 'shockwave')).toBe(true);
  });

  it('renders multi-layer volumetric clouds on atmospheric bodies without hard ellipse wireframes and zero clouds on vacuum Moon', () => {
    const countCloudDraws = (body: typeof EARTH_BODY, altM: number, pxPerMeter: number) => {
      let radialGradCalls = 0;
      const noop = () => {};
      const grad = { addColorStop: noop };
      const ctx = new Proxy(
        {
          save: noop,
          restore: noop,
          scale: noop,
          translate: noop,
          rotate: noop,
          beginPath: noop,
          closePath: noop,
          moveTo: noop,
          lineTo: noop,
          arc: noop,
          ellipse: noop,
          rect: noop,
          fillRect: noop,
          strokeRect: noop,
          fill: noop,
          stroke: noop,
          clip: noop,
          setLineDash: noop,
          createLinearGradient: () => grad,
          createRadialGradient: () => {
            radialGradCalls++;
            return grad;
          },
        },
        {
          get(target, prop) {
            return prop in target ? (target as Record<string | symbol, unknown>)[prop] : noop;
          },
          set(target, prop, val) {
            (target as Record<string | symbol, unknown>)[prop] = val;
            return true;
          },
        }
      ) as unknown as CanvasRenderingContext2D;

      const api = {
        sampleElevationM: sampleTerrainElevationM,
        sampleBiome: sampleBiomeAtAngle,
        sampleLandmark: sampleLandmarkAtAngle,
      };
      const originX = 0;
      const originY = body.radiusM + altM;
      renderCelestialAndTerrain(ctx, {
        body,
        api,
        originX,
        originY,
        pxPerMeter,
        canvasWidthPx: 1180,
        canvasHeightPx: 820,
        sunDirX: 0.5,
        sunDirY: 0.86,
        skyHorizonColor: '#000000',
        timeSec: 12,
        quality: 'high',
      });
      const beforeFg = radialGradCalls;
      renderForegroundCloudsOverVessel(ctx, {
        body,
        api,
        originX,
        originY,
        pxPerMeter,
        canvasWidthPx: 1180,
        canvasHeightPx: 820,
        sunDirX: 0.5,
        sunDirY: 0.86,
        timeSec: 12,
      });
      return { total: radialGradCalls, fg: radialGradCalls - beforeFg };
    };

    // Earth runway view (alt 20m, high zoom 16 px/m): distant horizon cloudscape renders richly
    const earthGround = countCloudDraws(EARTH_BODY, 20, 16);
    expect(earthGround.total).toBeGreaterThan(4);
    expect(earthGround.fg).toBe(0);

    // Earth cumulus altitude (alt 1800m, zoom 0.6 px/m): world clouds + foreground pass-through veil active
    const earthCumulus = countCloudDraws(EARTH_BODY, 1800, 0.6);
    expect(earthCumulus.total).toBeGreaterThan(4);
    expect(earthCumulus.fg).toBeGreaterThan(0);

    // Moon vacuum surface, Pluto blue haze, and Jupiter gas giant: strictly zero terrestrial cumulus draws
    const moonGround = countCloudDraws(MOON_BODY, 20, 16);
    expect(moonGround.total).toBe(0);
    expect(moonGround.fg).toBe(0);

    const jupiterAtmo = countCloudDraws(CELESTIAL_MAP.jupiter, 2500, 0.5);
    expect(jupiterAtmo.total).toBe(0);
    expect(jupiterAtmo.fg).toBe(0);

    const plutoSurf = countCloudDraws(CELESTIAL_MAP.pluto, 100, 8);
    expect(plutoSurf.total).toBe(0);
    expect(plutoSurf.fg).toBe(0);

    // Earth orbital planet disc (low zoom 0.00035 px/m -> R ~ 223px): renders 3D continent coastlines with ZERO pizza-slice radial moveTo(0,0) spokes!
    let radialSpokesFromCenter = 0;
    let coastlineStrokes = 0;
    let lastMoveX = 999;
    let lastMoveY = 999;
    const noop = () => {};
    const grad = { addColorStop: noop };
    const discCtx = new Proxy(
      {
        save: noop,
        restore: noop,
        scale: noop,
        translate: noop,
        rotate: noop,
        beginPath: () => {
          lastMoveX = 999;
          lastMoveY = 999;
        },
        closePath: noop,
        moveTo: (x: number, y: number) => {
          lastMoveX = x;
          lastMoveY = y;
        },
        lineTo: noop,
        arc: () => {
          if (Math.abs(lastMoveX) < 1e-3 && Math.abs(lastMoveY) < 1e-3) {
            radialSpokesFromCenter++;
          }
        },
        ellipse: noop,
        rect: noop,
        fillRect: noop,
        strokeRect: noop,
        fill: noop,
        stroke: () => {
          coastlineStrokes++;
        },
        clip: noop,
        setLineDash: noop,
        createLinearGradient: () => grad,
        createRadialGradient: () => grad,
      },
      {
        get(target, prop) {
          return prop in target ? (target as Record<string | symbol, unknown>)[prop] : noop;
        },
        set(target, prop, val) {
          (target as Record<string | symbol, unknown>)[prop] = val;
          return true;
        },
      }
    ) as unknown as CanvasRenderingContext2D;

    renderCelestialAndTerrain(discCtx, {
      body: EARTH_BODY,
      api: {
        sampleElevationM: sampleTerrainElevationM,
        sampleBiome: sampleBiomeAtAngle,
        sampleLandmark: sampleLandmarkAtAngle,
      },
      originX: EARTH_BODY.radiusM + 6000,
      originY: 0,
      pxPerMeter: 0.00035,
      canvasWidthPx: 1180,
      canvasHeightPx: 820,
      sunDirX: 1,
      sunDirY: 0,
      skyHorizonColor: '#000000',
      timeSec: 5,
      quality: 'high',
    });

    expect(radialSpokesFromCenter).toBe(0);
    expect(coastlineStrokes).toBeGreaterThan(20);
  });
});
