import { describe, it, expect } from 'vitest';
import {
  ALL_CELESTIAL_BODIES,
  CELESTIAL_MAP,
  EARTH_BODY,
  EASTER_EGGS,
  MARS_BODY,
  MOON_BODY,
  sampleBiomeAtAngle,
  sampleTerrainElevationM,
} from '../src/data/celestials';

describe('26 Celestial Bodies, 67 Earth Biomes, 45 Earth Landmarks, & Periodic Terrain Profile Audit', () => {
  it('contains all 26 solar system bodies and 8 easter eggs with <=28-char Chinese landmark taglines', () => {
    expect(ALL_CELESTIAL_BODIES.length).toBe(26);
    expect(EASTER_EGGS.length).toBe(8);

    expect(EARTH_BODY.biomes.length).toBe(67);
    expect(EARTH_BODY.landmarks.length).toBe(45);
    expect(MOON_BODY.biomes.length).toBe(20);
    expect(MARS_BODY.biomes.length).toBe(18);

    for (const body of ALL_CELESTIAL_BODIES) {
      expect(CELESTIAL_MAP[body.id]).toBe(body);
      // Verify 0..360 seamless biome coverage
      expect(body.biomes[0].startDeg).toBeCloseTo(0, 4);
      expect(body.biomes[body.biomes.length - 1].endDeg).toBeCloseTo(360, 4);
      for (let i = 1; i < body.biomes.length; i++) {
        expect(body.biomes[i].startDeg).toBeCloseTo(body.biomes[i - 1].endDeg, 4);
      }

      // 01 Spec 6.4: Landmark tagline <= 28 Chinese chars
      for (const lm of body.landmarks) {
        expect(
          lm.taglineZh.length,
          `${body.id}:${lm.id} tagline "${lm.taglineZh}"`
        ).toBeLessThanOrEqual(28);
      }
    }
  });

  it('guarantees strict 0 / 2PI periodic closure without cliffs and flat spaceport launchpad', () => {
    for (const body of ALL_CELESTIAL_BODIES) {
      const h0 = sampleTerrainElevationM(body, 0);
      const h2Pi = sampleTerrainElevationM(body, Math.PI * 2);
      expect(Math.abs(h0 - h2Pi), `${body.id} 0 vs 2PI seamless closure`).toBeLessThan(1e-4);

      const hJustBefore = sampleTerrainElevationM(body, Math.PI * 2 - 1e-5);
      expect(Math.abs(h0 - hJustBefore), `${body.id} across 360->0 boundary`).toBeLessThan(15);
    }

    // Spaceport launchpad around 0.5 deg must be flat (~12m) for stable rocket spawning
    const padA = sampleTerrainElevationM(EARTH_BODY, (0.49 * Math.PI) / 180);
    const padB = sampleTerrainElevationM(EARTH_BODY, (0.51 * Math.PI) / 180);
    expect(Math.abs(padA - padB)).toBeLessThan(0.1);
    expect(sampleBiomeAtAngle(EARTH_BODY, (0.5 * Math.PI) / 180).category).toBe('spaceport');
  });

  it('hits iconic landmark elevations accurately: Mount Everest (~8848m), Challenger Deep (~-10994m), Olympus Mons (~21900m)', () => {
    // Scan Mount Everest (34.0..36.0 deg)
    let everestPeak = -Infinity;
    for (let deg = 34.0; deg <= 36.0; deg += 0.005) {
      everestPeak = Math.max(everestPeak, sampleTerrainElevationM(EARTH_BODY, (deg * Math.PI) / 180));
    }
    expect(everestPeak).toBeGreaterThan(8750);
    expect(everestPeak).toBeLessThan(8950);

    // Scan Mariana Trench Challenger Deep (166..169 deg)
    let marianaMin = Infinity;
    for (let deg = 166.0; deg <= 169.0; deg += 0.01) {
      marianaMin = Math.min(marianaMin, sampleTerrainElevationM(EARTH_BODY, (deg * Math.PI) / 180));
    }
    expect(marianaMin).toBeLessThan(-10600);
    expect(marianaMin).toBeGreaterThan(-11300);

    // Scan Mars Olympus Mons (165..195 deg)
    let olympusPeak = -Infinity;
    for (let deg = 165.0; deg <= 195.0; deg += 0.05) {
      olympusPeak = Math.max(olympusPeak, sampleTerrainElevationM(MARS_BODY, (deg * Math.PI) / 180));
    }
    expect(olympusPeak).toBeGreaterThan(21200);
    expect(olympusPeak).toBeLessThan(22600);
  });
});
