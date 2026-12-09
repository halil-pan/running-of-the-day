# 文档

记录当天跑了多少、穿了什么，生成一张可以直接发出去的跑步日报图。产品入口见 [README](../README.md)。

## 功能

- **当天数据**：距离、时长、配速，录入时就地校验。
- **今日装备**：从装备库里选最多 5 件，顺序就是海报里的顺序，也可以临时新增。
- **装备管理**：独立页面维护跑鞋 / 上衣 / 裤子 / 帽子 / 其他，支持新增、编辑、归档（删除即归档，历史海报不受影响）。
- **品牌 Logo**：首批 11 个常见跑步品牌，海报里显示「Logo + 品牌 · 型号」；未收录品牌回退为色点 + 首字母。
- **两套模板**：日光（浅色纸面 + 落日金）、夜色（深海蓝 + 天光蓝），3:4 竖版。
- **可选配图**：预览页「配图」区块可相册选图或现拍，裁成 16:9 放在海报顶部；不选图时版式不变。图片按天保存在本地，超出 14 天 / 24MB 按最旧清理（[策略](features/photo-storage.md)）。
- **FIT 导入**：数据编辑页可导入 `.fit`，自动填距离、时长、开始时间与配速，并用抽稀后的真实轨迹替换装饰曲线；自研 reader，零运行时依赖（[说明](features/fit-import.md)）。
- **导出与分享**：Canvas 绘制 1080 × 1440 PNG 存入相册或直接转发；相册权限被拒会引导去设置，写入失败可重试。
- **轻量记录**：不登录、不接云，数据只在本机；首版只记当天，跨天自然回到空状态。

## 使用

尚未发布。用微信开发者工具导入本仓库**根目录**（`miniprogramRoot` 指向 `miniprogram/`），基础库 3.18.2，TypeScript 由工具内置插件编译。仓库里是 `touristappid`；有真实小程序时把 AppID 写进已忽略的 `project.private.config.json`。

首次启动会写入一份示例数据，方便直接看到完整流程；首页底部「清空示例」会清掉当天记录和示例装备，回到首次使用的样子（自己录入的装备保留）。

## 状态

- v1.0.0：录入 → 选装备 → 挑模板 → 预览 → 导出 → 保存相册的主流程已走通，包含权限拒绝与导出失败处理。
- 装备库：独立管理页（新增 / 编辑 / 归档）；分类拆成 5 类，`rotd:v1:gear` 读取时迁移到 `rotd:v1:gear:v2`，`drawPoster` 改为异步以预载品牌 Logo。
- 配图槽位（#5）与 FIT 导入（#6）：配图跟随当天记录保存在本地，容量兜底 14 天 / 24MB；FIT reader 零依赖，只读必要 message，轨迹 Douglas-Peucker ε=1px 抽稀后绘制。
- 开发者工具自动化可跑通五个页面、导出 1080 × 1440 海报，并覆盖选图/配图失败回退/FIT 导入/真实轨迹导出；真机相册与相机权限、Android 字体回退尚未验收。
- 待办（真实 AppID、隐私协议、真机验收）见 [#3](https://github.com/halil-pan/running-of-the-day/issues/3)。

## 开发

```sh
npm install
npm run check             # typecheck + ESLint + Prettier + 装备迁移测试
npm test                  # 单测：装备库迁移 + FIT reader + 失败分类（node:test）
npm run verify:devtools   # 启动开发者工具自动化，逐页截图并验证导出
node scripts/build-brand-logos.mjs   # 需要 rsvg-convert：重绘 assets/brands 下的 PNG
```

`verify:devtools` 需要本机已登录微信开发者工具、配置了可用 AppID，并在「设置 → 安全设置」里开启 CLI/HTTP 调用。

## 边界

- 只记录当天，不支持补记历史，也没有账号与云同步；清除缓存会丢数据。
- 首版不接微信运动、悦跑圈、Strava 等第三方平台，数据需要手动录入。
- 导出的图是 3:4 竖版，海报里文字过长会被截断。
- 首批品牌 Logo 是自绘的单色占位标记，不是官方商标；授权条件与替换方式见 [品牌资产说明](../miniprogram/assets/brands/LICENSE.md)。

## 索引

| 文件                                                                                             | 内容                                          |
| ------------------------------------------------------------------------------------------------ | --------------------------------------------- |
| [prototype/design-spec.md](prototype/design-spec.md)                                             | 主流程、海报规格、模板、状态覆盖与存储结构    |
| [prototype/overview.png](prototype/overview.png)                                                 | 原型总览图                                    |
| [prototype/screenshots/](prototype/screenshots/)                                                 | 页面截图与导出图                              |
| [features/photo-storage.md](features/photo-storage.md)                                           | 配图槽位、本地存图与容量清理策略              |
| [features/fit-import.md](features/fit-import.md)                                                 | FIT 最小 reader、轨迹抽稀与导入链路           |
| [decisions/0001-wechat-miniprogram-stack.md](decisions/0001-wechat-miniprogram-stack.md)         | 技术选型记录                                  |
| [decisions/0002-mvp-scope-and-export.md](decisions/0002-mvp-scope-and-export.md)                 | MVP 范围与导出实现                            |
| [decisions/0003-gear-library-and-brand-logos.md](decisions/0003-gear-library-and-brand-logos.md) | 装备库拆分、归档语义与品牌 Logo 库            |
| [release/privacy-guide.md](release/privacy-guide.md)                                             | 《隐私保护指引》填写草稿                      |
| [release/privacy-authorize.md](release/privacy-authorize.md)                                     | 是否显式前置调用 `wx.requirePrivacyAuthorize` |
| [release/device-checklist.md](release/device-checklist.md)                                       | 拿到 AppID 后的真机验收清单                   |
| [release/submission.md](release/submission.md)                                                   | 提审材料清单（截图 / 文案 / 类目 / 驳回点）   |
