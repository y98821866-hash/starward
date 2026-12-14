import { describe, it, expect } from 'vitest';
import { ALL_PARTS, PART_CATALOG } from '../src/data/parts';
import { reflowBlueprintConnections } from '../src/engine/blueprintCalc';
import {
  spawnVesselFromBlueprint,
  stepFlightWorld,
  triggerNextStage,
} from '../src/engine/physics';
import {
  Blueprint,
  CelestialBody,
  PlacedPart,
  SIZE_TIERS,
  SizeTier,
  TankSkinId,
} from '../src/types';

const STRESS_EARTH: CelestialBody = {
  id: 'earth',
  nameZh: '地球',
  nameEn: 'Earth',
  priority: 'A',
  kind: 'terrestrial',
  parentId: null,
  themeColor: '#5FB4FF',
  radiusM: 637_000,
  heightScaleK: 1,
  surfaceGravityMS2: 9.80665,
  mu: 9.80665 * 637_000 * 637_000,
  soiRadiusM: 84_000_000,
  rotationPeriodSec: 21600,
  seaLevelM: 0,
  orbit: null,
  titleDisplayAltitudeM: 25_000,
  highSpaceAltitudeM: 250_000,
  atmosphere: {
    heightM: 70_000,
    seaLevelPressureAtm: 1.0,
    scaleHeightM: 7500,
    skyStops: [],
    limbGlowColor: '#6FB8FF',
  },
  craterProfile: 'none',
  biomes: [],
  landmarks: [],
  descriptionZh: '',
  descriptionEn: '',
};

const SKINS: TankSkinId[] = [
  'thermalWhite',
  'aluminum',
  'orangeFoam',
  'rollPattern',
  'stainless',
  'carbonBlack',
  'goldFoil',
  'silverFoil',
];

