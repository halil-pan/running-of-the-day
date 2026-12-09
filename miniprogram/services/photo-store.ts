import type { PhotoMeta } from '../models/index';
import { getDayEntry, listDayDates, saveDayPhoto } from './storage';

/**
 * 配图容量兜底：图片跟随当天记录保留，但本地文件不会无限增长。
 * 超出时按「最旧的日期」先清，先删文件再清 Storage 里的路径。
 * 策略说明见 `docs/features/photo-storage.md`。
 */
export const PHOTO_POLICY = {
  /** 最多保留最近多少天的配图 */
  maxDays: 14,
  /** 本地图片总量上限（字节），约 30 张压缩后的手机照片 */
  maxBytes: 24 * 1024 * 1024,
};

/** 槽位比例：1080 × 620 ≈ 16:9，与 `PHOTO_SLOT_HEIGHT` 对应 */
export const PHOTO_CROP_SCALE = '16:9';

const ALLOWED_EXTENSIONS = ['jpg', 'png', 'webp', 'heic'];

function fileSystem(): WechatMiniprogram.FileSystemManager {
  return wx.getFileSystemManager();
}

function photoDirectory(): string {
  return `${wx.env.USER_DATA_PATH}/photos`;
}

function ensurePhotoDirectory(): string {
  const directory = photoDirectory();
  try {
    fileSystem().mkdirSync(directory, true);
  } catch (_error) {
    // 目录已存在时 mkdir 会抛错，忽略即可
  }
  return directory;
}

export function photoExtension(filePath: string): string {
  const match = /\.([a-zA-Z0-9]+)$/.exec(filePath.split('?')[0]);
  const extension = match ? match[1].toLowerCase() : '';
  if (!ALLOWED_EXTENSIONS.includes(extension)) {
    return 'jpg';
  }
  return extension;
}

function readImageSize(filePath: string): Promise<{ width: number; height: number }> {
  return new Promise((resolve) => {
    wx.getImageInfo({
      src: filePath,
      success: (res) => resolve({ width: res.width, height: res.height }),
      // 尺寸只用于展示，读不到也不影响导出
      fail: () => resolve({ width: 0, height: 0 }),
    });
  });
}

function readFileSize(filePath: string): Promise<number> {
  return new Promise((resolve) => {
    fileSystem().getFileInfo({
      filePath,
      success: (res) => resolve(res.size || 0),
      fail: () => resolve(0),
    });
  });
}

function moveFile(tempFilePath: string, date: string): Promise<string> {
  return new Promise((resolve, reject) => {
    const directory = ensurePhotoDirectory();
    const target = `${directory}/${date}-${Date.now()}.${photoExtension(tempFilePath)}`;
    // saveFile 只接受「临时文件」；如果来源已经是本地用户目录里的文件（例如后续
    // 复用旧配图的入口），用 copyFile 落到同一目标，路径语义保持不变。
    fileSystem().saveFile({
      tempFilePath,
      filePath: target,
      success: (res) => resolve(res.savedFilePath || target),
      fail: () => {
        fileSystem().copyFile({
          srcPath: tempFilePath,
          destPath: target,
          success: () => resolve(target),
          fail: () => reject(new Error('配图保存失败，请重试。')),
        });
      },
    });
  });
}

/** 把裁剪后的临时文件落到本地用户目录，返回路径 + 元信息（不进 Storage 的二进制） */
export async function storePhotoFile(tempFilePath: string, date: string): Promise<PhotoMeta> {
  const path = await moveFile(tempFilePath, date);
  const [size, info] = await Promise.all([readFileSize(path), readImageSize(path)]);
  return {
    path,
    width: info.width,
    height: info.height,
    bytes: size,
    addedAt: new Date().toISOString(),
  };
}

/** 删除本地文件；文件不存在或已被清理时静默忽略 */
export function removePhotoFile(path: string | undefined): void {
  if (!path) {
    return;
  }
  fileSystem().unlink({
    filePath: path,
    fail: () => {
      // 文件已不存在：目标状态一致，不打扰用户
    },
  });
}

/**
 * 写入当天记录：替换旧配图时删掉旧文件，然后跑一次容量兜底。
 * 只存路径与元信息，不把图片写进 Storage（Storage 上限 10MB）。
 */
export async function commitDayPhoto(date: string, tempFilePath: string): Promise<PhotoMeta> {
  const previous = getDayEntry(date).photo;
  const meta = await storePhotoFile(tempFilePath, date);
  if (previous && previous.path !== meta.path) {
    removePhotoFile(previous.path);
  }
  saveDayPhoto(date, meta);
  prunePhotos();
  return meta;
}

export function removeDayPhoto(date: string): void {
  const previous = getDayEntry(date).photo;
  saveDayPhoto(date, null);
  removePhotoFile(previous?.path);
}

export interface PruneResult {
  removed: number;
  kept: number;
}

/**
 * 容量兜底：日期倒序遍历（新的先保留），同时受「天数」和「总字节」两个上限约束，
 * 超出的按最旧清理。返回清理数量，供日志与验收使用。
 */
export function prunePhotos(policy: typeof PHOTO_POLICY = PHOTO_POLICY): PruneResult {
  const dates = listDayDates().sort().reverse();
  let kept = 0;
  let totalBytes = 0;
  let removed = 0;

  dates.forEach((date) => {
    const photo = getDayEntry(date).photo;
    if (!photo) {
      return;
    }
    const withinDays = kept < policy.maxDays;
    const withinBytes = totalBytes + photo.bytes <= policy.maxBytes;
    if (withinDays && withinBytes) {
      kept += 1;
      totalBytes += photo.bytes;
      return;
    }
    removePhotoFile(photo.path);
    saveDayPhoto(date, null);
    removed += 1;
  });

  return { removed, kept };
}
