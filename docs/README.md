# 文档

记录当天跑了多少、穿了什么，生成一张可以直接发出去的跑步日报图。产品入口见 [README](../README.md)。

## 功能

- **当天数据**：距离、时长、配速，录入时就地校验。
- **今日装备**：从装备库里选最多 5 件，顺序就是海报里的顺序，也可以临时新增。
- **两套模板**：日光（浅色纸面 + 落日金）、夜色（深海蓝 + 天光蓝），3:4 竖版。
- **导出与分享**：Canvas 绘制 1080 × 1440 PNG 存入相册或直接转发；相册权限被拒会引导去设置，写入失败可重试。
- **轻量记录**：不登录、不接云，数据只在本机；首版只记当天，跨天自然回到空状态。

## 使用

尚未发布。用微信开发者工具导入本仓库**根目录**（`miniprogramRoot` 指向 `miniprogram/`），基础库 3.18.2，TypeScript 由工具内置插件编译。仓库里是 `touristappid`；有真实小程序时把 AppID 写进已忽略的 `project.private.config.json`。

首次启动会写入一份示例数据，方便直接看到完整流程；首页底部「清空示例」回到空状态。

## 状态

- v1.0.0：录入 → 选装备 → 挑模板 → 预览 → 导出 → 保存相册的主流程已走通，包含权限拒绝与导出失败处理。
- 开发者工具自动化可跑通四个页面并导出 1080 × 1440 海报；真机相册权限与 Android 字体回退尚未验收。
- 待办（真实 AppID、隐私协议、真机验收）见 [#3](https://github.com/halil-pan/running-of-the-day/issues/3)。

## 开发

```sh
npm install
npm run check             # typecheck + ESLint + Prettier
npm run verify:devtools   # 启动开发者工具自动化，逐页截图并验证导出
```

`verify:devtools` 需要本机已登录微信开发者工具、配置了可用 AppID，并在「设置 → 安全设置」里开启 CLI/HTTP 调用。

## 边界

- 只记录当天，不支持补记历史，也没有账号与云同步；清除缓存会丢数据。
- 首版不接微信运动、悦跑圈、Strava 等第三方平台，数据需要手动录入。
- 导出的图是 3:4 竖版，海报里文字过长会被截断。

## 索引

| 文件                                                                                     | 内容                                          |
| ---------------------------------------------------------------------------------------- | --------------------------------------------- |
| [prototype/design-spec.md](prototype/design-spec.md)                                     | 主流程、海报规格、模板、状态覆盖与存储结构    |
| [prototype/overview.png](prototype/overview.png)                                         | 原型总览图                                    |
| [prototype/screenshots/](prototype/screenshots/)                                         | 页面截图与导出图                              |
| [decisions/0001-wechat-miniprogram-stack.md](decisions/0001-wechat-miniprogram-stack.md) | 技术选型记录                                  |
| [decisions/0002-mvp-scope-and-export.md](decisions/0002-mvp-scope-and-export.md)         | MVP 范围与导出实现                            |
| [release/privacy-guide.md](release/privacy-guide.md)                                     | 《隐私保护指引》填写草稿                      |
| [release/privacy-authorize.md](release/privacy-authorize.md)                             | 是否显式前置调用 `wx.requirePrivacyAuthorize` |
| [release/device-checklist.md](release/device-checklist.md)                               | 拿到 AppID 后的真机验收清单                   |
| [release/submission.md](release/submission.md)                                           | 提审材料清单（截图 / 文案 / 类目 / 驳回点）   |
