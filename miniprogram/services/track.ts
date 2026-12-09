import type { TrackPoint, TrackShape } from '../models/index';

export interface LatLonPoint {
  lat: number;
  lon: number;
}

export interface TrackRect {
  x: number;
  y: number;
  width: number;
  height: number;
}

/**
 * 抽稀在「投影后的像素空间」里做，阈值与 POC 一致：700 × 300 画布、内边距 24、
 * Douglas-Peucker ε = 1px。42.195 km / 15,000 点在 POC 里保留 117 点。
 */
export const TRACK_PROJECT_WIDTH = 700;
export const TRACK_PROJECT_HEIGHT = 300;
export const TRACK_PROJECT_PADDING = 24;
export const TRACK_SIMPLIFY_EPSILON_PX = 1;

const METERS_PER_DEGREE_LAT = 110540;
const METERS_PER_DEGREE_LON = 111320;
/** 纯水平/纯垂直轨迹的宽高比兜底，避免除零 */
const EXTREME_ASPECT = 50;

function round3(value: number): number {
  return Math.round(value * 1000) / 1000;
}

function clamp01(value: number): number {
  return Math.min(1, Math.max(0, value));
}

function isUsablePoint(point: LatLonPoint): boolean {
  return (
    Number.isFinite(point.lat) &&
    Number.isFinite(point.lon) &&
    Math.abs(point.lat) <= 90 &&
    Math.abs(point.lon) <= 180 &&
    // FIT 用 0x7FFFFFFF 表示「无位置」，换算后是 180 度
    !(Math.abs(point.lat) >= 90 && Math.abs(point.lon) >= 180)
  );
}

function perpendicularDistance(point: TrackPoint, start: TrackPoint, end: TrackPoint): number {
  const dx = end.x - start.x;
  const dy = end.y - start.y;
  if (dx === 0 && dy === 0) {
    return Math.hypot(point.x - start.x, point.y - start.y);
  }
  return (
    Math.abs(dy * point.x - dx * point.y + end.x * start.y - end.y * start.x) / Math.hypot(dx, dy)
  );
}

/** Douglas-Peucker，迭代实现（递归在数万点时会爆栈） */
export function simplifyTrack(points: TrackPoint[], epsilon: number): TrackPoint[] {
  if (points.length <= 2) {
    return points.slice();
  }

  const keep = new Uint8Array(points.length);
  keep[0] = 1;
  keep[points.length - 1] = 1;
  const stack: Array<[number, number]> = [[0, points.length - 1]];

  while (stack.length > 0) {
    const segment = stack.pop();
    if (!segment) {
      break;
    }
    const [start, end] = segment;
    let maxDistance = 0;
    let index = -1;
    for (let cursor = start + 1; cursor < end; cursor += 1) {
      const distance = perpendicularDistance(points[cursor], points[start], points[end]);
      if (distance > maxDistance) {
        maxDistance = distance;
        index = cursor;
      }
    }
    if (index >= 0 && maxDistance > epsilon) {
      keep[index] = 1;
      stack.push([start, index], [index, end]);
    }
  }

  const result: TrackPoint[] = [];
  for (let index = 0; index < points.length; index += 1) {
    if (keep[index]) {
      result.push(points[index]);
    }
  }
  return result;
}

/**
 * 经纬度轨迹 → 归一化形状。
 *
 * 先按等距圆柱投影到米，再等比投影到 POC 的 700 × 300 像素空间抽稀，
 * 最后归一化到 0–1 只保留形状；原始经纬度不落盘（隐私）。
 * 点数不足或几乎没有位移时返回 null，海报回退到装饰曲线。
 */
export function buildTrackShape(raw: LatLonPoint[]): TrackShape | null {
  const usable = raw.filter(isUsablePoint);
  if (usable.length < 2) {
    return null;
  }

  const meanLat = usable.reduce((sum, point) => sum + point.lat, 0) / usable.length;
  const lonScale = METERS_PER_DEGREE_LON * Math.cos((meanLat * Math.PI) / 180);
  const xs: number[] = [];
  const ys: number[] = [];
  let minX = Infinity;
  let maxX = -Infinity;
  let minY = Infinity;
  let maxY = -Infinity;

  usable.forEach((point) => {
    const x = point.lon * lonScale;
    const y = point.lat * METERS_PER_DEGREE_LAT;
    xs.push(x);
    ys.push(y);
    minX = Math.min(minX, x);
    maxX = Math.max(maxX, x);
    minY = Math.min(minY, y);
    maxY = Math.max(maxY, y);
  });

  const spanX = maxX - minX;
  const spanY = maxY - minY;
  if (spanX < 5 && spanY < 5) {
    // 不到 5 米：GPS 抖动，画出来没有意义
    return null;
  }

  const aspect = spanY < 1 ? EXTREME_ASPECT : spanX < 1 ? 1 / EXTREME_ASPECT : spanX / spanY;
  const boxWidth = TRACK_PROJECT_WIDTH - TRACK_PROJECT_PADDING * 2;
  const boxHeight = TRACK_PROJECT_HEIGHT - TRACK_PROJECT_PADDING * 2;
  const boxAspect = boxWidth / boxHeight;
  const drawWidth = aspect >= boxAspect ? boxWidth : boxHeight * aspect;
  const drawHeight = aspect >= boxAspect ? boxWidth / aspect : boxHeight;

  const projected: TrackPoint[] = usable.map((_point, index) => ({
    x: spanX < 1 ? drawWidth / 2 : ((xs[index] - minX) / spanX) * drawWidth,
    y: spanY < 1 ? drawHeight / 2 : ((maxY - ys[index]) / spanY) * drawHeight,
  }));

  const simplified = simplifyTrack(projected, TRACK_SIMPLIFY_EPSILON_PX);
  const points: TrackPoint[] = simplified.map((point) => ({
    // 退化成一条线时，该维度固定在中间，保持 0–1 归一化语义
    x: round3(drawWidth < 1 ? 0.5 : clamp01(point.x / drawWidth)),
    y: round3(drawHeight < 1 ? 0.5 : clamp01(point.y / drawHeight)),
  }));

  return {
    points,
    aspect: Math.round(aspect * 1000) / 1000,
    sourceCount: usable.length,
  };
}

/** 把归一化形状等比铺进画布矩形（留白居中，不拉伸） */
export function fitTrackToRect(shape: TrackShape, rect: TrackRect): TrackPoint[] {
  const aspect = Number.isFinite(shape.aspect) && shape.aspect > 0 ? shape.aspect : 1;
  const rectAspect = rect.width / rect.height;
  const drawWidth = rectAspect > aspect ? rect.height * aspect : rect.width;
  const drawHeight = rectAspect > aspect ? rect.height : rect.width / aspect;
  const offsetX = rect.x + (rect.width - drawWidth) / 2;
  const offsetY = rect.y + (rect.height - drawHeight) / 2;

  return shape.points.map((point) => ({
    x: offsetX + point.x * drawWidth,
    y: offsetY + point.y * drawHeight,
  }));
}
