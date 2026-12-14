import { describe, it, expect } from 'vitest';
import {
  computeBlueprintStats,
  findBestAttachmentSnap,
  computeAutoFairingDimensions,
} from '../src/engine/blueprintCalc';
import {
  buildAdjustableTankGeometry,
  buildCapsuleOrPodGeometry,
  buildDecouplerGeometry,
  buildEngineGeometry,
} from '../src/data/parts/geometryBuilder';
import { Blueprint, G0, PartDefinition } from '../src/types';

const MOCK_PARTS: Record<string, PartDefinition> = {
  'CMD-02': {
    id: 'CMD-02',
    family: 'CMD',
    uiCategory: 'command',
    nameZh: '启明',
    nameEn: 'Dawn',
    manufacturerId: 'starward',
    summaryZh: '',
    summaryEn: '',
    descriptionZh: '',
    descriptionEn: '',
    availableTiers: ['M'],
    defaultVariant: { tier: 'M' },
    maxTempK: 2400,
    crashToleranceMS: 14,
    dragCoeff: 0.2,
    techNodeId: 'heavy_rocketry',
    capabilities: { isCommand: true, crewCapacity: 3, hasSAS: true },
    resolve: () =>
      buildCapsuleOrPodGeometry({
        id: 'CMD-02',
        bottomTier: 'M',
        topTier: 'S',
        height: 2.2,
        shape: 'capsuleCone',
        dryMassKg: 2800,
        cost: 3800,
        resources: { electric: 150, monoprop: 30 },
      }),
  },
  'DEC-01': {
    id: 'DEC-01',
    family: 'DEC',
    uiCategory: 'decoupler',
    nameZh: '分离器',
    nameEn: 'Decoupler',
    manufacturerId: 'bedrock',
    summaryZh: '',
    summaryEn: '',
    descriptionZh: '',
    descriptionEn: '',
    availableTiers: ['M'],
    defaultVariant: { tier: 'M' },
    maxTempK: 2000,
    crashToleranceMS: 9,
    dragCoeff: 0.08,
    techNodeId: 'general_rocketry',
    capabilities: { decoupleForceKN: 250 },
    resolve: (v) => buildDecouplerGeometry({ tier: v.tier, isSplitRing: false }),
  },
  'TNK-01': {
    id: 'TNK-01',
    family: 'TNK',
    uiCategory: 'fuel',
    nameZh: '燃料箱',
    nameEn: 'Fuel Tank',
    manufacturerId: 'starward',
    summaryZh: '',
    summaryEn: '',
    descriptionZh: '',
    descriptionEn: '',
    availableTiers: ['M'],
    defaultVariant: { tier: 'M', length: 4.0 },
    maxTempK: 2000,
    crashToleranceMS: 6,
    dragCoeff: 0.1,
    techNodeId: 'start',
    capabilities: {},
    resolve: (v) =>
      buildAdjustableTankGeometry({
        topTier: v.topTier ?? v.tier,
        bottomTier: v.bottomTier ?? v.tier,
        length: v.length ?? 4.0,
        propellantMode: 'biprop',
        skin: v.skin,
      }),
  },
  'ENG-07': {
    id: 'ENG-07',
    family: 'ENG',
    uiCategory: 'liquidEngine',
    nameZh: '鹰',
    nameEn: 'Eagle',
    manufacturerId: 'redflame',
    summaryZh: '',
    summaryEn: '',
    descriptionZh: '',
    descriptionEn: '',
    availableTiers: ['M'],
    defaultVariant: { tier: 'M' },
    maxTempK: 2200,
    crashToleranceMS: 8,
    dragCoeff: 0.12,
    techNodeId: 'general_rocketry',
    capabilities: {},
    resolve: () =>
      buildEngineGeometry({
        id: 'ENG-07',
        tier: 'M',
        totalHeight: 2.6,
        mountHeight: 0.12,
        powerheadWidth: 1.4,
        nozzleExitWidth: 1.75,
        nozzleLength: 1.4,
        dryMassKg: 2500,
        cost: 6200,
        engineSpec: {
          thrustSeaLevelKN: 650,
          thrustVacuumKN: 740,
          ispSeaLevel: 285,
          ispVacuum: 320,
          gimbalMaxDeg: 2,
          throttleable: true,
          minThrottle: 0.05,
          propellants: { liquidFuel: 9, oxidizer: 11 },
          plumeType: 'kerolox',
          nozzleExitDiameterM: 1.75,
          nozzleOffsetYM: -1.3,
        },
      }),
  },
};

