/**
 * 隐私授权与接口失败分类。
 *
 * 结论来自 `docs/release/privacy-authorize.md`：
 * - 在调用相册写入、相册读取、摄像头之前显式前置一次 `wx.requirePrivacyAuthorize`，
 *   这样「隐私未同意」不会和「相册 scope 被拒」混在同一个 `catch` 里；
 * - 判定 `errMsg` 时必须先看 `privacy`，再看 `authorize`。旧实现顺序反了，
 *   `privacy permission is not authorized` 会被误判成相册权限问题，引导用户去设置页。
 */

export type PrivacyOutcome = 'authorized' | 'denied' | 'notConfigured' | 'unsupported';

export type AlbumFailure =
  'PRIVACY_DENIED' | 'PRIVACY_NOT_CONFIGURED' | 'ALBUM_DENIED' | 'ALBUM_CANCEL' | 'UNKNOWN';

export type ChoiceFailure = 'cancelled' | 'permissionDenied' | 'unknown';

function normalized(errMsg: string | undefined): string {
  return (errMsg || '').toLowerCase();
}

/** `wx.requirePrivacyAuthorize` 失败：区分「用户拒绝」与「平台未配置指引」 */
export function classifyPrivacyFailure(errMsg: string | undefined): 'denied' | 'notConfigured' {
  const message = normalized(errMsg);
  if (
    message.includes('not declared') ||
    message.includes('not configured') ||
    message.includes('未声明') ||
    message.includes('未配置')
  ) {
    return 'notConfigured';
  }
  return 'denied';
}

/** 保存相册失败：privacy 分支必须排在最前面 */
export function classifyAlbumSaveFailure(errMsg: string | undefined): AlbumFailure {
  const message = normalized(errMsg);
  if (message.includes('privacy')) {
    return classifyPrivacyFailure(message) === 'notConfigured'
      ? 'PRIVACY_NOT_CONFIGURED'
      : 'PRIVACY_DENIED';
  }
  if (message.includes('cancel')) {
    return 'ALBUM_CANCEL';
  }
  if (
    message.includes('auth deny') ||
    message.includes('authorize') ||
    message.includes('denied') ||
    message.includes('permission')
  ) {
    return 'ALBUM_DENIED';
  }
  return 'UNKNOWN';
}

/** 选图 / 拍照 / 裁剪失败：用户主动取消不算错误 */
export function classifyChooseFailure(errMsg: string | undefined): ChoiceFailure {
  const message = normalized(errMsg);
  if (message.includes('cancel')) {
    return 'cancelled';
  }
  if (
    message.includes('auth deny') ||
    message.includes('authorize') ||
    message.includes('denied') ||
    message.includes('permission')
  ) {
    return 'permissionDenied';
  }
  return 'unknown';
}

/**
 * 前置隐私授权。
 * 用户拒绝后不能自动重试（微信要求弹窗由用户点击触发），由调用方回到可点状态。
 */
export function requirePrivacy(): Promise<PrivacyOutcome> {
  if (!wx.canIUse('requirePrivacyAuthorize')) {
    // 基础库 2.32.3 之前没有该 API；工程固定 3.18.2，这里只做兜底
    return Promise.resolve('unsupported');
  }
  return new Promise((resolve) => {
    wx.requirePrivacyAuthorize({
      success: () => resolve('authorized'),
      fail: (error) => resolve(classifyPrivacyFailure(error.errMsg)),
    });
  });
}
