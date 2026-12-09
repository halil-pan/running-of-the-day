/**
 * 隐私/权限失败分类回归：`docs/release/privacy-authorize.md` 记录了一个真实 bug——
 * `privacy permission is not authorized` 命中前面的 `authorize` 判定，被误判成相册权限问题。
 */
import assert from 'node:assert/strict';
import { test } from 'node:test';

import {
  classifyAlbumSaveFailure,
  classifyChooseFailure,
  classifyPrivacyFailure,
} from '../miniprogram/utils/privacy.ts';

test('保存相册失败：privacy 判定优先于 authorize', () => {
  assert.equal(
    classifyAlbumSaveFailure('saveImageToPhotosAlbum:fail privacy permission is not authorized'),
    'PRIVACY_DENIED',
  );
  assert.equal(
    classifyAlbumSaveFailure(
      'saveImageToPhotosAlbum:fail api scope is not declared in the privacy agreement',
    ),
    'PRIVACY_NOT_CONFIGURED',
  );
  assert.equal(classifyAlbumSaveFailure('saveImageToPhotosAlbum:fail auth deny'), 'ALBUM_DENIED');
  assert.equal(classifyAlbumSaveFailure('saveImageToPhotosAlbum:fail cancel'), 'ALBUM_CANCEL');
  assert.equal(classifyAlbumSaveFailure('saveImageToPhotosAlbum:fail system error'), 'UNKNOWN');
});

test('隐私授权失败：平台未配置与用户拒绝分开', () => {
  assert.equal(
    classifyPrivacyFailure(
      'requirePrivacyAuthorize:fail api scope is not declared in the privacy agreement',
    ),
    'notConfigured',
  );
  assert.equal(
    classifyPrivacyFailure('requirePrivacyAuthorize:fail privacy permission is not authorized'),
    'denied',
  );
});

test('选图/裁剪失败：用户取消不算错误', () => {
  assert.equal(classifyChooseFailure('chooseMedia:fail cancel'), 'cancelled');
  assert.equal(classifyChooseFailure('cropImage:fail cancel'), 'cancelled');
  assert.equal(classifyChooseFailure('chooseMedia:fail auth deny'), 'permissionDenied');
  assert.equal(classifyChooseFailure('cropImage:fail something else'), 'unknown');
  assert.equal(classifyChooseFailure(undefined), 'unknown');
});
