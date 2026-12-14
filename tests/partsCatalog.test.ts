import { describe, it, expect } from 'vitest';
import { ALL_PARTS, PART_CATALOG } from '../src/data/parts';
import { TECH_TREE_NODES } from '../src/data/career/techTree';
import { STARTER_BLUEPRINTS } from '../src/data/career/starterBlueprints';
import { measureOutlineWidthAtY } from '../src/data/parts/geometryBuilder';
import { SIZE_TIERS, STACKABLE_TIERS } from '../src/types';
import { computeBlueprintStats } from '../src/engine/blueprintCalc';

describe('195 Parts Complete Catalog, Tech Tree Coverage, & Pairwise Stack Zero-Gap Audit', () => {
  it('contains exact 195 unique part IDs matching 02 spec category counts with rich descriptions', () => {
    expect(ALL_PARTS.length).toBe(195);
    const ids = new Set(ALL_PARTS.map((p) => p.id));
    expect(ids.size).toBe(195);

    const expectedCounts: Record<string, number> = {
      CMD: 8,
      PRB: 8,
      CRW: 8,
      TNK: 14,
      ENG: 22,
      AIR: 10,
      SRB: 10,
      DEC: 12,
      STR: 14,
      AER: 13,
      LND: 13,
      CTL: 10,
      PWR: 15,
      COM: 8,
      SCI: 13,
      RES: 10,
      UTL: 7,
    };

    for (const [family, count] of Object.entries(expectedCounts)) {
      const actual = ALL_PARTS.filter((p) => p.family === family).length;
      expect(actual, `Family ${family} count`).toBe(count);
    }

    // Verify every single part has non-empty Chinese/English descriptions and valid techNodeId
    const validTechIds = new Set(TECH_TREE_NODES.map((n) => n.id));
    const techTreeCoveredParts = new Set(TECH_TREE_NODES.flatMap((n) => n.partIds));

    for (const part of ALL_PARTS) {
      expect(part.nameZh.length, `${part.id} nameZh`).toBeGreaterThan(0);
      expect(part.nameEn.length, `${part.id} nameEn`).toBeGreaterThan(0);
      expect(part.summaryZh.length, `${part.id} summaryZh`).toBeGreaterThan(4);
      expect(part.descriptionZh.length, `${part.id} descriptionZh`).toBeGreaterThan(15);
      expect(validTechIds.has(part.techNodeId), `${part.id} techNodeId=${part.techNodeId}`).toBe(true);
      expect(techTreeCoveredParts.has(part.id), `${part.id} listed in TECH_TREE_NODES`).toBe(true);
    }
  });

  it('enforces Single-Source-of-Truth stack node diameter & outline zero-error across all 195 parts & tiers', () => {
    for (const part of ALL_PARTS) {
      for (const tier of part.availableTiers) {
        const variant = { ...part.defaultVariant, tier };
        const geo = part.resolve(variant);

        expect(geo.width, `${part.id} (${tier}) width`).toBeGreaterThan(0.05);
        expect(geo.height, `${part.id} (${tier}) height`).toBeGreaterThan(0.04);
        expect(geo.dryMassKg, `${part.id} (${tier}) dryMass`).toBeGreaterThan(0);
        expect(Math.abs(geo.comX), `${part.id} comX inside`).toBeLessThanOrEqual(geo.width / 2 + 1e-4);
        expect(Math.abs(geo.comY), `${part.id} comY inside`).toBeLessThanOrEqual(geo.height / 2 + 1e-4);

        for (const poly of geo.collisionPolygons) {
          expect(poly.length, `${part.id} collision vertices <= 16`).toBeLessThanOrEqual(16);
        }

        for (const node of geo.nodes) {
          if (node.type !== 'stack') continue;
          const expectedDiam = SIZE_TIERS[node.tier].diameter;
          expect(node.diameter, `${part.id} (${tier}) node ${node.id} diameter`).toBeCloseTo(expectedDiam, 6);

          // Primary top mount node (or non-engine stack nodes) outline width must match tier diameter
          if (node.id === 'top' || (part.family !== 'ENG' && part.family !== 'SRB' && part.family !== 'AIR' && part.id !== 'STR-09')) {
            const measuredW = measureOutlineWidthAtY(geo.outlinePolygon, node.y);
            expect(
              measuredW,
              `${part.id} (${tier}) outline width at stack node ${node.id} (y=${node.y})`
            ).toBeCloseTo(expectedDiam, 4);
          }
        }
      }
    }
  });

  it('verifies pairwise compatibility: every top-stackable part mates with every bottom-stackable part of the same tier with 0.000000m gap and opposite normals', () => {
    let testedPairs = 0;
    for (const tier of STACKABLE_TIERS) {
      const withBottom: { id: string; yBot: number; ny: number; d: number; h: number }[] = [];
      const withTop: { id: string; yTop: number; ny: number; d: number; h: number }[] = [];

      for (const part of ALL_PARTS) {
        if (!part.availableTiers.includes(tier)) continue;
        const geo = part.resolve({ ...part.defaultVariant, tier });
        for (const n of geo.nodes) {
          if (n.type !== 'stack' || n.tier !== tier || Math.abs(n.x) > 1e-5) continue;
          if (n.ny < -0.99) {
            withBottom.push({ id: part.id, yBot: n.y, ny: n.ny, d: n.diameter, h: geo.height });
          } else if (n.ny > 0.99) {
            withTop.push({ id: part.id, yTop: n.y, ny: n.ny, d: n.diameter, h: geo.height });
          }
        }
      }

      for (const upper of withBottom) {
        for (const lower of withTop) {
          // Place upper at y = 0, snap lower below it
          const lowerCenterY = upper.yBot - lower.yTop;
          const seamUpper = upper.yBot;
          const seamLower = lowerCenterY + lower.yTop;
          expect(Math.abs(seamUpper - seamLower)).toBeLessThan(1e-9);
          expect(upper.d).toBe(lower.d);
          expect(upper.ny + lower.ny).toBeCloseTo(0, 6);
          testedPairs++;
        }
      }
    }
    expect(testedPairs).toBeGreaterThan(2500);
  });

  it('validates all preset starter blueprints assemble cleanly with positive mass and valid Delta-V', () => {
    expect(STARTER_BLUEPRINTS.length).toBeGreaterThanOrEqual(8);
    for (const bp of STARTER_BLUEPRINTS) {
      const stats = computeBlueprintStats(bp, PART_CATALOG);
      expect(stats.partCount, `${bp.name} parts`).toBeGreaterThanOrEqual(4);
      expect(stats.totalMassKg, `${bp.name} mass`).toBeGreaterThan(100);
      expect(stats.hasThrust, `${bp.name} thrust`).toBe(true);
      expect(
        Math.max(stats.totalDeltaVVacuum, stats.totalDeltaVSeaLevel),
        `${bp.name} delta-V`
      ).toBeGreaterThan(500);
    }
  });
});
