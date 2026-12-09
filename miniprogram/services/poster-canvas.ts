import type { GearItem, PosterTemplate } from '../models/index';
import { GEAR_LOGO_SIZE, preloadGearLogos } from './brand-logo';
import type { GearLogoMap } from './brand-logo';

export const POSTER_WIDTH = 1080;
export const POSTER_HEIGHT = 1440;

const FONT_CN = '"PingFang SC", "Hiragino Sans GB", "Helvetica Neue", Arial, sans-serif';
const FONT_DISPLAY = '"DIN Alternate", "Helvetica Neue", Arial, sans-serif';

type Ctx = WechatMiniprogram.CanvasRenderingContext.CanvasRenderingContext2D;
type CanvasNode = WechatMiniprogram.Canvas;

export interface CanvasPosterModel {
  template: PosterTemplate;
  distance: string;
  duration: string;
  pace: string;
  feeling: string;
  dateLabel: string;
  dayIndex: string;
  routeName: string;
  note: string;
  gear: GearItem[];
  gearMore: number;
  nickname: string;
  showNickname: boolean;
}

interface Theme {
  background: string | WechatMiniprogram.CanvasRenderingContext.CanvasGradient;
  text: string;
  textSoft: string;
  muted: string;
  line: string;
  separator: string;
  routeBackground: string;
  routeLine: string;
  unit: string;
  sunAlpha: number;
}

function createTheme(ctx: Ctx, template: PosterTemplate): Theme {
  if (template === 'night') {
    const gradient = ctx.createLinearGradient(0, 0, POSTER_WIDTH, POSTER_HEIGHT);
    gradient.addColorStop(0, '#16465F');
    gradient.addColorStop(0.42, '#0F2B3F');
    gradient.addColorStop(1, '#0B1624');
    return {
      background: gradient,
      text: '#FFFFFF',
      textSoft: 'rgba(255, 255, 255, 0.82)',
      muted: 'rgba(255, 255, 255, 0.5)',
      line: 'rgba(255, 255, 255, 0.16)',
      separator: 'rgba(255, 255, 255, 0.14)',
      routeBackground: 'rgba(255, 255, 255, 0.06)',
      routeLine: 'rgba(255, 255, 255, 0.35)',
      unit: '#E0C28F',
      sunAlpha: 0.92,
    };
  }

  return {
    background: '#F7FAFC',
    text: '#0B1624',
    textSoft: 'rgba(11, 22, 36, 0.82)',
    muted: 'rgba(11, 22, 36, 0.5)',
    line: 'rgba(11, 22, 36, 0.12)',
    separator: 'rgba(128, 150, 163, 0.18)',
    routeBackground: 'rgba(11, 22, 36, 0.04)',
    routeLine: 'rgba(11, 22, 36, 0.35)',
    unit: '#A9773F',
    sunAlpha: 0.55,
  };
}

function setFont(ctx: Ctx, size: number, weight = '400', family = FONT_CN): void {
  ctx.font = `${weight} ${size}px ${family}`;
}

function fillText(
  ctx: Ctx,
  value: string,
  x: number,
  y: number,
  size: number,
  color: string,
  weight = '400',
  family = FONT_CN,
  align: 'left' | 'center' | 'right' = 'left',
): void {
  setFont(ctx, size, weight, family);
  ctx.fillStyle = color;
  ctx.textAlign = align;
  ctx.fillText(value, x, y);
}

function fillSpacedText(
  ctx: Ctx,
  value: string,
  x: number,
  y: number,
  size: number,
  color: string,
  spacing: number,
  weight = '600',
  family = FONT_CN,
  align: 'left' | 'center' | 'right' = 'left',
): void {
  setFont(ctx, size, weight, family);
  ctx.fillStyle = color;
  ctx.textAlign = 'left';

  const chars = Array.from(value);
  const widths = chars.map((char) => ctx.measureText(char).width);
  const total =
    widths.reduce((sum, width) => sum + width, 0) + spacing * Math.max(0, chars.length - 1);
  let cursor = align === 'right' ? x - total : align === 'center' ? x - total / 2 : x;

  chars.forEach((char, index) => {
    ctx.fillText(char, cursor, y);
    cursor += widths[index] + spacing;
  });
}

