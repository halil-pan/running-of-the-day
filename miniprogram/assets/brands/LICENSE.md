# 品牌 Logo 资产：来源与许可

这里的每个 PNG 都是**本项目自绘的单色占位标记**，用几何图形表达一个可辨认的"品牌位"，不是任何品牌的官方商标、也不是第三方图标库的拷贝。

- 绘制源文件：[`sources/*.svg`](sources/)（人工编写，随仓库一起走 MIT）
- 生成方式：`node scripts/build-brand-logos.mjs`（`rsvg-convert` 渲染 96 × 96 单色 PNG）
- 规格：96 × 96 px、单色 `#6B7A86`、透明背景、单文件 < 3 KB；海报里按模板文字色重新染色，一份资产同时服务日光/夜色
- 许可：与仓库一致，[MIT](../../../LICENSE) © halil-pan

## 资产清单

| 文件               | 品牌        | 品牌 id       | 类型       | 来源     | 许可 |
| ------------------ | ----------- | ------------- | ---------- | -------- | ---- |
| `nike.png`         | Nike        | `nike`        | 自绘占位标记 | 本项目手写 SVG | MIT  |
| `adidas.png`       | adidas      | `adidas`      | 自绘占位标记 | 本项目手写 SVG | MIT  |
| `asics.png`        | ASICS       | `asics`       | 自绘占位标记 | 本项目手写 SVG | MIT  |
| `hoka.png`         | HOKA        | `hoka`        | 自绘占位标记 | 本项目手写 SVG | MIT  |
| `saucony.png`      | Saucony     | `saucony`     | 自绘占位标记 | 本项目手写 SVG | MIT  |
| `new-balance.png`  | New Balance | `new-balance` | 自绘占位标记 | 本项目手写 SVG | MIT  |
| `brooks.png`       | Brooks      | `brooks`      | 自绘占位标记 | 本项目手写 SVG | MIT  |
| `on.png`           | On          | `on`          | 自绘占位标记 | 本项目手写 SVG | MIT  |
| `lining.png`       | 李宁        | `lining`      | 自绘占位标记 | 本项目手写 SVG | MIT  |
| `anta.png`         | 安踏        | `anta`        | 自绘占位标记 | 本项目手写 SVG | MIT  |
| `xtep.png`         | 特步        | `xtep`        | 自绘占位标记 | 本项目手写 SVG | MIT  |

以上 11 个品牌全部是占位标记，**没有收录任何一个官方商标**。未收录品牌（例如示例数据里的 Tracksmith、Garmin、Ciele）显示分类色点 + 品牌首字母，录入与导出都不受影响。

## 换成真实 Logo 的条件

只有在下列情况之一成立时，才可以把对应 PNG 换成品牌官方图形：

1. 品牌官方品牌资源页明确允许在第三方应用中使用（保留出处与获取日期）；
2. 已取得品牌的书面授权；
3. 使用许可明确允许商用的图标库，且许可允许随小程序分发（记录库名、版本、许可）。

替换时只改同名 PNG（建议仍是 96 × 96 单色透明 PNG），并在上表补上「类型 / 来源 / 许可」三列的真实信息；`miniprogram/data/brands.ts` 中的 `logo` 字段与页面代码都不需要改。

## 维护

- 新增品牌：在 `sources/` 加 SVG → 跑 `node scripts/build-brand-logos.mjs` → 在 `miniprogram/data/brands.ts` 加一条 `{ id, name, aliases, logo }` → 回到本表登记来源与许可。
- `sources/` 与本文不参与小程序上传（`ignoreUploadUnusedFiles` 会剔除未引用文件），只影响仓库体积。
