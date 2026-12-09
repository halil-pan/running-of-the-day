# ADR 0002：MVP 范围确认与 Canvas 导出实现

- 状态：已接受
- 日期：2026-12-09
- 关联：[Issue #1](https://github.com/halil-pan/running-of-the-day/issues/1) · [Issue #2](https://github.com/halil-pan/running-of-the-day/issues/2)
- 前置：[ADR 0001 微信小程序工程与技术栈](0001-wechat-miniprogram-stack.md)

## 背景

v0.1 原型验证了「录入数据 → 选择装备 → 预览分享图」的流程，但导出仍是一个预期的失败态。围绕上线范围，产品侧确认了一组默认决策，并要求把 Canvas 导出与相册权限补上。

## 已确认的产品决策

| 项           | 决策                                     | 影响                                         |
| ------------ | ---------------------------------------- | -------------------------------------------- |
| 数据来源     | 首版纯手动录入，不接第三方运动平台       | 不引入账号、授权、后端；字段以手动输入为准   |
| 云开发       | 不引入，数据只存本机 Storage             | 无跨设备同步；清缓存会丢数据，README 明示    |
| 分享图尺寸   | 3:4（1080 × 1440）优先，9:16 二期        | 只做一套画布规格，减少排版与测试矩阵         |
| 模板数量     | 日光 / 夜色 2 套                         | 覆盖浅色/深色两个极端，验证模板系统          |
| 品牌呈现     | 文字 ROTD + 昵称；不做头像；署名默认开启 | 不引入头像选择、裁剪、存储与隐私问题         |
| 字体         | 先用系统字体                             | 不增加字体包与授权风险；Android 回退真机验收 |
| 历史记录     | 首版只做「当日」，不支持补记             | 存储结构保持单日一条，跨天自然回到空态       |
| 分享方式     | 保存相册 + 小程序卡片分享                | 不直接分享海报图片，避免额外图片分享链路     |
| 数据来源标注 | 海报不标注「手动录入」                   | 保持海报干净，来源说明放在产品文案里         |

详细设计与字段定义见 [`docs/prototype/design-spec.md`](../prototype/design-spec.md)。

## Canvas 导出实现

### 结构

- `miniprogram/services/poster-canvas.ts`：纯绘制层，接收 `CanvasPosterModel`，按 **1080 × 1440** 坐标系绘制日光/夜色海报。
- `miniprogram/pages/poster/poster.ts`：
  - 通过 `wx.createSelectorQuery()` 获取隐藏的 `<canvas type="2d" id="poster-canvas">`；
  - 调用 `drawPoster()`；
  - `wx.canvasToTempFilePath()` 生成 PNG；
  - `wx.saveImageToPhotosAlbum()` 写入相册；
  - 处理授权拒绝、用户取消、绘制/写入失败。
- 页面预览仍用 WXML/WXSS，Canvas 只负责最终导出，避免把预览层和导出层耦合在一起。

### 关键参数

| 项           | 值                                                    |
| ------------ | ----------------------------------------------------- |
| 画布         | 1080 × 1440，3:4                                      |
| 左右安全边距 | 72px                                                  |
| 距离主字号   | 316px，按文本宽度自动缩小                             |
| 正文/标签    | 24–48px                                               |
| 一句话       | 34px，最多 3 行，超出省略                             |
| 装备         | 最多 3 行，剩余 `+N`                                  |
| 输出         | PNG，`fileType: 'png'`，`destWidth/destHeight` 同画布 |

### 失败与权限

- 相册权限被拒绝：弹「需要相册权限」→「去设置」→ `wx.openSetting`；返回后可重试。
- 用户取消保存：只提示「已取消保存」，不显示错误条。
- 隐私保护指引未同意：弹「需要隐私授权」→「查看指引」→ `wx.openPrivacyContract`；公众平台配置仍待补。
- 绘制失败 / 临时文件失败 / 写入失败：内联错误条 + 重试，不静默失败。
- 自动化验收中 `saveImageToPhotosAlbum` 使用 mock，以验证 Canvas 导出与页面状态；真实相册授权需要真机。

## 验证

```text
npm run check              # tsc + ESLint + Prettier
npm run verify:devtools    # 页面截图 + 实际 1080×1440 导出 + 失败态
SDK 3.18.2 · devtools iPhone 12/13 (Pro) · WeChat 8.0.5
```

产物：

- 实际导出：[日光](../prototype/screenshots/11-export-canvas-day.png) · [夜色](../prototype/screenshots/12-export-canvas-night.png) · [长文本](../prototype/screenshots/13-export-canvas-long-text.png)
- 导出成功页：[10-poster-export-success.png](../prototype/screenshots/10-poster-export-success.png)
- 导出失败态：[06-poster-export-error.png](../prototype/screenshots/06-poster-export-error.png)

## 后果

- 首版没有账号、云同步、历史记录和第三方导入；这些能力需要在后续 ADR 中重新评估。
- 系统字体在不同 Android 设备上可能有差异；真机验收时若偏差明显，再考虑可商用字体。
- 9:16、头像、更多模板、图片直分享都保持为后续扩展点，不进入 v0.2。
