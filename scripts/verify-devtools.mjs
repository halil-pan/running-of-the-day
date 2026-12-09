import fs from 'node:fs';
import path from 'node:path';
import automator from 'miniprogram-automator';

const projectPath = path.resolve(process.cwd());
const cliPath =
  process.env.WECHAT_DEVTOOLS_CLI || '/Applications/wechatwebdevtools.app/Contents/MacOS/cli';
const outDir = path.join(projectPath, 'docs/prototype/screenshots');

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

function todayKey() {
  const date = new Date();
  const pad = (value) => String(value).padStart(2, '0');
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
}

function demoEntry(date) {
  return {
    run: {
      date,
      distanceKm: 10.24,
      durationSec: 3096,
      startedAt: '06:32',
      routeName: '滨江绿道 · 北岸折返',
      feeling: 4,
      note: '风很轻，最后两公里提了点速。',
      isDemo: true,
    },
    gearIds: ['gear-vaporfly', 'gear-van-cortlandt', 'gear-forerunner'],
    template: 'day',
    showNickname: true,
  };
}

function longEntry(date) {
  return {
    run: {
      date,
      distanceKm: 42.2,
      durationSec: 12720,
      startedAt: '05:58',
      routeName: '滨江绿道北岸折返 · 第三个补给点右转',
      feeling: 5,
      note: '今天前半程压着心率跑，后半程沿着江边一点点提速，风从侧面吹过来，最后两公里跑出了今天最舒服的节奏。',
      isDemo: false,
    },
    gearIds: [
      'gear-vaporfly',
      'gear-van-cortlandt',
      'gear-forerunner',
      'gear-aeroswift',
      'gear-gocap',
    ],
    template: 'day',
    showNickname: true,
  };
}

