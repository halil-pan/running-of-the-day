export type GearCategory = 'shoes' | 'apparel' | 'accessory';

export type PosterTemplate = 'day' | 'night';

export type RunFeeling = 1 | 2 | 3 | 4 | 5;

export interface GearItem {
  id: string;
  name: string;
  brand: string;
  category: GearCategory;
  /** 展示用色块，来自品牌主色或分类默认色 */
  accent: string;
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
