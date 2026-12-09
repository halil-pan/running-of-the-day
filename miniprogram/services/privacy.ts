import { isPrivacyNotConfigured } from '../utils/save-failure';

/**
 * 隐私授权前置检查的结果。
 * - `granted`：用户已同意（或刚刚在官方弹窗里点同意），可以继续调用隐私接口
 * - `denied`：用户拒绝，或拒绝过且仍是拒绝态
 * - `unconfigured`：《隐私保护指引》未提交/未生效，属于开发期错误
 * - `unsupported`：基础库没有 `wx.requirePrivacyAuthorize`，静默跳过
 */
export type PrivacyAuthorizeResult = 'granted' | 'denied' | 'unconfigured' | 'unsupported';

/** `wx.requirePrivacyAuthorize` 需要基础库 2.32.3，低版本没有这个函数 */
function supportsRequirePrivacyAuthorize(): boolean {
  return typeof wx.requirePrivacyAuthorize === 'function';
}

/**
 * 在调用隐私接口（如 `wx.saveImageToPhotosAlbum`）之前显式触发一次隐私授权，
 * 这样「隐私未同意」和「相册 scope 被拒」在代码里就能分开，不必靠 errMsg 猜。
 *
 * 基础库不存在该 API 时直接返回 `unsupported`，由后续接口自身的隐私弹窗兜底，不报错。
 */
export function ensurePrivacyAuthorize(): Promise<PrivacyAuthorizeResult> {
  if (!supportsRequirePrivacyAuthorize()) {
    return Promise.resolve('unsupported');
  }
  return new Promise((resolve) => {
    wx.requirePrivacyAuthorize({
      success: () => resolve('granted'),
      fail: (error) => {
        const message = (error && error.errMsg) || '';
        resolve(isPrivacyNotConfigured(message) ? 'unconfigured' : 'denied');
      },
    });
  });
}
