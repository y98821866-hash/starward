import { describe, it, expect } from 'vitest';
import {
  stateToOrbit,
  orbitToState,
  sampleOrbitPoints,
  computeManeuverOrbit,
  getCelestialWorldState,
} from '../src/engine/orbit';
import { CelestialBody } from '../src/types';

const MOCK_EARTH: CelestialBody = {
  id: 'earth',
  nameZh: '地球',
  nameEn: 'Earth',
  priority: 'A',
  kind: 'terrestrial',
  parentId: 'sun',
  themeColor: '#5FB4FF',
  radiusM: 637_000,
  heightScaleK: 1,
  surfaceGravityMS2: 9.80665,
  mu: 9.80665 * 637_000 * 637_000,
  soiRadiusM: 84_000_000,
  rotationPeriodSec: 21600,
  seaLevelM: 0,
  orbit: {
    semiMajorAxisM: 14_960_000_000,
    eccentricity: 0.0167,
    argOfPeriapsisRad: 0,
    meanAnomalyAtEpochRad: 0,
  },
  titleDisplayAltitudeM: 25_000,
  highSpaceAltitudeM: 250_000,
  atmosphere: null,
  craterProfile: 'none',
  biomes: [],
  landmarks: [],
  descriptionZh: '',
  descriptionEn: '',
};

describe('2D Keplerian Orbit & Patched Conics Solver', () => {
  it('round-trips elliptical prograde and retrograde orbits with high accuracy and energy conservation', () => {
    const r0 = MOCK_EARTH.radiusM + 200_000; // 200 km LEO
    const vCirc = Math.sqrt(MOCK_EARTH.mu / r0);
    // Elliptical prograde
    const v0 = vCirc * 1.12;
    const orb = stateToOrbit(r0, 0, 0, v0, MOCK_EARTH, 100);
    expect(orb.direction).toBe(1);
    expect(orb.eccentricity).toBeGreaterThan(0.2);
    expect(orb.eccentricity).toBeLessThan(0.9);
    expect(orb.periapsisAltM).toBeCloseTo(200_000, 0);

    // Round-trip at t = 100
    const s0 = orbitToState(orb, MOCK_EARTH.mu, 100);
    expect(s0.x).toBeCloseTo(r0, 2);
    expect(s0.y).toBeCloseTo(0, 2);
    expect(s0.vx).toBeCloseTo(0, 2);
    expect(s0.vy).toBeCloseTo(v0, 2);

    // After 1 full period, returns to exact starting state
    const s1 = orbitToState(orb, MOCK_EARTH.mu, 100 + orb.periodSec);
    expect(s1.x).toBeCloseTo(r0, 2);
    expect(s1.y).toBeCloseTo(0, 2);
    expect(s1.vy).toBeCloseTo(v0, 2);

    // Retrograde orbit (clockwise)
    const retro = stateToOrbit(0, r0, v0, 0, MOCK_EARTH, 0);
    expect(retro.direction).toBe(-1);
    const sr = orbitToState(retro, MOCK_EARTH.mu, 0);
    expect(sr.x).toBeCloseTo(0, 2);
    expect(sr.y).toBeCloseTo(r0, 2);
    expect(sr.vx).toBeCloseTo(v0, 2);
    expect(sr.vy).toBeCloseTo(0, 2);
  });

  it('solves hyperbolic escape trajectories accurately without NaN', () => {
    const r0 = MOCK_EARTH.radiusM + 180_000;
    const vEsc = Math.sqrt((2 * MOCK_EARTH.mu) / r0);
    const v0 = vEsc * 1.15;
    const hyp = stateToOrbit(r0, 0, 0, v0, MOCK_EARTH, 0);
    expect(hyp.eccentricity).toBeGreaterThan(1.0);
    expect(hyp.apoapsisAltM).toBe(Infinity);

    const sLater = orbitToState(hyp, MOCK_EARTH.mu, 600);
    expect(Number.isFinite(sLater.x)).toBe(true);
    expect(Number.isFinite(sLater.y)).toBe(true);
    const rLater = Math.hypot(sLater.x, sLater.y);
    expect(rLater).toBeGreaterThan(r0);

    // Energy conservation E = v^2 / 2 - mu / r
    const e0 = (v0 * v0) / 2 - MOCK_EARTH.mu / r0;
    const vLater2 = sLater.vx * sLater.vx + sLater.vy * sLater.vy;
    const e1 = vLater2 / 2 - MOCK_EARTH.mu / rLater;
    expect(e1).toBeCloseTo(e0, 1);
  });

  it('computes maneuver node resulting orbit and samples trajectory polyline', () => {
    const r0 = MOCK_EARTH.radiusM + 180_000;
    const vCirc = Math.sqrt(MOCK_EARTH.mu / r0);
    const leo = stateToOrbit(r0, 0, 0, vCirc, MOCK_EARTH, 0);

    const afterBurn = computeManeuverOrbit(
      leo,
      { id: 'm1', utSec: 300, progradeMS: 850, radialOutMS: 0 },
      MOCK_EARTH
    );
    expect(afterBurn.apoapsisAltM).toBeGreaterThan(2_000_000);
    expect(afterBurn.periapsisAltM).toBeCloseTo(180_000, -1);

    const pts = sampleOrbitPoints(afterBurn, MOCK_EARTH, 64);
    expect(pts.length).toBeGreaterThan(30);
    expect(Number.isFinite(pts[0][0])).toBe(true);

    const earthPos = getCelestialWorldState(MOCK_EARTH, { earth: MOCK_EARTH }, 1000);
    expect(Number.isFinite(earthPos.x)).toBe(true);
  });
});
