# ADR 0001：微信小程序工程与技术栈

- 状态：已接受
- 日期：2026-12-09
- 关联：[Issue #1](https://github.com/halil-pan/running-of-the-day/issues/1)
- 验证环境：macOS arm64、微信开发者工具 `2.02.2611301`、基础库 `3.18.2`、Node `26.13.0`、npm `11.20.0`

## 背景

「Running of the Day」需要在小程序里完成数据录入、装备管理、海报预览与 Canvas 导出，并为更多模板留出空间。首版要满足：

- 可直接导入微信开发者工具并编译运行；
- 使用当前官方推荐的初始化方式与基础库；
- TypeScript 类型检查、格式化、静态检查可执行；
- 不为框架能力付出过多包体或调试成本；
- 海报导出链路可控，尤其是 Canvas 2D、文字排版与图片保存。

## 决策

### 1. 原生小程序，不使用跨端框架

选择原生 WXML / WXSS / TypeScript，`miniprogramRoot` 为 `miniprogram/`。

原因：

- 首版只有微信端，跨端框架的收益为零，却会引入构建层、运行时和调试映射成本。
- 海报导出需要直接控制 Canvas 2D、离屏画布、字体与像素比，原生 API 最直接。
- 小程序包体较小，页面数量少，原生页面组织足够。

### 2. TypeScript 使用开发者工具内置编译插件

`project.config.json` 中设置：

```json
"useCompilerPlugins": ["typescript"]
```

页面只维护 `.ts` 文件，由开发者工具按需编译，不生成同名 `.js`，也不额外维护一套 tsc 输出目录。`tsc --noEmit` 只负责类型检查。

参考：[原生支持 TypeScript](https://developers.weixin.qq.com/miniprogram/dev/devtools/compilets.html)（最后编辑于 2026-08-21）。

### 3. 组件框架：glass-easel；渲染引擎：WebView

`app.json` 中启用：

```json
"componentFramework": "glass-easel",
"glassEaselWebview": true,
"lazyCodeLoading": "requiredComponents"
```

原因：

- glass-easel 是新版组件框架，Skyline 也要求使用它；官方示例 `miniprogram-demo` 已全局启用。
- 官方迁移文档明确建议 `componentFramework` 与 `glassEaselWebview` 一起使用，避免 WebView 下运行时灰度不一致。
- 首版**不启用 Skyline**：海报预览大量依赖 CSS 布局与文字排版，后续导出依赖 Canvas 2D 与 `canvasToTempFilePath`。Skyline 的样式/组件兼容边界需要单独验证，不适合在工程初始化阶段引入不确定性。

参考：

- [迁移到 glass-easel](https://developers.weixin.qq.com/miniprogram/dev/framework/custom-component/glass-easel/migration.html)
- [Skyline 渲染引擎介绍](https://developers.weixin.qq.com/miniprogram/dev/framework/runtime/skyline/introduction.html)
- [官方 miniprogram-demo](https://github.com/wechat-miniprogram/miniprogram-demo)（`app.json`、`project.config.json`）

### 4. 基础库固定 3.18.2

2026-11-30 查询官方更新日志，最新稳定版为 **v3.18.2（2026-11-20）**。工程固定该版本而不是 `latest`，保证后续复现与回归时行为一致；升级时单独提交并重新跑截图验收。

参考：[小程序基础库更新日志](https://developers.weixin.qq.com/miniprogram/dev/framework/release/)

### 5. npm 只承载工程工具链

当前 `package.json` 只包含开发依赖：TypeScript、ESLint、Prettier、`miniprogram-api-typings`、`miniprogram-automator`。没有运行时 npm 依赖，因此导入项目后不需要先「构建 npm」即可编译。

保留 npm 工程能力：

- 新依赖按官方方式安装后，通过开发者工具「工具 → 构建 npm」输出到 `miniprogram/miniprogram_npm/`；
- 该目录已 gitignore，避免提交构建产物；
- `packNpmManually: false`，使用工具默认的 `miniprogramRoot` 关系。

### 6. 代码质量工具

- **ESLint 10 + typescript-eslint 8**：扁平配置，规则只覆盖源码与脚本；
- **Prettier 3**：统一 TS/JSON/Markdown/WXSS；**不格式化 `.wxml`**，避免 HTML 解析器改写小程序模板语法；
- 不引入 Stylelint：WXSS 体量小，新增一层配置的收益不足。

### 7. 首版不做云开发

数据保存在本机 Storage，不登录、不接云开发、不接第三方运动平台。

原因：

- 首版目标是验证「当天记录 → 分享图」这条路径，账号与同步不是关键变量；
- 本地存储可以在没有后端的情况下完成完整交互验收；
- 后续接入云同步时，Storage 层已经收敛在 `services/storage.ts`，迁移面可控。

## 备选方案

| 方案                    | 结论     | 原因                                                           |
| ----------------------- | -------- | -------------------------------------------------------------- |
| Taro / uni-app          | 暂不采用 | 只有微信端；海报 Canvas 需要穿透框架层；构建复杂度换不到收益   |
| Skyline 全局渲染        | 暂不采用 | 预览与导出依赖 CSS/Canvas 兼容性，首版先保证稳定；后续单独评估 |
| Less / Sass 编译插件    | 暂不采用 | 样式量小，CSS 变量已够用；减少一条编译链                       |
| 云开发                  | 暂不采用 | 首版无账号与同步需求；避免引入环境、配额和权限配置             |
| 立即引入运行时 npm 依赖 | 暂不采用 | 首个工程版本优先保证「导入即可编译」；需要时再启构建 npm       |

## 影响

- 新页面只需新增 `.ts/.json/.wxml/.wxss`，无需改动构建配置。
- 所有平台 API 都有 `miniprogram-api-typings` 类型；`tsc --noEmit` 能覆盖类型错误。
- 海报导出接入时，应沿用 WebView + Canvas 2D；如果未来切换 Skyline，需要重新验证预览页与导出页。
- `.wxml` 不在 Prettier 覆盖范围内，模板格式由约定与 ESLint（仅 TS）保证。
- 本地数据没有跨设备同步与备份；清除小程序缓存会丢数据。

## 验证记录

在 macOS arm64 上使用微信开发者工具 `2.02.2611301` 完成：

```text
npm run check              # tsc + ESLint + Prettier 全部通过
npm run verify:devtools    # 自动化打开项目、编译、逐页截图
SDK 3.18.2 · devtools iPhone 12/13 (Pro) · WeChat 8.0.5
```

自动化脚本覆盖：

1. 首页（含示例数据）
2. 数据编辑页（顶部/表单下半部分/必填校验）
3. 装备页（已选排序、装备库）
4. 预览页（日光、夜色、长文本、导出成功、导出失败）
5. 1080 × 1440 Canvas 实际导出（日光、夜色、长文本）
6. 首页与预览页空状态

截图归档在 [`docs/prototype/screenshots/`](../prototype/screenshots/)。

## 已知限制

- `touristappid` 可以导入和编译，但无法启动自动化；本地验收需要在 `project.private.config.json` 中填真实 AppID。
- 首次启动会写入示例数据，清空后跨天不会自动恢复。
- 日期只支持当天，不支持补记历史。
- 自动化验收中相册写入使用 mock，真实相册权限与 Android 字体仍需真机验收。