function truncateText(
  ctx: Ctx,
  value: string,
  maxWidth: number,
  size: number,
  weight = '400',
  family = FONT_CN,
): string {
  setFont(ctx, size, weight, family);
  if (ctx.measureText(value).width <= maxWidth) {
    return value;
  }
  let result = value;
  while (result.length > 0 && ctx.measureText(`${result}…`).width > maxWidth) {
    result = result.slice(0, -1);
  }
  return `${result}…`;
}

function wrapText(
  ctx: Ctx,
  value: string,
  maxWidth: number,
  maxLines: number,
  size: number,
  weight = '400',
  family = FONT_CN,
): string[] {
  setFont(ctx, size, weight, family);
  const chars = Array.from(value);
  const lines: string[] = [];
  let index = 0;

  for (let lineIndex = 0; lineIndex < maxLines; lineIndex += 1) {
    let line = '';
    while (index < chars.length) {
      const next = line + chars[index];
      if (line && ctx.measureText(next).width > maxWidth) {
        break;
      }
      line = next;
      index += 1;
    }

    if (index < chars.length && lineIndex === maxLines - 1) {
      while (line.length > 0 && ctx.measureText(`${line}…`).width > maxWidth) {
        line = line.slice(0, -1);
      }
      line = `${line}…`;
      index = chars.length;
    }

    if (line) {
      lines.push(line);
    }
    if (index >= chars.length) {
      break;
    }
  }

  return lines;
}

function roundRect(
  ctx: Ctx,
  x: number,
  y: number,
  width: number,
  height: number,
  radius: number,
): void {
  ctx.beginPath();
  ctx.moveTo(x + radius, y);
  ctx.arcTo(x + width, y, x + width, y + height, radius);
  ctx.arcTo(x + width, y + height, x, y + height, radius);
  ctx.arcTo(x, y + height, x, y, radius);
  ctx.arcTo(x, y, x + width, y, radius);
  ctx.closePath();
}

function drawBackground(ctx: Ctx, theme: Theme, template: PosterTemplate): void {
  ctx.fillStyle = theme.background;
  ctx.fillRect(0, 0, POSTER_WIDTH, POSTER_HEIGHT);

  ctx.save();
  ctx.globalAlpha = theme.sunAlpha;
  const sun = ctx.createLinearGradient(720, -160, 1200, 340);
  sun.addColorStop(0, '#E0C28F');
  sun.addColorStop(1, '#D8A58C');
  ctx.fillStyle = sun;
  ctx.beginPath();
  ctx.arc(960, 60, 242, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();

  if (template === 'day') {
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.8)';
    ctx.lineWidth = 1;
    ctx.strokeRect(0.5, 0.5, POSTER_WIDTH - 1, POSTER_HEIGHT - 1);
  }
}

function drawHeader(ctx: Ctx, model: CanvasPosterModel, theme: Theme, pad: number): void {
  fillSpacedText(ctx, 'ROTD', pad, 122, 48, theme.text, 10, '700', FONT_DISPLAY);
  fillSpacedText(ctx, '今日跑步', pad, 162, 26, theme.muted, 7, '400', FONT_CN);
  fillText(
    ctx,
    model.dateLabel,
    POSTER_WIDTH - pad,
    122,
    48,
    theme.text,
    '700',
    FONT_DISPLAY,
    'right',
  );
  fillText(
    ctx,
    model.dayIndex,
    POSTER_WIDTH - pad,
    162,
    22,
    theme.muted,
    '400',
    FONT_DISPLAY,
    'right',
  );
}

