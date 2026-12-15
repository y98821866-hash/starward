import {
  BIOME_CATEGORY_SPEC,
  BiomeCategory,
  TitleCardEvent,
  TitleCardTier,
  UI_COLORS,
} from '../types';
import { formatDistance } from '../utils/format';

/** 黑白线稿主题：任何传入的类别色统一换算为灰阶 hex */
function toGrayHex(input: string): string {
  const m = /^#?([0-9a-fA-F]{6})/.exec(String(input).trim());
  if (!m) return '#e6e6e6';
  const r = parseInt(m[1].slice(0, 2), 16);
  const g = parseInt(m[1].slice(2, 4), 16);
  const b = parseInt(m[1].slice(4, 6), 16);
  const lum = (0.299 * r + 0.587 * g + 0.114 * b) / 255;
  const v = Math.round((0.6 + 0.4 * lum) * 255).toString(16).padStart(2, '0');
  return '#' + v + v + v;
}

export interface ActiveTitleCardState {
  event: TitleCardEvent;
  elapsedSec: number;
}

const PRIORITY_SCORE: Record<TitleCardTier, number> = {
  T1: 40,
  T2: 30,
  T4: 20,
  T3: 10,
};

const COOLDOWN_SEC = 90;

/**
 * 地名与轨道淡入淡出标题卡状态机（严格执行 01_视觉系统与界面.md 第 6 章规范）
 * - T1 天体 / T4 地标 / T3 地貌与着陆共享居中主槽位（26% 屏幕高度），队列最多 2 张，同级新卡替换旧卡
 * - T2 轨道卡独立使用顶部居中槽位（顶栏下方 96 px）
 * - 防闪烁：停留 >= 2.0s 或深入边界 >= 0.3° 才触发
 * - 冷却：同一 key 90s 内不重复弹出
 * - 时间加速 > 5x 时队列只保留最后一张
 */
export class TitleCardController {
  private centerActive: ActiveTitleCardState | null = null;
  private centerQueue: TitleCardEvent[] = [];
  private orbitActive: ActiveTitleCardState | null = null;
  private orbitQueue: TitleCardEvent[] = [];

  private lastTriggeredAt: Map<string, number> = new Map();
  private dwellKey: string | null = null;
  private dwellAccumSec = 0;
  private idCounter = 1;
  private durationScale = 1.0;

  public setDurationScale(scale: number): void {
    this.durationScale = Math.max(0.5, Math.min(2.0, scale));
  }

  public getActiveCenterCard(): TitleCardEvent | null {
    return this.centerActive ? this.centerActive.event : null;
  }

  public getActiveCenterState(): ActiveTitleCardState | null {
    return this.centerActive;
  }

  public getActiveOrbitCard(): TitleCardEvent | null {
    return this.orbitActive ? this.orbitActive.event : null;
  }

  public getActiveOrbitState(): ActiveTitleCardState | null {
    return this.orbitActive;
  }

  public reset(): void {
    this.centerActive = null;
    this.centerQueue = [];
    this.orbitActive = null;
    this.orbitQueue = [];
    this.lastTriggeredAt.clear();
    this.dwellKey = null;
    this.dwellAccumSec = 0;
  }

  private isOnCooldown(key: string, nowRealSec: number): boolean {
    const prev = this.lastTriggeredAt.get(key);
    return prev !== undefined && nowRealSec - prev < COOLDOWN_SEC;
  }

  public tick(nowRealSec: number, dtRealSec: number): void {
    if (this.centerActive) {
      this.centerActive.elapsedSec += dtRealSec;
      if (this.centerActive.elapsedSec >= this.centerActive.event.durationSec) {
        this.centerActive = null;
      }
    }
    if (!this.centerActive && this.centerQueue.length > 0) {
      this.centerQueue.sort((a, b) => PRIORITY_SCORE[b.tier] - PRIORITY_SCORE[a.tier]);
      const next = this.centerQueue.shift()!;
      this.centerActive = { event: next, elapsedSec: 0 };
      this.lastTriggeredAt.set(next.key, nowRealSec);
    }

    if (this.orbitActive) {
      this.orbitActive.elapsedSec += dtRealSec;
      if (this.orbitActive.elapsedSec >= this.orbitActive.event.durationSec) {
        this.orbitActive = null;
      }
    }
    if (!this.orbitActive && this.orbitQueue.length > 0) {
      const next = this.orbitQueue.shift()!;
      this.orbitActive = { event: next, elapsedSec: 0 };
      this.lastTriggeredAt.set(next.key, nowRealSec);
    }
  }

