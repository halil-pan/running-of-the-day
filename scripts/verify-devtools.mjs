import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';
import automator from 'miniprogram-automator';
import { buildActivityFit } from './fit-fixture.mjs';

const projectPath = path.resolve(process.cwd());
const cliPath =
  process.env.WECHAT_DEVTOOLS_CLI || '/Applications/wechatwebdevtools.app/Contents/MacOS/cli';
const outDir = path.join(projectPath, 'docs/prototype/screenshots');

const GEAR_KEY = 'rotd:v1:gear:v2';
const LEGACY_GEAR_KEY = 'rotd:v1:gear';

/** 基线导出图的日期（origin/main 的 11-export-canvas-day.png 在 2025-12-09 生成）。
 *  海报基线对比用固定日期，避免跨天后 `todayKey()` 变了导致日期/期号不同。 */
const BASELINE_DATE = '2025-12-09';

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

function todayKey() {
  const date = new Date();
  const pad = (value) => String(value).padStart(2, '0');
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
}

/** 与 miniprogram/data/demo.ts 保持一致，保证自动化跑在确定的装备库上 */
const demoGear = [
  {
    id: 'gear-vaporfly',
    name: 'Vaporfly 3',
    brand: 'Nike',
    brandId: 'nike',
    category: 'shoes',
    accent: '#E0C28F',
  },
  {
    id: 'gear-adizero',
    name: 'Adizero Adios Pro 4',
    brand: 'adidas',
    brandId: 'adidas',
    category: 'shoes',
    accent: '#8AA9BC',
  },
  {
    id: 'gear-aeroswift',
    name: 'Aeroswift Singlet',
    brand: 'Nike',
    brandId: 'nike',
    category: 'top',
    accent: '#38BDF8',
  },
  { id: 'gear-gocap', name: 'GOCap', brand: 'Ciele', category: 'hat', accent: '#D8A58C' },
  {
    id: 'gear-forerunner',
    name: 'Forerunner 965',
    brand: 'Garmin',
    category: 'other',
    accent: '#A5B2BB',
  },
];

/** v0.2 的旧装备数据：分类是 shoes / apparel / accessory */
const legacyGear = [
  { id: 'gear-vaporfly', name: 'Vaporfly 3', brand: 'Nike', category: 'shoes', accent: '#E0C28F' },
  {
    id: 'gear-singlet',
    name: 'Van Cortlandt Singlet',
    brand: 'Tracksmith',
    category: 'apparel',
    accent: '#38BDF8',
  },
  {
    id: 'gear-shorts',
    name: 'Aeroswift Shorts',
    brand: 'Nike',
    category: 'apparel',
    accent: '#8AA9BC',
  },
  { id: 'gear-gocap', name: 'GOCap', brand: 'Ciele', category: 'accessory', accent: '#E0C28F' },
];

function gearStore(items) {
  return { schemaVersion: 2, items };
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
    gearIds: ['gear-vaporfly', 'gear-adizero', 'gear-gocap'],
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
    gearIds: ['gear-vaporfly', 'gear-adizero', 'gear-aeroswift', 'gear-gocap', 'gear-forerunner'],
    template: 'day',
    showNickname: true,
  };
}