function drawHero(
  ctx: Ctx,
  model: CanvasPosterModel,
  theme: Theme,
  pad: number,
  contentWidth: number,
): void {
  fillSpacedText(ctx, 'DISTANCE / 今日跑量', pad, 240, 24, theme.muted, 4, '600', FONT_CN);

  let distanceSize = 316;
  const maxDistanceWidth = contentWidth - 120;
  while (distanceSize > 200) {
    setFont(ctx, distanceSize, '700', FONT_DISPLAY);
    if (ctx.measureText(model.distance).width <= maxDistanceWidth) {
      break;
    }
    distanceSize -= 10;
  }

  fillText(ctx, model.distance, pad, 585, distanceSize, theme.text, '700', FONT_DISPLAY);
  setFont(ctx, distanceSize, '700', FONT_DISPLAY);
  const distanceWidth = ctx.measureText(model.distance).width;
  fillText(ctx, 'KM', pad + distanceWidth + 24, 555, 48, theme.unit, '700', FONT_DISPLAY);
}

function drawStats(ctx: Ctx, model: CanvasPosterModel, theme: Theme, pad: number): void {
  ctx.strokeStyle = theme.line;
  ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.moveTo(pad, 645);
  ctx.lineTo(POSTER_WIDTH - pad, 645);
  ctx.stroke();

  const columns = [pad, 396, 720];
  const labels = ['TIME', 'PACE', 'FEEL'];

  ctx.strokeStyle = theme.separator;
  [372, 696].forEach((x) => {
    ctx.beginPath();
    ctx.moveTo(x, 660);
    ctx.lineTo(x, 746);
    ctx.stroke();
  });

  labels.forEach((label, index) => {
    fillSpacedText(ctx, label, columns[index], 686, 24, theme.muted, 4, '600', FONT_CN);
  });

  fillText(ctx, model.duration, columns[0], 738, 48, theme.text, '700', FONT_DISPLAY);
  fillText(ctx, model.pace, columns[1], 738, 48, theme.text, '700', FONT_DISPLAY);
  fillText(ctx, model.feeling, columns[2], 738, 40, theme.text, '500', FONT_CN);
}

function drawRoute(
  ctx: Ctx,
  model: CanvasPosterModel,
  theme: Theme,
  pad: number,
  contentWidth: number,
): void {
  roundRect(ctx, pad, 775, contentWidth, 145, 20);
  ctx.fillStyle = theme.routeBackground;
  ctx.fill();

  const startX = pad + 48;
  const endX = POSTER_WIDTH - pad - 48;
  const routeY = 835;

  ctx.save();
  ctx.strokeStyle = theme.routeLine;
  ctx.lineWidth = 2;
  ctx.setLineDash([14, 12]);
  ctx.beginPath();
  ctx.moveTo(startX, routeY);
  ctx.bezierCurveTo(pad + 230, 797, pad + 380, 869, pad + 540, routeY);
  ctx.lineTo(endX, routeY);
  ctx.stroke();
  ctx.restore();

  ctx.strokeStyle = '#38BDF8';
  ctx.lineWidth = 4;
  ctx.beginPath();
  ctx.arc(pad + 34, routeY, 7, 0, Math.PI * 2);
  ctx.stroke();

  ctx.fillStyle = '#D8A58C';
  ctx.beginPath();
  ctx.arc(endX + 16, routeY, 6, 0, Math.PI * 2);
  ctx.fill();

  const routeName = truncateText(
    ctx,
    model.routeName || '未命名路线',
    contentWidth - 56,
    27,
    '400',
    FONT_CN,
  );
  fillText(ctx, routeName, pad + 24, 895, 27, theme.muted, '400', FONT_CN);
}