  private enqueueCenter(ev: TitleCardEvent, nowRealSec: number, timeWarp: number): boolean {
    if (this.isOnCooldown(ev.key, nowRealSec)) return false;
    if (this.centerActive?.event.key === ev.key) return false;

    if (timeWarp > 5) {
      this.centerQueue = [ev];
      return true;
    }

    if (!this.centerActive) {
      this.centerActive = { event: ev, elapsedSec: 0 };
      this.lastTriggeredAt.set(ev.key, nowRealSec);
      return true;
    }

    // 同层级新卡替换队列中的旧卡
    const existingIdx = this.centerQueue.findIndex((q) => q.tier === ev.tier);
    if (existingIdx >= 0) {
      this.centerQueue[existingIdx] = ev;
    } else if (this.centerQueue.length < 2) {
      this.centerQueue.push(ev);
    } else {
      // 替换优先级最低的排队卡
      let lowestIdx = 0;
      if (
        PRIORITY_SCORE[this.centerQueue[1].tier] <=
        PRIORITY_SCORE[this.centerQueue[0].tier]
      ) {
        lowestIdx = 1;
      }
      if (PRIORITY_SCORE[ev.tier] >= PRIORITY_SCORE[this.centerQueue[lowestIdx].tier]) {
        this.centerQueue[lowestIdx] = ev;
      }
    }
    return true;
  }

  /** 触发 T1 进入天体引力范围标题卡 */
  public pushCelestialSoiCard(opts: {
    nowRealSec: number;
    timeWarp: number;
    bodyId: string;
    nameZh: string;
    nameEn: string;
    themeColor: string;
    radiusKm: number;
    gravityMS2: number;
  }): boolean {
    const ev: TitleCardEvent = {
      id: `tc_${this.idCounter++}`,
      tier: 'T1',
      key: `soi:${opts.bodyId}`,
      categoryTextZh: '天体 · 引力范围',
      categoryTextEn: 'CELESTIAL · SPHERE OF INFLUENCE',
      categoryColor: toGrayHex(opts.themeColor),
      titleZh: opts.nameZh,
      titleEn: opts.nameEn.toUpperCase().split('').join(' '),
      infoLineZh: `进入引力范围 · 半径 ${Math.round(opts.radiusKm)} km · 表面重力 ${opts.gravityMS2.toFixed(2)} m/s²`,
      infoLineEn: `Entered SOI · Radius ${Math.round(opts.radiusKm)} km · Surface Gravity ${opts.gravityMS2.toFixed(2)} m/s²`,
      bodyId: opts.bodyId,
      durationSec: 6.2 * this.durationScale, // 1.2入 + 4.0停 + 1.0出
    };
    return this.enqueueCenter(ev, opts.nowRealSec, opts.timeWarp);
  }

  /** 触发 T2 轨道状态变化胶囊卡 */
  public pushOrbitEvent(opts: {
    nowRealSec: number;
    timeWarp: number;
    key: string;
    titleZh: string;
    titleEn: string;
    infoLineZh: string;
    infoLineEn: string;
    statusKind: 'normal' | 'escape' | 'aerobrake' | 'impact' | 'milestone';
  }): boolean {
    if (this.isOnCooldown(opts.key, opts.nowRealSec)) return false;
    if (this.orbitActive?.event.key === opts.key) return false;

    const colorMap: Record<typeof opts.statusKind, string> = {
      normal: '#7FD3FF',
      escape: '#B98CFF',
      aerobrake: '#FFB547',
      impact: '#FF6B6B',
      milestone: UI_COLORS.milestoneGold,
    };

    const hold = opts.statusKind === 'impact' ? 5.0 : 3.5;
    const ev: TitleCardEvent = {
      id: `tc_${this.idCounter++}`,
      tier: 'T2',
      key: opts.key,
      categoryTextZh: '轨道状态',
      categoryTextEn: 'ORBITAL REGIME',
      categoryColor: toGrayHex(colorMap[opts.statusKind]),
      titleZh: opts.titleZh,
      titleEn: opts.titleEn,
      infoLineZh: opts.infoLineZh,
      infoLineEn: opts.infoLineEn,
      orbitStatusKind: opts.statusKind,
      durationSec: (0.35 + hold + 0.5) * this.durationScale,
    };

    if (opts.timeWarp > 5) {
      this.orbitQueue = [ev];
      return true;
    }

    if (!this.orbitActive) {
      this.orbitActive = { event: ev, elapsedSec: 0 };
      this.lastTriggeredAt.set(ev.key, opts.nowRealSec);
    } else {
      this.orbitQueue = [ev];
    }
    return true;
  }

