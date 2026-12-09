/**
 * 选图 / 拍照 / 裁剪的失败归类。
 *
 * 和保存相册分开：这三类接口没有「隐私未同意」之外的其他 scope 语义，
 * 用户主动取消必须静默处理，权限被拒才引导去设置。
 */

export type ChooseFailure = 'cancelled' | 'permissionDenied' | 'unknown';

const PERMISSION_DENIED_PATTERN = /auth deny|authorize|denied|permission/i;

export function classifyChooseFailure(errMsg?: string): ChooseFailure {
  const message = errMsg || '';
  if (message.includes('cancel')) {
    return 'cancelled';
  }
  if (PERMISSION_DENIED_PATTERN.test(message)) {
    return 'permissionDenied';
  }
  return 'unknown';
}
