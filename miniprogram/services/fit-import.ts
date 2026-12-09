import type { TrackShape } from '../models/index';
import type { LatLonPoint } from './track';

/**
 * 纯计算模块：不依赖 `wx`、不依赖其它运行时模块。
 * 这样 Node 测试可以直接用 `--experimental-strip-types` 加载，不需要构建产物；
 * 轨迹抽稀由调用方传入 `buildTrackShape`（见 `run-edit`），保持模块边界清晰。
 */

/** FIT epoch：1989-12-31T00:00:00Z（与 fit-reader 保持一致） */
export const FIT_EPOCH_OFFSET_SEC = 631065600;

/** 与 run-edit 表单校验保持一致 */
export const FIT_DISTANCE_RANGE = { min: 0.01, max: 100 } as const;
export const FIT_MAX_BYTES = 5 * 1024 * 1024;

export interface FitImportSummary {
  distanceKm: number | null;
  durationSec: number | null;
  paceSecPerKm: number | null;
  /** 本地墙钟时间 HH:mm */
  startedAt: string | null;
  avgHeartRate: number | null;
  avgCadence: number | null;
  calories: number | null;
  /** 原始经纬度，只在内存里用来抽稀，不落盘 */
  positions: LatLonPoint[];
  recordCount: number;
  /** 文件里缺的展示字段，用于「字段缺失就跳过」的提示 */
  missingFields: string[];
}

export interface FitSummaryMessage {
  timestamp?: number;
  startTime?: number;
  totalElapsedTimeSec?: number;
  totalTimerTimeSec?: number;
  totalDistanceMeters?: number;
  totalCalories?: number;
  avgHeartRate?: number;
  avgCadence?: number;
}

export interface FitSummaryRecord {
  timestamp?: number;
  latitude?: number;
  longitude?: number;
  distanceMeters?: number;
  heartRate?: number;
  cadence?: number;
}

export interface FitSummaryActivity {
  timestamp?: number;
  totalTimerTimeSec?: number;
  localTimestamp?: number;
}

/** 只需要 reader 结果里用到的几个字段，测试可以直接构造对象 */
export interface FitSummaryInput {
  records: FitSummaryRecord[];
  sessions: FitSummaryMessage[];
  laps: FitSummaryMessage[];
  activities: FitSummaryActivity[];
  recordCount: number;
}

function pad2(value: number): string {
  return value < 10 ? `0${value}` : String(value);
}

function round2(value: number): number {
  return Math.round(value * 100) / 100;
}

function average(values: number[]): number | null {
  const usable = values.filter((value) => Number.isFinite(value) && value > 0);
  if (usable.length === 0) {
    return null;
  }
  return Math.round(usable.reduce((sum, value) => sum + value, 0) / usable.length);
}

function pickPositive(...values: Array<number | null | undefined>): number | null {
  for (const value of values) {
    if (typeof value === 'number' && Number.isFinite(value) && value > 0) {
      return value;
    }
  }
  return null;
}

/**
 * FIT 解析结果 → 表单可填的数据。
 *
 * 字段优先级按 issue #6：session 优先，lap / activity / record 兜底；
 * 缺失的字段留空，由用户手动补充，绝不写 0 覆盖已有值。
 */
export interface SummarizeOptions {
  /** 文件里没有 activity.local_timestamp 时，用设备时区偏移兜底（秒，东八区 = 28800） */
  deviceOffsetSec?: number;
}

export function summarizeFit(
  fit: FitSummaryInput,
  options: SummarizeOptions = {},
): FitImportSummary {
  const session = fit.sessions[0];
  const lap = fit.laps[0];
  const activity = fit.activities[0];
  const records = fit.records;
  const lastRecord = records.length > 0 ? records[records.length - 1] : undefined;
  const firstTimestamp = records.find((record) => typeof record.timestamp === 'number')?.timestamp;
  const lastTimestamp = lastRecord?.timestamp;
  const recordDuration =
    typeof firstTimestamp === 'number' && typeof lastTimestamp === 'number'
      ? lastTimestamp - firstTimestamp
      : null;

  const distanceMeters = pickPositive(
    session?.totalDistanceMeters,
    lap?.totalDistanceMeters,
    lastRecord?.distanceMeters,
  );
  const durationSec = pickPositive(
    session?.totalTimerTimeSec,
    session?.totalElapsedTimeSec,
    lap?.totalTimerTimeSec,
    lap?.totalElapsedTimeSec,
    activity?.totalTimerTimeSec,
    recordDuration,
  );

  const distanceKm = distanceMeters === null ? null : round2(distanceMeters / 1000);
  const duration = durationSec === null ? null : Math.round(durationSec);
  const paceSecPerKm =
    distanceKm && distanceKm > 0 && duration && duration > 0
      ? Math.round(duration / distanceKm)
      : null;

  let startedAt: string | null = null;
  const startTimestamp = pickPositive(session?.startTime, lap?.startTime);
  if (startTimestamp !== null) {
    // activity.local_timestamp 与 activity.timestamp 的差就是设备时区偏移，
    // 用 UTC getter 读出「本地墙钟」，不依赖手机当前时区
    const activityOffset =
      typeof activity?.localTimestamp === 'number' && typeof activity?.timestamp === 'number'
        ? activity.localTimestamp - activity.timestamp
        : null;
    const localOffset = activityOffset ?? options.deviceOffsetSec ?? 0;
    const start = new Date((startTimestamp + localOffset + FIT_EPOCH_OFFSET_SEC) * 1000);
    if (!Number.isNaN(start.getTime())) {
      startedAt = `${pad2(start.getUTCHours())}:${pad2(start.getUTCMinutes())}`;
    }
  }

  const positions = records
    .filter(
      (record) =>
        typeof record.latitude === 'number' &&
        typeof record.longitude === 'number' &&
        record.latitude !== 0 &&
        record.longitude !== 0,
    )
    .map((record) => ({ lat: record.latitude as number, lon: record.longitude as number }));

  const missingFields: string[] = [];
  if (distanceKm === null) {
    missingFields.push('距离');
  }
  if (duration === null) {
    missingFields.push('时长');
  }
  if (startedAt === null) {
    missingFields.push('开始时间');
  }

  return {
    distanceKm,
    durationSec: duration,
    paceSecPerKm,
    startedAt,
    avgHeartRate: pickPositive(
      session?.avgHeartRate,
      average(records.map((record) => record.heartRate ?? 0)),
    ),
    avgCadence: pickPositive(
      session?.avgCadence,
      average(records.map((record) => record.cadence ?? 0)),
    ),
    calories: pickPositive(session?.totalCalories),
    positions,
    recordCount: fit.recordCount,
    missingFields,
  };
}

/** 距离/时长是否落在表单可接受范围内：越界的解析结果不直接写入记录 */
export function isSummaryWritable(summary: FitImportSummary): boolean {
  if (summary.distanceKm === null || summary.durationSec === null) {
    return false;
  }
  if (summary.distanceKm < FIT_DISTANCE_RANGE.min || summary.distanceKm > FIT_DISTANCE_RANGE.max) {
    return false;
  }
  return summary.durationSec > 0 && summary.durationSec <= 86400;
}

/** 轨迹缺失时把「轨迹」补进缺字段提示 */
export function appendTrackMissing(missingFields: string[], track: TrackShape | null): string[] {
  return track ? missingFields : [...missingFields, '轨迹'];
}
