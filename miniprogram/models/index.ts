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

export interface RunRecord {
  date: string;
  distanceKm: number;
  durationSec: number;
  startedAt: string;
  routeName: string;
  feeling: RunFeeling;
  note: string;
  isDemo?: boolean;
}

export interface DayEntry {
  run: RunRecord | null;
  gearIds: string[];
  template: PosterTemplate;
  showNickname: boolean;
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
