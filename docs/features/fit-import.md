# FIT 导入：自研最小 reader 与轨迹抽稀

- 状态：已实现（[#6](https://github.com/halil-pan/running-of-the-day/issues/6)）
- 关联：[POC：FIT 导入可行性（PR #8）](https://github.com/halil-pan/running-of-the-day/pull/8) · [design-spec](../prototype/design-spec.md) · [ADR 0001](../decisions/0001-wechat-miniprogram-stack.md) · [ADR 0002](../decisions/0002-mvp-scope-and-export.md)
- 代码：`services/fit-reader.ts`、`services/fit-import.ts`、`services/track.ts`、`pages/run-edit/`

## 1. 决策：自研最小 reader，不引入 `@garmin/fitsdk`

按 POC 结论（`docs/poc/fit-import.md`，在 PR #8 分支上）执行，没有把 fitsdk 作为运行时依赖：

| 项         | fitsdk（POC 实测）                                   | 本项目最小 reader（实测）                            |
| ---------- | ---------------------------------------------------- | ---------------------------------------------------- |
| 包体       | 预打包 + minify 后 **+431 KiB**（主包 505/2048 KiB） | **9.7 KiB**（esbuild bundle + minify，三个模块合计） |
| 15k 点解析 | 94 ms（Node 代理）                                   | **约 5 ms**（parse + summary + 抽稀，预热后中位）    |
| 40k 点解析 | 235–242 ms（Node 代理）                              | **13 ms**（预热后中位），冷启动 22 ms                |
| 峰值 RSS   | 219 MB                                               | 114 MB（含生成夹具的 40k 点数组）                    |
| 依赖策略   | 需要 vendored bundle，违背 ADR 0001 零运行时依赖     | 保持零依赖                                           |

fitsdk 只允许出现在 Node 侧的对照/样本生成里，不进入小程序包；「构建 npm」直接 import 这条路按 POC 结论是坏的（acorn 6.1.1 解析私有字段失败，产物静默损坏），文档里明确禁止。

## 2. reader 的能力边界

只解析首版需要的 message，其它 message 按定义里的 `size` 跳过：

| message    | 用途                                                    |
| ---------- | ------------------------------------------------------- |
| `file_id`  | 校验是运动文件、记录厂商（展示不依赖）                  |
| `record`   | 时间戳、经纬度（半圆→度）、距离、心率、步频、速度       |
| `session`  | 距离、计时/总耗时、开始时间、平均心率、平均步频、卡路里 |
| `lap`      | 距离/耗时/心率的兜底来源                                |
| `activity` | `local_timestamp`：还原开始时间的本地墙钟，兼作时区偏移 |

实现要点：

- 文件头 12/14 字节、`.FIT` 标识、header CRC 与文件 CRC（CRC-16 nibble 查表，与官方 SDK 一致；测试里用独立的位运算实现交叉验证）；
- definition message（含 developer field 定义）、normal header 与 **compressed timestamp header**、大小端、`scale`/`offset`；
- 字段缺失、未知 message、64-bit 字段、数组字段：**跳过该字段/该 message，不抛错**；
- 结构性错误才抛 `FitError`，带 `NOT_FIT` / `TRUNCATED` / `BAD_DEFINITION` / `BAD_CRC` 四种 code，页面直接展示中文提示。

## 3. 入口与交互

1. 数据编辑页「从 FIT 导入」→ `wx.chooseMessageFile({ type: 'file', extension: ['fit'] })`；
2. 代码里按 `name.endsWith('.fit')` 与 `size ≤ 5MB` 再校验一次（开发者工具会忽略 `extension` 过滤，POC 已记录）；
3. `readFile` → `parseFit` → 页面展示「解析完成」卡片（距离、时长、配速、开始时间、轨迹点数，有则加心率/步频/卡路里）；
4. 用户点「写入当天记录」才落库（同时回填表单，之后仍可手动改）；点「取消」丢弃结果；
5. **解析完立即 `unlink` 临时文件**，文件只读一次。

字段缺失时的行为：缺的字段留空并提示「未包含：距离、时长…」，手动录入完全不受影响；距离/时长越界（`0.01–100 km`、`≤ 24h`）不写入，提示手动核对。

## 4. 轨迹：抽稀 + 抽象轨迹版式

- 只取 `record.position_lat / position_long`，先按等距圆柱投影到米，再等比投影到 **700 × 300** 像素空间（内边距 24），在像素空间跑 **Douglas-Peucker，ε = 1px**；
- 抽稀结果归一化成 0–1 的点列 + 包围盒宽高比（`TrackShape`），**原始经纬度不落盘**：只保留形状，画的时候按槽位等比缩放，不拉伸；
- 海报里替换原来的装饰曲线，沿用「抽象轨迹 + 路线名」版式，不做真实地图；
- 预览页（WXML）仍用装饰曲线，导出图用真实轨迹；页面在尺寸信息旁标注「真实轨迹 N 点」。

POC 基准与本次实测：

| 数据                         | 原始点 |                    ε=1px 抽稀后 |
| ---------------------------- | -----: | ------------------------------: |
| POC：真实 42.195 km 路线     | 15,000 | 117（弯曲路线，点数与形状相关） |
| 本次测试夹具：平滑闭环       |  1,200 |                              46 |
| 本次单测：同一闭环加密到 15k | 15,000 |           46（断言区间 40–400） |

注：点数由「形状复杂度」而不是采样率决定，平滑闭环在 1.2k 和 15k 采样下都收敛到 46 点；POC 的 117 点来自真实的城市折线路线。阈值实际定义在像素空间，Canvas 尺寸变化时要按新投影重新抽稀，不要把某个点数写死。

## 5. 隐私

- 轨迹含精确位置：只在本地解析与绘制，不上传、不落云端、不写日志；
- 落盘的只有抽稀后的归一化形状（没有绝对经纬度）；解析完删除临时文件；
- 海报不标注数据来源（沿用 ADR 0002）；隐私指引不需要为 FIT 增加条目（不调用位置接口）。

## 6. 测试与验证

`npm test` 用 Node 自带类型剥离直接加载 TS，`scripts/fit-fixture.mjs` 在测试里现造 FIT 二进制：

| 用例                  | 覆盖                                                      |
| --------------------- | --------------------------------------------------------- |
| 正常文件              | file_id/record/session/lap/activity、缩放、半圆→度、CRC   |
| 截断文件              | 明确报 `TRUNCATED`，不返回半份数据                        |
| CRC 损坏              | 明确报 `BAD_CRC`                                          |
| 定义异常              | 无 definition 的 data message、字段长度 0                 |
| 字段缺失              | 不崩，缺字段留空并可写提示                                |
| 压缩时间戳            | 5bit 偏移还原，时间戳连续                                 |
| 未知 message / 64-bit | 按 size 跳过，后续 session 正常                           |
| 时区                  | `activity.local_timestamp` → 本地墙钟；无偏移时用设备时区 |
| 大端文件              | 大端定义 + 数据可解析                                     |
| 轨迹抽稀              | 静止点/无效点过滤、直线压成 2 点、15k 点落在一二百点      |

`npm run verify:devtools` 覆盖导入结果页与带真实轨迹的导出图（[23-run-edit-fit-import.png](../prototype/screenshots/23-run-edit-fit-import.png)、[24-poster-track.png](../prototype/screenshots/24-poster-track.png)、[25-export-canvas-track.png](../prototype/screenshots/25-export-canvas-track.png)）。

## 7. 已知限制

- 只支持 FIT；TCX / GPX 仍待评估。
- 入口依赖用户先把 `.fit` 发到微信会话（文件传输助手），体验有损；`supportedMaterials` 直开是后续入口。
- 真机未实测：`chooseMessageFile` 的扩展名过滤与大小上限、低端 Android 的解析/绘制性能。开发者工具自动化只覆盖 mock 文件入口。
- 时间语义：优先用 `activity.local_timestamp` 还原墙钟；没有时用设备时区兜底。跨时区飞行后导入旧文件可能偏一小时，POC 风险 4 已记录。
- 预览页不渲染真实轨迹（占位装饰曲线），以导出图为准。
