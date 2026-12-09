import type { GearItem, RunRecord } from '../../models/index';
import { clearDemoData, getDayEntry, getGearLibrary } from '../../services/storage';
import { formatDateCn, issueNumber, todayKey, weekdayCn } from '../../utils/date';
import {
  FEELING_LABELS,
  calculatePace,
  formatDistance,
  formatDurationClock,
  formatPace,
} from '../../utils/format';

interface HomeData {
  version: string;
  dateKey: string;
  dateCn: string;
  weekday: string;
  issue: string;
  hasRun: boolean;
  hasDemo: boolean;
  distance: string;
  distanceSize: number;
  duration: string;
  pace: string;
  startingTime: string;
  routeName: string;
  feeling: string;
  note: string;
  gear: GearItem[];
  run: RunRecord | null;
}

function heroDistanceSize(label: string): number {
  if (label.length >= 6) {
    return 118;
  }
  if (label.length === 5) {
    return 140;
  }
  return 164;
}

Page({
  data: {
    version: '0.1.0',
    dateKey: '',
    dateCn: '',
    weekday: '',
    issue: '',
    hasRun: false,
    hasDemo: false,
    distance: '00.00',
    distanceSize: 164,
    duration: '00:00',
    pace: '--\'--"',
    startingTime: '--:--',
    routeName: '',
    feeling: '',
    note: '',
    gear: [],
    run: null,
  } as HomeData,

  onLoad() {
    const app = getApp<IAppOption>();
    this.setData({ version: app.globalData.version });
  },

  onShow() {
    this.loadToday();
  },

  loadToday() {
    const dateKey = todayKey();
    const entry = getDayEntry(dateKey);
    const library = getGearLibrary();
    const gear = entry.gearIds
      .map((id) => library.find((item) => item.id === id))
      .filter((item): item is GearItem => Boolean(item));
    const run = entry.run;

    this.setData({
      dateKey,
      dateCn: formatDateCn(dateKey),
      weekday: weekdayCn(dateKey),
      issue: issueNumber(dateKey),
      hasRun: Boolean(run),
      hasDemo: Boolean(run?.isDemo),
      run,
      gear,
      distance: run ? formatDistance(run.distanceKm) : '00.00',
      distanceSize: run ? heroDistanceSize(formatDistance(run.distanceKm)) : 164,
      duration: run ? formatDurationClock(run.durationSec) : '00:00',
      pace: run ? formatPace(calculatePace(run.distanceKm, run.durationSec)) : '--\'--"',
      startingTime: run?.startedAt || '--:--',
      routeName: run?.routeName || '',
      feeling: run ? FEELING_LABELS[run.feeling] : '',
      note: run?.note || '',
    });
  },

  openEdit() {
    wx.navigateTo({ url: `/pages/run-edit/run-edit?date=${this.data.dateKey}` });
  },

  openGear() {
    wx.navigateTo({ url: `/pages/gear/gear?date=${this.data.dateKey}` });
  },

  openGearManage() {
    wx.navigateTo({ url: '/pages/gear-manage/gear-manage' });
  },

  openPoster() {
    if (!this.data.hasRun) {
      this.openEdit();
      return;
    }
    wx.navigateTo({ url: `/pages/poster/poster?date=${this.data.dateKey}` });
  },

  clearDemo() {
    wx.showModal({
      title: '清空示例数据？',
      content: '会清空今天的记录和示例装备，回到首次使用的样子。你自己录入的装备会保留。',
      confirmText: '清空',
      confirmColor: '#C2410C',
      success: (res) => {
        if (!res.confirm) {
          return;
        }
        clearDemoData(this.data.dateKey);
        this.loadToday();
        wx.showToast({ title: '已清空', icon: 'none' });
      },
    });
  },

  onShareAppMessage() {
    return {
      title: this.data.hasRun
        ? `今日跑了 ${this.data.distance} km，来看看我的跑步日报`
        : '记录今天的跑步，生成一张跑步日报',
      path: '/pages/index/index',
    };
  },
});