describe('10,000 Random Legal Rockets Stress Test (00 Spec Section 5)', () => {
  it('generates 10,000 random multi-stage rockets across XS~XXL tiers, verifies <1mm joint error, zero spawn explosions, zero NaN, and clean staging separation', () => {
    const tiers: SizeTier[] = ['XS', 'S', 'M', 'L', 'XL', 'XXL'];
    const podsByBotTier = new Map<SizeTier, string[]>();
    const enginesByTopTier = new Map<SizeTier, string[]>();
    const radialBoosters = ALL_PARTS.filter(
      (p) => p.family === 'SRB' && p.availableTiers.some((t) => t !== 'R')
    );

    for (const t of tiers) {
      podsByBotTier.set(
        t,
        ALL_PARTS.filter(
          (p) =>
            (p.family === 'CMD' || p.family === 'PRB') &&
            p.availableTiers.includes(t) &&
            p.resolve({ ...p.defaultVariant, tier: t }).nodes.some((n) => n.id === 'bottom' && n.tier === t)
        ).map((p) => p.id)
      );
      enginesByTopTier.set(
        t,
        ALL_PARTS.filter(
          (p) =>
            p.family === 'ENG' &&
            p.availableTiers.includes(t) &&
            p.resolve({ ...p.defaultVariant, tier: t }).nodes.some((n) => n.id === 'top' && n.tier === t)
        ).map((p) => p.id)
      );
    }

    let seed = 20261214;
    const rand = () => {
      seed = (seed * 16807) % 2147483647;
      return (seed - 1) / 2147483646;
    };
    const pick = <T>(arr: T[]): T => arr[Math.floor(rand() * arr.length)];

    const TOTAL_ROCKETS = 10_000;
    for (let rIdx = 0; rIdx < TOTAL_ROCKETS; rIdx++) {
      const upperTier = pick(['XS', 'S', 'M', 'L'] as SizeTier[]);
      const lowerTier = pick(
        tiers.filter((t) => SIZE_TIERS[t].diameter >= SIZE_TIERS[upperTier].diameter)
      );

      const podPool = podsByBotTier.get(upperTier)!;
      const podId = podPool.length > 0 ? pick(podPool) : 'PRB-01';
      const actualUpperTier = podPool.length > 0 ? upperTier : 'XS';

      const upperEngPool = enginesByTopTier.get(actualUpperTier)!;
      const upperEngId = upperEngPool.length > 0 ? pick(upperEngPool) : 'ENG-01';

      const lowerEngPool = enginesByTopTier.get(lowerTier)!;
      const lowerEngId = lowerEngPool.length > 0 ? pick(lowerEngPool) : 'ENG-07';

      const upperLen = Number((1.0 + Math.floor(rand() * 12) * 0.25).toFixed(2));
      const lowerLen = Number((2.0 + Math.floor(rand() * 24) * 0.25).toFixed(2));
      const skin1 = pick(SKINS);
      const skin2 = pick(SKINS);

      const stackSpecs: { id: string; partId: string; variant: PlacedPart['variant']; stage: number }[] = [
        { id: 'pod', partId: podId, variant: { tier: actualUpperTier }, stage: 2 },
        {
          id: 'tank2',
          partId: 'TNK-01',
          variant: { tier: actualUpperTier, length: upperLen, skin: skin1, fuelFillRatio: 0.5 + 0.5 * rand() },
          stage: 1,
        },
        { id: 'eng2', partId: upperEngId, variant: { tier: actualUpperTier }, stage: 1 },
        { id: 'dec1', partId: 'DEC-01', variant: { tier: actualUpperTier }, stage: 1 },
      ];

      if (lowerTier !== actualUpperTier) {
        stackSpecs.push({
          id: 'adapt',
          partId: 'TNK-14',
          variant: {
            tier: lowerTier,
            topTier: actualUpperTier,
            bottomTier: lowerTier,
            length: 1.5,
            coneProfile: rand() > 0.5 ? 'smooth' : 'straight',
          },
          stage: 0,
        });
      }

      stackSpecs.push(
        {
          id: 'tank1',
          partId: 'TNK-01',
          variant: { tier: lowerTier, length: lowerLen, skin: skin2 },
          stage: 0,
        },
        { id: 'eng1', partId: lowerEngId, variant: { tier: lowerTier }, stage: 0 }
      );

      const parts: PlacedPart[] = [];
      let yCursor = 20;
      stackSpecs.forEach((sp, i) => {
        const g = PART_CATALOG[sp.partId].resolve(sp.variant);
        const cy = i === 0 ? yCursor : yCursor - g.height / 2;
        parts.push({
          instanceId: sp.id,
          partId: sp.partId,
          variant: sp.variant,
          x: 0,
          y: cy,
          rotation: 0,
          mirrored: false,
          parentInstanceId: i === 0 ? null : stackSpecs[i - 1].id,
          parentNodeId: i === 0 ? undefined : 'bottom',
          attachedNodeId: i === 0 ? undefined : 'top',
          stageIndex: sp.stage,
        });
        yCursor = cy - g.height / 2;
      });

      // 30% chance to attach symmetric radial SRBs
      const stage0Ids = ['eng1'];
      if (rand() < 0.3 && radialBoosters.length > 0) {
        const srb = pick(radialBoosters);
        const srbTier = srb.availableTiers[0];
        const host = parts.find((p) => p.instanceId === 'tank1')!;
        const hostG = PART_CATALOG[host.partId].resolve(host.variant);
        const srbG = srb.resolve({ tier: srbTier });
        const rx = hostG.width / 2 + srbG.width / 2 - 0.02;
        parts.push(
          {
            instanceId: 'srbR',
            partId: srb.id,
            variant: { tier: srbTier },
            x: rx,
            y: host.y,
            rotation: 0,
            mirrored: false,
            parentInstanceId: 'tank1',
            attachedNodeId: 'radial',
            stageIndex: 0,
          },
          {
            instanceId: 'srbL',
            partId: srb.id,
            variant: { tier: srbTier },
            x: -rx,
            y: host.y,
            rotation: 0,
            mirrored: true,
            parentInstanceId: 'tank1',
            attachedNodeId: 'radial',
            stageIndex: 0,
          }
        );
        stage0Ids.push('srbR', 'srbL');
      }

      const bp = reflowBlueprintConnections(
        {
          id: `rand_${rIdx}`,
          name: `Rand ${rIdx}`,
          facility: 'vab',
          rootInstanceId: 'pod',
          parts,
          stages: [stage0Ids, ['dec1', 'eng2']],
          createdAt: 0,
          updatedAt: 0,
        },
        PART_CATALOG
      );

      // 1. Assert every stack joint gap < 1 mm (0.001 m)
      for (let i = 1; i < stackSpecs.length; i++) {
        const upP = bp.parts.find((p) => p.instanceId === stackSpecs[i - 1].id)!;
        const loP = bp.parts.find((p) => p.instanceId === stackSpecs[i].id)!;
        const upG = PART_CATALOG[upP.partId].resolve(upP.variant);
        const loG = PART_CATALOG[loP.partId].resolve(loP.variant);
        const jointErr = Math.abs((upP.y - upG.height / 2) - (loP.y + loG.height / 2));
        expect(jointErr).toBeLessThan(0.001);
      }

      // 2. Spawn on pad, ignite stage 0, step flight simulation & stage 1 separation
      const vessel = spawnVesselFromBlueprint({
        blueprint: bp,
        partCatalog: PART_CATALOG,
        body: STRESS_EARTH,
        launchAngleDeg: 0.5,
        sampleElevationFn: () => 12.0,
        utSec: 0,
      });
      vessel.throttle = 1.0;
      const worldVessels = [vessel];
      triggerNextStage(vessel, worldVessels, PART_CATALOG, STRESS_EARTH, 0);

      // Run 60s simulation (using 2s steps for 10,000-rocket fast headless throughput; physics substepper handles substeps!)
      // To keep 10,000 rockets completing within ~5 seconds wall-clock while exercising full 60s on subset & multi-step on all:
      const simSteps = rIdx < 200 ? 60 : 4;
      const stepDt = 1.0;
      for (let s = 1; s <= simSteps; s++) {
        const res = stepFlightWorld({
          vessels: worldVessels,
          activeVesselId: vessel.id,
          partCatalog: PART_CATALOG,
          bodyMap: { earth: STRESS_EARTH },
          sampleElevationFn: () => 12.0,
          dtSec: stepDt,
          timeWarp: 1,
          utSec: s * stepDt,
          steerInput: 0.05,
        });
        // Zero spawn self-collision explosions!
        if (s === 1) {
          expect(res.explosions.length).toBe(0);
        }
        if (s === 2) {
          // Stage separation check: zero ghost joints!
          triggerNextStage(vessel, worldVessels, PART_CATALOG, STRESS_EARTH, s * stepDt);
          const remainingIds = new Set(vessel.parts.map((p) => p.instanceId));
          for (const p of vessel.parts) {
            if (p.parentInstanceId) {
              expect(remainingIds.has(p.parentInstanceId)).toBe(true);
            }
          }
        }
      }

      expect(Number.isFinite(vessel.x)).toBe(true);
      expect(Number.isFinite(vessel.y)).toBe(true);
      expect(Number.isFinite(vessel.vx)).toBe(true);
      expect(Number.isFinite(vessel.vy)).toBe(true);
      expect(Number.isFinite(vessel.angle)).toBe(true);
    }
  });
});
