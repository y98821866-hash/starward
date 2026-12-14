/// <reference types="vite/client" />
import { describe, expect, it } from 'vitest';
import {
  ALL_CELESTIAL_BODIES,
  CELESTIAL_MAP,
  EARTH_BODY,
  EASTER_EGGS,
  getEasterEggPositionInBodyFrame,
  sampleTerrainElevationM,
} from '../src/data/celestials';
import { PART_CATALOG } from '../src/data/parts';
import { TECH_TREE_NODES } from '../src/data/career/techTree';
import { generateAvailableContracts } from '../src/data/career/contractsAndScience';
import { STARTER_BLUEPRINTS } from '../src/data/career/starterBlueprints';
import { spawnVesselFromBlueprint, stepFlightWorld } from '../src/engine/physics';

const RAW_SOURCE_FILES = import.meta.glob<string>('../src/**/*.{ts,tsx}', {
  query: '?raw',
  import: 'default',
  eager: true,
});

describe('Cross-Module Referential Integrity & Art Spec Guardrails', () => {
  it('ensures 100% of dynamic contract foreign keys (bodyId, landmarkId, biomeId, partId) exist in catalogs across all epochs', () => {
    const allLandmarkIds = new Set<string>();
    const allBiomeIds = new Set<string>();
    for (const b of ALL_CELESTIAL_BODIES) {
      for (const lm of b.landmarks) allLandmarkIds.add(lm.id);
      for (const bm of b.biomes) allBiomeIds.add(bm.id);
    }

    const techStages: string[][] = [
      ['start'],
      ['start', 'general_rocketry', 'flight_control', 'basic_science'],
      ['start', 'general_rocketry', 'adv_rocketry', 'landing', 'lunar_landing', 'docking'],
      TECH_TREE_NODES.map((n) => n.id),
    ];

    let checkedContracts = 0;
    const DAY_SEC = 86_400;

    for (const unlocked of techStages) {
      for (let batch = 0; batch < 26; batch++) {
        const utSec = batch * 15 * DAY_SEC;
        const contracts = generateAvailableContracts(unlocked, 350, [], [], utSec);
        for (const c of contracts) {
          checkedContracts++;
          for (const obj of c.objectives) {
            if (obj.targetBodyId) {
              expect(
                CELESTIAL_MAP[obj.targetBodyId],
                `Contract ${c.id} references missing bodyId: ${obj.targetBodyId}`
              ).toBeDefined();
            }
            if (obj.targetLandmarkId) {
              const targetBody = obj.targetBodyId ? CELESTIAL_MAP[obj.targetBodyId] : undefined;
              const existsInBody = targetBody
                ? targetBody.landmarks.some((lm) => lm.id === obj.targetLandmarkId)
                : allLandmarkIds.has(obj.targetLandmarkId);
              expect(
                existsInBody,
                `Contract ${c.id} references missing landmarkId: ${obj.targetLandmarkId}`
              ).toBe(true);
            }
            if (obj.targetBiomeId) {
              const targetBody = obj.targetBodyId ? CELESTIAL_MAP[obj.targetBodyId] : undefined;
              const existsInBody = targetBody
                ? targetBody.biomes.some((bm) => bm.id === obj.targetBiomeId)
                : allBiomeIds.has(obj.targetBiomeId);
              expect(
                existsInBody,
                `Contract ${c.id} references missing biomeId: ${obj.targetBiomeId}`
              ).toBe(true);
            }
            if (obj.targetPartId) {
              expect(
                PART_CATALOG[obj.targetPartId],
                `Contract ${c.id} references missing partId: ${obj.targetPartId}`
              ).toBeDefined();
            }
          }
        }
      }
    }

    expect(checkedContracts).toBeGreaterThan(200);
  });

  it('guarantees zero position discrepancy for all 8 Easter Eggs between map markers and flight triggers across arbitrary utSec', () => {
    expect(EASTER_EGGS.length).toBe(8);

    for (const egg of EASTER_EGGS) {
      const body = CELESTIAL_MAP[egg.bodyId];
      expect(body, `Easter egg ${egg.id} body ${egg.bodyId} must exist`).toBeDefined();

      const p0 = getEasterEggPositionInBodyFrame(egg, body, sampleTerrainElevationM, 0);
      const pLater = getEasterEggPositionInBodyFrame(
        egg,
        body,
        sampleTerrainElevationM,
        12_000_000
      );

      if (egg.surfaceDeg !== undefined) {
        expect(p0.isOrbital).toBe(false);
        const expectedR = body.radiusM + sampleTerrainElevationM(body, p0.angleRad);
        expect(Math.abs(Math.hypot(p0.x, p0.y) - expectedR)).toBeLessThan(1e-5);
        expect(Math.hypot(pLater.x - p0.x, pLater.y - p0.y)).toBeLessThan(1e-9);
      } else {
        expect(p0.isOrbital).toBe(true);
        expect(egg.orbitRadiusM).toBeDefined();
        expect(Math.abs(Math.hypot(p0.x, p0.y) - (egg.orbitRadiusM ?? 0))).toBeLessThan(1e-3);
        expect(Math.abs(Math.hypot(pLater.x, pLater.y) - (egg.orbitRadiusM ?? 0))).toBeLessThan(
          1e-3
        );
        // 公转轨道彩蛋随宇宙时间真实运动
        expect(Math.hypot(pLater.x - p0.x, pLater.y - p0.y)).toBeGreaterThan(1000);
      }
    }
  });

  it('spawns SPH preset aircraft flush on horizontal runway with tangential forward thrust and zero mid-air floating', () => {
    const sphPresets = STARTER_BLUEPRINTS.filter((bp) => bp.facility === 'sph');
    expect(sphPresets.length).toBeGreaterThanOrEqual(2);

    for (const bp of sphPresets) {
      const vessel = spawnVesselFromBlueprint({
        blueprint: bp,
        partCatalog: PART_CATALOG,
        body: EARTH_BODY,
        launchAngleDeg: 0.25,
        sampleElevationFn: sampleTerrainElevationM,
        utSec: 0,
        assignedCrewIds: [],
        horizontalRunway: true,
      });

      const localUp = Math.atan2(vessel.y, vessel.x);
      // 机头朝向水平跑道切向（与当地天顶夹角 ~90°）
      expect(Math.abs(Math.cos(vessel.angle - localUp))).toBeLessThan(0.05);

      // 飞机质心离地真高合理贴合起落架（绝不因翼展/机身长度被误算为半高而悬空 > 3.5m）
      expect(vessel.altitudeTerrainM).toBeGreaterThan(0.1);
      expect(vessel.altitudeTerrainM).toBeLessThan(3.8);

      // 激活发动机并松开刹车在跑道滑跑 1.0 秒，验证沿水平切向正前方加速且零爆炸
      vessel.throttle = 1.0;
      vessel.brakesEnabled = false;
      for (const p of vessel.parts) {
        if (PART_CATALOG[p.partId]?.resolve(p.variant).engine) {
          p.engineActive = true;
        }
      }

      const fwdX = Math.cos(vessel.angle);
      const fwdY = Math.sin(vessel.angle);
      const v0Fwd = vessel.vx * fwdX + vessel.vy * fwdY;

      let totalExplosions = 0;
      for (let i = 0; i < 20; i++) {
        const res = stepFlightWorld({
          vessels: [vessel],
          activeVesselId: vessel.id,
          evaList: [],
          activeEvaId: null,
          partCatalog: PART_CATALOG,
          bodyMap: CELESTIAL_MAP,
          sampleElevationFn: sampleTerrainElevationM,
          dtSec: 0.05,
          timeWarp: 1,
          utSec: (i + 1) * 0.05,
          steerInput: 0,
          rcsForwardInput: 0,
          rcsRightInput: 0,
          wheelDriveInput: 0,
        });
        totalExplosions += res.explosions.length;
      }

      const v1Fwd = vessel.vx * fwdX + vessel.vy * fwdY;
      expect(totalExplosions, `SPH aircraft ${bp.id} exploded on runway`).toBe(0);
      expect(
        v1Fwd - v0Fwd,
        `SPH aircraft ${bp.id} must accelerate forward along runway tangent`
      ).toBeGreaterThan(0.5);
    }
  });

  it('enforces zero native colorful Emoji characters across the entire src/ codebase', () => {
    const entries = Object.entries(RAW_SOURCE_FILES);
    expect(entries.length).toBeGreaterThan(30);

    // 匹配所有补充平面彩色 Emoji (\u{1F300}-\u{1FAFF}) 以及常见 BMP 彩色符号 Emoji (⚡⚠️✅❌⭐✨🔥等)
    const colorfulEmojiRe =
      /[\u{1F300}-\u{1FAFF}\u26A1\u26A0\u2705\u274C\u274E\u2B50\u2728\u26D4\u267B\u2693\u26EA\u26F2-\u26FA\u2708-\u270D]/u;

    const violations: string[] = [];
    for (const [relPath, content] of entries) {
      const lines = content.split(/\r?\n/);
      lines.forEach((line, idx) => {
        const m = line.match(colorfulEmojiRe);
        if (m) {
          violations.push(`${relPath}:${idx + 1} -> "${m[0]}"`);
        }
      });
    }

    expect(violations, `Found forbidden native colorful Emoji:\n${violations.join('\n')}`).toEqual(
      []
    );
  });
});
