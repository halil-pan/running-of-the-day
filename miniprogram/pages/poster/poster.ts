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
    this.setData({ template, exportError: '' });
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

  savePoster() {
    if (this.data.exporting) {
      return;
    }
    this.setData({ exporting: true, exportError: '' });
    setTimeout(() => {
      this.setData({
        exporting: false,
        exportError:
          '当前原型还没有接入 Canvas 渲染与相册写入。这是预期的导出失败状态，下一阶段会补上真实导出。',
      });
      wx.showToast({ title: '导出失败', icon: 'none' });
      wx.nextTick(() => {
        wx.pageScrollTo({ selector: '#export-error', duration: 300 });
      });
    }, 900);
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