describe('Blueprint Attachment Snapping & Tsiolkovsky Delta-V Calculator', () => {
  it('snaps stack nodes seamlessly with zero gap and computes exact rocket mass, TWR, and Delta-V', () => {
    const bp: Blueprint = {
      id: 'bp_test',
      name: 'Test Rocket',
      facility: 'vab',
      rootInstanceId: 'p_cmd',
      parts: [
        {
          instanceId: 'p_cmd',
          partId: 'CMD-02',
          variant: { tier: 'M' },
          x: 0,
          y: 10,
          rotation: 0,
          mirrored: false,
          parentInstanceId: null,
          stageIndex: 1,
        },
      ],
      stages: [[], ['p_cmd']],
      createdAt: 0,
      updatedAt: 0,
    };

    // Drag DEC-01 near bottom of CMD-02 (CMD-02 bottom is at y = 10 - 1.1 = 8.9; DEC-01 height = 0.20 -> center should snap to y = 8.80!)
    const snapDec = findBestAttachmentSnap({
      blueprint: bp,
      partCatalog: MOCK_PARTS,
      draggingPartId: 'DEC-01',
      draggingVariant: { tier: 'M' },
      cursorX: 0.08,
      cursorY: 8.75,
      maxSnapDistM: 0.6,
    });
    expect(snapDec).not.toBeNull();
    expect(snapDec!.snapType).toBe('stack');
    expect(snapDec!.x).toBeCloseTo(0, 6);
    expect(snapDec!.y).toBeCloseTo(8.8, 6);

    // Assemble full single-stage test stack: CMD-02 -> DEC-01 -> TNK-01 (4m) -> ENG-07
    bp.parts.push(
      {
        instanceId: 'p_dec',
        partId: 'DEC-01',
        variant: { tier: 'M' },
        x: 0,
        y: 8.8,
        rotation: 0,
        mirrored: false,
        parentInstanceId: 'p_cmd',
        stageIndex: 1,
      },
      {
        instanceId: 'p_tnk',
        partId: 'TNK-01',
        variant: { tier: 'M', length: 4.0, fuelFillRatio: 1.0 },
        x: 0,
        y: 6.7,
        rotation: 0,
        mirrored: false,
        parentInstanceId: 'p_dec',
        stageIndex: 0,
      },
      {
        instanceId: 'p_eng',
        partId: 'ENG-07',
        variant: { tier: 'M' },
        x: 0,
        y: 3.4,
        rotation: 0,
        mirrored: false,
        parentInstanceId: 'p_tnk',
        stageIndex: 0,
      }
    );
    bp.stages = [['p_eng'], ['p_dec']];

    const stats = computeBlueprintStats(bp, MOCK_PARTS);
    expect(stats.partCount).toBe(4);
    expect(stats.hasThrust).toBe(true);
    expect(stats.twrSeaLevel).toBeGreaterThan(2.0);
    // Tsiolkovsky check: CMD-02 carries 30u monoprop (120 kg) which ENG-07 does not burn!
    const unburnedMonopropKg = 30 * 4.0;
    const expectedDvVac = 320 * G0 * Math.log(stats.totalMassKg / (stats.dryMassKg + unburnedMonopropKg));
    expect(stats.totalDeltaVVacuum).toBeCloseTo(expectedDvVac, 2);

    const fairingDim = computeAutoFairingDimensions(bp, MOCK_PARTS, 2.5, 2.0);
    expect(fairingDim.radiusM).toBeGreaterThanOrEqual(1.35);
    expect(fairingDim.heightM).toBeGreaterThan(3.0);
  });
});
