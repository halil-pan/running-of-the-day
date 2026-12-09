import type { GearCategory, RunFeeling } from '../models/index';

export const FEELING_LABELS: Record<RunFeeling, string> = {
  1: '轻松',
  2: '舒适',
  3: '刚好',
  4: '吃力',
  5: '极限',
};

export const CATEGORY_LABELS: Record<GearCategory, string> = {
  shoes: '跑鞋',
  apparel: '服饰',
  accessory: '配件',
};

export function calculatePace(distanceKm: number, durationSec: number): number {
  if (distanceKm <= 0 || durationSec <= 0) {
    return 0;
  }
  return durationSec / distanceKm;
}

export function formatDistance(distanceKm: number): string {
  return distanceKm.toFixed(2);
}

/** 51:36 / 1:02:03 */
export function formatDurationClock(totalSec: number): string {
  const safe = Math.max(0, Math.round(totalSec));
  const hours = Math.floor(safe / 3600);
  const minutes = Math.floor((safe % 3600) / 60);
  const seconds = safe % 60;
  if (hours > 0) {
    return `${hours}:${String(minutes).padStart(2, '0')}:${String(seconds).padStart(2, '0')}`;
  }
  return `${String(minutes).padStart(2, '0')}:${String(seconds).padStart(2, '0')}`;
}

/** 5'02" */
export function formatPace(paceSecPerKm: number): string {
  if (!Number.isFinite(paceSecPerKm) || paceSecPerKm <= 0) {
    return '--\'--"';
  }
  const rounded = Math.round(paceSecPerKm);
  const minutes = Math.floor(rounded / 60);
  const seconds = rounded % 60;
  return `${minutes}'${String(seconds).padStart(2, '0')}"`;
}

export function clampNumber(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value));
}

export function parsePositiveNumber(value: string): number {
  const parsed = Number.parseFloat(value);
  return Number.isFinite(parsed) && parsed > 0 ? parsed : 0;
}

export function formatStartedAt(value: string): string {
  return value || '--:--';
}
