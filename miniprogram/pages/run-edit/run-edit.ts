import type { RunFeeling, RunRecord } from '../../models/index';
import { getDayEntry, saveRun } from '../../services/storage';
import { formatDateCn, todayKey, weekdayCn } from '../../utils/date';
import { FEELING_LABELS, calculatePace, formatPace, parsePositiveNumber } from '../../utils/format';

type InputEvent = WechatMiniprogram.CustomEvent<{ value: string }>;
type TapEvent = WechatMiniprogram.BaseEvent;

interface FeelingOption {
  value: RunFeeling;
  label: string;
}

interface EditData {
  dateKey: string;
  dateLabel: string;
  weekday: string;
  distanceInput: string;
  minutesInput: string;
  secondsInput: string;
  startedAt: string;
  routeName: string;
  feeling: RunFeeling;
  note: string;
  noteCount: number;
  paceLabel: string;
  isDemo: boolean;
  feelings: FeelingOption[];
  errors: {
    distance: string;
    duration: string;
    note: string;
  };
}

const FEELINGS: FeelingOption[] = [1, 2, 3, 4, 5].map((value) => ({
  value: value as RunFeeling,
  label: FEELING_LABELS[value as RunFeeling],
}));

function totalDuration(minutes: string, seconds: string): number {
  return parsePositiveNumber(minutes) * 60 + parsePositiveNumber(seconds);
}

function computePaceLabel(distance: string, minutes: string, seconds: string): string {
  const km = parsePositiveNumber(distance.replace(',', '.'));
  return formatPace(calculatePace(km, totalDuration(minutes, seconds)));
}

Page({
  data: {
    dateKey: '',
    dateLabel: '',
    weekday: '',
    distanceInput: '',
    minutesInput: '',
    secondsInput: '',
    startedAt: '06:30',
    routeName: '',
    feeling: 3,
    note: '',
    noteCount: 0,
    paceLabel: '--\'--"',
    isDemo: false,
    feelings: FEELINGS,
    errors: {
      distance: '',
      duration: '',
      note: '',
    },
  } as EditData,

  onLoad(options: Record<string, string | undefined>) {
    const dateKey = options.date || todayKey();
    const entry = getDayEntry(dateKey);
    const run = entry.run;
    const minutes = run ? Math.floor(run.durationSec / 60) : 0;
    const seconds = run ? run.durationSec % 60 : 0;

    this.setData({
      dateKey,
      dateLabel: formatDateCn(dateKey),
      weekday: weekdayCn(dateKey),
      distanceInput: run ? String(run.distanceKm) : '',
      minutesInput: run ? String(minutes) : '',
      secondsInput: run ? String(seconds) : '',
      startedAt: run?.startedAt || '06:30',
      routeName: run?.routeName || '',
      feeling: run?.feeling || 3,
      note: run?.note || '',
      noteCount: (run?.note || '').length,
      paceLabel: run ? formatPace(calculatePace(run.distanceKm, run.durationSec)) : '--\'--"',
      isDemo: Boolean(run?.isDemo),
    });
  },

  onDistanceInput(event: InputEvent) {
    const distanceInput = event.detail.value;
    this.setData({
      distanceInput,
      paceLabel: computePaceLabel(distanceInput, this.data.minutesInput, this.data.secondsInput),
      'errors.distance': '',
    });
  },

  onMinutesInput(event: InputEvent) {
    const minutesInput = event.detail.value;
    this.setData({
      minutesInput,
      paceLabel: computePaceLabel(this.data.distanceInput, minutesInput, this.data.secondsInput),
      'errors.duration': '',
    });
  },

  onSecondsInput(event: InputEvent) {
    const secondsInput = event.detail.value;
    this.setData({
      secondsInput,
      paceLabel: computePaceLabel(this.data.distanceInput, this.data.minutesInput, secondsInput),
      'errors.duration': '',
    });
  },

  onTimeChange(event: InputEvent) {
    this.setData({ startedAt: event.detail.value });
  },

  onRouteInput(event: InputEvent) {
    this.setData({ routeName: event.detail.value });
  },

  onNoteInput(event: InputEvent) {
    const note = event.detail.value;
    this.setData({
      note,
      noteCount: note.length,
      'errors.note': '',
    });
  },

  onFeelingTap(event: TapEvent) {
    const value = Number(event.currentTarget.dataset.value) as RunFeeling;
    if (value >= 1 && value <= 5) {
      this.setData({ feeling: value });
    }
  },

  save() {
    const distance = parsePositiveNumber(this.data.distanceInput.replace(',', '.'));
    const seconds = parsePositiveNumber(this.data.secondsInput);
    const durationSec = totalDuration(this.data.minutesInput, this.data.secondsInput);
    const errors = { distance: '', duration: '', note: '' };

    if (distance < 0.01 || distance > 100) {
      errors.distance = '请输入 0.01 - 100 之间的距离';
    }
    if (durationSec <= 0) {
      errors.duration = '请输入跑步时长';
    } else if (seconds >= 60) {
      errors.duration = '秒数需在 0 - 59 之间';
    } else if (durationSec > 86400) {
      errors.duration = '时长看起来不太对，请检查';
    }
    if (this.data.note.length > 60) {
      errors.note = '一句话最多 60 个字';
    }

    if (errors.distance || errors.duration || errors.note) {
      this.setData({ errors });
      return;
    }

    const run: RunRecord = {
      date: this.data.dateKey,
      distanceKm: Math.round(distance * 100) / 100,
      durationSec,
      startedAt: this.data.startedAt || '00:00',
      routeName: this.data.routeName.trim() || '未命名路线',
      feeling: this.data.feeling,
      note: this.data.note.trim().replace(/\s+/g, ' '),
      isDemo: false,
    };

    saveRun(this.data.dateKey, run);
    this.setData({ isDemo: false });
    wx.showToast({ title: '已保存', icon: 'success' });
    setTimeout(() => {
      wx.navigateTo({ url: `/pages/gear/gear?date=${this.data.dateKey}` });
    }, 300);
  },

  cancel() {
    wx.navigateBack({
      fail: () => {
        wx.reLaunch({ url: '/pages/index/index' });
      },
    });
  },
});
