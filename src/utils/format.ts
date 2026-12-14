// 严格遵循 docs/art-spec/09_界面组件库.md 第 4 节 & 06_生涯模式与航天中心.md 第 1 节

const NARROW_SPACE = '\u202F';

export function formatWithCommas(num: number, decimals = 0): string {
  if (!Number.isFinite(num)) return '∞';
  const sign = num < 0 ? '−' : '';
  const abs = Math.abs(num);
  const fixed = abs.toFixed(decimals);
  const [intPart, fracPart] = fixed.split('.');
  const formattedInt =
    intPart.length >= 4 ? intPart.replace(/\B(?=(\d{3})+(?!\d))/g, ',') : intPart;
  return fracPart !== undefined ? `${sign}${formattedInt}.${fracPart}` : `${sign}${formattedInt}`;
}

export function formatDistance(meters: number): string {
  if (!Number.isFinite(meters)) return '∞';
  const abs = Math.abs(meters);
  if (abs < 10_000) {
    return `${formatWithCommas(Math.round(meters), 0)}${NARROW_SPACE}m`;
  }
  if (abs < 10_000_000) {
    return `${formatWithCommas(meters / 1_000, 1)}${NARROW_SPACE}km`;
  }
  if (abs < 10_000_000_000) {
    return `${formatWithCommas(meters / 1_000_000, 1)}${NARROW_SPACE}Mm`;
  }
  return `${formatWithCommas(meters / 1_000_000_000, 2)}${NARROW_SPACE}Gm`;
}

export function formatSpeed(ms: number): string {
  if (!Number.isFinite(ms)) return '0\u202Fm/s';
  const abs = Math.abs(ms);
  if (abs < 10_000) {
    return `${formatWithCommas(Math.round(ms), 0)}${NARROW_SPACE}m/s`;
  }
  return `${formatWithCommas(ms / 1_000, 2)}${NARROW_SPACE}km/s`;
}

export function formatMass(kg: number): string {
  if (Math.abs(kg) < 1_000) {
    return `${formatWithCommas(Math.round(kg), 0)}${NARROW_SPACE}kg`;
  }
  return `${formatWithCommas(kg / 1_000, 2)}${NARROW_SPACE}t`;
}

export function formatMissionTime(sec: number, isCountdown = false): string {
  const prefix = isCountdown ? 'T−' : 'T+';
  const total = Math.max(0, Math.floor(Math.abs(sec)));
  const days = Math.floor(total / 86400);
  const rem = total % 86400;
  const h = String(Math.floor(rem / 3600)).padStart(2, '0');
  const m = String(Math.floor((rem % 3600) / 60)).padStart(2, '0');
  const s = String(rem % 60).padStart(2, '0');
  if (days > 0) {
    return `${prefix}${days}天 ${h}:${m}:${s}`;
  }
  return `${prefix}${h}:${m}:${s}`;
}

export function formatGameDate(utSec: number, lang: 'zh' | 'en' = 'zh'): string {
  const totalDays = Math.floor(Math.max(0, utSec) / 86400);
  const year = Math.floor(totalDays / 365) + 1;
  const day = (totalDays % 365) + 1;
  if (lang === 'en') {
    return `Year ${year}, Day ${day}`;
  }
  return `第 ${year} 年 第 ${day} 天`;
}

export function formatFunds(amount: number): string {
  const abs = Math.abs(amount);
  const sign = amount < 0 ? '−' : '';
  if (abs >= 1_000_000) {
    return `${sign}${(abs / 1_000_000).toFixed(2)} M`;
  }
  const intStr = Math.round(abs)
    .toString()
    .replace(/\B(?=(\d{3})+(?!\d))/g, ',');
  return `${sign}${intStr}`;
}

export function formatPeriodShort(sec: number, lang: 'zh' | 'en' = 'zh'): string {
  if (!Number.isFinite(sec)) return '∞';
  if (sec < 120) return `${Math.round(sec)}${NARROW_SPACE}s`;
  if (sec < 7200) return `${Math.round(sec / 60)}${NARROW_SPACE}min`;
  if (sec < 86400 * 3) return `${(sec / 3600).toFixed(1)}${NARROW_SPACE}h`;
  return `${(sec / 86400).toFixed(1)}${NARROW_SPACE}${lang === 'zh' ? '天' : 'd'}`;
}