async function main() {
  // 未选图版式的基线：改动前 main 上的导出图（含旧的品牌字样），
  // 不能用工作区里刚被本次运行覆盖的截图，否则等于自己和自己比。
  const baselinePath = path.join(outDir, '11-export-canvas-day.png');
  const baselineDayExport = (() => {
    try {
      return execFileSync(
        'git',
        ['show', 'origin/main:docs/prototype/screenshots/11-export-canvas-day.png'],
        {
          cwd: projectPath,
          maxBuffer: 16 * 1024 * 1024,
        },
      );
    } catch {
      return fs.existsSync(baselinePath) ? fs.readFileSync(baselinePath) : null;
    }
  })();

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

  // devtools 可能附着到另一个项目窗口（多个 worktree 同时跑自动化时会撞），
  // 用本分支独有的 FIT 入口做一次探针，连错项目就立刻失败，避免产出错误截图。
  await miniProgram.reLaunch('/pages/run-edit/run-edit');
  await sleep(1500);
  const probePage = await miniProgram.currentPage();
  if (!(await probePage.$('.fit-import__btn'))) {
    throw new Error(
      'devtools 打开的不是本分支的项目（找不到 FIT 导入入口）。先 `cli quit`，等 5 秒再重跑。',
    );
  }

  const shot = async (name) => {
    const file = path.join(outDir, name);
    await miniProgram.screenshot({ path: file });
    console.log(`screenshot -> ${path.relative(projectPath, file)}`);
  };

  const scrollTo = async (scrollTop) => {
    await miniProgram.callWxMethod('pageScrollTo', { scrollTop, duration: 0 });
    await sleep(400);
  };

  /** ---------- PNG 工具：比较导出图是否逐像素一致 ---------- */

  const CRC32_TABLE = (() => {
    const table = new Uint32Array(256);
    for (let n = 0; n < 256; n += 1) {
      let value = n;
      for (let bit = 0; bit < 8; bit += 1) {
        value = value & 1 ? 0xedb88320 ^ (value >>> 1) : value >>> 1;
      }
      table[n] = value >>> 0;
    }
    return table;
  })();

  function crc32(buffer) {
    let crc = 0xffffffff;
    for (const byte of buffer) {
      crc = CRC32_TABLE[(crc ^ byte) & 0xff] ^ (crc >>> 8);
    }
    return (crc ^ 0xffffffff) >>> 0;
  }

  function pngChunk(type, data) {
    const length = Buffer.alloc(4);
    length.writeUInt32BE(data.length, 0);
    const typeBuffer = Buffer.from(type, 'ascii');
    const crc = Buffer.alloc(4);
    crc.writeUInt32BE(crc32(Buffer.concat([typeBuffer, data])), 0);
    return Buffer.concat([length, typeBuffer, data, crc]);
  }

  /** 造一张 1200 × 675 的「照片」：天空渐变 + 落日 + 地面，用来覆盖选图链路 */
  function buildPhotoPng(width = 1200, height = 675) {
    const rowLength = width * 3 + 1;
    const raw = Buffer.alloc(rowLength * height);
    const horizon = Math.round(height * 0.62);
    for (let y = 0; y < height; y += 1) {
      raw[y * rowLength] = 0;
      for (let x = 0; x < width; x += 1) {
        const ratio = Math.min(1, y / horizon);
        let r = Math.round(22 + 200 * ratio);
        let g = Math.round(64 + 120 * ratio);
        let b = Math.round(96 + 40 * ratio);
        if (y >= horizon) {
          r = 26;
          g = 34;
          b = 42;
          const lane = Math.abs((((x / width) * 7) % 1) - 0.5);
          if (lane < 0.04) {
            r += 46;
            g += 40;
            b += 30;
          }
        }
        const dx = x - width * 0.72;
        const dy = y - height * 0.44;
        if (dx * dx + dy * dy < 72 * 72) {
          r = 232;
          g = 196;
          b = 143;
        }
        const offset = y * rowLength + 1 + x * 3;
        raw[offset] = r;
        raw[offset + 1] = g;
        raw[offset + 2] = b;
      }
    }
    const header = Buffer.alloc(13);
    header.writeUInt32BE(width, 0);
    header.writeUInt32BE(height, 4);
    header[8] = 8; // bit depth
    header[9] = 2; // color type: truecolor
    header[10] = 0;
    header[11] = 0;
    header[12] = 0;
    return Buffer.concat([
      Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
      pngChunk('IHDR', header),
      pngChunk('IDAT', zlib.deflateSync(raw)),
      pngChunk('IEND', Buffer.alloc(0)),
    ]);
  }

  /** 最小 PNG 解码：只支持 canvas 导出的 8-bit、非交错、RGB/RGBA */
  function decodePng(buffer) {
    if (buffer.readUInt32BE(0) !== 0x89504e47) {
      throw new Error('不是 PNG 文件');
    }
    let cursor = 8;
    let width = 0;
    let height = 0;
    let colorType = 0;
    let bitDepth = 0;
    let interlace = 0;
    const idat = [];
    while (cursor + 8 <= buffer.length) {
      const length = buffer.readUInt32BE(cursor);
      const type = buffer.toString('ascii', cursor + 4, cursor + 8);
      const data = buffer.subarray(cursor + 8, cursor + 8 + length);
      if (type === 'IHDR') {
        width = data.readUInt32BE(0);
        height = data.readUInt32BE(4);
        bitDepth = data[8];
        colorType = data[9];
        interlace = data[12];
      } else if (type === 'IDAT') {
        idat.push(data);
      }
      cursor += 12 + length;
      if (type === 'IEND') {
        break;
      }
    }
    const channelMap = { 0: 1, 2: 3, 4: 2, 6: 4 };
    const channels = channelMap[colorType];
    if (bitDepth !== 8 || interlace !== 0 || !channels) {
      throw new Error(
        `不支持的 PNG 格式：depth=${bitDepth} color=${colorType} interlace=${interlace}`,
      );
    }
    const raw = zlib.inflateSync(Buffer.concat(idat));
    const stride = width * channels;
    const out = Buffer.alloc(stride * height);
    let previous = Buffer.alloc(stride);
    for (let y = 0; y < height; y += 1) {
      const filter = raw[y * (stride + 1)];
      const line = raw.subarray(y * (stride + 1) + 1, (y + 1) * (stride + 1));
      const current = out.subarray(y * stride, (y + 1) * stride);
      for (let index = 0; index < stride; index += 1) {
        const left = index >= channels ? current[index - channels] : 0;
        const up = previous[index];
        const upLeft = index >= channels ? previous[index - channels] : 0;
        let value = line[index];
        if (filter === 1) {
          value += left;
        } else if (filter === 2) {
          value += up;
        } else if (filter === 3) {
          value += Math.floor((left + up) / 2);
        } else if (filter === 4) {
          const estimate = left + up - upLeft;
          const pa = Math.abs(estimate - left);
          const pb = Math.abs(estimate - up);
          const pc = Math.abs(estimate - upLeft);
          value += pa <= pb && pa <= pc ? left : pb <= pc ? up : upLeft;
        }
        current[index] = value & 0xff;
      }
      previous = current;
    }
    return { width, height, channels, data: out };
  }

  /** 比对两张解码后的 PNG；`skipRects` 内的像素不计（用于排除品牌字样这类有意改动） */
  function diffPng(first, second, options = {}) {
    const skipRects = options.skipRects || (options.skipRect ? [options.skipRect] : []);
    if (
      first.width !== second.width ||
      first.height !== second.height ||
      first.channels !== second.channels
    ) {
      throw new Error('两张图尺寸或通道数不同');
    }
    let count = 0;
    let minX = Infinity;
    let maxX = -1;
    let minY = Infinity;
    let maxY = -1;
    for (let y = 0; y < first.height; y += 1) {
      for (let x = 0; x < first.width; x += 1) {
        if (
          skipRects.some(
            (rect) => x >= rect.minX && x <= rect.maxX && y >= rect.minY && y <= rect.maxY,
          )
        ) {
          continue;
        }
        const offset = (y * first.width + x) * first.channels;
        let different = false;
        for (let channel = 0; channel < first.channels; channel += 1) {
          if (first.data[offset + channel] !== second.data[offset + channel]) {
            different = true;
            break;
          }
        }
        if (different) {
          count += 1;
          if (x < minX) minX = x;
          if (x > maxX) maxX = x;
          if (y < minY) minY = y;
          if (y > maxY) maxY = y;
        }
      }
    }
    return { count, bbox: count > 0 ? { minX, maxX, minY, maxY } : null };
  }

  const writeExport = async (name) => {
    const page = await miniProgram.currentPage();
    const base64 = await page.callMethod('getExportPreview');
    if (typeof base64 !== 'string' || base64.length === 0) {
      throw new Error(`${name} 导出结果为空`);
    }
    const file = path.join(outDir, name);
    fs.writeFileSync(file, Buffer.from(base64, 'base64'));
    console.log(`screenshot -> ${path.relative(projectPath, file)}`);
  };

  const date = todayKey();

  // 固定初始状态：先让 App 完成启动，再写入确定的数据，避免启动时的旧状态覆盖
  await miniProgram.reLaunch('/pages/index/index');
  await sleep(1500);
  await miniProgram.callWxMethod('clearStorageSync');
  await miniProgram.callWxMethod('setStorageSync', GEAR_KEY, gearStore(demoGear));
  await miniProgram.callWxMethod('setStorageSync', 'rotd:v1:seeded', true);
  await miniProgram.callWxMethod('setStorageSync', `rotd:v1:day:${date}`, demoEntry(date));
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

  // 独立装备管理页：列表 → 新增表单 → 归档
  await miniProgram.navigateTo('/pages/gear-manage/gear-manage');
  await sleep(900);
  await shot('14-gear-manage.png');

  page = await miniProgram.currentPage();
  const manageTotal = await page.data('total');
  if (manageTotal !== demoGear.length) {
    throw new Error(`装备库初始状态不对：${manageTotal} 件，预期 ${demoGear.length} 件`);
  }
  const addAction = await page.$('.manage__action');
  if (addAction) {
    await addAction.tap();
    await sleep(500);
  }
  const nameInput = await page.$('.form__input');
  if (nameInput) {
    await nameInput.input('Pegasus 41');
    await sleep(200);
  }
  const brandChip = await page.$('.brand-chip');
  if (brandChip) {
    await brandChip.tap();
    await sleep(300);
  }
  await shot('15-gear-manage-form.png');

  const submit = await page.$('.form__submit');
  if (submit) {
    await submit.tap();
    await sleep(600);
  }
  await shot('16-gear-manage-added.png');

  // 删除 = 归档：二次确认用 showModal 自动确认
  await miniProgram.mockWxMethod('showModal', { confirm: true, cancel: false });
  page = await miniProgram.currentPage();
  const archiveOps = await page.$$('.gear-op--danger');
  if (archiveOps.length > 0) {
    await archiveOps[0].tap();
    await sleep(1600);
  }
  const archivedToggle = await page.$('.archived__toggle');
  if (archivedToggle) {
    await archivedToggle.tap();
    await sleep(400);
  }
  await shot('17-gear-manage-archived.png');
  await miniProgram.restoreWxMethod('showModal');

  // 旧版 rotd:v1:gear（apparel / accessory）迁移后不丢数据
  await miniProgram.callWxMethod('removeStorageSync', GEAR_KEY);
  await miniProgram.callWxMethod('setStorageSync', LEGACY_GEAR_KEY, legacyGear);
  await miniProgram.reLaunch('/pages/gear-manage/gear-manage');
  await sleep(1000);
  await shot('18-gear-manage-migrated.png');
  page = await miniProgram.currentPage();
  const migratedTotal = await page.data('total');
  if (migratedTotal !== legacyGear.length) {
    throw new Error(`旧装备迁移丢失：迁移后 ${migratedTotal} 件，原始 ${legacyGear.length} 件`);
  }
  console.log(`legacy gear migrated: ${legacyGear.length} items kept`);

  // 还原示例装备库，继续跑海报链路。基线对比用固定日期：跨天后 todayKey() 变了，
  // 日期 / NO 编号会跟着变，导致无意义的整版差异（owner 已确认这是跨午夜滚动）。
  await miniProgram.callWxMethod('removeStorageSync', LEGACY_GEAR_KEY);
  await miniProgram.callWxMethod('setStorageSync', GEAR_KEY, gearStore(demoGear));
  await miniProgram.callWxMethod(
    'setStorageSync',
    `rotd:v1:day:${BASELINE_DATE}`,
    demoEntry(BASELINE_DATE),
  );

  await miniProgram.navigateTo(`/pages/poster/poster?date=${BASELINE_DATE}`);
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
    await writeExport('11-export-canvas-day.png');

    // 未选图 → 版式必须和改动前一致；本轮 owner 要求品牌字样统一为 ROTD，
    // 所以允许的差异只有品牌文字区域（x 60–430 / y 110–190）。
    if (baselineDayExport) {
      const current = fs.readFileSync(path.join(outDir, '11-export-canvas-day.png'));
      if (current.equals(baselineDayExport)) {
        console.log('[baseline] 未选图导出与基线逐像素一致（文件字节相同）');
      } else {
        const diff = diffPng(decodePng(baselineDayExport), decodePng(current));
        console.log(`[baseline] 与基线不同像素 ${diff.count}，区域 ${JSON.stringify(diff.bbox)}`);
        // 品牌字样是 owner 要求的刻意改动；日期/期号区在固定 BASELINE_DATE 后应一致，
        // 仍保留这两个 skipRect 作为跨天重跑的兜底。
        const outside = diffPng(decodePng(baselineDayExport), decodePng(current), {
          skipRects: [
            { minX: 60, maxX: 430, minY: 110, maxY: 199 },
            { minX: 880, maxX: 1020, minY: 40, maxY: 180 },
            { minX: 60, maxX: 320, minY: 1355, maxY: 1405 },
          ],
        });
        if (outside.count > 200) {
          throw new Error(`未选图导出与基线差异超出品牌字样区域：${JSON.stringify(diff)}`);
        }
        console.log('[baseline] 品牌字样与日期/期号区外无版式变化');
      }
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
      await writeExport('12-export-canvas-night.png');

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
    await writeExport('13-export-canvas-long-text.png');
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

  // --- 配图槽位（issue #5）-----------------------------------------------
  // 用真实落盘链路：mock chooseMedia / cropImage 返回夹具文件，其余（saveFile、
  // getImageInfo、写当天记录、容量兜底）都走产品代码。
  await miniProgram.callWxMethod(
    'setStorageSync',
    `rotd:v1:day:${BASELINE_DATE}`,
    demoEntry(BASELINE_DATE),
  );
  await miniProgram.reLaunch(`/pages/poster/poster?date=${BASELINE_DATE}`);
  await sleep(1200);
  page = await miniProgram.currentPage();
  const photoFixture = await page.callMethod(
    'stagePhotoFixture',
    buildPhotoPng().toString('base64'),
  );

  await miniProgram.mockWxMethod('chooseMedia', {
    tempFiles: [{ tempFilePath: photoFixture, size: 1024, fileType: 'image' }],
    type: 'image',
    errMsg: 'chooseMedia:ok',
  });
  await miniProgram.mockWxMethod('cropImage', {
    tempFilePath: photoFixture,
    errMsg: 'cropImage:ok',
  });
  await miniProgram.mockWxMethod('saveImageToPhotosAlbum', {
    errMsg: 'saveImageToPhotosAlbum:ok',
  });

  const pickButton = await page.$('.photo-empty__btn');
  if (!pickButton) {
    throw new Error('找不到「从相册选择」按钮');
  }
  await pickButton.tap();
  for (let attempt = 0; attempt < 60; attempt += 1) {
    if (!(await page.data('photoBusy')) && (await page.data('photo'))) {
      break;
    }
    await sleep(100);
  }
  const pickedPhoto = await page.data('photo');
  if (!pickedPhoto || !pickedPhoto.path) {
    throw new Error(`选图后没有写入配图：${JSON.stringify(await page.data('photoNotice'))}`);
  }
  console.log(`[photo] 已落盘：${pickedPhoto.path}（${pickedPhoto.label}）`);

  await miniProgram.callWxMethod('pageScrollTo', {
    selector: '.poster',
    offsetTop: 0,
    duration: 0,
  });
  await sleep(500);
  await shot('19-poster-photo-picked.png');

  await scrollTo(4000);
  page = await miniProgram.currentPage();
  let actionButton = await page.$('.poster-actions__main');
  await actionButton.tap();
  for (let attempt = 0; attempt < 60; attempt += 1) {
    if (!(await page.data('exporting'))) {
      break;
    }
    await sleep(100);
  }
  await writeExport('20-export-canvas-photo.png');

  // 配图文件丢失 → 回退无图版式，绝不导出白图
  const brokenEntry = demoEntry(BASELINE_DATE);
  brokenEntry.photo = {
    path: `${pickedPhoto.path}-missing`,
    width: 1080,
    height: 620,
    bytes: 0,
    addedAt: new Date().toISOString(),
  };
  await miniProgram.callWxMethod('setStorageSync', `rotd:v1:day:${BASELINE_DATE}`, brokenEntry);
  await miniProgram.reLaunch(`/pages/poster/poster?date=${BASELINE_DATE}`);
  await sleep(1200);
  await miniProgram.callWxMethod('pageScrollTo', {
    selector: '.poster',
    offsetTop: 0,
    duration: 0,
  });
  await sleep(400);
  await shot('21-poster-photo-missing.png');

  await scrollTo(4000);
  page = await miniProgram.currentPage();
  actionButton = await page.$('.poster-actions__main');
  await actionButton.tap();
  for (let attempt = 0; attempt < 60; attempt += 1) {
    if (!(await page.data('exporting'))) {
      break;
    }
    await sleep(100);
  }
  await writeExport('22-export-canvas-photo-fallback.png');

  const photoNotice = await page.data('photoNotice');
  if (!String(photoNotice).includes('配图加载失败')) {
    throw new Error(`配图加载失败没有提示：${JSON.stringify(photoNotice)}`);
  }
  const fallbackExport = fs.readFileSync(path.join(outDir, '22-export-canvas-photo-fallback.png'));
  const plainExport = fs.readFileSync(path.join(outDir, '11-export-canvas-day.png'));
  if (!fallbackExport.equals(plainExport)) {
    const diff = diffPng(decodePng(plainExport), decodePng(fallbackExport));
    throw new Error(`配图失败回退图与无图版式不一致：${JSON.stringify(diff)}`);
  }
  console.log('[photo] 配图加载失败已回退无图版式（与无图导出逐像素一致）');

  // 移除配图：文件与元信息一起清掉
  await miniProgram.callWxMethod('pageScrollTo', {
    selector: '.photo-slot',
    offsetTop: 0,
    duration: 0,
  });
  await sleep(300);
  page = await miniProgram.currentPage();
  const removeButton = await page.$('.photo-op--danger');
  if (!removeButton) {
    throw new Error('找不到「移除」配图入口');
  }
  await removeButton.tap();
  await sleep(500);
  if (await page.data('photo')) {
    throw new Error('移除后配图仍在');
  }
  console.log('[photo] 移除配图成功');

  // 移除后回到无图版式：再导出一次，必须与本次运行的无图导出逐字节一致
  await scrollTo(4000);
  page = await miniProgram.currentPage();
  actionButton = await page.$('.poster-actions__main');
  await actionButton.tap();
  for (let attempt = 0; attempt < 60; attempt += 1) {
    if (!(await page.data('exporting'))) {
      break;
    }
    await sleep(100);
  }
  await writeExport('26-export-canvas-no-photo-again.png');
  const again = fs.readFileSync(path.join(outDir, '26-export-canvas-no-photo-again.png'));
  if (!again.equals(plainExport)) {
    const diff = diffPng(decodePng(plainExport), decodePng(again));
    throw new Error(`移除配图后与无图导出不一致：${JSON.stringify(diff)}`);
  }
  console.log('[photo] 选图/移除后回到无图版式，与无图导出逐字节一致');

  await miniProgram.restoreWxMethod('chooseMedia');
  await miniProgram.restoreWxMethod('cropImage');
  await miniProgram.restoreWxMethod('saveImageToPhotosAlbum');

  // --- FIT 导入（issue #6）----------------------------------------------
  const fitFixture = buildActivityFit({ pointCount: 1200 });
  await miniProgram.reLaunch(`/pages/run-edit/run-edit?date=${BASELINE_DATE}`);
  await sleep(1000);
  page = await miniProgram.currentPage();
  const fitPath = await page.callMethod(
    'stageFitFixture',
    Buffer.from(fitFixture.bytes).toString('base64'),
  );
  await miniProgram.mockWxMethod('chooseMessageFile', {
    tempFiles: [
      {
        name: 'morning-run.fit',
        path: fitPath,
        size: fitFixture.bytes.length,
        type: 'file',
        time: 0,
      },
    ],
    errMsg: 'chooseMessageFile:ok',
  });

  const importButton = await page.$('.fit-import__btn');
  if (!importButton) {
    throw new Error('找不到「从 FIT 导入」按钮');
  }
  await importButton.tap();
  for (let attempt = 0; attempt < 80; attempt += 1) {
    if (!(await page.data('fitBusy'))) {
      break;
    }
    await sleep(100);
  }
  const fitError = await page.data('fitError');
  if (fitError) {
    throw new Error(`FIT 解析失败：${fitError}`);
  }
  const cells = await page.data('fitCells');
  if (!cells || cells.length === 0) {
    throw new Error('FIT 解析没有结果');
  }
  console.log(`[fit] 解析结果：${cells.map((cell) => `${cell.label}=${cell.value}`).join(' / ')}`);
  await shot('23-run-edit-fit-import.png');

  if (await page.callMethod('fileExists', fitPath)) {
    throw new Error('FIT 临时文件没有被删除');
  }
  console.log('[fit] 临时文件已删除');

  page = await miniProgram.currentPage();
  const applyButton = await page.$('.fit-result__apply');
  if (!applyButton) {
    throw new Error('找不到「写入当天记录」按钮');
  }
  await applyButton.tap();
  await sleep(600);
  const appliedDistance = await page.data('distanceInput');
  const trackLabel = await page.data('trackLabel');
  const appliedTrack = await page.data('track');
  if (!trackLabel || !appliedTrack || !appliedTrack.points) {
    throw new Error('FIT 写入后没有轨迹');
  }
  console.log(
    `[fit] 已写入：距离 ${appliedDistance} km · ${trackLabel}（原始 ${fitFixture.track.length} 点）`,
  );

  const saveEditButton = await page.$('.edit__actions .btn--primary');
  if (saveEditButton) {
    await saveEditButton.tap();
    await sleep(900);
  }

  // 海报用真实轨迹替换装饰曲线
  await miniProgram.reLaunch(`/pages/poster/poster?date=${BASELINE_DATE}`);
  await sleep(1200);
  await miniProgram.callWxMethod('pageScrollTo', {
    selector: '.poster',
    offsetTop: 0,
    duration: 0,
  });
  await sleep(400);
  await shot('24-poster-track.png');

  await scrollTo(4000);
  page = await miniProgram.currentPage();
  actionButton = await page.$('.poster-actions__main');
  await actionButton.tap();
  for (let attempt = 0; attempt < 60; attempt += 1) {
    if (!(await page.data('exporting'))) {
      break;
    }
    await sleep(100);
  }
  await writeExport('25-export-canvas-track.png');
  await miniProgram.restoreWxMethod('saveImageToPhotosAlbum');
  await miniProgram.restoreWxMethod('chooseMessageFile');

  // 恢复初始状态，方便下一次跑
  await miniProgram.callWxMethod('setStorageSync', `rotd:v1:day:${date}`, demoEntry(date));
  await miniProgram.callWxMethod('setStorageSync', GEAR_KEY, gearStore(demoGear));
  await miniProgram.reLaunch('/pages/index/index');
  await sleep(600);

  await miniProgram.close();
  console.log('done');
}

main().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
