# ADR 0003：装备库拆分、归档语义与品牌 Logo 库

- 状态：已接受
- 日期：2026-12-09
- 关联：[Issue #4 装备独立管理页与品牌 Logo 库](https://github.com/halil-pan/running-of-the-day/issues/4)
- 前置：[ADR 0001 技术栈](0001-wechat-miniprogram-stack.md) · [ADR 0002 MVP 范围与导出](0002-mvp-scope-and-export.md)

## 背景

v0.2 的装备只存在于「当天选择」这一个页面里：可以新增、可以排序，但不能编辑、不能删除，字段只有名称/品牌/分类/色点，分类只有 `shoes | apparel | accessory` 三类。装备要当长期资产维护（越买越多、要能认出是哪双鞋），就需要独立的装备管理页、更细的分类，以及能在海报上认出来的品牌 Logo。

这一轮同时要满足几个硬约束：

- 已有 `rotd:v1:gear` 数据必须无损迁移，旧海报（`day.gearIds` 引用装备 id）仍能导出；
- 小程序主包上限 2 MB，Logo 资产必须很小；
- 不能引入运行时 npm 依赖，也不能为了 Logo 破解包体或版权；
- 海报排版、照片位、FIT 导入属于 #5 / #6，这一轮不动。

## 决策

### 1. 分类拆成 5 类，旧值按固定规则映射

```ts
type GearCategory = 'shoes' | 'top' | 'bottom' | 'hat' | 'other';
apparel  → top     // 旧「服饰」默认归到上衣
accessory → other  // 旧「配件」不猜帽子，统一进其他
```

`apparel` 不拆成上衣/裤子两件（一条记录只能落在一边），默认归上衣、用户可自行改成裤子；`accessory` 里有手表、腰包等，猜成帽子会把数据弄错，因此统一进「其他」。映射表只此一份：`miniprogram/services/gear-schema.ts` 的 `LEGACY_CATEGORY_MAP`。

### 2. 存储升到 `rotd:v1:gear:v2`，读取时惰性迁移

- 新 key：`rotd:v1:gear:v2 = { schemaVersion: 2, items: GearItem[] }`；
- 旧 key `rotd:v1:gear`（`GearItem[]`）只读兼容，迁移后**不删除**，回退旧版本时数据还在；
- 迁移在 `getGearLibrary()` 里做：读到 v1 就转换并写回 v2，`changed` 为 false 时不重复写；
- 迁移是纯函数（`migrateGearStore()`），不依赖 `wx`，因此可以用 Node 的类型剥离直接单元测试（`npm test`）。

选惰性迁移而不是启动时一次性迁移：首次启动不一定能读到全部历史 key（用户可能从旧版本升级后又清过某天），读取路径统一收敛更不容易漏。

迁移只补齐字段、不丢数据：缺 `accent` 用分类默认色，缺 `brand` 用「自有装备」，缺 `id` 兜底生成；结构损坏的条目单独丢弃并计数，不连坐整库。

### 3. 删除 = 归档

`archived: true` 的装备从选择列表和分组列表里消失，但仍在库里：

- 历史 `day.gearIds` 继续能解析到它，旧海报照常导出；
- 管理页有「已归档 N 件」折叠区，可恢复；
- 不做物理删除：一条装备可能被多天海报引用，物理删除会让旧图缺行且无法解释。

### 4. Logo 资产：单色 PNG + 运行时染色

- 位置 `miniprogram/assets/brands/`（包内路径 `/assets/brands/*.png`），每个文件 96 × 96、单色 `#6B7A86`、透明背景、< 3 KB，首批 11 个合计约 13 KB；
- 海报绘制前用 `canvas.createImage()` 预载，再用离屏 canvas 的 `source-in` 合成把 Logo 染成当前模板的文字色（日光 `#0B1624`、夜色 `#FFFFFF`），一份资产服务两套模板；
- 染色失败（离屏 canvas 不可用）时退回原图（中灰，两套模板都可见）；加载失败一律返回 `null`，海报回退到原来的分类色点，不出现白图或空行；
- 因此 `drawPoster()` 变成 `async`：先 `await preloadGearLogos()`，再画装备行，最后由页面 `canvasToTempFilePath` 导出。

### 5. 首批 Logo 用自绘占位标记，不收录官方商标

首批 11 个品牌（Nike、adidas、ASICS、HOKA、Saucony、New Balance、Brooks、On、李宁、安踏、特步）全部使用本项目自绘的几何占位标记，来源与许可记录在 [`miniprogram/assets/brands/LICENSE.md`](../../miniprogram/assets/brands/LICENSE.md)。

理由：官方品牌资源没有明确允许随第三方小程序分发，第三方图标库的商用许可也需要逐库核对；在没有授权前，画自己的几何标记比"先用着再说"更安全，也不会让后续替换的成本变高——换同名 PNG 即可，`brands.ts` 与页面代码都不用动。

### 6. 品牌库是数据表，不是枚举

`miniprogram/data/brands.ts`：`{ id, name, aliases, logo }`。匹配用 id / 名称 / 别名（全部小写比较），命中后写入 `GearItem.brandId`，Logo 由 `brandId` 决定；没有命中时也可以自由输入品牌名，`brandLogoPath()` 会再按品牌名匹配一次，仍然没有就回退占位。

## 后果

- 装备库可以长期维护：新增 / 编辑 / 归档 / 恢复，列表按分类分组、带 Logo。
- 旧数据迁移由 `npm test` 覆盖（6 个用例：分类映射、字段补齐、v2 回读、脏数据过滤、空库收敛、条目不丢）。
- 包体增量约 13 KB（Logo），远低于 2 MB 上限；没有新增 npm 依赖。
- 占位标记不是品牌真身，用户第一眼可能认不出来——这是有意识的取舍，等授权后逐个替换。
- 穿着次数、最近使用时间依赖历史记录，仍留给后续 issue；照片位与 FIT 导入按计划分开做。

## 验证

```text
npm run check              # tsc + ESLint + Prettier + 迁移测试
npm run verify:devtools    # 5 个页面 + 带 Logo 的 1080×1440 导出
npm test                   # 装备库迁移 6 个用例
SDK 3.18.2 · devtools iPhone 12/13 (Pro) · WeChat 8.0.5
```

产物：[装备管理](../prototype/screenshots/14-gear-manage.png) · [新增表单](../prototype/screenshots/15-gear-manage-form.png) · [归档](../prototype/screenshots/17-gear-manage-archived.png) · [旧数据迁移](../prototype/screenshots/18-gear-manage-migrated.png) · [日光导出](../prototype/screenshots/11-export-canvas-day.png) · [夜色导出](../prototype/screenshots/12-export-canvas-night.png)
