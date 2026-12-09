import type { DayEntry, GearItem, PosterTemplate, Profile, RunRecord } from '../models/index';
import { DEMO_GEAR, DEMO_GEAR_IDS, buildDemoRun } from '../data/demo';
import { todayKey } from '../utils/date';

const PREFIX = 'rotd:v1:';
const SEEDED_KEY = `${PREFIX}seeded`;
const GEAR_KEY = `${PREFIX}gear`;
const PROFILE_KEY = `${PREFIX}profile`;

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

export function getGearLibrary(): GearItem[] {
  const gear = read<GearItem[]>(GEAR_KEY);
  return Array.isArray(gear) ? gear : [];
}

export function addGear(item: Omit<GearItem, 'id'>): GearItem {
  const gear: GearItem = {
    ...item,
    id: `gear-${Date.now().toString(36)}`,
  };
  const library = getGearLibrary();
  write(GEAR_KEY, [...library, gear]);
  return gear;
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
    write(GEAR_KEY, DEMO_GEAR);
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