  /** 触发着陆 / 溅落标题卡（01 文档 6.7 节） */
  public pushTouchdownCard(opts: {
    nowRealSec: number;
    splashed: boolean;
    regionNameZh: string;
    regionNameEn: string;
    category: BiomeCategory;
    touchdownSpeedMS: number;
    nearestLandmarkNoteZh?: string;
    nearestLandmarkNoteEn?: string;
  }): boolean {
    const cat = BIOME_CATEGORY_SPEC[opts.category];
    const verbZh = opts.splashed ? '溅落' : '着陆';
    const verbEn = opts.splashed ? 'SPLASHDOWN' : 'TOUCHDOWN';
    const noteZh = opts.nearestLandmarkNoteZh ? ` · ${opts.nearestLandmarkNoteZh}` : '';
    const noteEn = opts.nearestLandmarkNoteEn ? ` · ${opts.nearestLandmarkNoteEn}` : '';
    const ev: TitleCardEvent = {
      id: `tc_${this.idCounter++}`,
      tier: 'T3',
      key: `touchdown:${opts.regionNameEn}`,
      categoryTextZh: `── ${verbZh} ──`,
      categoryTextEn: `── ${verbEn} ──`,
      categoryColor: toGrayHex(cat.color),
      titleZh: `${verbZh}于 ${opts.regionNameZh}`,
      titleEn: opts.regionNameEn,
      infoLineZh: `接地速度 ${opts.touchdownSpeedMS.toFixed(1)} m/s${noteZh}`,
      infoLineEn: `Touchdown ${opts.touchdownSpeedMS.toFixed(1)} m/s${noteEn}`,
      durationSec: 5.4 * this.durationScale,
    };
    return this.enqueueCenter(ev, opts.nowRealSec, 1);
  }

  /** 触发隐藏彩蛋发现卡（T4 金色星尘风格） */
  public pushEasterEggCard(opts: {
    nowRealSec: number;
    eggId: string;
    nameZh: string;
    nameEn: string;
    taglineZh: string;
    taglineEn: string;
    bodyNameZh: string;
    bodyNameEn: string;
    isFirstDiscovery: boolean;
  }): boolean {
    const ev: TitleCardEvent = {
      id: `tc_${this.idCounter++}`,
      tier: 'T4',
      key: `egg:${opts.eggId}`,
      categoryTextZh: '── 秘闻 · 隐藏奇观 ──',
      categoryTextEn: '── ANOMALY · SECRET DISCOVERY ──',
      categoryColor: UI_COLORS.milestoneGold,
      titleZh: opts.nameZh,
      titleEn: opts.nameEn,
      taglineZh: opts.taglineZh,
      taglineEn: opts.taglineEn,
      infoLineZh: `${opts.bodyNameZh} · 已收录至档案馆秘闻录`,
      infoLineEn: `${opts.bodyNameEn} · Archived in Secret Codex`,
      isFirstDiscovery: opts.isFirstDiscovery,
      isEasterEgg: true,
      durationSec: 6.6 * this.durationScale,
    };
    return this.enqueueCenter(ev, opts.nowRealSec, 1);
  }

