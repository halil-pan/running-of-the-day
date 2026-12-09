# 是否显式前置调用 `wx.requirePrivacyAuthorize`

- 状态：结论已给出，代码未改动（本次只交付文档）
- 关联：[Issue #3](https://github.com/halil-pan/running-of-the-day/issues/3) 待办最后一条 · [privacy-guide.md](privacy-guide.md)
- 依据：微信小程序隐私协议开发指南（`wx.getPrivacySetting` / `wx.requirePrivacyAuthorize` / `wx.openPrivacyContract` / `wx.onNeedPrivacyAuthorization`）+ 当前仓库代码

## 1. 结论

**要显式前置调用**：在 `savePoster()` 里、拿到画布之前先 `await` 一次 `wx.requirePrivacyAuthorize`，用它的 `success` / `fail` 决定后续分支。

但要把它的定位说清楚，避免变成发布阻塞项：

- **发布阻塞项是公众平台配置正确**（[privacy-guide.md](privacy-guide.md)）。配置正确时，即使不前置调用，微信也会在调用 `wx.saveImageToPhotosAlbum` 时自动弹隐私窗，用户点同意后接口继续执行——所以「不前置」不是功能不可用，只是**失去可诊断性**。
- **前置调用解决的是「失败原因无法区分」**。当前实现只能靠 `errMsg` 字符串猜原因，而且猜错了（见第 2 节）。这是真实的用户可见故障：隐私被拒的用户会被引导到「去设置」，而设置页里根本没有可以打开的开关。
- 改动量很小，但不属于本次交付，建议与 #5 的选图/拍照（同样需要隐私授权）一起改，一次改完三个接口。

## 2. 现状：三个代码事实

以下都能在 `miniprogram/pages/poster/poster.ts` 里直接读到，不需要真机：

1. **没有任何显式隐私查询**。全仓库没有调用 `wx.getPrivacySetting`、`wx.requirePrivacyAuthorize`、`wx.onNeedPrivacyAuthorization`，所以走的是微信默认弹窗路径（未注册 `onNeedPrivacyAuthorization` 时由微信自动弹窗，用户同意后接口继续）。
2. **失败靠 `errMsg` 子串匹配，且顺序有 bug**。`saveToAlbum()` 的判定顺序是 `auth deny` / `authorize` / `denied` → 再 `cancel` → 再 `privacy`。隐私授权被拒时平台返回的 `errMsg` 形如
   `saveImageToPhotosAlbum:fail privacy permission is not authorized`，
   其中 `authorized` 命中前面的 `authorize`，于是被误判为 `ALBUM_DENIED`，走进 `showPermissionGuide()` → `wx.openSetting`。已用 Node 复现这段判定：

   ```text
   "fail auth deny"                                     => ALBUM_DENIED      （正确）
   "fail privacy permission is not authorized"          => ALBUM_DENIED      （错，应为 PRIVACY_DENIED）
   "fail api scope is not declared in the privacy agreement" => PRIVACY_DENIED （正确）
   "fail cancel"                                        => ALBUM_CANCEL      （正确）
   ```

3. **`showPrivacyGuide()` 只打开指引，不回写授权状态**。它弹「需要隐私授权 → 查看指引 → `wx.openPrivacyContract`」。用户看完指引返回后，代码没有任何「刚才那次是隐私失败」的记忆，也不会刷新授权状态，只能靠用户再点一次保存重新触发。指引正文本身不能替代同意动作。

结论性判断：第 2 条让「隐私被拒」的用户走进一条死路（设置页里只有「保存到相册」这类 scope 开关，没有隐私协议项），这是本次结论的直接依据。

## 3. 三种情形分别会发生什么

| 情形                                           | `wx.getPrivacySetting`                                       | `wx.requirePrivacyAuthorize`                               | `wx.saveImageToPhotosAlbum`                                       | 用户看到                                                                          | 该怎么办                                                                             |
| ---------------------------------------------- | ------------------------------------------------------------ | ---------------------------------------------------------- | ----------------------------------------------------------------- | --------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------ |
| A 未配置指引（未提交 / 审核中 / 未生效）       | `needAuthorization: false`，`privacyContractName: ''`        | `fail`，`errMsg` 含 `not declared` / `privacy` 一类字样    | `fail`，典型 `api scope is not declared in the privacy agreement` | 现有代码弹「需要隐私授权 → 查看指引」，`openPrivacyContract` 打开空白页           | 这是**开发期错误**，不是用户操作错误：不发版、不引导用户，直接记录日志并修正平台配置 |
| B 已配置且用户已同意（或首次自动弹窗点了同意） | `needAuthorization: false`，`privacyContractName` 为指引标题 | `success` 立即回调，**不弹窗**                             | 正常写入相册                                                      | 首次：官方隐私弹窗 → 同意 → `toast` 「已保存到相册」；后续：直接成功              | 正常链路，无需额外分支                                                               |
| C 已配置但用户拒绝过                           | `needAuthorization: true`                                    | `fail`，`errMsg` 含 `privacy permission is not authorized` | `fail`，同上的隐私类 `errMsg`                                     | 现有代码弹「需要相册权限 → 去设置」，用户到设置页找不到可开的开关，回来重试仍失败 | 见第 4 节：告知 + 查看指引 + 换出口，不再自动重试                                    |

补充三点平台行为，写清单和写代码时都会用到：

- **A 情形的陷阱**：指引未配置时，`needAuthorization` 往往是 `false`（指引都没提交，平台没有可同意的对象），所以「用 `needAuthorization === false` 推断已授权」是错的。判定「已配置」看 `privacyContractName` 是否非空，或者干脆以 `requirePrivacyAuthorize` 的 `fail` 为准——这条要在第 6 节第 1 步真机确认后写死。
- **C 情形不会无限弹窗**：微信要求隐私弹窗由用户主动点击触发。所以拒绝后**不能**在 `catch` 里立刻再调一次 `requirePrivacyAuthorize`，也不能循环重试；必须等用户下次点「保存到相册」。
- **拒绝是「粘性」的**：用户拒绝后 `needAuthorization` 一直为 `true`，直到他同意，或删掉小程序重进（重置授权状态）。所以拒绝态必须在 UI 上讲清楚「不同意就存不进相册」，不能假装这是可重试的偶发错误。

## 4. 拒绝后，保存相册链路的正确降级行为

按顺序执行，1–5 是必须，6 是可接受的上限：

1. **当场停止，不自动重试、不重绘**。用 `requirePrivacyAuthorize` 的 `fail` 直接结束本次保存，标记原因是「隐私未同意」，与「相册 scope 被拒」「用户取消」「绘制失败」完全分开。
2. **区分两种失败，别用同一个弹窗**。隐私未同意 → 「需要同意《隐私保护指引》才能保存」+「查看指引」（`wx.openPrivacyContract`）；相册 scope 被拒 → 现有「需要相册权限」+「去设置」（`wx.openSetting`）。这两句话对应的操作完全不能互换。
3. **保留已生成的临时文件**。若 `canvasToTempFilePath` 已经成功、只是写相册被拦，把 `tempFilePath` 留在 `lastExportPath` 里；用户同意后再点保存，直接复用这个文件写相册，不重新绘制（省一次绘制与一次临时文件生成，也避免长文本等边界在两次绘制里出现差异）。
4. **给一个能走通的替代出口**。预览页已有「复制成绩文案」（`wx.setClipboardData`）和「分享」（`open-type="share"` 小程序卡片）。拒绝隐私授权时提示语应指向它们：「你可以先用『复制成绩文案』或直接转发小程序」。这是「降级」而不是「放弃」——用户拿不到图，但拿得到内容。
5. **状态要可恢复，且不伪装成功**。按钮回到可点状态（现有 `exporting: false` 已做）；不要 `showToast('已保存到相册')`，不要静默 `catch` 后什么都不显示。用户再次点击保存时，重新前置授权 → 由微信弹窗 → 同意即成功。
6. **可选**：在预览页常驻一行小字「保存需要同意《隐私保护指引》」，作为拒绝后的静态提示。当前 `wx.openPrivacyContract` 只能在弹窗里进，用户看完容易忘，常驻入口更省一次失败。

不该做的事，逐条对照现有代码：

| 不要                                         | 原因                                                                            | 现状                                               |
| -------------------------------------------- | ------------------------------------------------------------------------------- | -------------------------------------------------- |
| 隐私被拒时 `wx.openSetting`                  | 设置页里只有 scope 开关（如「保存到相册」），没有隐私协议项，用户会被引导到空处 | 现因第 2 节的匹配顺序 bug 正在发生                 |
| `catch` 里立刻重试                           | 弹窗必须由用户点击触发，立刻重试只会再失败一次并可能被平台限流                  | 现有代码未重试，正确                               |
| 把隐私失败并入「导出失败，请重试」内联错误条 | 内联条的语义是「重试可能成功」，隐私拒绝重试一万次也不会成功                    | 现有代码把 `PRIVACY_DENIED` 单独走弹窗，正确       |
| 用 `wx.openPrivacyContract` 冒充授权完成     | 打开正文不等于同意，接口仍会 fail                                               | 现有弹窗文案「查看指引」措辞正确，但后续无状态回写 |

## 5. 建议实现（伪代码，本次不改代码）

```ts
// miniprogram/pages/poster/poster.ts —— 仅示意，不在本次交付内落地

type SaveFailure = 'PRIVACY_DENIED' | 'ALBUM_DENIED' | 'ALBUM_CANCEL' | 'EXPORT_FAILED';

async function ensurePrivacy(): Promise<void> {
  // 基础库 < 2.32.3 没有该 API；工程固定 3.18.2，正常不会走到这条
  if (!wx.canIUse('wx.requirePrivacyAuthorize')) {
    return;
  }
  await new Promise<void>((resolve, reject) => {
    wx.requirePrivacyAuthorize({
      success: () => resolve(),
      // 这里可能是「用户拒绝」也可能是「平台未配置」，两者都要能分开
      fail: (error) => {
        const msg = error.errMsg || '';
        reject(new Error(msg.includes('not declared') ? 'PRIVACY_NOT_CONFIGURED' : 'PRIVACY_DENIED'));
      },
    });
  });
}

async savePoster() {
  // 1. 授权前置：不通过就不绘制，避免白跑一次 Canvas
  try {
    await ensurePrivacy();
  } catch (error) {
    // 开发期错误：只打日志，不弹面向用户的隐私文案
    if (error.message === 'PRIVACY_NOT_CONFIGURED') {
      console.error('[poster] 隐私指引未配置', error);
      this.setData({ exportError: '保存功能暂不可用，请稍后重试。', exporting: false });
      return;
    }
    this.showPrivacyGuide(); // 「需要同意《隐私保护指引》」+ 查看指引 + 提示复制/分享
    return;
  }

  // 2. 复用未过期的临时文件；否则绘制 + 导出
  // 3. 写相册；catch 里只保留 ALBUM_DENIED / ALBUM_CANCEL / 其他三类判定
  // 4. 三类失败分别对应：去设置 / 已取消 / 内联错误条 + 重试
}
```

顺带要修的一处（同一文件，`saveToAlbum` 的 `fail` 分支判定顺序）：把 `privacy` 判定挪到最前面，或改成 `PRIVACY_NOT_CONFIGURED` / `PRIVACY_DENIED` / `ALBUM_DENIED` 三条正则按顺序匹配。前置调用落地后，`privacy` 类分支在正常情况下只会由 A 情形触发，但仍建议保留兜底判定，防止将来别的隐私接口把用户带到同一个 `catch`。

## 6. 怎么验证（不需要改代码也能验证现状）

在拿到 AppID 之后做，三种情形各做一遍：

1. **A 未配置**：公众平台先不填指引 → 真机保存 → 预期看到「需要隐私授权」弹窗，点「查看指引」得到空白页；控制台日志里 `errMsg` 记录平台原文（这是后面改判定顺序的依据）。
2. **B 已配置**：提交并通过指引 → 删除小程序重进 → 保存 → 看到官方隐私弹窗，条目与 `privacy-guide.md` 2.1 一致 → 同意 → 保存成功。
3. **C 拒绝**：再删一次小程序重置 → 保存 → 隐私弹窗点「拒绝」→ **记录当前实际表现**（按第 2 节推断会弹「需要相册权限 → 去设置」，设置页无隐私项）→ 这是改造前后的对照基线，写进 Issue #3 的评论。

第 3 步的记录尤其重要：它是「前置调用 + 判定顺序修复」这个改动的验收依据，也是唯一能证明这条死路存在的现场证据。

## 7. 遗留决策

- `requirePrivacyAuthorize` 的改造放进哪个 PR：#5（选图/拍照也要授权，一次改三个接口）优于单独为 #3 开一个只改保存链路的 PR。
- 是否要自定义隐私弹窗（注册 `wx.onNeedPrivacyAuthorization` 并自己用 `wx.getPrivacySetting` + `wx.openPrivacyContract` 画 UI）：**首版不建议**。默认弹窗文案与条目由平台生成，合规风险最低；自定义弹窗要自己保证 `resolve({ buttonId, event })` 正确，出错概率高于收益。
