import type { RunFeeling, RunMetrics, RunRecord, TrackShape } from '../../models/index';
import { getDayEntry, saveRun } from '../../services/storage';
import {
  FIT_MAX_BYTES,
  appendTrackMissing,
  isSummaryWritable,
  summarizeFit,
  type FitImportSummary,
} from '../../services/fit-import';
import { FitError, parseFit } from '../../services/fit-reader';
import { buildTrackShape } from '../../services/track';
import { formatDateCn, todayKey, weekdayCn } from '../../utils/date';
import {
  FEELING_LABELS,
  calculatePace,
  formatDurationClock,
  formatPace,
  parsePositiveNumber,
} from '../../utils/format';

type InputEvent = WechatMiniprogram.CustomEvent<{ value: string }>;
type TapEvent = WechatMiniprogram.BaseEvent;

interface FeelingOption {
  value: RunFeeling;
  label: string;
}

interface FitCell {
  label: string;
  value: string;
}

interface FitResult extends FitImportSummary {
  track: TrackShape | null;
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
  fitBusy: boolean;
  fitError: string;
  fitFileName: string;
  fitCells: FitCell[];
  fitMissing: string;
  fitSummary: FitResult | null;
  track: TrackShape | null;
  metrics: RunMetrics | null;
  trackLabel: string;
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

function fitCells(summary: FitResult): FitCell[] {
  const cells: FitCell[] = [
    {
      label: '距离',
      value: summary.distanceKm === null ? '—' : `${summary.distanceKm.toFixed(2)} km`,
    },
    {
      label: '时长',
      value: summary.durationSec === null ? '—' : formatDurationClock(summary.durationSec),
    },
    { label: '配速', value: formatPace(summary.paceSecPerKm ?? 0) },
    { label: '开始', value: summary.startedAt ?? '—' },
    {
      label: '轨迹',
      value: summary.track ? `${summary.track.points.length} 点` : '无',
    },
  ];
  if (summary.avgHeartRate !== null) {
    cells.push({ label: '平均心率', value: `${summary.avgHeartRate} bpm` });
  }
  if (summary.avgCadence !== null) {
    cells.push({ label: '平均步频', value: `${summary.avgCadence}` });
  }
  if (summary.calories !== null) {
    cells.push({ label: '卡路里', value: `${summary.calories} kcal` });
  }
  return cells;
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
    fitBusy: false,
    fitError: '',
    fitFileName: '',
    fitCells: [],
    fitMissing: '',
    fitSummary: null,
    track: null,
    metrics: null,
    trackLabel: '',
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
    const track = run?.track ?? null;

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
      track,
      metrics: run?.metrics ?? null,
      trackLabel: track ? `真实轨迹 ${track.points.length} 点` : '',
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

  /** 入口：wx.chooseMessageFile（type: 'file'，extension: ['fit']） */
  importFit() {
    void this.parseFitFile();
  },

  async parseFitFile() {
    if (this.data.fitBusy) {
      return;
    }
    this.setData({ fitBusy: true, fitError: '', fitSummary: null, fitCells: [], fitMissing: '' });

    let tempFilePath = '';
    try {
      const file = await this.chooseFitFile();
      tempFilePath = file.path;
      if (!file.name.toLowerCase().endsWith('.fit')) {
        throw new Error('请选择 .fit 文件。开发者工具不会按扩展名过滤，需要在代码里再校验一次。');
      }
      if (file.size > FIT_MAX_BYTES) {
        throw new Error('文件超过 5MB，请在运动 App 里导出精简版本后再试。');
      }

      const buffer = await this.readFitFile(file.path);
      const fit = parseFit(buffer);
      const summary = summarizeFit(fit, {
        // 文件里没有 local_timestamp 时，用设备时区还原开始时间
        deviceOffsetSec: -new Date().getTimezoneOffset() * 60,
      });
      const track = buildTrackShape(summary.positions);
      const result: FitResult = { ...summary, track };

      if (summary.distanceKm === null && summary.durationSec === null) {
        throw new Error('文件里没有距离和时长，请换一个包含运动数据的 FIT 文件。');
      }

      const missing = appendTrackMissing(summary.missingFields, track);
      this.setData({
        fitBusy: false,
        fitFileName: file.name,
        fitSummary: result,
        fitCells: fitCells(result),
        fitMissing: missing.length ? `未包含：${missing.join('、')}，可以手动补充。` : '',
      });
    } catch (error) {
      if (error instanceof Error && error.message === 'FIT_CANCEL') {
        this.setData({ fitBusy: false });
        return;
      }
      const message =
        error instanceof FitError
          ? error.message
          : error instanceof Error
            ? error.message
            : '解析失败，请换一个 FIT 文件。';
      this.setData({ fitBusy: false, fitError: message });
    } finally {
      // 文件只读一次：解析完立即删除临时文件（隐私要求，见 issue #6）
      if (tempFilePath) {
        wx.getFileSystemManager().unlink({
          filePath: tempFilePath,
          fail: () => {
            // 临时文件可能已被系统回收
          },
        });
      }
    }
  },

  chooseFitFile(): Promise<{ name: string; path: string; size: number }> {
    return new Promise((resolve, reject) => {
      wx.chooseMessageFile({
        count: 1,
        type: 'file',
        extension: ['fit'],
        success: (res) => {
          const file = res.tempFiles && res.tempFiles[0];
          if (!file || !file.path) {
            reject(new Error('没有拿到文件，请重试。'));
            return;
          }
          resolve({ name: file.name || '', path: file.path, size: file.size || 0 });
        },
        fail: (error) => {
          const message = (error.errMsg || '').toLowerCase();
          if (message.includes('cancel')) {
            reject(new Error('FIT_CANCEL'));
            return;
          }
          reject(new Error('打开文件选择器失败，请重试。'));
        },
      });
    });
  },

  readFitFile(filePath: string): Promise<ArrayBuffer> {
    return new Promise((resolve, reject) => {
      wx.getFileSystemManager().readFile({
        filePath,
        success: (res) => {
          const data = res.data;
          if (data instanceof ArrayBuffer) {
            resolve(data);
            return;
          }
          reject(new Error('读取文件失败，请重新选择。'));
        },
        fail: () => reject(new Error('读取文件失败，请重新选择。')),
      });
    });
  },

  /** 用户确认：写入当天记录（同时回填表单，之后仍可手动修改） */
  applyFit() {
    const summary = this.data.fitSummary;
    if (!summary) {
      return;
    }
    if (
      !isSummaryWritable(summary) ||
      summary.distanceKm === null ||
      summary.durationSec === null
    ) {
      this.setData({
        fitError: '解析到的距离或时长超出可录入范围，请手动核对后填写。',
      });
      return;
    }

    const durationSec = Math.round(summary.durationSec);
    const minutesInput = String(Math.floor(durationSec / 60));
    const secondsInput = String(durationSec % 60);
    const distanceInput = summary.distanceKm.toFixed(2);
    const startedAt = summary.startedAt || this.data.startedAt;
    const track = summary.track ?? this.data.track;

    const metrics: RunMetrics = {};
    if (summary.avgHeartRate !== null) {
      metrics.avgHeartRate = summary.avgHeartRate;
    }
    if (summary.avgCadence !== null) {
      metrics.cadence = summary.avgCadence;
    }
    if (summary.calories !== null) {
      metrics.calories = summary.calories;
    }

    const run: RunRecord = {
      date: this.data.dateKey,
      distanceKm: summary.distanceKm,
      durationSec,
      startedAt,
      routeName: this.data.routeName.trim() || '未命名路线',
      feeling: this.data.feeling,
      note: this.data.note.trim().replace(/\s+/g, ' '),
      isDemo: false,
      ...(track ? { track } : {}),
      ...(Object.keys(metrics).length > 0 ? { metrics } : {}),
    };

    saveRun(this.data.dateKey, run);
    this.setData({
      distanceInput,
      minutesInput,
      secondsInput,
      startedAt,
      paceLabel: computePaceLabel(distanceInput, minutesInput, secondsInput),
      isDemo: false,
      track: track ?? null,
      metrics: Object.keys(metrics).length > 0 ? metrics : null,
      trackLabel: track ? `真实轨迹 ${track.points.length} 点` : '',
      fitSummary: null,
      fitCells: [],
      fitMissing: '',
      fitError: '',
      'errors.distance': '',
      'errors.duration': '',
    });
    wx.showToast({ title: '已写入当天记录', icon: 'success' });
  },

  /**
   * 供自动化验收注入一个 FIT 文件：写进本地用户目录并返回路径。
   * 测试里把 `chooseMessageFile` mock 到这个路径，走完整的解析 / 落库 / 清理链路。
   */
  stageFitFixture(base64: string): string {
    const filePath = `${wx.env.USER_DATA_PATH}/fixture-${Date.now()}.fit`;
    wx.getFileSystemManager().writeFileSync(filePath, base64, 'base64');
    return filePath;
  },

  /** 供自动化验收确认临时文件已清理，UI 不使用 */
  fileExists(filePath: string): boolean {
    try {
      wx.getFileSystemManager().accessSync(filePath);
      return true;
    } catch (_error) {
      return false;
    }
  },

  dismissFit() {
    this.setData({ fitSummary: null, fitCells: [], fitMissing: '', fitError: '' });
  },

  clearTrack() {
    this.setData({ track: null, metrics: null, trackLabel: '' });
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
      ...(this.data.track ? { track: this.data.track } : {}),
      ...(this.data.metrics ? { metrics: this.data.metrics } : {}),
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
