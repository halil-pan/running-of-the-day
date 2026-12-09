/**
 * 保存相册链路的失败原因判定。
 *
 * 判定顺序即优先级，**隐私类必须在相册 scope 类之前**：隐私授权被拒时平台返回
 * `saveImageToPhotosAlbum:fail privacy permission is not authorized`，其中的
 * `authorized` 会命中相册类的 `authorize`，先判相册就会把隐私问题误判成权限问题，
 * 用户会被 `wx.openSetting` 送去相册开关里找一个不存在的项。
 */

/** 相册写入链路自身可判定的四类失败，每一类对应一条独立的降级路径 */
export type AlbumSaveFailure =
  'PRIVACY_DENIED' | 'PRIVACY_NOT_CONFIGURED' | 'ALBUM_DENIED' | 'ALBUM_CANCEL';

/** 加上绘制/写文件失败，构成 `savePoster` 的完整失败集合 */
export type SaveFailure = AlbumSaveFailure | 'EXPORT_FAILED';

const PRIVACY_NOT_CONFIGURED_PATTERN = /not declared/i;
const ALBUM_DENIED_PATTERN = /auth deny|authorize|denied/i;

/** 指引未提交/未生效时平台的报错，属于开发期错误，不该拿来引导用户 */
export function isPrivacyNotConfigured(errMsg: string): boolean {
  return PRIVACY_NOT_CONFIGURED_PATTERN.test(errMsg) || errMsg.includes('privacy agreement');
}

/**
 * 按 errMsg 归类一次相册写入失败。顺序见文件头注释：
 * 未配置指引 → 隐私未同意 → 相册权限被拒 → 用户取消 → 其余（UNKNOWN）。
 */
export function classifySaveFailure(errMsg?: string): AlbumSaveFailure | 'UNKNOWN' {
  const message = errMsg || '';
  if (isPrivacyNotConfigured(message)) {
    return 'PRIVACY_NOT_CONFIGURED';
  }
  if (message.includes('privacy')) {
    return 'PRIVACY_DENIED';
  }
  if (ALBUM_DENIED_PATTERN.test(message)) {
    return 'ALBUM_DENIED';
  }
  if (message.includes('cancel')) {
    return 'ALBUM_CANCEL';
  }
  return 'UNKNOWN';
}

export function isAlbumSaveFailure(value: string): value is AlbumSaveFailure {
  return (
    value === 'PRIVACY_DENIED' ||
    value === 'PRIVACY_NOT_CONFIGURED' ||
    value === 'ALBUM_DENIED' ||
    value === 'ALBUM_CANCEL'
  );
}
