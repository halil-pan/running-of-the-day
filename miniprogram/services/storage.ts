import type {
  DayEntry,
  GearItem,
  PhotoMeta,
  PosterTemplate,
  Profile,
  RunRecord,
} from '../models/index';
import { DEMO_GEAR, DEMO_GEAR_ID_SET, DEMO_GEAR_IDS, buildDemoRun } from '../data/demo';
import { findBrand } from '../data/brands';
import { GEAR_SCHEMA_VERSION, GEAR_CATEGORY_ACCENT, migrateGearStore } from './gear-schema';
import { todayKey } from '../utils/date';

const PREFIX = 'rotd:v1:';
const SEEDED_KEY = `${PREFIX}seeded`;
/** 旧版装备库：直接存 GearItem[]，只读兼容，不再写入 */
const GEAR_KEY_V1 = `${PREFIX}gear`;
/** 新版装备库：{ schemaVersion, items } */
const GEAR_KEY = `${PREFIX}gear:v2`;
const PROFILE_KEY = `${PREFIX}profile`;

export type GearInput = Omit<GearItem, 'id' | 'archived' | 'createdAt'>;

function dayStorageKey(date: string): string {
  return `${PREFIX}day:${date}`;
}

function read<T>(key: string): T | null {
  try {
    const value = wx.getStorageSync<T>(key);
    return value === '' || value === undefined || value === null ? null : value;
  } catch (_error) {
    return null;
  }
}

function write<T>(key: string, value: T): void {
  try {
    wx.setStorageSync(key, value);
  } catch (_error) {
    wx.showToast({ title: '本地保存失败', icon: 'none' });
  }
}

function defaultEntry(): DayEntry {
  return {
    run: null,
    gearIds: [],
    template: 'day',
    showNickname: true,
  };
}

export function getDayEntry(date: string): DayEntry {
  const stored = read<DayEntry>(dayStorageKey(date));
  if (!stored) {
    return defaultEntry();
  }
  return {
    ...defaultEntry(),
    ...stored,
    gearIds: Array.isArray(stored.gearIds) ? stored.gearIds : [],
  };
}

export function saveDayEntry(date: string, entry: DayEntry): void {
  write(dayStorageKey(date), entry);
}

export function saveRun(date: string, run: RunRecord): void {
  const entry = getDayEntry(date);
  saveDayEntry(date, { ...entry, run });
}

/** 配图跟随当天记录保留；`null` 表示移除 */
export function saveDayPhoto(date: string, photo: PhotoMeta | null): void {
  const entry = getDayEntry(date);
  if (!photo) {
    const next: DayEntry = { ...entry };
    delete next.photo;
    saveDayEntry(date, next);
    return;
  }
  saveDayEntry(date, { ...entry, photo });
}

/** 所有已写入 Storage 的日期 key（用于配图容量兜底） */
export function listDayDates(): string[] {
  try {
    const info = wx.getStorageInfoSync();
    return info.keys
      .filter((key) => key.startsWith(`${PREFIX}day:`))
      .map((key) => key.slice(`${PREFIX}day:`.length))
      .sort();
  } catch (_error) {
    return [];
  }
}

export function saveGearSelection(date: string, gearIds: string[]): void {
  const entry = getDayEntry(date);
  saveDayEntry(date, { ...entry, gearIds });
}

export function saveTemplate(date: string, template: PosterTemplate): void {
  const entry = getDayEntry(date);
  saveDayEntry(date, { ...entry, template });
}

export function saveShowNickname(date: string, showNickname: boolean): void {
  const entry = getDayEntry(date);
  saveDayEntry(date, { ...entry, showNickname });
}

export function clearDayEntry(date: string): void {
  try {
    wx.removeStorageSync(dayStorageKey(date));
  } catch (_error) {
    wx.showToast({ title: '清空失败', icon: 'none' });
  }
}

function saveGearLibrary(items: GearItem[]): void {
  write(GEAR_KEY, { schemaVersion: GEAR_SCHEMA_VERSION, items });
}

