import type { GearCategory, GearItem } from '../models/index';

/**
 * 装备分类与存储迁移的唯一来源。
 *
 * 这个模块刻意只依赖 `import type`，不引入任何运行时依赖：
 * 它既被小程序页面使用，也被 `scripts/gear-migration.test.mjs` 直接用
 * Node 的类型剥离能力加载，避免为了跑迁移测试再引入一套编译链。
 */

export const GEAR_CATEGORY_ORDER: GearCategory[] = ['shoes', 'top', 'bottom', 'hat', 'other'];

export const GEAR_CATEGORY_LABELS: Record<GearCategory, string> = {
  shoes: '跑鞋',
  top: '上衣',
  bottom: '裤子',
  hat: '帽子',
  other: '其他',
};

export const GEAR_CATEGORY_ACCENT: Record<GearCategory, string> = {
  shoes: '#E0C28F',
  top: '#38BDF8',
  bottom: '#8AA9BC',
  hat: '#D8A58C',
  other: '#A5B2BB',
};

/** 旧版三分类到新五分类的映射：apparel 拆上衣，accessory 归其他 */
export const LEGACY_CATEGORY_MAP: Record<string, GearCategory> = {
  shoes: 'shoes',
  top: 'top',
  bottom: 'bottom',
  hat: 'hat',
  other: 'other',
  apparel: 'top',
  accessory: 'other',
};

export const GEAR_SCHEMA_VERSION = 2;

export interface GearStore {
  schemaVersion: number;
  items: GearItem[];
}

export interface GearMigrationResult {
  store: GearStore;
  /** 是否真的改写了数据（用于决定要不要落盘） */
  changed: boolean;
  /** 被丢弃的条目数量（结构损坏、没有 id/name） */
  dropped: number;
}

export function isGearCategory(value: unknown): value is GearCategory {
  return typeof value === 'string' && value in GEAR_CATEGORY_ACCENT;
}

/** 把任意历史分类值收敛到当前五分类 */
export function normalizeCategory(value: unknown): GearCategory {
  if (typeof value !== 'string') {
    return 'other';
  }
  const key = value.trim().toLowerCase();
  return LEGACY_CATEGORY_MAP[key] ?? 'other';
}

function asTrimmedString(value: unknown): string {
  return typeof value === 'string' ? value.trim() : '';
}

/**
 * 把一条历史装备记录收敛成当前 GearItem。
 * 结构不可用（没有 id 或型号）时返回 null，由调用方丢弃。
 */
export function normalizeGearItem(raw: unknown, index = 0): GearItem | null {
  if (!raw || typeof raw !== 'object') {
    return null;
  }
  const source = raw as Record<string, unknown>;
  const name = asTrimmedString(source.name);
  let id = asTrimmedString(source.id);
  if (!name) {
    return null;
  }
  if (!id) {
    // 旧数据理论上都有 id；兜底生成一个稳定的，保证 day.gearIds 还能对上
    id = `gear-migrated-${index}`;
  }

  const category = normalizeCategory(source.category);
  const brand = asTrimmedString(source.brand) || '自有装备';
  const brandId = asTrimmedString(source.brandId);
  const accent = asTrimmedString(source.accent) || GEAR_CATEGORY_ACCENT[category];
  const createdAt = asTrimmedString(source.createdAt);

  const item: GearItem = {
    id,
    name,
    brand,
    category,
    accent,
  };
  if (brandId) {
    item.brandId = brandId;
  }
  if (source.archived === true) {
    item.archived = true;
  }
  if (createdAt) {
    item.createdAt = createdAt;
  }
  return item;
}

/**
 * 迁移入口。接受三种历史形态：
 * - `GearItem[]`（`rotd:v1:gear` 原样）
 * - `{ schemaVersion, items }`（v2 存储）
 * - 其他任何脏数据 → 空库
 */
export function migrateGearStore(raw: unknown): GearMigrationResult {
  let list: unknown[] = [];
  let version = 1;

  if (Array.isArray(raw)) {
    list = raw;
    version = 1;
  } else if (raw && typeof raw === 'object' && Array.isArray((raw as GearStore).items)) {
    list = (raw as GearStore).items as unknown[];
    const stored = (raw as GearStore).schemaVersion;
    version = typeof stored === 'number' ? stored : 1;
  }

  let changed = version < GEAR_SCHEMA_VERSION;
  let dropped = 0;
  const items: GearItem[] = [];
  const seen = new Set<string>();

  list.forEach((entry, index) => {
    const item = normalizeGearItem(entry, index);
    if (!item) {
      dropped += 1;
      changed = true;
      return;
    }
    if (seen.has(item.id)) {
      dropped += 1;
      changed = true;
      return;
    }
    seen.add(item.id);
    items.push(item);

    const source = entry as Record<string, unknown>;
    if (
      source.category !== item.category ||
      source.brand !== item.brand ||
      typeof source.accent !== 'string'
    ) {
      changed = true;
    }
  });

  return {
    store: { schemaVersion: GEAR_SCHEMA_VERSION, items },
    changed,
    dropped,
  };
}
