# 配图槽位与本地存储策略

- 状态：已实现（[#5](https://github.com/halil-pan/running-of-the-day/issues/5)）
- 关联：[design-spec](../prototype/design-spec.md) · [privacy-guide](../release/privacy-guide.md) · [privacy-authorize](../release/privacy-authorize.md)
- 代码：`pages/poster/`、`services/photo-store.ts`、`services/poster-canvas.ts`

## 1. 范围

用户可以在海报顶部放一张自己的照片：从相册选或现拍，裁成 16:9 后作为可选槽位。首版只做 **1 种版式**「顶部大图 + 下方信息」，不做多版式切换、不做滤镜/亮度、不做 9:16、不做背景铺满。

- 槽位：**1080 × 620**，位于画布顶部（`PHOTO_SLOT_HEIGHT`）。
- 未选图：海报版式与加配图之前 **逐像素一致**（`verify:devtools` 用基线导出图比对，品牌字样区外不允许有差异）。
- 选图后：顶部 620px 放图，下方 820px 重排信息（品牌/日期压在图片上，一句话放在图片下缘，距离、时间/配速/感受、路线、装备、页脚依次下移）。

## 2. 交互

预览页「配图」区块：

| 状态 | 交互                                                      |
| ---- | --------------------------------------------------------- |
| 空态 | 「从相册选择」「拍一张」两个按钮                          |
| 已选 | 缩略图（`aspectFill`）+ 尺寸信息 + 「更换」「移除」       |
| 处理 | 按钮置灰 + 「正在处理配图…」；取消裁剪静默返回，不报错    |
| 失败 | 区块内红色提示 + 引导（权限被拒去设置，隐私被拒查看指引） |

技术链路：`wx.requirePrivacyAuthorize` → `wx.chooseMedia({ mediaType: ['image'], sourceType: ['album' | 'camera'] })` → `wx.cropImage({ cropScale: '16:9' })` → `wx.getFileSystemManager().saveFile()` → 写当天记录。

- 隐私授权复用 `services/privacy.ts` 的 `ensurePrivacyAuthorize()`，与保存相册是同一条链路；不再单独实现一套。
- 用户取消裁剪/选图：静默结束，不提示、不重试。
- 裁剪接口不可用或裁剪失败：使用原图继续，导出时仍按 `cover` 裁切，不变形。

## 3. 存储：跟随当天记录，按天保留

**决策：配图跟随「当天记录」保留，不是用完即清。** 放在本地用户目录，只在 Storage 里存路径与元信息：

```ts
interface PhotoMeta {
  path: string; // wx.env.USER_DATA_PATH/photos/<date>-<ts>.<ext>
  width: number;
  height: number;
  bytes: number;
  addedAt: string;
}
```

- 图片二进制不进 Storage（Storage 只有 10MB 上限，且会把整张图序列化进同步读写）。
- 记录字段是 `DayEntry.photo`，与 `run` / `gearIds` / `template` 同级；换图时删旧文件，移除时删文件 + 清字段。
- 目录：`wx.env.USER_DATA_PATH/photos/`，文件名带日期与时间戳，便于人工排查。

### 3.1 容量兜底（超出按最旧清理）

`services/photo-store.ts` 的 `PHOTO_POLICY`：

| 项         | 值    | 说明                                           |
| ---------- | ----- | ---------------------------------------------- |
| `maxDays`  | 14 天 | 最多保留最近 14 天有配图的记录                 |
| `maxBytes` | 24 MB | 所有配图文件总量上限，压缩后的手机照片约 30 张 |

清理规则（`prunePhotos()`，每次成功写入新配图后触发）：

1. 按日期倒序遍历所有 `rotd:v1:day:*` 记录（新的先保留）；
2. 同时满足「天数 < 14」且「累计字节 ≤ 24MB」的记录保留；
3. 超出的记录：先 `unlink` 本地文件，再从当天记录里删掉 `photo` 字段（其它数据不动）；
4. 只清理配图，不清理跑步数据、装备与模板。

这样「当天记录留着、老配图逐步淘汰」：14 天以内重新打开某天海报仍然有图，更早的记录只是少一张配图。

## 4. 导出

- `drawPoster()` 在绘制前 `canvas.createImage()` 预载配图，按 `cover` 逻辑裁切绘制到 1080 × 620：等比缩放到铺满槽位，居中裁掉多余部分，**不拉伸**。
- 预载失败（文件被系统清理、路径失效）时：**回退无图版式重新绘制**，页面提示「配图加载失败，已按无图版式导出。」，绝不导出白图或半张图。
- 图片上的文字有 scrim 兜底：顶部压暗放品牌/日期，底部渐深放「一句话」，避免浅色照片导致白字不可读。

## 5. 验证

`npm run verify:devtools` 覆盖（截图在 [`docs/prototype/screenshots/`](../prototype/screenshots/)）：

| 覆盖点                                 | 截图                                                                                                |
| -------------------------------------- | --------------------------------------------------------------------------------------------------- |
| 选图后预览                             | [19-poster-photo-picked.png](../prototype/screenshots/19-poster-photo-picked.png)                   |
| 选图后 1080×1440 导出                  | [20-export-canvas-photo.png](../prototype/screenshots/20-export-canvas-photo.png)                   |
| 配图文件丢失的回退态                   | [21-poster-photo-missing.png](../prototype/screenshots/21-poster-photo-missing.png)                 |
| 回退后的导出（应与无图导出逐像素一致） | [22-export-canvas-photo-fallback.png](../prototype/screenshots/22-export-canvas-photo-fallback.png) |

未覆盖：真机相册/相机授权、iOS/Android 的裁剪 UI、不同照片 EXIF 方向。这些仍需在拿到 AppID 后按 [device-checklist](../release/device-checklist.md) 真机验收。

## 6. 隐私

- 相册（读取）与摄像头必须在公众平台《隐私保护指引》里声明，文案见 [privacy-guide](../release/privacy-guide.md) 2.2 / 2.3。
- 只读用户主动选择的那一张照片，不做批量扫描、不上传服务器。
- 海报不标注数据来源（沿用 ADR 0002）。
