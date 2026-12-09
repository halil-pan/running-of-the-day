/**
 * 装备库迁移回归测试：直接跑旧版 `rotd:v1:gear` 的数据形态，确认
 * 分类映射、字段补齐、脏数据过滤都不会丢用户已录入的装备。
 *
 *   npm run test:migration
 *
 * 用 Node 自带的类型剥离加载 TypeScript，不引入编译产物或测试框架。
 */
import assert from 'node:assert/strict';
import { test } from 'node:test';

import {
  GEAR_SCHEMA_VERSION,
  migrateGearStore,
  normalizeCategory,
} from '../miniprogram/services/gear-schema.ts';

/** 旧版 `rotd:v1:gear`：GearItem[]，分类只有 shoes / apparel / accessory */
const legacyV1 = [
  { id: 'gear-vaporfly', name: 'Vaporfly 3', brand: 'Nike', category: 'shoes', accent: '#E0C28F' },
  {
    id: 'gear-singlet',
    name: 'Van Cortlandt Singlet',
    brand: 'Tracksmith',
    category: 'apparel',
    accent: '#38BDF8',
  },
  {
    id: 'gear-shorts',
    name: 'Aeroswift Shorts',
    brand: 'Nike',
    category: 'apparel',
    accent: '#8AA9BC',
  },
  {
    id: 'gear-gocap',
    name: 'GOCap',
    brand: 'Ciele',
    category: 'accessory',
    accent: '#E0C28F',
  },
  {
    id: 'gear-forerunner',
    name: 'Forerunner 965',
    brand: 'Garmin',
    category: 'accessory',
    accent: '#D8A58C',
  },
];

test('旧版数组迁移：apparel → top，accessory → other，条目不丢', () => {
  const { store, changed, dropped } = migrateGearStore(legacyV1);

  assert.equal(store.schemaVersion, GEAR_SCHEMA_VERSION);
  assert.equal(dropped, 0);
  assert.equal(changed, true);
  assert.equal(store.items.length, legacyV1.length);

  // id / 型号 / 品牌 / 色点原样保留，历史海报的 gearIds 依然能对上
  assert.deepEqual(
    store.items.map((item) => item.id),
    legacyV1.map((item) => item.id),
  );
  store.items.forEach((item, index) => {
    assert.equal(item.name, legacyV1[index].name);
    assert.equal(item.brand, legacyV1[index].brand);
    assert.equal(item.accent, legacyV1[index].accent);
  });

  assert.deepEqual(
    store.items.map((item) => item.category),
    ['shoes', 'top', 'top', 'other', 'other'],
  );
});

test('分类映射覆盖新五分类，未知值收敛到 other', () => {
  assert.equal(normalizeCategory('apparel'), 'top');
  assert.equal(normalizeCategory('accessory'), 'other');
  assert.equal(normalizeCategory('shoes'), 'shoes');
  assert.equal(normalizeCategory('top'), 'top');
  assert.equal(normalizeCategory('bottom'), 'bottom');
  assert.equal(normalizeCategory('hat'), 'hat');
  assert.equal(normalizeCategory('SOCKS'), 'other');
  assert.equal(normalizeCategory(undefined), 'other');
  assert.equal(normalizeCategory(42), 'other');
});

test('缺字段补齐：没有 accent / brand / category 也能迁移', () => {
  const { store } = migrateGearStore([{ id: 'gear-x', name: '无名短裤' }]);
  assert.equal(store.items.length, 1);
  const [item] = store.items;
  assert.equal(item.category, 'other');
  assert.equal(item.brand, '自有装备');
  assert.equal(item.accent, '#A5B2BB');
  assert.equal(item.archived, undefined);
  assert.equal(item.createdAt, undefined);
});

test('v2 存储原样读回：不重复迁移、不重置归档标记', () => {
  const v2 = {
    schemaVersion: GEAR_SCHEMA_VERSION,
    items: [
      {
        id: 'gear-hat',
        name: 'GOCap',
        brand: 'Ciele',
        category: 'hat',
        accent: '#D8A58C',
        archived: true,
        createdAt: '2026-12-09T00:00:00.000Z',
      },
    ],
  };
  const { store, changed, dropped } = migrateGearStore(v2);
  assert.equal(changed, false);
  assert.equal(dropped, 0);
  assert.deepEqual(store.items, v2.items);
});

test('脏数据只丢坏条目，不连坐整库', () => {
  const { store, dropped } = migrateGearStore([
    null,
    'oops',
    { id: 'gear-ok', name: 'Adios Pro 4', brand: 'adidas', category: 'shoes', accent: '#E0C28F' },
    { id: 'gear-ok', name: '重复 id', brand: 'adidas', category: 'shoes', accent: '#E0C28F' },
    { id: 'gear-no-name', name: '   ', category: 'shoes' },
  ]);
  assert.equal(store.items.length, 1);
  assert.equal(store.items[0].id, 'gear-ok');
  assert.equal(dropped, 4);
});

test('空库与非数组输入都收敛为空 v2 库', () => {
  assert.deepEqual(migrateGearStore([]).store, { schemaVersion: GEAR_SCHEMA_VERSION, items: [] });
  assert.deepEqual(migrateGearStore(null).store, {
    schemaVersion: GEAR_SCHEMA_VERSION,
    items: [],
  });
  assert.deepEqual(migrateGearStore('torn').store, {
    schemaVersion: GEAR_SCHEMA_VERSION,
    items: [],
  });
});
