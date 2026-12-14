import { describe, it, expect } from 'vitest';
import { SIZE_TIERS } from '../src/types/constants';
import {
  buildAdjustableTankGeometry,
  buildNoseconeGeometry,
  buildEngineGeometry,
  buildMultiAdapterGeometry,
  buildDecouplerGeometry,
  measureOutlineWidthAtY,
} from '../src/data/parts/geometryBuilder';

describe('Single-Source-of-Truth Part Geometry Builder', () => {
  it('builds cylindrical and frustum adjustable fuel tanks with exact node diameters and zero gap', () => {
    const cyl = buildAdjustableTankGeometry({
      topTier: 'M',
      bottomTier: 'M',
      length: 4.0,
      propellantMode: 'biprop',
      skin: 'orangeFoam',
    });
    expect(cyl.height).toBeCloseTo(4.0, 6);
    expect(cyl.width).toBeCloseTo(SIZE_TIERS.M.diameter, 6);

    const topNode = cyl.nodes.find((n) => n.id === 'top')!;
    const bottomNode = cyl.nodes.find((n) => n.id === 'bottom')!;
    expect(topNode.y).toBeCloseTo(2.0, 6);
    expect(bottomNode.y).toBeCloseTo(-2.0, 6);
    expect(topNode.diameter).toBe(SIZE_TIERS.M.diameter);
    expect(bottomNode.diameter).toBe(SIZE_TIERS.M.diameter);
    expect(measureOutlineWidthAtY(cyl.outlinePolygon, 2.0)).toBeCloseTo(SIZE_TIERS.M.diameter, 6);
    expect(measureOutlineWidthAtY(cyl.outlinePolygon, -2.0)).toBeCloseTo(SIZE_TIERS.M.diameter, 6);

    // Conical / frustum adjustable SFS-style tank (Top S = 1.25m, Bottom L = 3.75m)
    const coneTank = buildAdjustableTankGeometry({
      topTier: 'S',
      bottomTier: 'L',
      length: 3.5,
      propellantMode: 'biprop',
      skin: 'rollPattern',
      curve: 'smooth',
    });
    const cTop = coneTank.nodes.find((n) => n.id === 'top')!;
    const cBot = coneTank.nodes.find((n) => n.id === 'bottom')!;
    expect(cTop.diameter).toBe(SIZE_TIERS.S.diameter);
    expect(cBot.diameter).toBe(SIZE_TIERS.L.diameter);
    expect(measureOutlineWidthAtY(coneTank.outlinePolygon, 1.75)).toBeCloseTo(SIZE_TIERS.S.diameter, 6);
    expect(measureOutlineWidthAtY(coneTank.outlinePolygon, -1.75)).toBeCloseTo(SIZE_TIERS.L.diameter, 6);
    expect(coneTank.resources.liquidFuel).toBeGreaterThan(0);
    expect(coneTank.resources.oxidizer).toBeGreaterThan(0);
    expect(Math.abs(coneTank.comY)).toBeLessThan(1.75);
  });

  it('builds ogive, blunt, and hemisphere nosecones matching 07 spec dimensions', () => {
    const ogive = buildNoseconeGeometry({ tier: 'M', profile: 'ogive', material: 'thermalWhite' });
    expect(ogive.height).toBeCloseTo(2.0 * 2.5, 6);
    const bot = ogive.nodes.find((n) => n.id === 'bottom')!;
    expect(bot.diameter).toBe(2.5);
    expect(measureOutlineWidthAtY(ogive.outlinePolygon, -ogive.height / 2)).toBeCloseTo(2.5, 6);

    const blunt = buildNoseconeGeometry({ tier: 'M', profile: 'blunt', material: 'thermalWhite' });
    expect(blunt.height).toBeCloseTo(1.2 * 2.5, 6);

    const hemi = buildNoseconeGeometry({ tier: 'M', profile: 'hemisphere', material: 'thermalWhite' });
    expect(hemi.height).toBeCloseTo(0.5 * 2.5, 6);
  });

  it('enforces multi-adapter rule: childDiam * count <= parentDiam and exact stack nodes', () => {
    const tri = buildMultiAdapterGeometry({
      parentTier: 'L', // 3.75m
      childTier: 'S',  // 1.25m * 3 = 3.75m <= 3.75m
      count: 3,
      height: 1.1,
    });
    expect(tri.nodes.filter((n) => n.type === 'stack').length).toBe(4); // 1 top + 3 bottom
    const top = tri.nodes.find((n) => n.id === 'top')!;
    expect(top.diameter).toBe(3.75);
    const bottoms = tri.nodes.filter((n) => n.id.startsWith('bottom_'));
    expect(bottoms.length).toBe(3);
    for (const b of bottoms) {
      expect(b.diameter).toBe(1.25);
      expect(b.ny).toBe(-1);
      expect(b.y).toBeCloseTo(-0.55, 6);
    }
  });

  it('builds engines where top mount plate matches tier diameter exactly even when vacuum nozzle exceeds tier width', () => {
    // ENG-12 犀牛: L (3.75m), total height 4.40, nozzle exit 5.60 > 3.75!
    const rhino = buildEngineGeometry({
      id: 'ENG-12',
      tier: 'L',
      totalHeight: 4.4,
      mountHeight: 0.16,
      powerheadWidth: 1.8,
      nozzleExitWidth: 5.6,
      nozzleLength: 3.0,
      niobiumRatio: 0.4,
      dryMassKg: 9000,
      cost: 25000,
      engineSpec: {
        thrustSeaLevelKN: 1000,
        thrustVacuumKN: 2000,
        ispSeaLevel: 205,
        ispVacuum: 340,
        gimbalMaxDeg: 4,
        throttleable: true,
        minThrottle: 0.05,
        propellants: { liquidFuel: 9, oxidizer: 11 },
        plumeType: 'kerolox',
        nozzleExitDiameterM: 5.6,
        nozzleOffsetYM: -2.2,
      },
    });
    const top = rhino.nodes.find((n) => n.id === 'top')!;
    expect(top.diameter).toBe(3.75);
    expect(measureOutlineWidthAtY(rhino.outlinePolygon, 2.2)).toBeCloseTo(3.75, 6);
    expect(rhino.width).toBeCloseTo(5.6, 6);

    const dec = buildDecouplerGeometry({ tier: 'L', isSplitRing: false });
    expect(dec.height).toBeCloseTo(0.25, 6);
    expect(dec.nodes.length).toBe(2);
  });
});
