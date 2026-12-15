import { describe, expect, it } from 'vitest';
import { STARTER_BLUEPRINTS } from '../src/data/career/starterBlueprints';
import { PART_CATALOG } from '../src/data/parts';
import {
  CELESTIAL_MAP,
  EARTH_BODY,
  EASTER_EGGS,
  sampleBiomeAtAngle,
  sampleLandmarkAtAngle,
  sampleTerrainElevationM,
} from '../src/data/celestials';
import {
  computeBlueprintStats,
  findBestAttachmentSnap,
  reflowBlueprintConnections,
} from '../src/engine/blueprintCalc';
import {
  spawnVesselFromBlueprint,
  stepFlightWorld,
  triggerNextStage,
} from '../src/engine/physics';
import { orbitToState, stateToOrbit } from '../src/engine/orbit';
import { renderOrbitalMap } from '../src/renderer/mapRenderer';
import { renderCelestialAndTerrain } from '../src/renderer/terrainRenderer';
import { ParticleSystem } from '../src/renderer/fxRenderer';
import { useGameStore } from '../src/store/gameStore';
import { Blueprint } from '../src/types';

function createMockCanvas2D(): CanvasRenderingContext2D {
  const noop = () => {};
  const grad = { addColorStop: noop };
  return new Proxy(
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
      clearRect: noop,
      fill: noop,
      stroke: noop,
      clip: noop,
      setLineDash: noop,
      fillText: noop,
      strokeText: noop,
      measureText: (t: string) => ({ width: t.length * 7 }),
      createLinearGradient: () => grad,
      createRadialGradient: () => grad,
    },
    {
      get(target, prop) {
        if (prop in target) return (target as Record<string | symbol, unknown>)[prop];
        return noop;
      },
      set(target, prop, value) {
        (target as Record<string | symbol, unknown>)[prop] = value;
        return true;
      },
    }
  ) as unknown as CanvasRenderingContext2D;
}