function drawGear(
  ctx: Ctx,
  model: CanvasPosterModel,
  theme: Theme,
  pad: number,
  contentWidth: number,
  logos: GearLogoMap,
): void {
  fillSpacedText(ctx, 'GEAR / 今日装备', pad, 960, 24, theme.muted, 4, '600', FONT_CN);

  if (model.gear.length === 0) {
    fillText(ctx, '今天轻装上阵', pad, 1005, 30, theme.muted, '400', FONT_CN);
    return;
  }

  const rowStart = 1005;
  const rowGap = 36;
  model.gear.slice(0, 3).forEach((item, index) => {
    const y = rowStart + index * rowGap;
    fillText(ctx, `0${index + 1}`, pad, y, 24, theme.muted, '400', FONT_DISPLAY);

    const logo = logos.get(item);
    if (logo) {
      // 品牌 Logo：30 × 30，垂直居中原色点位置；缺图时退回色点
      ctx.drawImage(logo, pad + 36, y - 10 - GEAR_LOGO_SIZE / 2, GEAR_LOGO_SIZE, GEAR_LOGO_SIZE);
    } else {
      ctx.fillStyle = item.accent;
      ctx.beginPath();
      ctx.arc(pad + 52, y - 10, 6, 0, Math.PI * 2);
      ctx.fill();
    }

    const name = truncateText(
      ctx,
      `${item.brand} · ${item.name}`,
      contentWidth - 106,
      31,
      '400',
      FONT_CN,
    );
    fillText(ctx, name, pad + 78, y, 31, theme.textSoft, '400', FONT_CN);
  });

  if (model.gearMore > 0) {
    fillText(
      ctx,
      `+${model.gearMore}`,
      pad + 52,
      rowStart + 3 * rowGap,
      22,
      theme.muted,
      '400',
      FONT_CN,
    );
  }
}

function drawNote(
  ctx: Ctx,
  model: CanvasPosterModel,
  theme: Theme,
  pad: number,
  contentWidth: number,
): void {
  if (!model.note) {
    return;
  }

  fillText(ctx, '“', pad, 1170, 56, '#D8A58C', '700', FONT_DISPLAY);
  const lines = wrapText(ctx, model.note, contentWidth - 42, 3, 34, '400', FONT_CN);
  lines.forEach((line, index) => {
    fillText(ctx, line, pad + 42, 1170 + index * 48, 34, theme.textSoft, '400', FONT_CN);
  });
}

function drawFooter(ctx: Ctx, model: CanvasPosterModel, theme: Theme, pad: number): void {
  ctx.strokeStyle = theme.line;
  ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.moveTo(pad, 1310);
  ctx.lineTo(POSTER_WIDTH - pad, 1310);
  ctx.stroke();

  fillSpacedText(ctx, 'RUNNING OF THE DAY', pad, 1355, 24, theme.text, 5, '600', FONT_DISPLAY);
  fillText(ctx, `${model.dayIndex} · 每日一跑`, pad, 1388, 20, theme.muted, '400', FONT_CN);

  if (!model.showNickname) {
    return;
  }

  const nickname = truncateText(ctx, model.nickname || 'RUNNER', 300, 35, '600', FONT_CN);
  fillText(ctx, nickname, POSTER_WIDTH - pad, 1335, 35, theme.text, '600', FONT_CN, 'right');
  fillSpacedText(
    ctx,
    'RUNNER',
    POSTER_WIDTH - pad,
    1368,
    18,
    theme.muted,
    3,
    '400',
    FONT_DISPLAY,
    'right',
  );
}

/**
 * 绘制海报。装备行需要品牌 Logo，必须先异步预载图片（`canvas.createImage()`），
 * 所以这里是 async：调用方要 await 完成后再 canvasToTempFilePath。
 */
export async function drawPoster(canvas: CanvasNode, model: CanvasPosterModel): Promise<void> {
  canvas.width = POSTER_WIDTH;
  canvas.height = POSTER_HEIGHT;

  const ctx = canvas.getContext('2d');
  ctx.clearRect(0, 0, POSTER_WIDTH, POSTER_HEIGHT);
  ctx.textBaseline = 'alphabetic';

  const theme = createTheme(ctx, model.template);
  const pad = 72;
  const contentWidth = POSTER_WIDTH - pad * 2;

  drawBackground(ctx, theme, model.template);
  drawHeader(ctx, model, theme, pad);
  drawHero(ctx, model, theme, pad, contentWidth);
  drawStats(ctx, model, theme, pad);
  drawRoute(ctx, model, theme, pad, contentWidth);

  // Logo 加载失败不会抛错，逐行回退到色点
  const logos = await preloadGearLogos(canvas, model.gear.slice(0, 3), theme.text);
  drawGear(ctx, model, theme, pad, contentWidth, logos);

  drawNote(ctx, model, theme, pad, contentWidth);
  drawFooter(ctx, model, theme, pad);
}
