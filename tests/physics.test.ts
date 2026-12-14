import { describe, it, expect } from 'vitest';
import {
  spawnVesselFromBlueprint,
  stepFlightWorld,
  triggerNextStage,
  tryDockVessels,
} from '../src/engine/physics';
import {
  buildAdjustableTankGeometry,
  buildCapsuleOrPodGeometry,
  buildDecouplerGeometry,
  buildEngineGeometry,
  buildRadialOrStackUtilityGeometry,
  rectPoly,
} from '../src/data/parts/geometryBuilder';
import { Blueprint, CelestialBody, PartDefinition } from '../src/types';

const TEST_EARTH: CelestialBody = {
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
  rotationPeriodSec: 0, // non-rotating for crisp vertical ascent test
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

const CATALOG: Record<string, PartDefinition> = {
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
    techNodeId: 'start',
    capabilities: { isCommand: true, crewCapacity: 3, hasSAS: true, reactionWheelTorqueKNm: 15 },
    resolve: () =>
      buildCapsuleOrPodGeometry({
        id: 'CMD-02',
        bottomTier: 'M',
        topTier: 'S',
        height: 2.2,
        shape: 'capsuleCone',
        dryMassKg: 2000,
        cost: 3000,
        resources: { electric: 200 },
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
    techNodeId: 'start',
    capabilities: { decoupleForceKN: 200 },
    resolve: (v) => buildDecouplerGeometry({ tier: v.tier, isSplitRing: false }),
  },
  'TNK-01': {
    id: 'TNK-01',
    family: 'TNK',
    uiCategory: 'fuel',
    nameZh: '燃料箱',
    nameEn: 'Tank',
    manufacturerId: 'starward',
    summaryZh: '',
    summaryEn: '',
    descriptionZh: '',
    descriptionEn: '',
    availableTiers: ['M'],
    defaultVariant: { tier: 'M', length: 4 },
    maxTempK: 2000,
    crashToleranceMS: 8,
    dragCoeff: 0.1,
    techNodeId: 'start',
    capabilities: {},
    resolve: (v) =>
      buildAdjustableTankGeometry({
        topTier: v.topTier ?? v.tier,
        bottomTier: v.bottomTier ?? v.tier,
        length: v.length ?? 4,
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
    techNodeId: 'start',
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
        dryMassKg: 2200,
        cost: 5000,
        engineSpec: {
          thrustSeaLevelKN: 680,
          thrustVacuumKN: 760,
          ispSeaLevel: 290,
          ispVacuum: 325,
          gimbalMaxDeg: 3,
          throttleable: true,
          minThrottle: 0.05,
          propellants: { liquidFuel: 9, oxidizer: 11 },
          plumeType: 'kerolox',
          nozzleExitDiameterM: 1.75,
          nozzleOffsetYM: -1.3,
        },
      }),
  },
  'DEC-06': {
    id: 'DEC-06',
    family: 'DEC',
    uiCategory: 'decoupler',
    nameZh: '对接口',
    nameEn: 'Docking Port',
    manufacturerId: 'starward',
    summaryZh: '',
    summaryEn: '',
    descriptionZh: '',
    descriptionEn: '',
    availableTiers: ['S'],
    defaultVariant: { tier: 'S' },
    maxTempK: 2000,
    crashToleranceMS: 12,
    dragCoeff: 0.08,
    techNodeId: 'docking',
    capabilities: { isDockingPort: true, dockingTier: 'S' },
    resolve: () =>
      buildRadialOrStackUtilityGeometry({
        tier: 'S',
        width: 1.25,
        height: 0.3,
        dryMassKg: 80,
        cost: 400,
        drawModules: [{ kind: 'cylinder', yBottom: -0.15, yTop: 0.15, width: 1.25, material: 'aluminum' }],
      }),
  },
};

describe('2D Rigid-Body Flight Physics, Staging Split, and Orbital Docking', () => {
  it('spawns cleanly on pad, lifts off on stage 0, climbs smoothly, and splits cleanly on stage 1 without ghost joints or NaN', () => {
    const bp: Blueprint = {
      id: 'bp_flight',
      name: 'Ascent Test',
      facility: 'vab',
      rootInstanceId: 'cmd',
      parts: [
        { instanceId: 'cmd', partId: 'CMD-02', variant: { tier: 'M' }, x: 0, y: 10, rotation: 0, mirrored: false, parentInstanceId: null, stageIndex: 1 },
        { instanceId: 'dec', partId: 'DEC-01', variant: { tier: 'M' }, x: 0, y: 8.8, rotation: 0, mirrored: false, parentInstanceId: 'cmd', parentNodeId: 'bottom', attachedNodeId: 'top', stageIndex: 1 },
        { instanceId: 'tnk', partId: 'TNK-01', variant: { tier: 'M', length: 4.0, skin: 'orangeFoam' }, x: 0, y: 6.7, rotation: 0, mirrored: false, parentInstanceId: 'dec', parentNodeId: 'bottom', attachedNodeId: 'top', stageIndex: 0 },
        { instanceId: 'eng', partId: 'ENG-07', variant: { tier: 'M' }, x: 0, y: 3.4, rotation: 0, mirrored: false, parentInstanceId: 'tnk', parentNodeId: 'bottom', attachedNodeId: 'top', stageIndex: 0 },
      ],
      stages: [['eng'], ['dec']],
      createdAt: 0,
      updatedAt: 0,
    };

    const vessel = spawnVesselFromBlueprint({
      blueprint: bp,
      partCatalog: CATALOG,
      body: TEST_EARTH,
      launchAngleDeg: 0.5,
      sampleElevationFn: () => 12.0,
      utSec: 0,
    });

    expect(vessel.parts.length).toBe(4);
    expect(vessel.situation).toBe('prelaunch');
    expect(vessel.parts.find((p) => p.instanceId === 'tnk')?.frostLevel).toBe(1.0);

    // Full throttle & ignite stage 0
    vessel.throttle = 1.0;
    const allVessels = [vessel];
    const stage0Events = triggerNextStage(vessel, allVessels, CATALOG, TEST_EARTH, 0);
    expect(stage0Events.activatedEngines.length).toBe(1);

    // Step 5 seconds at 50 Hz
    let ut = 0;
    for (let i = 0; i < 250; i++) {
      const dt = 0.02;
      ut += dt;
      const res = stepFlightWorld({
        vessels: allVessels,
        activeVesselId: vessel.id,
        partCatalog: CATALOG,
        bodyMap: { earth: TEST_EARTH },
        sampleElevationFn: () => 12.0,
        dtSec: dt,
        timeWarp: 1,
        utSec: ut,
        steerInput: 0,
      });
      expect(res.explosions.length).toBe(0);
    }

    expect(Number.isFinite(vessel.x)).toBe(true);
    expect(vessel.altitudeTerrainM).toBeGreaterThan(150);
    expect(vessel.verticalSpeedMS).toBeGreaterThan(50);

    // Trigger stage 1 (decoupler) -> splits into active capsule (1 part) and spent booster (3 parts: dec + tnk + eng)
    const stage1Events = triggerNextStage(vessel, allVessels, CATALOG, TEST_EARTH, ut);
    expect(stage1Events.separatedVessels.length).toBe(1);
    expect(allVessels.length).toBe(2);
    expect(vessel.parts.length).toBe(1);
    expect(allVessels[1].parts.length).toBe(3);
  });

  it('captures and merges two aligned vessels with docking ports in orbit', () => {
    const makePodWithDock = (name: string, x: number, vx: number, angle: number) => {
      const bp: Blueprint = {
        id: name,
        name,
        facility: 'vab',
        rootInstanceId: 'cmd',
        parts: [
          { instanceId: 'cmd', partId: 'CMD-02', variant: { tier: 'M' }, x: 0, y: 0, rotation: 0, mirrored: false, parentInstanceId: null, stageIndex: 0 },
          { instanceId: 'dock', partId: 'DEC-06', variant: { tier: 'S' }, x: 0, y: 1.25, rotation: 0, mirrored: false, parentInstanceId: 'cmd', parentNodeId: 'top', attachedNodeId: 'bottom', stageIndex: 0 },
        ],
        stages: [[]],
        createdAt: 0,
        updatedAt: 0,
      };
      const v = spawnVesselFromBlueprint({
        blueprint: bp,
        partCatalog: CATALOG,
        body: TEST_EARTH,
        launchAngleDeg: 0,
        sampleElevationFn: () => 0,
        utSec: 0,
      });
      v.situation = 'orbiting';
      v.onRails = false;
      v.x = x;
      v.y = TEST_EARTH.radiusM + 200_000;
      v.vx = vx;
      v.vy = 0;
      v.angle = angle;
      return v;
    };

    // Vessel A facing +x (angle = 0), Vessel B facing -x (angle = PI) so their top docking ports face each other!
    const vA = makePodWithDock('Ship A', 0, 0.2, 0);
    const vB = makePodWithDock('Ship B', 3.0, -0.2, Math.PI);
    const vessels = [vA, vB];
    const docked = tryDockVessels(vessels, vA.id, CATALOG, TEST_EARTH, 100);
    expect(docked).toBe(true);
    expect(vessels.length).toBe(1);
    expect(vessels[0].parts.length).toBe(4);
  });
});