/**
 * 读取装备库（含已归档）。
 *
 * - 优先读 `rotd:v1:gear:v2`；
 * - 没有 v2 时读旧 `rotd:v1:gear`（GearItem[]）并迁移，写回 v2 但保留旧 key，
 *   这样回退到旧版本小程序时数据还在；
 * - 不缓存：Storage 是同步内存读取，单个装备库也就几十条，每次重读比
 *   维护跨页缓存更不容易和页面状态脱节。
 */
export function getGearLibrary(): GearItem[] {
  const stored = read<{ schemaVersion?: number; items?: unknown }>(GEAR_KEY);
  const legacy = stored ? null : read<unknown>(GEAR_KEY_V1);
  const source = stored ?? legacy;

  if (source === null) {
    return [];
  }

  const { store, changed } = migrateGearStore(source);
  if (changed || legacy) {
    // 迁移结果落盘到 v2，旧 key 原样保留
    saveGearLibrary(store.items);
  }
  return store.items;
}

/** 列表用：过滤掉已归档的装备 */
export function getActiveGearLibrary(): GearItem[] {
  return getGearLibrary().filter((item) => !item.archived);
}

export function findGear(id: string): GearItem | undefined {
  return getGearLibrary().find((item) => item.id === id);
}

export function addGear(input: GearInput): GearItem {
  const brand = findBrand(input.brand);
  const item: GearItem = {
    ...input,
    brand: input.brand.trim() || '自有装备',
    brandId: input.brandId ?? brand?.id,
    accent: input.accent || GEAR_CATEGORY_ACCENT[input.category],
    id: `gear-${Date.now().toString(36)}`,
    createdAt: new Date().toISOString(),
  };
  saveGearLibrary([...getGearLibrary(), item]);
  return item;
}

export function updateGear(id: string, patch: Partial<GearInput>): GearItem | null {
  const library = getGearLibrary();
  const index = library.findIndex((item) => item.id === id);
  if (index < 0) {
    return null;
  }

  const current = library[index];
  const brand = patch.brand === undefined ? current.brand : patch.brand.trim() || '自有装备';
  const brandId =
    patch.brandId !== undefined
      ? patch.brandId
      : patch.brand === undefined
        ? current.brandId
        : findBrand(brand)?.id;
  const category = patch.category ?? current.category;
  const next: GearItem = {
    ...current,
    ...patch,
    brand,
    brandId,
    category,
    accent: patch.accent ?? (patch.category ? GEAR_CATEGORY_ACCENT[category] : current.accent),
  };

  const items = [...library];
  items[index] = next;
  saveGearLibrary(items);
  return next;
}

/** 删除 = 归档：保留历史海报的引用，列表默认隐藏 */
export function archiveGear(id: string): void {
  setArchived(id, true);
}

export function restoreGear(id: string): void {
  setArchived(id, false);
}

function setArchived(id: string, archived: boolean): void {
  const items = getGearLibrary().map((item) => {
    if (item.id !== id) {
      return item;
    }
    const next: GearItem = { ...item };
    if (archived) {
      next.archived = true;
    } else {
      delete next.archived;
    }
    return next;
  });
  saveGearLibrary(items);
}

export function getProfile(): Profile {
  return read<Profile>(PROFILE_KEY) ?? { nickname: 'STP' };
}

export function saveProfile(profile: Profile): void {
  write(PROFILE_KEY, profile);
}

export function seedDemoIfNeeded(): void {
  if (read<boolean>(SEEDED_KEY)) {
    return;
  }

  if (getGearLibrary().length === 0) {
    saveGearLibrary(DEMO_GEAR);
  }

  const date = todayKey();
  if (!read<DayEntry>(dayStorageKey(date))) {
    saveDayEntry(date, {
      run: buildDemoRun(date),
      gearIds: [...DEMO_GEAR_IDS],
      template: 'day',
      showNickname: true,
    });
  }

  write(SEEDED_KEY, true);
}

/**
 * 清空示例数据：当天记录 + 示例装备一起清掉，并重置示例标记。
 * 用户自己录入的装备保留。
 */
export function clearDemoData(date: string): void {
  clearDayEntry(date);
  const remaining = getGearLibrary().filter((item) => !DEMO_GEAR_ID_SET.includes(item.id));
  saveGearLibrary(remaining);
  try {
    wx.removeStorageSync(SEEDED_KEY);
  } catch (_error) {
    wx.showToast({ title: '清空失败', icon: 'none' });
  }
}
