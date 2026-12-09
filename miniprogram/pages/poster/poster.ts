import type { GearItem, PosterTemplate, RunRecord } from '../../models/index';
import {
  getDayEntry,
  getGearLibrary,
  getProfile,
  saveProfile,
  saveShowNickname,
  saveTemplate,
} from '../../services/storage';
import { buildPosterData } from '../../services/poster';
import { POSTER_HEIGHT, POSTER_WIDTH, drawPoster } from '../../services/poster-canvas';
import { todayKey } from '../../utils/date';
import {
  FEELING_LABELS,
  formatDistance,
  formatDurationClock,
  formatPace,
} from '../../utils/format';

type InputEvent = WechatMiniprogram.CustomEvent<{ value: string }>;
type SwitchEvent = WechatMiniprogram.CustomEvent<{ value: boolean }>;
type TapEvent = WechatMiniprogram.BaseEvent;

interface TemplateOption {
  value: PosterTemplate;
  label: string;
  en: string;
  bg: string;
}

interface PosterGear extends GearItem {
  indexLabel: string;
}

interface PosterDataView {
  dateKey: string;
  hasRun: boolean;
  template: PosterTemplate;
  run: RunRecord | null;
  distance: string;
  distanceSize: number;
  duration: string;
  pace: string;
  feeling: string;
  dateLabel: string;
  dayIndex: string;
  routeName: string;
  note: string;
  gear: PosterGear[];
  gearMore: number;
  nickname: string;
  showNickname: boolean;
  templates: TemplateOption[];
  exporting: boolean;
  exportError: string;
  lastExportPath: string;
}

function posterDistanceSize(label: string): number {
  if (label.length >= 6) {
    return 138;
  }
  if (label.length === 5) {
    return 166;
  }
  return 196;
}

const TEMPLATES: TemplateOption[] = [
  {
    value: 'day',
    label: '日光',
    en: 'DAY',
    bg: 'linear-gradient(135deg, #f7fafc 0%, #e0c28f 100%)',
  },
  {
    value: 'night',
    label: '夜色',
    en: 'NIGHT',
    bg: 'linear-gradient(135deg, #16465f 0%, #0b1624 72%)',
  },
];

