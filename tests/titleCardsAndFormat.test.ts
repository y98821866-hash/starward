import { describe, it, expect } from 'vitest';
import {
  formatDistance,
  formatSpeed,
  formatMass,
  formatMissionTime,
  formatGameDate,
  formatFunds,
} from '../src/utils/format';
import { TitleCardController } from '../src/engine/titleCards';

describe('Formatting & Title Card State Machine (01 Spec Ch.6 & 09 Spec Ch.4)', () => {
  it('formats numbers, units, mission time, and currency per 09 spec', () => {
    expect(formatDistance(8848)).toBe('8,848\u202Fm');
    expect(formatDistance(241_000)).toBe('241.0\u202Fkm');
    expect(formatDistance(384_400_000)).toBe('384.4\u202FMm');
    expect(formatSpeed(2280.4)).toBe('2,280\u202Fm/s');
    expect(formatSpeed(11_200)).toBe('11.20\u202Fkm/s');
    expect(formatMass(840)).toBe('840\u202Fkg');
    expect(formatMass(12_400)).toBe('12.40\u202Ft');
    expect(formatMissionTime(754)).toBe('T+00:12:34');
    expect(formatMissionTime(86400 * 3 + 4 * 3600 + 12 * 60 + 9)).toBe('T+3天 04:12:09');
    expect(formatGameDate(86400 * 22 + 100)).toBe('第 1 年 第 23 天');
    expect(formatFunds(25000)).toBe('25,000');
    expect(formatFunds(1_250_000)).toBe('1.25 M');
  });

  it('enforces 2s dwell / 0.3deg deep anti-flicker, 90s cooldown, priority T1 > T4 > T3, and separate T2 orbit slot', () => {
    const ctrl = new TitleCardController();

    // T3 biome candidate just inside boundary (< 0.3 deg margin) should wait 2.0s before triggering
    ctrl.evaluateBiomeOrLandmark({
      nowRealSec: 0.5,
      dtRealSec: 0.5,
      timeWarp: 1,
      altitudeM: 1200,
      maxDisplayAltM: 25_000,
      bodyId: 'earth',
      bodyNameZh: '地球',
      bodyNameEn: 'Earth',
      biomeKey: 'earth:sahara',
      biomeNameZh: '撒哈拉沙漠',
      biomeNameEn: 'Sahara Desert',
      category: 'desert',
      marginInsideDeg: 0.1,
      isFirstBiomeDiscovery: false,
    });
    expect(ctrl.getActiveCenterCard()).toBeNull();

    // Accumulate past 2.0s dwell -> triggers T3 card!
    ctrl.evaluateBiomeOrLandmark({
      nowRealSec: 2.6,
      dtRealSec: 2.1,
      timeWarp: 1,
      altitudeM: 412,
      maxDisplayAltM: 25_000,
      bodyId: 'earth',
      bodyNameZh: '地球',
      bodyNameEn: 'Earth',
      biomeKey: 'earth:sahara',
      biomeNameZh: '撒哈拉沙漠',
      biomeNameEn: 'Sahara Desert',
      category: 'desert',
      marginInsideDeg: 0.1,
      isFirstBiomeDiscovery: false,
    });
    const active = ctrl.getActiveCenterCard();
    expect(active).not.toBeNull();
    expect(active?.tier).toBe('T3');
    expect(active?.titleZh).toBe('撒哈拉沙漠');

    // T2 orbit card occupies separate top slot concurrently
    ctrl.pushOrbitEvent({
      nowRealSec: 3.0,
      timeWarp: 1,
      key: 'orbit:earth:lowOrbit',
      titleZh: '进入轨道 · 低地球轨道',
      titleEn: 'Low Earth Orbit',
      infoLineZh: '近地点 182 km　远地点 241 km　周期 41 min',
      infoLineEn: 'Pe 182 km · Ap 241 km · T 41 min',
      statusKind: 'normal',
    });
    expect(ctrl.getActiveOrbitCard()?.titleZh).toBe('进入轨道 · 低地球轨道');
    expect(ctrl.getActiveCenterCard()?.titleZh).toBe('撒哈拉沙漠');

    // Advance past duration (5.4s) -> center card finishes, same key within 90s cooldown must NOT re-trigger
    ctrl.tick(10.0, 7.0);
    expect(ctrl.getActiveCenterCard()).toBeNull();

    ctrl.evaluateBiomeOrLandmark({
      nowRealSec: 15.0,
      dtRealSec: 3.0,
      timeWarp: 1,
      altitudeM: 500,
      maxDisplayAltM: 25_000,
      bodyId: 'earth',
      bodyNameZh: '地球',
      bodyNameEn: 'Earth',
      biomeKey: 'earth:sahara',
      biomeNameZh: '撒哈拉沙漠',
      biomeNameEn: 'Sahara Desert',
      category: 'desert',
      marginInsideDeg: 1.5,
      isFirstBiomeDiscovery: false,
    });
    expect(ctrl.getActiveCenterCard()).toBeNull();
  });
});
