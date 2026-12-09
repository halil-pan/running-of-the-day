# Running of the Day · 今日跑步

记录当天跑步数据与装备，生成一张适合社交媒体分享的「跑步日报」微信小程序。

当前是 **v0.2**：完整走通「录入数据 → 选择装备 → 挑选模板 → 预览 → Canvas 导出 → 保存相册/分享」流程，并处理相册权限与导出失败。

- 设计说明：[`docs/prototype/design-spec.md`](docs/prototype/design-spec.md)
- 原型总览图：[`docs/prototype/overview.png`](docs/prototype/overview.png)
- 页面截图与导出图：[`docs/prototype/screenshots/`](docs/prototype/screenshots/)
- 实际导出（1080 × 1440）：[日光](docs/prototype/screenshots/11-export-canvas-day.png) · [夜色](docs/prototype/screenshots/12-export-canvas-night.png) · [长文本](docs/prototype/screenshots/13-export-canvas-long-text.png)
- 技术选型记录：[`docs/decisions/0001-wechat-miniprogram-stack.md`](docs/decisions/0001-wechat-miniprogram-stack.md)
- MVP 范围与导出实现：[`docs/decisions/0002-mvp-scope-and-export.md`](docs/decisions/0002-mvp-scope-and-export.md)
- 相关 Issue：[#1 工程初始化](https://github.com/halil-pan/running-of-the-day/issues/1) · [#2 初版原型](https://github.com/halil-pan/running-of-the-day/issues/2)

## 技术栈

| 项         | 版本 / 选择                                                   | 说明                                                                                    |
| ---------- | ------------------------------------------------------------- | --------------------------------------------------------------------------------------- |
| 框架       | 原生微信小程序 + glass-easel                                  | 不使用 Taro / uni-app，保持包体与渲染链路可控                                           |
| 渲染引擎   | WebView                                                       | 首版不做 Skyline；Canvas 2D 海报导出依赖 WebView 的 Canvas 生态                         |
| 基础库     | `3.18.2`                                                      | 初始化时的最新稳定版，固定版本便于复现                                                  |
| 语言       | TypeScript 5.9.3                                              | 使用开发者工具内置编译插件（`useCompilerPlugins: ["typescript"]`），不额外维护 tsc 产物 |
| 样式       | WXSS                                                          | 不引入 Less/Sass，减少一层编译依赖                                                      |
| 导出       | Canvas 2D + `canvasToTempFilePath` + `saveImageToPhotosAlbum` | 输出 1080 × 1440 PNG，处理相册权限拒绝与写入失败                                        |
| 包管理     | npm 11.20.0                                                   | 目前只承载类型、检查、格式化等开发工具；无运行时依赖                                    |
| 类型       | `miniprogram-api-typings` 5.3.1                               | 官方 API 类型声明                                                                       |
| 静态检查   | ESLint 10.16.0 + typescript-eslint 8.75.0                     | 扁平配置，见 `eslint.config.mjs`                                                        |
| 格式化     | Prettier 3.10.2                                               | 不格式化 `.wxml`，避免模板语法被改写                                                    |
| 开发者工具 | 微信开发者工具 `2.02.2611301`（macOS arm64，2026-11-30 构建） | 实际验证版本                                                                            |

选型依据、备选方案与取舍见 [`docs/decisions/0001-wechat-miniprogram-stack.md`](docs/decisions/0001-wechat-miniprogram-stack.md)。

## 环境要求

- 微信开发者工具 **2.02.2611301 或更高版本**（需要内置 TypeScript 编译插件）
- 基础库 **3.18.2**（已在 `project.config.json` 固定）
- Node.js **>= 20**（本次验证使用 `v26.13.0`）
- npm **>= 10**（本次验证使用 `11.20.0`）
- macOS / Windows 均可；本文验证环境为 macOS arm64

## 快速开始

```bash
# 1. 安装开发工具依赖
npm install

# 2. 跑类型检查、ESLint、Prettier 校验
npm run check
```

3. 打开微信开发者工具 →「导入项目」→ 选择本仓库根目录（不是 `miniprogram/`）。
4. AppID 选择：
   - 有真实小程序：填入自己的 AppID；或导入后右键项目 →「修改 AppID」。
   - 只做本地预览：可选择「测试号」。仓库内的 `project.config.json` 默认是 `touristappid`。
5. 确认「本地设置 → 编译插件」中 TypeScript 已开启（`project.config.json` 已写入 `useCompilerPlugins: ["typescript"]`）。
6. 点击「编译」。首次启动会自动写入一份示例数据，方便直接查看完整流程；在首页底部点「清空示例」可回到空状态。

> 目前没有运行时 npm 依赖，因此**不需要**执行「工具 → 构建 npm」。后续若引入运行时依赖，构建产物会输出到 `miniprogram/miniprogram_npm/`，该目录已在 `.gitignore` 中忽略。

### 替换 AppID

AppID 不是密钥，但和开发者账号绑定，建议不要提交个人真实 AppID。

优先级从高到低：

1. 本地私有配置 `project.private.config.json`（已 gitignore）：
   ```json
   {
     "appid": "wx你的小程序AppID"
   }
   ```
2. 直接修改 `project.config.json` 的 `appid` 字段。
3. 开发者工具界面中修改。

`project.private.config.json` 会覆盖 `project.config.json` 的本机配置，也是 `npm run verify:devtools` 能启动自动化所需的条件（`touristappid` 无法启动自动化）。

## 常用命令

| 命令                      | 作用                                                              |
| ------------------------- | ----------------------------------------------------------------- |
| `npm run typecheck`       | `tsc --noEmit`，检查 `.ts` 与全局类型                             |
| `npm run lint`            | ESLint 检查 `miniprogram/` 与 `scripts/`                          |
| `npm run format`          | Prettier 写入格式化                                               |
| `npm run format:check`    | Prettier 只读校验                                                 |
| `npm run check`           | 依次执行 typecheck、lint、format:check                            |
| `npm run verify:devtools` | 启动开发者工具自动化，跑通四个页面、导出 1080×1440 海报并输出截图 |

`verify:devtools` 需要：

- 已安装并登录微信开发者工具；
- `project.private.config.json` 中配置了可用的真实 AppID（或通过 `WECHAT_DEVTOOLS_CLI` 指向其他 CLI 路径）；
- 第一次使用自动化时，在开发者工具「设置 → 安全设置」中开启 CLI / HTTP 调用。

脚本会启动 IDE、逐页截图、用 mock 替代相册写入以验证 Canvas 导出、再模拟一次保存失败、清空并恢复示例数据，最后关闭项目。真实相册权限仍需真机验收。

## 目录结构

```text
.
├── miniprogram/                 # 小程序源码（miniprogramRoot）
│   ├── app.ts / app.json / app.wxss
│   ├── pages/
│   │   ├── index/               # 今日首页：数据总览、装备、入口
│   │   ├── run-edit/            # 01 数据录入与校验
│   │   ├── gear/                # 02 装备选择、排序、新增
│   │   └── poster/              # 03 模板、预览、署名、Canvas 导出
│   ├── models/                  # 领域类型（RunRecord / GearItem / DayEntry）
│   ├── services/                # 本地存储、海报数据组装、Canvas 绘制
│   ├── data/                    # 示例数据与装备种子
│   ├── utils/                   # 日期、配速、时长格式化
│   └── sitemap.json
├── typings/                     # 全局 IAppOption 声明
├── docs/
│   ├── decisions/               # ADR
│   └── prototype/               # 设计说明、原型总览、截图
├── scripts/
│   └── verify-devtools.mjs      # 开发者工具自动化验收脚本
├── project.config.json          # 可替换 AppID、基础库、编译插件
├── tsconfig.json
├── eslint.config.mjs
└── .prettierrc.json
```

## 数据与存储

首版**不登录、不接云开发、不接第三方运动平台**，所有数据保存在本机 Storage：

| Key                      | 内容                                             |
| ------------------------ | ------------------------------------------------ |
| `rotd:v1:day:YYYY-MM-DD` | 当天记录：跑步数据、装备 ID 顺序、模板、署名开关 |
| `rotd:v1:gear`           | 装备库                                           |
| `rotd:v1:profile`        | 昵称                                             |
| `rotd:v1:seeded`         | 是否已写入首次启动的示例数据                     |

- 日期固定为「当天」，首版不支持补记历史；跨天后首页自然回到空状态。
- 示例数据只在首次启动时写入一次，清空后不会再次自动出现。
- 装备最多选择 5 件，顺序即海报中的顺序。
- 导出已接入：Canvas 2D 绘制 1080 × 1440 PNG，`canvasToTempFilePath` 生成临时文件后写入相册；相册权限拒绝会引导去设置，其他失败显示内联错误与重试。

## 原型与设计

- 主流程：首页 → 数据 → 装备 → 模板/预览 → 保存/分享
- 海报规格：3:4，导出尺寸 1080 × 1440，安全边距 72px
- 两套模板：日光（浅色纸面 + 落日金）、夜色（深海蓝 + 天光蓝）
- 状态覆盖：空数据、必填缺失、长文本、无装备、关闭署名、导出失败

细节见 [`docs/prototype/design-spec.md`](docs/prototype/design-spec.md)。

## 下一阶段

1. 真机验收 Canvas 导出、相册权限拒绝/恢复、Android 字体回退。
2. 确认真实 AppID、主体、类目与隐私协议，补齐 `privacy` 配置。
3. 评估 9:16 竖版模板、更多模板数量与品牌 Logo 使用规范。
4. 评估第三方运动平台导入（微信运动/悦跑圈/Strava 等）与云同步。
5. 补充单元测试（配速/时长格式化、Canvas 文本截断、存储迁移）与 CI。
