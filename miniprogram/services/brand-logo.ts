import type { GearItem } from '../models/index';
import { brandLogoPath } from '../data/brands';

type Ctx = WechatMiniprogram.CanvasRenderingContext.CanvasRenderingContext2D;
type CanvasNode = WechatMiniprogram.Canvas;
type OffscreenCanvasNode = WechatMiniprogram.OffscreenCanvas;
type CanvasImageSource = WechatMiniprogram.CanvasRenderingContext.CanvasImageSource;

/** 占位 Logo 的绘制尺寸（1080 宽海报坐标系） */
export const GEAR_LOGO_SIZE = 30;

const tintCache = new Map<string, OffscreenCanvasNode>();
const rawCache = new Map<string, WechatMiniprogram.Image>();

function loadInto(
  target: CanvasNode | OffscreenCanvasNode,
  src: string,
): Promise<WechatMiniprogram.Image> {
  return new Promise((resolve, reject) => {
    const image = target.createImage();
    image.onload = () => resolve(image);
    image.onerror = () => reject(new Error(`logo load failed: ${src}`));
    image.src = src;
  });
}

/**
 * 把单色 PNG 染成当前模板的文字色，这样一份资产能同时服务日光/夜色。
 * 用离屏 canvas 的 `source-in` 合成；失败时由调用方回退到原图。
 */
async function renderTinted(src: string, color: string): Promise<OffscreenCanvasNode> {
  const key = `${src}|${color}`;
  const cached = tintCache.get(key);
  if (cached) {
    return cached;
  }

  const canvas = wx.createOffscreenCanvas({
    type: '2d',
    width: GEAR_LOGO_SIZE,
    height: GEAR_LOGO_SIZE,
  });
  const ctx: Ctx = canvas.getContext('2d');
  const image = await loadInto(canvas, src);

  ctx.clearRect(0, 0, GEAR_LOGO_SIZE, GEAR_LOGO_SIZE);
  ctx.drawImage(image, 0, 0, GEAR_LOGO_SIZE, GEAR_LOGO_SIZE);
  ctx.globalCompositeOperation = 'source-in';
  ctx.fillStyle = color;
  ctx.fillRect(0, 0, GEAR_LOGO_SIZE, GEAR_LOGO_SIZE);
  ctx.globalCompositeOperation = 'source-over';

  tintCache.set(key, canvas);
  return canvas;
}

/** 加载失败一律返回 null，海报回退到色点，不出现白图或空行 */
async function loadLogo(
  canvas: CanvasNode,
  src: string,
  color: string,
): Promise<CanvasImageSource | null> {
  try {
    return await renderTinted(src, color);
  } catch (_error) {
    // 离屏画布染色不可用时，退回到原图（单色中灰，两套模板都可见）
  }

  const cached = rawCache.get(src);
  if (cached) {
    return cached;
  }
  try {
    const image = await loadInto(canvas, src);
    rawCache.set(src, image);
    return image;
  } catch (_error) {
    return null;
  }
}

export interface GearLogoMap {
  get(item: GearItem): CanvasImageSource | null;
}

/** 绘制前预加载：返回一个按装备取图的映射，缺图/失败都返回 null */
export async function preloadGearLogos(
  canvas: CanvasNode,
  items: GearItem[],
  color: string,
): Promise<GearLogoMap> {
  const loaded = new Map<string, CanvasImageSource | null>();
  await Promise.all(
    items.map(async (item) => {
      const src = brandLogoPath(item);
      if (!src || loaded.has(src)) {
        return;
      }
      loaded.set(src, await loadLogo(canvas, src, color));
    }),
  );

  return {
    get(item: GearItem): CanvasImageSource | null {
      const src = brandLogoPath(item);
      return src ? (loaded.get(src) ?? null) : null;
    },
  };
}
