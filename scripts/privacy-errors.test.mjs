/**
 * 隐私/权限失败分类回归：`docs/release/privacy-authorize.md` 记录了一个真实 bug——
 * `privacy permission is not authorized` 命中前面的 `authorize` 判定，被误判成相册权限问题。
 *
 * 判定实现由 PR #11 落地在 `utils/save-failure.ts`，这里锁定顺序与分类结果。
 */
import assert from 'node:assert/strict';
import { test } from 'node:test';

import { classifyChooseFailure } from '../miniprogram/utils/choose-failure.ts';
import {
  classifySaveFailure,
  isAlbumSaveFailure,
  isPrivacyNotConfigured,
} from '../miniprogram/utils/save-failure.ts';

test('保存相册失败：未配置指引 → 隐私被拒 → 相册被拒 → 取消', () => {
  assert.equal(
    classifySaveFailure(
      'saveImageToPhotosAlbum:fail api scope is not declared in the privacy agreement',
    ),
    'PRIVACY_NOT_CONFIGURED',
  );
  assert.equal(
    classifySaveFailure('saveImageToPhotosAlbum:fail privacy permission is not authorized'),
    'PRIVACY_DENIED',
  );
  assert.equal(classifySaveFailure('saveImageToPhotosAlbum:fail auth deny'), 'ALBUM_DENIED');
  assert.equal(classifySaveFailure('saveImageToPhotosAlbum:fail cancel'), 'ALBUM_CANCEL');
  assert.equal(classifySaveFailure('saveImageToPhotosAlbum:fail system error'), 'UNKNOWN');
});

test('privacy 判定优先：不会再被 authorize 抢先命中', () => {
  const message = 'saveImageToPhotosAlbum:fail privacy permission is not authorized';
  assert.equal(isPrivacyNotConfigured(message), false);
  assert.equal(classifySaveFailure(message), 'PRIVACY_DENIED');
  assert.equal(isAlbumSaveFailure(classifySaveFailure(message)), true);
  assert.equal(isAlbumSaveFailure('UNKNOWN'), false);
});

test('选图/裁剪失败：用户取消不算错误', () => {
  assert.equal(classifyChooseFailure('chooseMedia:fail cancel'), 'cancelled');
  assert.equal(classifyChooseFailure('cropImage:fail cancel'), 'cancelled');
  assert.equal(classifyChooseFailure('chooseMedia:fail auth deny'), 'permissionDenied');
  assert.equal(classifyChooseFailure('cropImage:fail something else'), 'unknown');
  assert.equal(classifyChooseFailure(undefined), 'unknown');
});
