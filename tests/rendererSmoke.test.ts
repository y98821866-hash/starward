import { describe, expect, it } from 'vitest';
import { EARTH_BODY, MOON_BODY } from '../src/data/celestials';
import { ParticleSystem, computeSkyColors } from '../src/renderer/fxRenderer';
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
});