  /** 每帧评估低空地貌 T3 或知名地标 T4（含防闪烁与高度阈值） */
  public evaluateBiomeOrLandmark(opts: {
    nowRealSec: number;
    dtRealSec: number;
    timeWarp: number;
    altitudeM: number;
    maxDisplayAltM: number;
    bodyId: string;
    bodyNameZh: string;
    bodyNameEn: string;
    biomeKey: string;
    biomeNameZh: string;
    biomeNameEn: string;
    category: BiomeCategory;
    marginInsideDeg: number;
    isFirstBiomeDiscovery: boolean;
    subseaDepthNoteM?: number; // 如挑战者深渊 -10994 m
    landmark?: {
      key: string;
      nameZh: string;
      nameEn: string;
      taglineZh: string;
      taglineEn: string;
      triggerAltM: number;
      isFirstDiscovery: boolean;
    } | null;
  }): { triggeredKind: 'landmark' | 'biome' | null } {
    // 优先判断知名地标 T4
    if (opts.landmark && opts.altitudeM <= opts.landmark.triggerAltM) {
      if (!this.isOnCooldown(opts.landmark.key, opts.nowRealSec)) {
        const deepEnough = opts.marginInsideDeg >= 0.3;
        if (this.dwellKey !== opts.landmark.key) {
          this.dwellKey = opts.landmark.key;
          this.dwellAccumSec = opts.dtRealSec;
        } else {
          this.dwellAccumSec += opts.dtRealSec;
        }
        if (deepEnough || this.dwellAccumSec >= 2.0) {
          const infoAltZh =
            opts.subseaDepthNoteM !== undefined && opts.subseaDepthNoteM < 0
              ? `下方深 ${formatDistance(Math.abs(opts.subseaDepthNoteM))}`
              : `海拔 ${formatDistance(Math.max(0, Math.round(opts.altitudeM)))}`;
          const infoAltEn =
            opts.subseaDepthNoteM !== undefined && opts.subseaDepthNoteM < 0
              ? `Depth below ${formatDistance(Math.abs(opts.subseaDepthNoteM))}`
              : `Alt ${formatDistance(Math.max(0, Math.round(opts.altitudeM)))}`;
          const catSpec = BIOME_CATEGORY_SPEC[opts.category];
          const ok = this.enqueueCenter(
            {
              id: `tc_${this.idCounter++}`,
              tier: 'T4',
              key: opts.landmark.key,
              categoryTextZh: `── 知名地标 · ${catSpec.nameZh} ──`,
              categoryTextEn: `── LANDMARK · ${catSpec.nameEn.toUpperCase()} ──`,
              categoryColor: UI_COLORS.milestoneGold,
              titleZh: opts.landmark.nameZh,
              titleEn: opts.landmark.nameEn,
              taglineZh: opts.landmark.taglineZh,
              taglineEn: opts.landmark.taglineEn,
              infoLineZh: `${opts.bodyNameZh} · ${infoAltZh}`,
              infoLineEn: `${opts.bodyNameEn} · ${infoAltEn}`,
              bodyId: opts.bodyId,
              isFirstDiscovery: opts.landmark.isFirstDiscovery,
              durationSec: 6.4 * this.durationScale, // 1.2入 + 4.0停 + 1.2出
            },
            opts.nowRealSec,
            opts.timeWarp
          );
          if (ok) return { triggeredKind: 'landmark' };
        }
        return { triggeredKind: null };
      }
    }

    // 判断常规地貌区 T3
    if (opts.altitudeM > opts.maxDisplayAltM) {
      this.dwellKey = null;
      this.dwellAccumSec = 0;
      return { triggeredKind: null };
    }

    if (this.isOnCooldown(opts.biomeKey, opts.nowRealSec)) {
      return { triggeredKind: null };
    }

    const deepEnough = opts.marginInsideDeg >= 0.3;
    if (this.dwellKey !== opts.biomeKey) {
      this.dwellKey = opts.biomeKey;
      this.dwellAccumSec = opts.dtRealSec;
    } else {
      this.dwellAccumSec += opts.dtRealSec;
    }

    if (deepEnough || this.dwellAccumSec >= 2.0) {
      const catSpec = BIOME_CATEGORY_SPEC[opts.category];
      const ok = this.enqueueCenter(
        {
          id: `tc_${this.idCounter++}`,
          tier: 'T3',
          key: opts.biomeKey,
          categoryTextZh: `── 地貌 · ${catSpec.nameZh} ──`,
          categoryTextEn: `── BIOME · ${catSpec.nameEn.toUpperCase()} ──`,
          categoryColor: toGrayHex(catSpec.color),
          titleZh: opts.biomeNameZh,
          titleEn: opts.biomeNameEn,
          infoLineZh: `${opts.bodyNameZh} · 海拔 ${formatDistance(Math.max(0, Math.round(opts.altitudeM)))}`,
          infoLineEn: `${opts.bodyNameEn} · Alt ${formatDistance(Math.max(0, Math.round(opts.altitudeM)))}`,
          bodyId: opts.bodyId,
          isFirstDiscovery: opts.isFirstBiomeDiscovery,
          durationSec: 5.4 * this.durationScale, // 1.2入 + 3.0停 + 1.2出
        },
        opts.nowRealSec,
        opts.timeWarp
      );
      if (ok) return { triggeredKind: 'biome' };
    }

    return { triggeredKind: null };
  }
}
