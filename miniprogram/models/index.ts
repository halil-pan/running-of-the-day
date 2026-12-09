export type GearCategory = 'shoes' | 'top' | 'bottom' | 'hat' | 'other';

export type PosterTemplate = 'day' | 'night';

export type RunFeeling = 1 | 2 | 3 | 4 | 5;

export interface GearItem {
  id: string;
  /** 型号，例如 Vaporfly 3 */
  name: string;
  brand: string;
  /** 品牌库 id，决定海报与列表里的 Logo；未收录品牌留空 */
  brandId?: string;
  category: GearCategory;
  /** 展示用色块，来自品牌主色或分类默认色 */
  accent: string;
  /** 归档代替删除：历史海报仍能引用，列表默认不显示 */
  archived?: boolean;
  createdAt?: string;
}

/** 品牌库条目：Logo 文件在 `miniprogram/assets/brands/` 下 */
export interface BrandEntry {
  id: string;
  name: string;
  /** 用于匹配用户输入的品牌别名，全部小写比较 */
  aliases: string[];
  /** 相对 `/assets/brands/` 的文件名；空字符串表示没有可用 Logo */
  logo: string;
}

/** 归一化轨迹点：x/y 在轨迹包围盒内均为 0–1，y 向下，不含真实经纬度 */
export interface TrackPoint {
  x: number;
  y: number;
}

/**
 * 抽稀后的轨迹形状。
 * `points` 不含绝对坐标（只保留形状），`aspect` 是包围盒宽高比，绘制时等比缩放。
 */
export interface TrackShape {
  points: TrackPoint[];
  aspect: number;
  /** 抽稀前的原始记录点数，仅用于展示 */
  sourceCount: number;
}

/** FIT 导入的可选指标：海报不展示，只存字段 */
export interface RunMetrics {
  avgHeartRate?: number;
  cadence?: number;
  calories?: number;
}

export interface RunRecord {
  date: string;
  distanceKm: number;
  durationSec: number;
  startedAt: string;
  routeName: string;
  feeling: RunFeeling;
  note: string;
  isDemo?: boolean;
  /** 真实轨迹（FIT 导入）；没有时海报用装饰曲线 */
  track?: TrackShape;
  /** FIT 导入附带的心率/步频/卡路里 */
  metrics?: RunMetrics;
}

/** 配图：跟随当天记录保存在本地，只存路径与元信息，不进 Storage 的二进制 */
export interface PhotoMeta {
  path: string;
  width: number;
  height: number;
  bytes: number;
  addedAt: string;
}

export interface DayEntry {
  run: RunRecord | null;
  gearIds: string[];
  template: PosterTemplate;
  showNickname: boolean;
  photo?: PhotoMeta;
}

export interface Profile {
  nickname: string;
}

export interface PosterData {
  run: RunRecord;
  paceSecPerKm: number;
  gear: GearItem[];
  template: PosterTemplate;
  nickname: string;
  showNickname: boolean;
  dateLabel: string;
  dayIndex: string;
}
