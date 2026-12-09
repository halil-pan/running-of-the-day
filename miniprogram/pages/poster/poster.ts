import type { GearItem, PhotoMeta, PosterTemplate, RunRecord } from '../../models/index';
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
import { PHOTO_CROP_SCALE, commitDayPhoto, removeDayPhoto } from '../../services/photo-store';
import { ensurePrivacyAuthorize } from '../../services/privacy';
import { todayKey } from '../../utils/date';
import {
  FEELING_LABELS,
  formatDistance,
  formatDurationClock,
  formatPace,
} from '../../utils/format';
import { classifyChooseFailure } from '../../utils/choose-failure';
import { classifySaveFailure, isAlbumSaveFailure } from '../../utils/save-failure';
import type { AlbumSaveFailure, SaveFailure } from '../../utils/save-failure';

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

interface PhotoView extends PhotoMeta {
  /** 缩略图下方的一行元信息，例如「1080 × 620 · 16:9」 */
  label: string;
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
  hasTrack: boolean;
  trackLabel: string;
  note: string;
  gear: PosterGear[];
  gearMore: number;
  nickname: string;
  showNickname: boolean;
  templates: TemplateOption[];
  photo: PhotoView | null;
  photoBusy: boolean;
  photoNotice: string;
  exporting: boolean;
  exportError: string;
  lastExportPath: string;
  saveFailure: SaveFailure | '';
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

function photoLabel(photo: PhotoMeta): string {
  const size = photo.width > 0 && photo.height > 0 ? `${photo.width} × ${photo.height}` : '配图';
  return `${size} · ${PHOTO_CROP_SCALE}`;
}

function toPhotoView(photo: PhotoMeta | undefined): PhotoView | null {
  if (!photo) {
    return null;
  }
  return { ...photo, label: photoLabel(photo) };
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
    hasTrack: false,
    trackLabel: '',
    note: '',
    gear: [],
    gearMore: 0,
    nickname: 'STP',
    showNickname: true,
    templates: TEMPLATES,
    photo: null,
    photoBusy: false,
    photoNotice: '',
    exporting: false,
    exportError: '',
    lastExportPath: '',
    saveFailure: '',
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
        photo: toPhotoView(entry.photo),
        hasTrack: false,
        trackLabel: '',
      });
      return;
    }

    const poster = buildPosterData(entry.run, gear, entry.template, profile, entry.showNickname);
    const visibleGear = poster.gear.slice(0, 3).map((item, index) => ({
      ...item,
      indexLabel: `0${index + 1}`,
    }));
    const track = poster.run.track;
    const hasTrack = Boolean(track && track.points.length > 1);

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
      hasTrack,
      trackLabel: hasTrack && track ? `真实轨迹 ${track.points.length} 点` : '',
      note: poster.run.note,
      gear: visibleGear,
      gearMore: Math.max(0, poster.gear.length - visibleGear.length),
      nickname: poster.nickname,
      showNickname: poster.showNickname,
      photo: toPhotoView(entry.photo),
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

  chooseFromAlbum() {
    void this.pickPhoto('album');
  },

  takePhoto() {
    void this.pickPhoto('camera');
  },

  /**
   * 选图 / 拍照 → 裁剪 → 落盘 → 记录路径。
   * 隐私授权前置在这里，和保存相册共用同一条链路（见 utils/privacy.ts）。
   */
  async pickPhoto(source: 'album' | 'camera') {
    if (this.data.photoBusy) {
      return;
    }
    this.setData({ photoBusy: true, photoNotice: '' });

    // 与保存相册共用同一条前置授权链路（services/privacy.ts）
    const privacy = await ensurePrivacyAuthorize();
    if (privacy === 'denied') {
      this.setData({ photoBusy: false });
      this.showPrivacyGuide('选择配图前，');
      return;
    }
    if (privacy === 'unconfigured') {
      // eslint-disable-next-line no-console -- 开发期错误要留一条可检索的日志
      console.error('[poster] 隐私保护指引未配置，配图功能不可用。');
      this.setData({ photoBusy: false, photoNotice: '配图功能暂不可用，请稍后再试。' });
      return;
    }

    try {
      const tempFilePath = await this.chooseMediaTempFile(source);
      const croppedPath = await this.cropToSlot(tempFilePath);
      const photo = await commitDayPhoto(this.data.dateKey, croppedPath);
      this.setData({ photo: toPhotoView(photo), photoBusy: false, photoNotice: '' });
    } catch (error) {
      const code = error instanceof Error ? error.message : '';
      if (code === 'PHOTO_CANCEL') {
        // 用户自己取消的，不提示、不报错
        this.setData({ photoBusy: false });
        return;
      }
      if (code === 'PHOTO_DENIED') {
        this.setData({ photoBusy: false });
        this.showPhotoPermissionGuide(source);
        return;
      }
      this.setData({
        photoBusy: false,
        photoNotice: code || '配图处理失败，请重试。',
      });
    }
  },

  chooseMediaTempFile(source: 'album' | 'camera'): Promise<string> {
    return new Promise((resolve, reject) => {
      wx.chooseMedia({
        count: 1,
        mediaType: ['image'],
        sourceType: [source],
        sizeType: ['compressed'],
        success: (res) => {
          const file = res.tempFiles && res.tempFiles[0];
          if (file && file.tempFilePath) {
            resolve(file.tempFilePath);
            return;
          }
          reject(new Error('没有拿到图片，请重试。'));
        },
        fail: (error) => {
          const failure = classifyChooseFailure(error.errMsg);
          if (failure === 'cancelled') {
            reject(new Error('PHOTO_CANCEL'));
            return;
          }
          if (failure === 'permissionDenied') {
            reject(new Error('PHOTO_DENIED'));
            return;
          }
          reject(new Error('打开相册失败，请重试。'));
        },
      });
    });
  },

  /** 固定裁成槽位比例；用户取消直接结束，裁剪本身失败则用原图（导出仍按 cover 裁切） */
  cropToSlot(tempFilePath: string): Promise<string> {
    if (!wx.canIUse('cropImage')) {
      return Promise.resolve(tempFilePath);
    }
    return new Promise((resolve, reject) => {
      wx.cropImage({
        src: tempFilePath,
        cropScale: PHOTO_CROP_SCALE,
        success: (res) => resolve(res.tempFilePath || tempFilePath),
        fail: (error) => {
          const failure = classifyChooseFailure(error.errMsg);
          if (failure === 'cancelled') {
            reject(new Error('PHOTO_CANCEL'));
            return;
          }
          if (failure === 'permissionDenied') {
            reject(new Error('PHOTO_DENIED'));
            return;
          }
          console.warn('[poster] 裁剪失败，使用原图并交给导出的 cover 裁切', error.errMsg);
          resolve(tempFilePath);
        },
      });
    });
  },

  replacePhoto() {
    void this.pickPhoto('album');
  },

  removePhoto() {
    removeDayPhoto(this.data.dateKey);
    this.setData({ photo: null, photoNotice: '' });
    wx.showToast({ title: '已移除配图', icon: 'none' });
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
          // 判定顺序见 utils/save-failure.ts：未配置指引 → 隐私未同意 → 相册被拒 → 取消
          const failure = classifySaveFailure(error.errMsg);
          if (failure === 'UNKNOWN') {
            reject(new Error('保存到相册失败，请检查相册权限后重试。'));
            return;
          }
          reject(new Error(failure));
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

  showPhotoPermissionGuide(source: 'album' | 'camera') {
    this.setData({ exporting: false, photoBusy: false });
    const target = source === 'camera' ? '相机' : '相册';
    wx.showModal({
      title: `需要${target}权限`,
      content: `选择配图需要访问${target}。请在设置中允许后重试。`,
      confirmText: '去设置',
      cancelText: '稍后',
      success: (res) => {
        if (res.confirm) {
          wx.openSetting({});
        }
      },
    });
  },

  /**
   * 隐私被拒：不再跳「去设置」（设置页里没有隐私协议开关），
   * 只给「查看指引」并提示可用的替代出口。
   */
  showPrivacyGuide(actionHint = '') {
    this.setData({ exporting: false, photoBusy: false });
    wx.showModal({
      title: '需要同意隐私授权',
      content: `${actionHint}需要先同意《隐私保护指引》。你也可以先用「复制成绩文案」，或直接把小程序转发出去。`,
      confirmText: '查看指引',
      cancelText: '稍后',
      success: (res) => {
        if (res.confirm) {
          wx.openPrivacyContract({});
        }
      },
    });
  },

  /** 指引未配置/未生效是开发期错误：只记日志 + 中性提示，不引导用户去设置页 */
  showPrivacyConfigError() {
    // eslint-disable-next-line no-console -- 开发期错误要留一条可检索的日志
    console.error(
      '[poster] 隐私保护指引未配置或未生效，保存到相册不可用。请检查公众平台「用户隐私保护指引」。',
    );
    this.setData({ exportError: '保存功能暂不可用，请稍后重试。' });
    wx.nextTick(() => {
      wx.pageScrollTo({ selector: '#export-error', duration: 300 });
    });
  },

  /** 记录本次失败原因，供自动化验收读取，UI 不使用 */
  recordSaveFailure(failure: SaveFailure) {
    this.setData({ exporting: false, saveFailure: failure });
  },

  /** 四类已知失败各走一条降级路径，隐私类不会再被送去相册设置页 */
  handleSaveFailure(failure: AlbumSaveFailure) {
    this.recordSaveFailure(failure);
    if (failure === 'PRIVACY_DENIED') {
      this.showPrivacyGuide('保存到相册前，');
      return;
    }
    if (failure === 'PRIVACY_NOT_CONFIGURED') {
      this.showPrivacyConfigError();
      return;
    }
    if (failure === 'ALBUM_DENIED') {
      this.showPermissionGuide();
      return;
    }
    wx.showToast({ title: '已取消保存', icon: 'none' });
  },

  /** 供自动化验收读取导出结果，UI 不使用 */
  getExportPreview(): string {
    const filePath = this.data.lastExportPath;
    if (!filePath) {
      throw new Error('还没有导出结果');
    }
    return String(wx.getFileSystemManager().readFileSync(filePath, 'base64'));
  },

  /**
   * 供自动化验收注入一张配图：写到本地用户目录并返回路径。
   * 落盘与记录链路由后续的「从相册选择」按钮继续走，测试里用 mock 把
   * `chooseMedia` / `cropImage` 指回这个文件。
   */
  stagePhotoFixture(base64: string): string {
    const dir = `${wx.env.USER_DATA_PATH}/photos`;
    try {
      wx.getFileSystemManager().mkdirSync(dir, true);
    } catch (_error) {
      // 目录已存在
    }
    const filePath = `${dir}/fixture-${Date.now()}.png`;
    wx.getFileSystemManager().writeFileSync(filePath, base64, 'base64');
    return filePath;
  },

  async savePoster() {
    if (this.data.exporting || !this.data.hasRun) {
      return;
    }
    this.setData({
      exporting: true,
      exportError: '',
      lastExportPath: '',
      photoNotice: '',
      saveFailure: '',
    });

    // 授权前置：用户拒绝隐私就直接停链，不白跑一次绘制，也不去相册设置页找不存在的开关
    const privacy = await ensurePrivacyAuthorize();
    if (privacy === 'denied') {
      this.handleSaveFailure('PRIVACY_DENIED');
      return;
    }
    if (privacy === 'unconfigured') {
      this.handleSaveFailure('PRIVACY_NOT_CONFIGURED');
      return;
    }

    try {
      const canvas = await this.getPosterCanvas();
      const model = {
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
        photo: this.data.photo ? this.data.photo.path : null,
        track: this.data.run ? this.data.run.track : null,
      };

      const drawResult = await drawPoster(canvas, model);
      if (drawResult.photoError) {
        // 配图读不出来：重画无图版式，绝不导出白图
        await drawPoster(canvas, { ...model, photo: null });
        this.setData({ photoNotice: '配图加载失败，已按无图版式导出。' });
        wx.showToast({ title: '配图加载失败，已用无图版式', icon: 'none' });
      }

      const filePath = await this.canvasToFile(canvas);
      this.setData({ lastExportPath: filePath });
      await this.saveToAlbum(filePath);
      this.setData({ exporting: false });
      wx.showToast({ title: '已保存到相册', icon: 'success' });
    } catch (error) {
      const message = error instanceof Error ? error.message : '';
      if (isAlbumSaveFailure(message)) {
        this.handleSaveFailure(message);
        return;
      }
      this.recordSaveFailure('EXPORT_FAILED');
      this.setData({ exportError: message || '保存失败，请重试。' });
      wx.showToast({ title: '保存失败', icon: 'none' });
      wx.nextTick(() => {
        wx.pageScrollTo({ selector: '#export-error', duration: 300 });
      });
    }
  },

  copyCaption() {
    const caption = `ROTD ${this.data.distance} km｜${this.data.duration}｜配速 ${this.data.pace}｜${this.data.routeName}`;
    wx.setClipboardData({ data: caption });
  },

  goEdit() {
    wx.navigateTo({ url: `/pages/run-edit/run-edit?date=${this.data.dateKey}` });
  },

  onShareAppMessage() {
    return {
      title: this.data.hasRun
        ? `今日 ${this.data.distance} km · ${this.data.duration} · 配速 ${this.data.pace}`
        : 'ROTD · 记录今天的跑量',
      path: '/pages/index/index',
    };
  },
});