describe('Real Gameplay Full-Loop Bug Regression Suite', () => {
  it('1. guarantees all 12 official starter blueprints are single-tree connected, controllable, have zero ghost stage IDs, and launch cleanly', () => {
    expect(STARTER_BLUEPRINTS.length).toBe(12);

    for (const bp of STARTER_BLUEPRINTS) {
      const roots = bp.parts.filter((p) => p.parentInstanceId === null);
      expect(
        roots.length,
        `Starter blueprint ${bp.id} (${bp.name}) broke into ${roots.length} disconnected fragments: [${roots.map((r) => r.instanceId).join(', ')}]`
      ).toBe(1);

      const partIdSet = new Set(bp.parts.map((p) => p.instanceId));
      for (let sIdx = 0; sIdx < bp.stages.length; sIdx++) {
        for (const sid of bp.stages[sIdx]) {
          expect(
            partIdSet.has(sid),
            `Starter blueprint ${bp.id} stage ${sIdx} contains non-existent ghost instanceId "${sid}"`
          ).toBe(true);
        }
      }

      const hasControlPart = bp.parts.some((p) => {
        const d = PART_CATALOG[p.partId];
        return Boolean(d?.capabilities.isCommand || d?.capabilities.isProbe);
      });
      expect(
        hasControlPart,
        `Starter blueprint ${bp.id} (${bp.name}) has NO command pod or probe core!`
      ).toBe(true);

      const isPlane = bp.facility === 'sph';
      const stats = computeBlueprintStats(bp, PART_CATALOG);
      if (!isPlane) {
        expect(
          stats.twrSeaLevel,
          `Rocket preset ${bp.id} sea-level TWR must exceed 1.12 for liftoff`
        ).toBeGreaterThan(1.12);
      }

      const vessel = spawnVesselFromBlueprint({
        blueprint: bp,
        partCatalog: PART_CATALOG,
        body: EARTH_BODY,
        launchAngleDeg: isPlane ? 0.25 : 0.5,
        sampleElevationFn: sampleTerrainElevationM,
        utSec: 0,
        assignedCrewIds: ['crew_test_1'],
        horizontalRunway: isPlane,
      });

      vessel.throttle = 1.0;
      const worldVessels = [vessel];
      triggerNextStage(vessel, worldVessels, PART_CATALOG, EARTH_BODY, 0);

      let explosions = 0;
      for (let step = 1; step <= 40; step++) {
        const out = stepFlightWorld({
          vessels: worldVessels,
          activeVesselId: vessel.id,
          partCatalog: PART_CATALOG,
          bodyMap: CELESTIAL_MAP,
          sampleElevationFn: sampleTerrainElevationM,
          dtSec: 0.05,
          timeWarp: 1,
          utSec: step * 0.05,
          steerInput: 0,
        });
        explosions += out.explosions.length;
      }

      expect(explosions, `${bp.id} exploded during initial 2s takeoff`).toBe(0);
      expect(vessel.controllable, `${bp.id} must remain controllable after launch`).toBe(true);
      if (!isPlane) {
        expect(vessel.altitudeTerrainM, `${bp.id} must climb off the pad`).toBeGreaterThan(3);
      } else {
        expect(
          vessel.surfaceSpeedMS,
          `SPH plane ${bp.id} must roll & accelerate on runway immediately after staging without throttle reset!`
        ).toBeGreaterThan(8);
        expect(vessel.throttle, `SPH plane ${bp.id} throttle must NOT be reset to 0`).toBe(1.0);
      }
    }
  });

  it('2. spawns SPH aircraft right-side-up on runway (belly gear on ground) and pitches up into flight with A (+1 steerInput)', () => {
    const jetBp = STARTER_BLUEPRINTS.find((b) => b.id === 'preset_thunderbird_jet')!;
    const vessel = spawnVesselFromBlueprint({
      blueprint: jetBp,
      partCatalog: PART_CATALOG,
      body: EARTH_BODY,
      launchAngleDeg: 0.25,
      sampleElevationFn: sampleTerrainElevationM,
      utSec: 0,
      assignedCrewIds: ['pilot_1'],
      horizontalRunway: true,
    });

    // Nose gear (localX > 0 in SPH) must point toward planet ground (-rx, -ry), NOT toward the sky!
    const r = Math.hypot(vessel.x, vessel.y);
    const downX = -vessel.x / r;
    const downY = -vessel.y / r;
    const rightX = Math.sin(vessel.angle);
    const rightY = -Math.cos(vessel.angle);
    const bellyDotGround = rightX * downX + rightY * downY;
    expect(bellyDotGround).toBeGreaterThan(0.95);

    // Stage and accelerate down runway, then pull up (steerInput = +1) to lift off
    vessel.throttle = 1.0;
    const worldVessels = [vessel];
    triggerNextStage(vessel, worldVessels, PART_CATALOG, EARTH_BODY, 0);

    let ut = 0;
    for (let i = 0; i < 220; i++) {
      ut += 0.05;
      const pullUp = ut > 4.0 ? 1 : 0;
      const out = stepFlightWorld({
        vessels: worldVessels,
        activeVesselId: vessel.id,
        partCatalog: PART_CATALOG,
        bodyMap: CELESTIAL_MAP,
        sampleElevationFn: sampleTerrainElevationM,
        dtSec: 0.05,
        timeWarp: 1,
        utSec: ut,
        steerInput: pullUp,
      });
      expect(out.explosions.length).toBe(0);
    }

    expect(vessel.surfaceSpeedMS).toBeGreaterThan(45);
    expect(vessel.altitudeTerrainM).toBeGreaterThan(10);
  });

  it('3. computes physically self-consistent engine gimbal torque & lateral force for both tail pushers and nose pullers', () => {
    // Pure gimbal rocket in deep space (no reaction wheel torque: use PRB-05 Sputnik which has 0 reaction wheel, or disable EC? Better: check lateral velocity vs angularVel!)
    const gimbalBp: Blueprint = {
      id: 'bp_gimbal_check',
      name: 'Gimbal Consistency',
      facility: 'vab',
      rootInstanceId: 'tank',
      parts: [
        {
          instanceId: 'pod',
          partId: 'PRB-05',
          variant: { tier: 'XS' },
          x: 0,
          y: 7.5,
          rotation: 0,
          mirrored: false,
          parentInstanceId: 'tank',
          parentNodeId: 'top',
          attachedNodeId: 'bottom',
          stageIndex: 0,
        },
        {
          instanceId: 'tank',
          partId: 'TNK-01',
          variant: { tier: 'S', topTier: 'XS', bottomTier: 'S', length: 4.0 },
          x: 0,
          y: 5.0,
          rotation: 0,
          mirrored: false,
          parentInstanceId: null,
          stageIndex: 0,
        },
        {
          instanceId: 'eng',
          partId: 'ENG-04',
          variant: { tier: 'S' },
          x: 0,
          y: 2.2,
          rotation: 0,
          mirrored: false,
          parentInstanceId: 'tank',
          parentNodeId: 'bottom',
          attachedNodeId: 'top',
          stageIndex: 0,
        },
      ],
      stages: [['eng']],
      createdAt: 0,
      updatedAt: 0,
    };

    const vessel = spawnVesselFromBlueprint({
      blueprint: reflowBlueprintConnections(gimbalBp, PART_CATALOG),
      partCatalog: PART_CATALOG,
      body: EARTH_BODY,
      launchAngleDeg: 0,
      sampleElevationFn: () => 0,
      utSec: 0,
    });
    // Place stationary in vacuum high space pointing along +Y (angle = pi/2), so local +X (right) is world +X!
    vessel.situation = 'subOrbital';
    vessel.x = 0;
    vessel.y = EARTH_BODY.radiusM + 500_000;
    vessel.vx = 0;
    vessel.vy = 0;
    vessel.angle = Math.PI / 2; // fwd = (0, 1), right = (1, 0)
    vessel.angularVel = 0;
    vessel.sasMode = 'off';
    vessel.throttle = 1.0;
    triggerNextStage(vessel, [vessel], PART_CATALOG, EARTH_BODY, 0);

    // Command steerInput = +1 (CCW left turn -> angle increases beyond pi/2 -> angularVel > 0).
    // For a tail engine below CoM (nozzleY < 0) to push the tail to the right (+X) so the nose swings left (-X, CCW),
    // the thrust force MUST have a POSITIVE +X component (vx > 0 after one small substep)!
    stepFlightWorld({
      vessels: [vessel],
      activeVesselId: vessel.id,
      partCatalog: PART_CATALOG,
      bodyMap: { earth: EARTH_BODY },
      sampleElevationFn: () => 0,
      dtSec: 0.02,
      timeWarp: 1,
      utSec: 0.02,
      steerInput: 1,
    });

    expect(vessel.angularVel).toBeGreaterThan(0);
    expect(
      vessel.vx,
      'CCW turn (+steerInput) from tail gimbal must push tail toward +right (+X), yielding vx > 0!'
    ).toBeGreaterThan(0);
  });

  it('4. cleanly separates bottom-up assembled rockets where the decoupler is parent of the upper engine', () => {
    const bottomUpBp: Blueprint = {
      id: 'bp_bottom_up',
      name: 'Bottom-Up Stack',
      facility: 'vab',
      rootInstanceId: 'tank1',
      parts: [
        {
          instanceId: 'tank1',
          partId: 'TNK-01',
          variant: { tier: 'S', length: 3.0 },
          x: 0,
          y: 3.0,
          rotation: 0,
          mirrored: false,
          parentInstanceId: null,
          stageIndex: 0,
        },
        {
          instanceId: 'eng1',
          partId: 'ENG-04',
          variant: { tier: 'S' },
          x: 0,
          y: 0.9,
          rotation: 0,
          mirrored: false,
          parentInstanceId: 'tank1',
          parentNodeId: 'bottom',
          attachedNodeId: 'top',
          stageIndex: 0,
        },
        {
          instanceId: 'dec',
          partId: 'DEC-01',
          variant: { tier: 'S' },
          x: 0,
          y: 4.6,
          rotation: 0,
          mirrored: false,
          parentInstanceId: 'tank1',
          parentNodeId: 'top',
          attachedNodeId: 'bottom',
          stageIndex: 1,
        },
        {
          instanceId: 'tank2',
          partId: 'TNK-01',
          variant: { tier: 'S', length: 2.0 },
          x: 0,
          y: 5.7,
          rotation: 0,
          mirrored: false,
          parentInstanceId: 'dec',
          parentNodeId: 'top',
          attachedNodeId: 'bottom',
          stageIndex: 1,
        },
        {
          instanceId: 'pod',
          partId: 'CMD-01',
          variant: { tier: 'S' },
          x: 0,
          y: 7.4,
          rotation: 0,
          mirrored: false,
          parentInstanceId: 'tank2',
          parentNodeId: 'top',
          attachedNodeId: 'bottom',
          stageIndex: 1,
        },
      ],
      stages: [['eng1'], ['dec']],
      createdAt: 0,
      updatedAt: 0,
    };

    const vessel = spawnVesselFromBlueprint({
      blueprint: reflowBlueprintConnections(bottomUpBp, PART_CATALOG),
      partCatalog: PART_CATALOG,
      body: EARTH_BODY,
      launchAngleDeg: 0.5,
      sampleElevationFn: () => 10,
      utSec: 0,
      assignedCrewIds: ['c1'],
    });
    const allVessels = [vessel];
    vessel.throttle = 1;
    triggerNextStage(vessel, allVessels, PART_CATALOG, EARTH_BODY, 0);
    stepFlightWorld({
      vessels: allVessels,
      activeVesselId: vessel.id,
      partCatalog: PART_CATALOG,
      bodyMap: { earth: EARTH_BODY },
      sampleElevationFn: () => 10,
      dtSec: 0.5,
      timeWarp: 1,
      utSec: 0.5,
      steerInput: 0,
    });

    // Stage 1: decouple! Decoupler 'dec' must stay with spent booster, NOT stick to upper stage!
    const sep = triggerNextStage(vessel, allVessels, PART_CATALOG, EARTH_BODY, 0.5);
    expect(sep.separatedVessels.length).toBe(1);
    expect(vessel.parts.map((p) => p.instanceId).sort()).toEqual(['pod', 'tank2']);
    expect(sep.separatedVessels[0].parts.map((p) => p.instanceId).sort()).toEqual([
      'dec',
      'eng1',
      'tank1',
    ]);
  });

  it('5. lands suborbital & orbital capsules safely under parachutes at < 8.5 m/s with ZERO impact or thermal explosions', () => {
    // Test starter #1 Pioneer 1 full suborbital launch -> decouple -> parachute descent -> safe touchdown
    const pioneer = STARTER_BLUEPRINTS[0];
    const vessel = spawnVesselFromBlueprint({
      blueprint: pioneer,
      partCatalog: PART_CATALOG,
      body: EARTH_BODY,
      launchAngleDeg: 0.5,
      sampleElevationFn: sampleTerrainElevationM,
      utSec: 0,
      assignedCrewIds: ['astro_1'],
    });

    const worldVessels = [vessel];
    vessel.throttle = 1.0;
    // Stage 0: liftoff
    triggerNextStage(vessel, worldVessels, PART_CATALOG, EARTH_BODY, 0);

    let ut = 0;
    let stagedDecouple = false;
    let totalActiveExplosions = 0;
    let touchdownSpeed = Infinity;

    for (let step = 0; step < 2600; step++) {
      const dt = 0.25;
      ut += dt;

      // Cut engine at 8 km for a crisp suborbital hop, then decouple & arm parachute past apogee
      if (vessel.altitudeSeaLevelM > 8_000 && vessel.throttle > 0) {
        vessel.throttle = 0;
      }
      if (!stagedDecouple && vessel.altitudeSeaLevelM > 5_000 && vessel.verticalSpeedMS < -5) {
        stagedDecouple = true;
        triggerNextStage(vessel, worldVessels, PART_CATALOG, EARTH_BODY, ut); // decouple booster
        triggerNextStage(vessel, worldVessels, PART_CATALOG, EARTH_BODY, ut); // arm parachute
      }

      const out = stepFlightWorld({
        vessels: worldVessels,
        activeVesselId: vessel.id,
        partCatalog: PART_CATALOG,
        bodyMap: CELESTIAL_MAP,
        sampleElevationFn: sampleTerrainElevationM,
        dtSec: dt,
        timeWarp: 1,
        utSec: ut,
        steerInput: 0,
      });

      for (const exp of out.explosions) {
        if (exp.vesselId === vessel.id) totalActiveExplosions++;
      }
      for (const td of out.touchdowns) {
        if (td.vesselId === vessel.id) touchdownSpeed = td.speedMS;
      }
      if (vessel.situation === 'landed' || vessel.situation === 'splashed') break;
    }

    expect(totalActiveExplosions, 'Active capsule must suffer ZERO explosions').toBe(0);
    expect(['landed', 'splashed']).toContain(vessel.situation);
    expect(touchdownSpeed).toBeLessThan(8.0);
    // Fragile SCI-01 thermometer (8 m/s crash tolerance) must still be intact on the pod!
    expect(vessel.parts.some((p) => p.partId === 'SCI-01')).toBe(true);
  });

  it('6. drains symmetric fuel tanks evenly to keep CoM centered and preserves stack connections across VAB tier edits', () => {
    const symBp: Blueprint = {
      id: 'bp_sym_fuel',
      name: 'Symmetric Drain',
      facility: 'vab',
      rootInstanceId: 'coreTank',
      parts: [
        {
          instanceId: 'pod',
          partId: 'CMD-01',
          variant: { tier: 'S' },
          x: 0,
          y: 6.5,
          rotation: 0,
          mirrored: false,
          parentInstanceId: 'coreTank',
          parentNodeId: 'top',
          attachedNodeId: 'bottom',
          stageIndex: 0,
        },
        {
          instanceId: 'coreTank',
          partId: 'TNK-01',
          variant: { tier: 'S', length: 3.0 },
          x: 0,
          y: 4.0,
          rotation: 0,
          mirrored: false,
          parentInstanceId: null,
          stageIndex: 0,
        },
        {
          instanceId: 'sideTankR',
          partId: 'TNK-01',
          variant: { tier: 'S', length: 2.0 },
          x: 1.25,
          y: 4.0,
          rotation: 0,
          mirrored: false,
          parentInstanceId: 'coreTank',
          stageIndex: 0,
        },
        {
          instanceId: 'sideTankL',
          partId: 'TNK-01',
          variant: { tier: 'S', length: 2.0 },
          x: -1.25,
          y: 4.0,
          rotation: 0,
          mirrored: true,
          parentInstanceId: 'coreTank',
          stageIndex: 0,
        },
        {
          instanceId: 'eng',
          partId: 'ENG-04',
          variant: { tier: 'S' },
          x: 0,
          y: 1.8,
          rotation: 0,
          mirrored: false,
          parentInstanceId: 'coreTank',
          parentNodeId: 'bottom',
          attachedNodeId: 'top',
          stageIndex: 0,
        },
      ],
      stages: [['eng']],
      createdAt: 0,
      updatedAt: 0,
    };

    const vessel = spawnVesselFromBlueprint({
      blueprint: symBp,
      partCatalog: PART_CATALOG,
      body: EARTH_BODY,
      launchAngleDeg: 0,
      sampleElevationFn: () => 0,
      utSec: 0,
      assignedCrewIds: ['c1'],
    });
    vessel.throttle = 1;
    triggerNextStage(vessel, [vessel], PART_CATALOG, EARTH_BODY, 0);

    for (let i = 1; i <= 40; i++) {
      stepFlightWorld({
        vessels: [vessel],
        activeVesselId: vessel.id,
        partCatalog: PART_CATALOG,
        bodyMap: { earth: EARTH_BODY },
        sampleElevationFn: () => 0,
        dtSec: 0.05,
        timeWarp: 1,
        utSec: i * 0.05,
        steerInput: 0,
      });
    }

    const rTank = vessel.parts.find((p) => p.instanceId === 'sideTankR')!;
    const lTank = vessel.parts.find((p) => p.instanceId === 'sideTankL')!;
    expect(rTank.resources.liquidFuel).toBeCloseTo(lTank.resources.liquidFuel ?? 0, 5);

    // Also verify cross-tier stack snapping (e.g. small vacuum engine onto larger interstage decoupler) works in VAB!
    const snapCross = findBestAttachmentSnap({
      blueprint: {
        id: 'bp_cross',
        name: 'Cross Tier',
        facility: 'vab',
        rootInstanceId: 'eng',
        parts: [
          {
            instanceId: 'eng',
            partId: 'ENG-08',
            variant: { tier: 'M' },
            x: 0,
            y: 5,
            rotation: 0,
            mirrored: false,
            parentInstanceId: null,
            stageIndex: 0,
          },
        ],
        stages: [[]],
        createdAt: 0,
        updatedAt: 0,
      },
      partCatalog: PART_CATALOG,
      draggingPartId: 'DEC-01',
      draggingVariant: { tier: 'L' },
      cursorX: 0,
      cursorY: 3.8,
      maxSnapDistM: 1.5,
    });
    expect(snapCross).not.toBeNull();
    expect(snapCross?.snapType).toBe('stack');
  });

  it('7. renders active orbit at Level 1 Tracking Station with exact maneuver node UT mapping & supports career Revert to Editor', () => {
    const store = useGameStore.getState();
    store.startNewGame('career');
    const fundsBefore = useGameStore.getState().save.funds;
    const availCrewBefore = useGameStore
      .getState()
      .save.astronauts.filter((a) => a.status === 'available').length;

    const launched = useGameStore.getState().launchPadBlueprintDirectly();
    expect(launched).toBe(true);
    expect(useGameStore.getState().save.funds).toBeLessThan(fundsBefore);

    const activeVessel = useGameStore.getState().save.vessels[0];
    // Put vessel in 120km x 300km elliptic orbit near apoapsis and render map at Level 1 tracking station
    const rAp = EARTH_BODY.radiusM + 300_000;
    activeVessel.x = -rAp;
    activeVessel.y = 0;
    activeVessel.vx = 0;
    activeVessel.vy = -2050;
    activeVessel.situation = 'orbiting';
    activeVessel.orbit = stateToOrbit(
      activeVessel.x,
      activeVessel.y,
      activeVessel.vx,
      activeVessel.vy,
      EARTH_BODY,
      100
    );

    const targets = renderOrbitalMap(createMockCanvas2D(), {
      canvasW: 1180,
      canvasH: 820,
      camera: { focusBodyId: 'earth', panX: 0, panY: 0, pxPerMeter: 0.0002 },
      bodyMap: CELESTIAL_MAP,
      vessels: [activeVessel],
      activeVesselId: activeVessel.id,
      evaList: [],
      surfaceObjects: [],
      easterEggs: EASTER_EGGS,
      discoveredIds: {},
      utSec: 100,
      isTouchDevice: true,
      trackingStationLevel: 1,
      lang: 'zh',
    });

    // Level 1 Tracking Station MUST draw the active vessel's orbit polyline!
    expect(targets.activeOrbitScreenPolyline.length).toBeGreaterThan(50);

    // Clicking on a polyline sample point must map utGuessSec accurately to that exact point in space!
    const samplePt = targets.activeOrbitScreenPolyline[40];
    const predictedState = orbitToState(activeVessel.orbit!, EARTH_BODY.mu, samplePt.utGuessSec);
    // Earth center on screen when focusBodyId === 'earth' and pan === 0 is (canvasW/2, canvasH/2)
    const predSx = 1180 / 2 + predictedState.x * 0.0002;
    const predSy = 820 / 2 - predictedState.y * 0.0002;
    expect(Math.hypot(predSx - samplePt.sx, predSy - samplePt.sy)).toBeLessThan(2.0);

    // Career Revert to Editor must restore pre-launch funds and crew availability!
    const storeAny = useGameStore.getState() as unknown as {
      revertToEditor?: () => void;
    };
    expect(typeof storeAny.revertToEditor).toBe('function');
    storeAny.revertToEditor!();
    expect(useGameStore.getState().screen).toBe('vab');
    expect(useGameStore.getState().save.funds).toBe(fundsBefore);
    expect(
      useGameStore.getState().save.astronauts.filter((a) => a.status === 'available').length
    ).toBe(availCrewBefore);
  });

  it('8. wakes up 1000x on-rails time-warping vessels smoothly at atmosphere/low-altitude entry without tunneling through the planet core, and cleans up impacting debris', () => {
    const moon = CELESTIAL_MAP.moon;
    const probeBp = STARTER_BLUEPRINTS[0];
    const vessel = spawnVesselFromBlueprint({
      blueprint: probeBp,
      partCatalog: PART_CATALOG,
      body: moon,
      launchAngleDeg: 0,
      sampleElevationFn: sampleTerrainElevationM,
      utSec: 0,
      assignedCrewIds: ['astro_1'],
    });

    // Put active vessel at 60 km above Moon falling straight down at -1200 m/s
    // Under a naive 55s (dtSim = 0.055 * 1000) step, -1200 * 55 = -66 km would tunnel straight into terrain/core!
    vessel.situation = 'subOrbital';
    vessel.x = moon.radiusM + 60_000;
    vessel.y = 0;
    vessel.vx = -1200;
    vessel.vy = 15;
    vessel.throttle = 0;
    vessel.orbit = stateToOrbit(vessel.x, vessel.y, vessel.vx, vessel.vy, moon, 0);

    // Also add an uncontrolled spent booster debris falling from 50 km (> safeMinRailsAlt) on-rails into Moon
    const debris = JSON.parse(JSON.stringify(vessel)) as typeof vessel;
    debris.id = 'debris_spent_stage';
    debris.category = 'debris';
    debris.controllable = false;
    debris.x = moon.radiusM + 50_000;
    debris.vx = -1200;
    debris.orbit = stateToOrbit(debris.x, debris.y, debris.vx, debris.vy, moon, 0);

    const vessels = [vessel, debris];
    const out = stepFlightWorld({
      vessels,
      activeVesselId: vessel.id,
      partCatalog: PART_CATALOG,
      bodyMap: CELESTIAL_MAP,
      sampleElevationFn: sampleTerrainElevationM,
      dtSec: 55, // 0.055s real frame * 1000x warp
      timeWarp: 1000,
      utSec: 55,
      steerInput: 0,
    });

    // Active vessel must have been binary-search clipped above terrain with 0 explosions!
    expect(out.explosions.filter((e) => e.vesselId === vessel.id).length).toBe(0);
    expect(vessel.altitudeTerrainM).toBeGreaterThan(2_000);
    expect(vessels.some((v) => v.id === vessel.id)).toBe(true);
    // Uncontrolled impacting debris must have been destroyed & cleaned up without array-out-of-bounds crash
    expect(vessels.some((v) => v.id === 'debris_spent_stage')).toBe(false);
  });

  it('9. completes decoupler stage-test, sample-keep recovery science, and orbit periapsis contracts accurately while refreshing distinct contracts', () => {
    const store = useGameStore.getState();
    store.startNewGame('career');

    // 9a. Refreshing offered contracts must generate a fresh batch
    const beforeTitles = useGameStore
      .getState()
      .save.contracts.filter((c) => c.status === 'offered')
      .map((c) => c.id)
      .join(',');
    useGameStore.getState().refreshOfferedContracts();
    const afterTitles = useGameStore
      .getState()
      .save.contracts.filter((c) => c.status === 'offered')
      .map((c) => c.id)
      .join(',');
    expect(afterTitles).not.toBe(beforeTitles);

    // 9b. Inject an active decoupler part-test contract + science-collect contract + strict LEO orbit contract
    useGameStore.setState((st) => ({
      save: {
        ...st.save,
        funds: 100_000,
        contracts: [
          {
            id: 'test_decoupler_contract',
            agencyId: 'aurora',
            type: 'partTest',
            titleZh: '级间分离器飞行测试',
            titleEn: 'Decoupler Flight Test',
            briefingZh: '',
            briefingEn: '',
            status: 'active',
            advanceFunds: 0,
            rewardFunds: 5000,
            rewardScience: 2,
            rewardReputation: 5,
            deadlineUtSec: null,
            objectives: [
              {
                id: 'obj_dec',
                textZh: '在 2km-20km 高度激活 DEC-01',
                textEn: 'Test DEC-01',
                completed: false,
                checkKind: 'activatePart',
                targetBodyId: 'earth',
                targetPartId: 'DEC-01',
                minAltM: 2000,
                maxAltM: 20000,
              },
            ],
          },
          {
            id: 'test_keep_science_contract',
            agencyId: 'deep_space',
            type: 'science',
            titleZh: '地球科学数据采集',
            titleEn: 'Earth Science Collection',
            briefingZh: '',
            briefingEn: '',
            status: 'active',
            advanceFunds: 0,
            rewardFunds: 6000,
            rewardScience: 3,
            rewardReputation: 5,
            deadlineUtSec: null,
            objectives: [
              {
                id: 'obj_sci',
                textZh: '带回地球科学数据',
                textEn: 'Collect Science',
                completed: false,
                checkKind: 'collectScience',
                targetBodyId: 'earth',
              },
            ],
          },
          {
            id: 'test_strict_orbit_contract',
            agencyId: 'horizon',
            type: 'milestone',
            titleZh: '近地圆轨入轨',
            titleEn: 'Enter LEO',
            briefingZh: '',
            briefingEn: '',
            status: 'active',
            advanceFunds: 0,
            rewardFunds: 12000,
            rewardScience: 5,
            rewardReputation: 10,
            deadlineUtSec: null,
            objectives: [
              {
                id: 'obj_orb',
                textZh: '进入 Pe >= 75km 地球轨道',
                textEn: 'Orbit Earth Pe >= 75km',
                completed: false,
                checkKind: 'enterOrbit',
                targetBodyId: 'earth',
                minPeriapsisM: 75_000,
              },
            ],
          },
        ],
      },
    }));

    expect(useGameStore.getState().launchPadBlueprintDirectly()).toBe(true);
    const v = useGameStore.getState().save.vessels[0];

    // Grazing 71km periapsis MUST NOT satisfy minPeriapsisM: 75_000
    v.situation = 'orbiting';
    v.altitudeSeaLevelM = 10_000;
    v.orbit = {
      bodyId: 'earth',
      semiMajorAxisM: EARTH_BODY.radiusM + 80_000,
      eccentricity: 0.001,
      argOfPeriapsisRad: 0,
      meanAnomalyAtEpochRad: 0,
      epochTimeSec: 0,
      direction: -1,
      periapsisAltM: 71_000,
      apoapsisAltM: 89_000,
      periodSec: 5400,
    };
    useGameStore.getState().evaluateContractsAndMilestonesInFlight(v);
    expect(
      useGameStore.getState().save.contracts.find((c) => c.id === 'test_strict_orbit_contract')
        ?.status
    ).toBe('active');

    // Staging DEC-01 at 10 km altitude MUST complete the decoupler test contract!
    useGameStore.getState().notifyStagePartsActivatedInFlight(['DEC-01'], v);
    expect(
      useGameStore.getState().save.contracts.find((c) => c.id === 'test_decoupler_contract')
        ?.status
    ).toBe('completed');

    // Running SCI-01 experiment -> choosing 'keep' -> landing & recovering on Earth MUST complete collectScience!
    v.situation = 'landed';
    v.altitudeSeaLevelM = 12;
    const sciPart = v.parts.find((p) => p.partId === 'SCI-01')!;
    useGameStore.getState().runPartScienceExperiment(sciPart.instanceId);
    expect(useGameStore.getState().activeScienceReportModal).not.toBeNull();
    useGameStore.getState().resolveScienceReportModal('keep');
    useGameStore.getState().recoverActiveVessel();
    expect(
      useGameStore.getState().save.contracts.find((c) => c.id === 'test_keep_science_contract')
        ?.status
    ).toBe('completed');
  });

  it('10. isolates Quick Sandbox VAB sessions so career progress in localStorage is never overwritten', () => {
    const mockStorage = new Map<string, string>();
    const origWindow = (globalThis as Record<string, unknown>).window;
    (globalThis as Record<string, unknown>).window = {
      localStorage: {
        getItem: (k: string) => mockStorage.get(k) ?? null,
        setItem: (k: string, val: string) => {
          mockStorage.set(k, val);
        },
        removeItem: (k: string) => {
          mockStorage.delete(k);
        },
      },
    };

    try {
      useGameStore.getState().startNewGame('career');
      useGameStore.setState((st) => ({
        save: { ...st.save, funds: 43210, saveName: '正式生涯主存档' },
      }));
      useGameStore.getState().saveNow();

      const storedCareerBefore = mockStorage.get('starward_save_v1');
      expect(storedCareerBefore).toContain('43210');

      // Enter Quick Sandbox VAB and save/launch inside quick session
      useGameStore.getState().openQuickVab();
      useGameStore.getState().saveNow();
      expect(useGameStore.getState().save.mode).toBe('sandbox');

      // Career save in 'starward_save_v1' MUST remain untouched!
      const storedCareerAfter = mockStorage.get('starward_save_v1');
      expect(storedCareerAfter).toBe(storedCareerBefore);
    } finally {
      if (origWindow === undefined) {
        delete (globalThis as Record<string, unknown>).window;
      } else {
        (globalThis as Record<string, unknown>).window = origWindow;
      }
    }
  });

  it('11. locks current attitude cleanly when switching SAS from retrograde back to stability, and requires outbound objectives before completing returnHome contracts', () => {
    // 11a. SAS retrograde -> stability attitude lock check
    const vessel = spawnVesselFromBlueprint({
      blueprint: STARTER_BLUEPRINTS[0],
      partCatalog: PART_CATALOG,
      body: EARTH_BODY,
      launchAngleDeg: 0,
      sampleElevationFn: () => 0,
      utSec: 0,
      assignedCrewIds: ['pilot_1'],
    });
    vessel.situation = 'orbiting';
    vessel.x = 0;
    vessel.y = EARTH_BODY.radiusM + 120_000;
    vessel.vx = -2200; // moving toward -X -> prograde = pi, retrograde = 0
    vessel.vy = 0;
    vessel.angle = Math.PI / 2; // initially pointing +90 deg
    vessel.sasTargetAngle = Math.PI / 2;
    vessel.sasMode = 'retrograde';
    vessel.throttle = 0;

    // Let SAS auto-rotate vessel toward retrograde with zero manual steerInput until aligned & settled
    for (let i = 1; i <= 340; i++) {
      stepFlightWorld({
        vessels: [vessel],
        activeVesselId: vessel.id,
        partCatalog: PART_CATALOG,
        bodyMap: { earth: EARTH_BODY },
        sampleElevationFn: () => 0,
        dtSec: 0.05,
        timeWarp: 1,
        utSec: i * 0.05,
        steerInput: 0,
      });
    }
    const retroTargetNow = Math.atan2(-vessel.vy, -vessel.vx);
    const retroAlignedAngle = vessel.angle;
    expect(Math.abs(retroAlignedAngle - retroTargetNow)).toBeLessThan(0.15);

    // Switch back to 'stability': vessel MUST hold near retroAlignedAngle, NOT whip back toward stale +pi/2!
    vessel.sasMode = 'stability';
    for (let i = 1; i <= 60; i++) {
      stepFlightWorld({
        vessels: [vessel],
        activeVesselId: vessel.id,
        partCatalog: PART_CATALOG,
        bodyMap: { earth: EARTH_BODY },
        sampleElevationFn: () => 0,
        dtSec: 0.05,
        timeWarp: 1,
        utSec: 17 + i * 0.05,
        steerInput: 0,
      });
    }
    expect(Math.abs(vessel.angle - retroAlignedAngle)).toBeLessThan(0.08);

    // 11b. Round-trip contract returnHome must NOT tick prematurely on a 2km grass hop
    useGameStore.getState().startNewGame('career');
    useGameStore.setState((st) => ({
      save: {
        ...st.save,
        contracts: [
          {
            id: 'test_lunar_roundtrip',
            agencyId: 'horizon',
            type: 'tourist',
            titleZh: '绕月观光安全往返',
            titleEn: 'Lunar Roundtrip',
            briefingZh: '',
            briefingEn: '',
            status: 'active',
            advanceFunds: 0,
            rewardFunds: 50000,
            rewardScience: 10,
            rewardReputation: 20,
            deadlineUtSec: null,
            objectives: [
              {
                id: 'obj_moon_orb',
                textZh: '进入月球轨道',
                textEn: 'Orbit Moon',
                completed: false,
                checkKind: 'enterOrbit',
                targetBodyId: 'moon',
              },
              {
                id: 'obj_return',
                textZh: '安全返回地球',
                textEn: 'Return to Earth',
                completed: false,
                checkKind: 'returnHome',
                targetBodyId: 'earth',
              },
            ],
          },
        ],
      },
    }));

    expect(useGameStore.getState().launchPadBlueprintDirectly()).toBe(true);
    const hopVessel = useGameStore.getState().save.vessels[0];
    hopVessel.situation = 'landed';
    hopVessel.soiBodyId = 'earth';
    hopVessel.missionTimeSec = 45;
    useGameStore.getState().evaluateContractsAndMilestonesInFlight(hopVessel);

    const cAfterHop = useGameStore
      .getState()
      .save.contracts.find((c) => c.id === 'test_lunar_roundtrip')!;
    expect(
      cAfterHop.objectives.find((o) => o.id === 'obj_return')!.completed,
      'returnHome must NOT complete before outbound Moon objective is completed!'
    ).toBe(false);
  });

  it('12. ascends vertically from the launchpad with ZERO lateral ground drift and keeps exhaust smoke strictly above ground without mid-air pad-deflector plumes', () => {
    // 12a. Vertical liftoff from Equatorial Spaceport (0.5 deg) MUST NOT drift laterally hundreds of meters relative to terrain/VAB!
    const launchDeg = 0.5;
    const launchRad = (launchDeg * Math.PI) / 180;
    const rocket = spawnVesselFromBlueprint({
      blueprint: STARTER_BLUEPRINTS[0],
      partCatalog: PART_CATALOG,
      body: EARTH_BODY,
      launchAngleDeg: launchDeg,
      sampleElevationFn: sampleTerrainElevationM,
      utSec: 0,
      assignedCrewIds: ['pilot_1'],
    });

    rocket.throttle = 1.0;
    const worldVessels = [rocket];
    triggerNextStage(rocket, worldVessels, PART_CATALOG, EARTH_BODY, 0);

    for (let step = 1; step <= 80; step++) {
      stepFlightWorld({
        vessels: worldVessels,
        activeVesselId: rocket.id,
        partCatalog: PART_CATALOG,
        bodyMap: CELESTIAL_MAP,
        sampleElevationFn: sampleTerrainElevationM,
        dtSec: 0.05,
        timeWarp: 1,
        utSec: step * 0.05,
        steerInput: 0,
      });
    }

    const thetaAfter4s = Math.atan2(rocket.y, rocket.x);
    const horizontalDriftMeters = Math.abs(thetaAfter4s - launchRad) * EARTH_BODY.radiusM;
    expect(rocket.altitudeTerrainM).toBeGreaterThan(20);
    expect(
      horizontalDriftMeters,
      `Vertical launch drifted ${horizontalDriftMeters.toFixed(1)}m sideways relative to launchpad in 4s!`
    ).toBeLessThan(1.0);

    // 12b. Exhaust smoke at 85m AGL (96m ASL) must flow downward behind nozzle (no 20+ m/s sideways deflector split),
    // and ground-level exhaust particles must deflect along terrain instead of tunneling underground!
    const psMidAir = new ParticleSystem();
    const groundR = EARTH_BODY.radiusM + 12;
    psMidAir.emitEngineExhaust({
      worldX: groundR + 85,
      worldY: 0,
      dirX: -1,
      dirY: 0,
      vesselVx: 22,
      vesselVy: 0,
      plumeType: 'kerolox',
      exitDiameterM: 1.2,
      throttle: 1.0,
      altitudeM: 97,
      nozzleGroundAltM: 85,
      groundRadiusM: groundR,
      hasAtmosphere: true,
      isOnPad: false,
      dt: 0.05,
    });
    expect(psMidAir.particles.length).toBeGreaterThan(0);
    const maxLateralSpeedMidAir = Math.max(...psMidAir.particles.map((p) => Math.abs(p.vy)));
    expect(
      maxLateralSpeedMidAir,
      'Mid-air rocket at 85m AGL must NOT spray sideways flame-trench plumes!'
    ).toBeLessThan(6.0);

    const psGround = new ParticleSystem();
    for (let f = 0; f < 10; f++) {
      psGround.emitEngineExhaust({
        worldX: groundR + 0.8,
        worldY: 0,
        dirX: -1,
        dirY: 0,
        vesselVx: 0.5,
        vesselVy: 0,
        plumeType: 'kerolox',
        exitDiameterM: 1.2,
        throttle: 1.0,
        altitudeM: 12.8,
        nozzleGroundAltM: 0.8,
        groundRadiusM: groundR,
        hasAtmosphere: true,
        isOnPad: true,
        dt: 0.05,
      });
      psGround.step(0.05, -9.81, 0, true, 0, 0, groundR);
    }
    const minParticleR = Math.min(...psGround.particles.map((p) => Math.hypot(p.x, p.y)));
    expect(
      minParticleR,
      `Smoke particles tunneled ${groundR - minParticleR}m underground below the grass!`
    ).toBeGreaterThanOrEqual(groundR - 0.05);
  });

  it('13. builds SPH aircraft in authentic 2D side-profile (dorsal tailfin, flush lateral wings, ventral gear) and climbs cleanly off runway', () => {
    const sphPresets = STARTER_BLUEPRINTS.filter((bp) => bp.facility === 'sph');
    expect(sphPresets.length).toBeGreaterThanOrEqual(2);

    for (const bp of sphPresets) {
      // 13a. Dorsal vertical stabilizer on -x (sky side), landing gear on +x (runway side),
      // and horizontal wings/canards mounted flush as lateral surface overlays without poking below gear!
      const dorsalFin = bp.parts.find((p) => p.partId === 'AER-10');
      expect(dorsalFin, `${bp.name} must have dorsal vertical tailfin AER-10`).toBeDefined();
      expect(dorsalFin!.x).toBeLessThan(-0.5);
      expect(dorsalFin!.mirrored).toBe(true);

      const gears = bp.parts.filter((p) => PART_CATALOG[p.partId]?.capabilities.landingGear);
      expect(gears.length).toBeGreaterThanOrEqual(2);
      for (const g of gears) {
        expect(g.x, `${bp.name} gear ${g.instanceId} must mount on ventral +x belly`).toBeGreaterThan(0.4);
        expect(g.mirrored).toBe(false);
      }

      const mainWings = bp.parts.filter(
        (p) => p.partId === 'AER-05' || p.partId === 'AER-06' || p.partId === 'AER-07' || p.partId === 'AER-08'
      );
      expect(mainWings.length).toBeGreaterThanOrEqual(2);
      for (const w of mainWings) {
        const wDef = PART_CATALOG[w.partId]!;
        const wGeo = wDef.resolve(w.variant);
        expect(wDef.isSurfaceOverlay).toBe(true);
        // Horizontal wing side-profile bottom extent (+x) must stay well above expanded landing gear wheels!
        expect(w.x + wGeo.width / 2).toBeLessThan(1.0);
      }
    }
  });

  it('13b. SPH aircraft take off from the runway with zero explosions and climb cleanly above 120m', () => {
    const sphPresets = STARTER_BLUEPRINTS.filter((bp) => bp.facility === 'sph');
    for (const bp of sphPresets) {
      const plane = spawnVesselFromBlueprint({
        blueprint: bp,
        partCatalog: PART_CATALOG,
        body: EARTH_BODY,
        launchAngleDeg: 0.25,
        sampleElevationFn: sampleTerrainElevationM,
        utSec: 0,
        assignedCrewIds: ['astro_1', 'astro_2'],
        horizontalRunway: true,
      });

      const world = [plane];
      plane.throttle = 1.0;
      plane.brakesEnabled = false;
      triggerNextStage(plane, world, PART_CATALOG, EARTH_BODY, 0);

      let explosions = 0;
      for (let step = 1; step <= 800; step++) {
        const localUp = Math.atan2(plane.y, plane.x);
        const horizRightAngle = localUp - Math.PI / 2;
        let pitchAboveHoriz = plane.angle - horizRightAngle;
        while (pitchAboveHoriz > Math.PI) pitchAboveHoriz -= Math.PI * 2;
        while (pitchAboveHoriz < -Math.PI) pitchAboveHoriz += Math.PI * 2;

        // Rotate smoothly once airspeed > 60 m/s and hold ~18 deg climb pitch
        const steer =
          plane.surfaceSpeedMS > 60 && pitchAboveHoriz < (18 * Math.PI) / 180 ? 0.9 : 0;

        const out = stepFlightWorld({
          vessels: world,
          activeVesselId: plane.id,
          partCatalog: PART_CATALOG,
          bodyMap: CELESTIAL_MAP,
          sampleElevationFn: sampleTerrainElevationM,
          dtSec: 0.05,
          timeWarp: 1,
          utSec: step * 0.05,
          steerInput: steer,
        });
        explosions += out.explosions.length;
      }

      expect(explosions, `${bp.name} suffered runway takeoff explosion`).toBe(0);
      expect(plane.altitudeTerrainM, `${bp.name} must lift off and climb cleanly`).toBeGreaterThan(120);

      // Also test aggressive pilot input: holding full pull-up (steerInput = +1) continuously from 1.5s low speed!
      const planeFullPull = spawnVesselFromBlueprint({
        blueprint: bp,
        partCatalog: PART_CATALOG,
        body: EARTH_BODY,
        launchAngleDeg: 0.25,
        sampleElevationFn: sampleTerrainElevationM,
        utSec: 0,
        assignedCrewIds: ['astro_1', 'astro_2'],
        horizontalRunway: true,
      });
      const worldPull = [planeFullPull];
      planeFullPull.throttle = 1.0;
      planeFullPull.brakesEnabled = false;
      triggerNextStage(planeFullPull, worldPull, PART_CATALOG, EARTH_BODY, 0);

      let pullExplosions = 0;
      for (let step = 1; step <= 280; step++) {
        const utNow = step * 0.05;
        const out = stepFlightWorld({
          vessels: worldPull,
          activeVesselId: planeFullPull.id,
          partCatalog: PART_CATALOG,
          bodyMap: CELESTIAL_MAP,
          sampleElevationFn: sampleTerrainElevationM,
          dtSec: 0.05,
          timeWarp: 1,
          utSec: utNow,
          steerInput: utNow >= 1.5 ? 1.0 : 0,
        });
        pullExplosions += out.explosions.length;
      }
      const rNow = Math.hypot(planeFullPull.x, planeFullPull.y);
      const rxNow = planeFullPull.x / rNow;
      const ryNow = planeFullPull.y / rNow;
      const fwdDotEast = Math.cos(planeFullPull.angle) * ryNow - Math.sin(planeFullPull.angle) * rxNow;
      const sinPitchEnd = Math.cos(planeFullPull.angle) * rxNow + Math.sin(planeFullPull.angle) * ryNow;

      expect(pullExplosions, `${bp.name} exploded under continuous full pull-up`).toBe(0);
      expect(fwdDotEast, `${bp.name} flipped backward over vertical under full pull-up!`).toBeGreaterThan(0.5);
      expect(sinPitchEnd, `${bp.name} must hold positive climb pitch`).toBeGreaterThan(0.15);
      expect(planeFullPull.verticalSpeedMS, `${bp.name} must climb upward`).toBeGreaterThan(10);
      expect(planeFullPull.altitudeTerrainM, `${bp.name} must gain altitude under full pull-up`).toBeGreaterThan(40);
    }
  });

  it('14. anchors ground lines strictly to world coordinates so they shift in camera view when the vessel moves', () => {
    // Capture vertical ground tick lines near the bottom of screen (around local theta = 90 deg, top of planet where +x_world is right on screen!)
    const captureGroundTickScreenXs = (shiftMetersX: number): number[] => {
      const segments: { x0: number; y0: number; x1: number; y1: number }[] = [];
      let curX = 0;
      let curY = 0;
      let inTransform = false;
      const baseCtx = createMockCanvas2D();
      const spyCtx = new Proxy(baseCtx, {
        get(target, prop) {
          if (prop === 'translate' || prop === 'rotate') {
            return () => {
              inTransform = true;
            };
          }
          if (prop === 'restore') {
            return () => {
              inTransform = false;
            };
          }
          if (prop === 'moveTo') {
            return (x: number, y: number) => {
              curX = x;
              curY = y;
            };
          }
          if (prop === 'lineTo') {
            return (x: number, y: number) => {
              if (!inTransform) {
                segments.push({ x0: curX, y0: curY, x1: x, y1: y });
              }
              curX = x;
              curY = y;
            };
          }
          return (target as unknown as Record<string, unknown>)[prop as string];
        },
      });

      const th0 = Math.PI / 2; // North pole: local tangent is horizontal (+worldX = +screenX), local radial is +worldY
      const elev = sampleTerrainElevationM(EARTH_BODY, th0);
      const originX = shiftMetersX;
      const originY = EARTH_BODY.radiusM + elev + 12;

      renderCelestialAndTerrain(spyCtx, {
        body: EARTH_BODY,
        api: {
          sampleElevationM: sampleTerrainElevationM,
          sampleBiome: sampleBiomeAtAngle,
          sampleLandmark: sampleLandmarkAtAngle,
        },
        originX,
        originY,
        pxPerMeter: 18,
        canvasWidthPx: 1180,
        canvasHeightPx: 820,
        sunDirX: 0,
        sunDirY: 1,
        skyHorizonColor: '#000000',
        timeSec: 0,
        quality: 'high',
        launchpadLevel: 2,
      });

      // Vertical ground ticks near view center (|x| < 18m, radial length > 1.5m and nearly vertical |dx| < 0.2m)
      return segments
        .filter(
          (s) =>
            Math.abs(s.x0) < 18 &&
            Math.abs(s.x1 - s.x0) < 0.15 &&
            Math.abs(s.y1 - s.y0) > 1.5 &&
            Math.abs(s.y1 - s.y0) < 200
        )
        .map((s) => Number(s.x0.toFixed(3)))
        .sort((a, b) => a - b);
    };

    const ticksAt0 = captureGroundTickScreenXs(0);
    const shiftM = 1.35; // Fractional shift not equal to grid period
    const ticksShifted = captureGroundTickScreenXs(shiftM);

    expect(ticksAt0.length).toBeGreaterThan(8);
    expect(ticksShifted.length).toBeGreaterThan(8);

    // Every interior tick from ticksAt0 (within [-14, +14]) must appear at x - shiftM in ticksShifted (proving world-anchored motion!)
    const interior = ticksAt0.filter((x) => x > -14 && x < 14);
    expect(interior.length).toBeGreaterThan(5);
    for (const x0 of interior) {
      const expectedShiftedX = x0 - shiftM;
      const hasMovedMatch = ticksShifted.some((xs) => Math.abs(xs - expectedShiftedX) < 0.05);
      const stuckAtSameScreenPos = ticksShifted.some((xs) => Math.abs(xs - x0) < 0.05);
      expect(hasMovedMatch, `Ground line at ${x0}m did not move to ${expectedShiftedX}m when vessel moved!`).toBe(true);
      expect(stuckAtSameScreenPos, `Ground line stuck at camera position ${x0}m!`).toBe(false);
    }
  });
});