async function main() {
  fs.rmSync(outDir, { recursive: true, force: true });
  fs.mkdirSync(outDir, { recursive: true });

  const miniProgram = await automator.launch({
    cliPath,
    projectPath,
    trustProject: true,
  });

  const systemInfo = await miniProgram.systemInfo();
  console.log(
    `SDK ${systemInfo.SDKVersion} · ${systemInfo.platform} ${systemInfo.model} · WeChat ${systemInfo.version}`,
  );

  // 本地/CI 没有公众平台的指引配置，先把隐私授权前置 mock 成「已同意」，让常规导出链路照旧可跑。
  // 拒绝与未配置两种情形由文末「隐私授权与错误判定顺序覆盖」单独 mock。
  await miniProgram.mockWxMethod('requirePrivacyAuthorize', {
    errMsg: 'requirePrivacyAuthorize:ok',
  });

  miniProgram.on('console', (message) => {
    const text = (message.args || []).join(' ');
    console.log(`[console:${message.type}] ${text}`);
  });
  miniProgram.on('exception', (error) => {
    console.error('[exception]', error);
  });

  const shot = async (name) => {
    const file = path.join(outDir, name);
    await miniProgram.screenshot({ path: file });
    console.log(`screenshot -> ${path.relative(projectPath, file)}`);
  };

  const scrollTo = async (scrollTop) => {
    await miniProgram.callWxMethod('pageScrollTo', { scrollTop, duration: 0 });
    await sleep(400);
  };

  const date = todayKey();

  await miniProgram.reLaunch('/pages/index/index');
  await sleep(1200);
  await shot('01-home-demo.png');

  await miniProgram.navigateTo('/pages/run-edit/run-edit');
  await sleep(900);
  await shot('02-run-edit-top.png');
  await scrollTo(620);
  await shot('02b-run-edit-details.png');

  let page = await miniProgram.currentPage();
  const distanceInput = await page.$('.distance-input');
  const durationInputs = await page.$$('.duration-input');
  if (distanceInput && durationInputs.length >= 2) {
    await distanceInput.input('');
    await durationInputs[0].input('');
    await durationInputs[1].input('');
    await scrollTo(0);
    const saveEdit = await page.$('.edit__actions .btn--primary');
    if (saveEdit) {
      await saveEdit.tap();
      await sleep(500);
      await shot('02c-run-edit-validation.png');
    }
  }

  await miniProgram.navigateTo('/pages/gear/gear');
  await sleep(900);
  await shot('03-gear-top.png');
  await scrollTo(660);
  await shot('03b-gear-library.png');

  await miniProgram.navigateTo('/pages/poster/poster');
  await sleep(1000);
  await miniProgram.callWxMethod('pageScrollTo', {
    selector: '.poster',
    offsetTop: 0,
    duration: 0,
  });
  await sleep(500);
  await shot('04-poster-day.png');

  await miniProgram.mockWxMethod('saveImageToPhotosAlbum', {
    errMsg: 'saveImageToPhotosAlbum:ok',
  });
  await scrollTo(4000);
  page = await miniProgram.currentPage();
  let saveButton = await page.$('.poster-actions__main');
  if (saveButton) {
    await saveButton.tap();
    for (let attempt = 0; attempt < 30; attempt += 1) {
      if (!(await page.data('exporting'))) {
        break;
      }
      await sleep(100);
    }
    await sleep(250);
    await shot('10-poster-export-success.png');
    console.log('exported day temp file:', await page.data('lastExportPath'));
    const dayBase64 = await page.callMethod('getExportPreview');
    if (typeof dayBase64 === 'string' && dayBase64.length > 0) {
      fs.writeFileSync(
        path.join(outDir, '11-export-canvas-day.png'),
        Buffer.from(dayBase64, 'base64'),
      );
      console.log('screenshot -> docs/prototype/screenshots/11-export-canvas-day.png');
    }
  }

  await scrollTo(0);
  page = await miniProgram.currentPage();
  const templates = await page.$$('.template');
  if (templates.length > 1) {
    await templates[1].tap();
    await sleep(500);
    await miniProgram.callWxMethod('pageScrollTo', {
      selector: '.poster',
      offsetTop: 0,
      duration: 0,
    });
    await sleep(500);
    await shot('05-poster-night.png');
    await scrollTo(4000);
    page = await miniProgram.currentPage();
    saveButton = await page.$('.poster-actions__main');
    if (saveButton) {
      await saveButton.tap();
      await sleep(1600);
      console.log('exported night temp file:', await page.data('lastExportPath'));
      const nightBase64 = await page.callMethod('getExportPreview');
      if (typeof nightBase64 === 'string' && nightBase64.length > 0) {
        fs.writeFileSync(
          path.join(outDir, '12-export-canvas-night.png'),
          Buffer.from(nightBase64, 'base64'),
        );
        console.log('screenshot -> docs/prototype/screenshots/12-export-canvas-night.png');
      }

      await miniProgram.mockWxMethod('saveImageToPhotosAlbum', {
        errMsg: 'saveImageToPhotosAlbum:fail system error',
      });
      await saveButton.tap();
      await sleep(2400);
      await shot('06-poster-export-error.png');
      await miniProgram.restoreWxMethod('saveImageToPhotosAlbum');
    }
  }

  await miniProgram.callWxMethod('removeStorageSync', `rotd:v1:day:${date}`);
  await miniProgram.reLaunch('/pages/index/index');
  await sleep(900);
  await shot('07-home-empty.png');

  await miniProgram.reLaunch('/pages/poster/poster');
  await sleep(900);
  await shot('08-poster-empty.png');

  await miniProgram.callWxMethod('setStorageSync', `rotd:v1:day:${date}`, longEntry(date));
  await miniProgram.reLaunch('/pages/poster/poster');
  await sleep(1000);
  await miniProgram.callWxMethod('pageScrollTo', {
    selector: '.poster',
    offsetTop: 0,
    duration: 0,
  });
  await sleep(500);
  await shot('09-poster-long-text.png');

  await miniProgram.mockWxMethod('saveImageToPhotosAlbum', {
    errMsg: 'saveImageToPhotosAlbum:ok',
  });
  await scrollTo(4000);
  page = await miniProgram.currentPage();
  saveButton = await page.$('.poster-actions__main');
  if (saveButton) {
    await saveButton.tap();
    await sleep(1600);
    const longBase64 = await page.callMethod('getExportPreview');
    if (typeof longBase64 === 'string' && longBase64.length > 0) {
      fs.writeFileSync(
        path.join(outDir, '13-export-canvas-long-text.png'),
        Buffer.from(longBase64, 'base64'),
      );
      console.log('screenshot -> docs/prototype/screenshots/13-export-canvas-long-text.png');
    }
  }
  await miniProgram.restoreWxMethod('saveImageToPhotosAlbum');

  // --- 隐私授权与错误判定顺序覆盖（issue #3）-------------------------------
  // 每条都 mock 掉 wx.requirePrivacyAuthorize / wx.saveImageToPhotosAlbum，再用页面上的
  // saveFailure（供自动化读取的数据字段）判定实际走了哪条降级路径。
  // 只有 ALBUM_DENIED 分支会调用 wx.openSetting，所以 PRIVACY_* 断言成立就等于「不再误跳设置页」。
  await miniProgram.mockWxMethod('showModal', {
    confirm: false,
    cancel: true,
    errMsg: 'showModal:ok',
  });
  await miniProgram.mockWxMethod('openSetting', { errMsg: 'openSetting:ok' });
  await miniProgram.mockWxMethod('openPrivacyContract', { errMsg: 'openPrivacyContract:ok' });

  const failureCases = [
    {
      name: '前置隐私授权被拒',
      privacy: 'requirePrivacyAuthorize:fail privacy permission is not authorized',
      album: 'saveImageToPhotosAlbum:fail privacy permission is not authorized',
      expect: 'PRIVACY_DENIED',
      expectError: '',
      guide: '「需要同意隐私授权」+ 查看指引；不调 wx.openSetting',
    },
    {
      name: '隐私未同意（兜底判定）',
      privacy: 'requirePrivacyAuthorize:ok',
      album: 'saveImageToPhotosAlbum:fail privacy permission is not authorized',
      expect: 'PRIVACY_DENIED',
      expectError: '',
      guide: '「需要同意隐私授权」+ 查看指引；不调 wx.openSetting',
    },
    {
      name: '指引未配置',
      privacy: 'requirePrivacyAuthorize:ok',
      album: 'saveImageToPhotosAlbum:fail api scope is not declared in the privacy agreement',
      expect: 'PRIVACY_NOT_CONFIGURED',
      expectError: '保存功能暂不可用，请稍后重试。',
      guide: '记日志 + 内联错误条；不弹隐私引导，不调 wx.openSetting',
    },
    {
      name: '相册权限被拒',
      privacy: 'requirePrivacyAuthorize:ok',
      album: 'saveImageToPhotosAlbum:fail auth deny',
      expect: 'ALBUM_DENIED',
      expectError: '',
      guide: '「需要相册权限」+ 去设置；唯一调用 wx.openSetting 的分支',
    },
    {
      name: '用户取消',
      privacy: 'requirePrivacyAuthorize:ok',
      album: 'saveImageToPhotosAlbum:fail cancel',
      expect: 'ALBUM_CANCEL',
      expectError: '',
      guide: 'toast「已取消保存」；不弹窗',
    },
  ];

  await miniProgram.reLaunch('/pages/poster/poster');
  await sleep(1200);
  page = await miniProgram.currentPage();

  for (const item of failureCases) {
    await miniProgram.mockWxMethod('requirePrivacyAuthorize', { errMsg: item.privacy });
    await miniProgram.mockWxMethod('saveImageToPhotosAlbum', { errMsg: item.album });
    await scrollTo(4000);
    const button = await page.$('.poster-actions__main');
    if (!button) {
      throw new Error(`判定覆盖（${item.name}）：找不到「保存到相册」按钮`);
    }
    await button.tap();
    for (let attempt = 0; attempt < 60; attempt += 1) {
      if (!(await page.data('exporting'))) {
        break;
      }
      await sleep(100);
    }
    await sleep(300);
    const failure = await page.data('saveFailure');
    const exportError = await page.data('exportError');
    console.log(
      `[save-failure] ${item.name}: saveFailure=${failure} exportError=${JSON.stringify(exportError)}`,
    );
    if (failure !== item.expect || exportError !== item.expectError) {
      throw new Error(
        `判定覆盖失败（${item.name}）：期望 saveFailure=${item.expect} exportError=${JSON.stringify(
          item.expectError,
        )}，实际 saveFailure=${failure} exportError=${JSON.stringify(exportError)}`,
      );
    }
    console.log(`[save-failure] ${item.name}: 期望一致 → ${item.guide}`);
  }

  await miniProgram.restoreWxMethod('saveImageToPhotosAlbum');
  await miniProgram.restoreWxMethod('requirePrivacyAuthorize');
  await miniProgram.restoreWxMethod('showModal');
  await miniProgram.restoreWxMethod('openSetting');
  await miniProgram.restoreWxMethod('openPrivacyContract');

  await miniProgram.callWxMethod('setStorageSync', `rotd:v1:day:${date}`, demoEntry(date));
  await miniProgram.reLaunch('/pages/index/index');
  await sleep(600);

  await miniProgram.close();
  console.log('done');
}

main().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