Page({
  data: {
    dateKey: '',
    hasRun: false,
    template: 'day',
    run: null,
    distance: '00.00',
    distanceSize: 196,
    duration: '00:00',
    pace: '--\'--"',
    feeling: '',
    dateLabel: '',
    dayIndex: '',
    routeName: '',
    note: '',
    gear: [],
    gearMore: 0,
    nickname: 'STP',
    showNickname: true,
    templates: TEMPLATES,
    exporting: false,
    exportError: '',
    lastExportPath: '',
  } as PosterDataView,

  onLoad(options: Record<string, string | undefined>) {
    this.setData({ dateKey: options.date || todayKey() });
    this.refresh();
  },

  onShow() {
    if (this.data.dateKey) {
      this.refresh();
    }
  },

  refresh() {
    const entry = getDayEntry(this.data.dateKey);
    const library = getGearLibrary();
    const profile = getProfile();
    const gear = entry.gearIds
      .map((id) => library.find((item) => item.id === id))
      .filter((item): item is GearItem => Boolean(item));

    if (!entry.run) {
      this.setData({
        hasRun: false,
        template: entry.template,
        gear: [],
        gearMore: 0,
        nickname: profile.nickname,
        showNickname: entry.showNickname,
      });
      return;
    }

    const poster = buildPosterData(entry.run, gear, entry.template, profile, entry.showNickname);
    const visibleGear = poster.gear.slice(0, 3).map((item, index) => ({
      ...item,
      indexLabel: `0${index + 1}`,
    }));

    this.setData({
      hasRun: true,
      template: poster.template,
      run: poster.run,
      distance: formatDistance(poster.run.distanceKm),
      distanceSize: posterDistanceSize(formatDistance(poster.run.distanceKm)),
      duration: formatDurationClock(poster.run.durationSec),
      pace: formatPace(poster.paceSecPerKm),
      feeling: FEELING_LABELS[poster.run.feeling],
      dateLabel: poster.dateLabel,
      dayIndex: poster.dayIndex,
      routeName: poster.run.routeName,
      note: poster.run.note,
      gear: visibleGear,
      gearMore: Math.max(0, poster.gear.length - visibleGear.length),
      nickname: poster.nickname,
      showNickname: poster.showNickname,
    });
  },

  selectTemplate(event: TapEvent) {
    const template = event.currentTarget.dataset.value as PosterTemplate;
    if (template !== 'day' && template !== 'night') {
      return;
    }
    saveTemplate(this.data.dateKey, template);
    this.setData({ template, exportError: '', lastExportPath: '' });
  },

  onNicknameInput(event: InputEvent) {
    this.setData({ nickname: event.detail.value, exportError: '' });
  },

  onNicknameBlur() {
    const nickname = this.data.nickname.trim() || 'RUNNER';
    saveProfile({ nickname });
    this.setData({ nickname });
  },

  onShowNicknameChange(event: SwitchEvent) {
    const showNickname = event.detail.value;
    saveShowNickname(this.data.dateKey, showNickname);
    this.setData({ showNickname });
  },

  getPosterCanvas(): Promise<WechatMiniprogram.Canvas> {
    return new Promise((resolve, reject) => {
      wx.createSelectorQuery()
        .select('#poster-canvas')
        .fields({ node: true, size: true })
        .exec((res) => {
          const node =
            res && res[0] ? (res[0].node as WechatMiniprogram.Canvas | undefined) : undefined;
          if (node) {
            resolve(node);
            return;
          }
          reject(new Error('海报画布未准备好，请重试。'));
        });
    });
  },

  canvasToFile(canvas: WechatMiniprogram.Canvas): Promise<string> {
    return new Promise((resolve, reject) => {
      wx.canvasToTempFilePath({
        canvas,
        width: POSTER_WIDTH,
        height: POSTER_HEIGHT,
        destWidth: POSTER_WIDTH,
        destHeight: POSTER_HEIGHT,
        fileType: 'png',
        success: (res) => resolve(res.tempFilePath),
        fail: () => reject(new Error('海报渲染失败，请重试。')),
      });
    });
  },

  saveToAlbum(filePath: string): Promise<void> {
    return new Promise((resolve, reject) => {
      wx.saveImageToPhotosAlbum({
        filePath,
        success: () => resolve(),
        fail: (error) => {
          const message = error.errMsg || '';
          if (
            message.includes('auth deny') ||
            message.includes('authorize') ||
            message.includes('denied')
          ) {
            reject(new Error('ALBUM_DENIED'));
            return;
          }
          if (message.includes('cancel')) {
            reject(new Error('ALBUM_CANCEL'));
            return;
          }
          if (message.includes('privacy')) {
            reject(new Error('PRIVACY_DENIED'));
            return;
          }
          reject(new Error('保存到相册失败，请检查相册权限后重试。'));
        },
      });
    });
  },

  showPermissionGuide() {
    this.setData({ exporting: false });
    wx.showModal({
      title: '需要相册权限',
      content: '保存海报需要写入相册。请在设置中允许「添加到相册」。',
      confirmText: '去设置',
      cancelText: '稍后',
      success: (res) => {
        if (res.confirm) {
          wx.openSetting({});
        }
      },
    });
  },

  showPrivacyGuide() {
    this.setData({ exporting: false });
    wx.showModal({
      title: '需要隐私授权',
      content: '保存到相册前，需要先同意《隐私保护指引》。',
      confirmText: '查看指引',
      cancelText: '稍后',
      success: (res) => {
        if (res.confirm) {
          wx.openPrivacyContract({});
        }
      },
    });
  },

  /** 供自动化验收读取导出结果，UI 不使用 */
  getExportPreview(): string {
    const filePath = this.data.lastExportPath;
    if (!filePath) {
      throw new Error('还没有导出结果');
    }
    return String(wx.getFileSystemManager().readFileSync(filePath, 'base64'));
  },

  async savePoster() {
    if (this.data.exporting || !this.data.hasRun) {
      return;
    }
    this.setData({ exporting: true, exportError: '', lastExportPath: '' });

    try {
      const canvas = await this.getPosterCanvas();
      drawPoster(canvas, {
        template: this.data.template,
        distance: this.data.distance,
        duration: this.data.duration,
        pace: this.data.pace,
        feeling: this.data.feeling,
        dateLabel: this.data.dateLabel,
        dayIndex: this.data.dayIndex,
        routeName: this.data.routeName,
        note: this.data.note,
        gear: this.data.gear,
        gearMore: this.data.gearMore,
        nickname: this.data.nickname,
        showNickname: this.data.showNickname,
      });
      const filePath = await this.canvasToFile(canvas);
      this.setData({ lastExportPath: filePath });
      await this.saveToAlbum(filePath);
      this.setData({ exporting: false });
      wx.showToast({ title: '已保存到相册', icon: 'success' });
    } catch (error) {
      this.setData({ exporting: false });
      const message = error instanceof Error ? error.message : '';
      if (message === 'ALBUM_DENIED') {
        this.showPermissionGuide();
        return;
      }
      if (message === 'ALBUM_CANCEL') {
        wx.showToast({ title: '已取消保存', icon: 'none' });
        return;
      }
      if (message === 'PRIVACY_DENIED') {
        this.showPrivacyGuide();
        return;
      }
      this.setData({ exportError: message || '保存失败，请重试。' });
      wx.showToast({ title: '保存失败', icon: 'none' });
      wx.nextTick(() => {
        wx.pageScrollTo({ selector: '#export-error', duration: 300 });
      });
    }
  },

  copyCaption() {
    const caption = `今日跑步 ${this.data.distance} km｜${this.data.duration}｜配速 ${this.data.pace}｜${this.data.routeName}`;
    wx.setClipboardData({ data: caption });
  },

  goEdit() {
    wx.navigateTo({ url: `/pages/run-edit/run-edit?date=${this.data.dateKey}` });
  },

  onShareAppMessage() {
    return {
      title: this.data.hasRun
        ? `今日 ${this.data.distance} km · ${this.data.duration} · 配速 ${this.data.pace}`
        : '今日跑步 · 记录今天的跑量',
      path: '/pages/index/index',
    };
  },
});
