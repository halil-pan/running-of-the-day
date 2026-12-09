/**
 * 把 assets/brands/sources/*.svg 渲染成小程序包内的单色 PNG。
 *
 * 需要本机安装 librsvg（`brew install librsvg`，提供 rsvg-convert）。
 * 只在新增/调整品牌占位图标时手动执行：
 *
 *   node scripts/build-brand-logos.mjs
 */
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';

const ROOT = path.resolve(process.cwd(), 'miniprogram/assets/brands');
const SOURCE_DIR = path.join(ROOT, 'sources');
const SIZE = 96;

const sources = fs
  .readdirSync(SOURCE_DIR)
  .filter((name) => name.endsWith('.svg'))
  .sort();

if (sources.length === 0) {
  console.error(`没有找到 SVG 源文件：${SOURCE_DIR}`);
  process.exit(1);
}

for (const source of sources) {
  const target = path.join(ROOT, source.replace(/\.svg$/, '.png'));
  execFileSync('rsvg-convert', [
    '--width',
    String(SIZE),
    '--height',
    String(SIZE),
    '--output',
    target,
    path.join(SOURCE_DIR, source),
  ]);
  const bytes = fs.statSync(target).size;
  console.log(`${path.basename(target)} ${bytes} B`);
}
