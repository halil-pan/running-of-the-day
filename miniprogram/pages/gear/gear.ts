import type { GearCategory, GearItem } from '../../models/index';
import {
  GEAR_CATEGORY_ACCENT,
  GEAR_CATEGORY_LABELS,
  GEAR_CATEGORY_ORDER,
} from '../../services/gear-schema';
import { findBrand } from '../../data/brands';
import { addGear, getDayEntry, getGearLibrary, saveGearSelection } from '../../services/storage';
import { todayKey } from '../../utils/date';

type InputEvent = WechatMiniprogram.CustomEvent<{ value: string }>;
type TapEvent = WechatMiniprogram.BaseEvent;

interface GearView extends GearItem {
  categoryLabel: string;
  selected: boolean;
}

interface GearGroup {
  category: GearCategory;
  label: string;
  items: GearView[];
}

interface CategoryOption {
  value: GearCategory;
  label: string;
}

interface GearData {
  dateKey: string;
  selected: GearView[];
  groups: GearGroup[];
  selectedCount: number;
  maxGear: number;
  showAddForm: boolean;
  newName: string;
  newBrand: string;
  newCategory: GearCategory;
  categories: CategoryOption[];
  addError: string;
}

const MAX_GEAR = 5;

function toView(item: GearItem, selectedIds: string[]): GearView {
  return {
    ...item,
    categoryLabel: GEAR_CATEGORY_LABELS[item.category],
    selected: selectedIds.includes(item.id),
  };
}

Page({
  data: {
    dateKey: '',
    selected: [],
    groups: [],
    selectedCount: 0,
    maxGear: MAX_GEAR,
    showAddForm: false,
    newName: '',
    newBrand: '',
    newCategory: 'shoes',
    categories: GEAR_CATEGORY_ORDER.map((value) => ({
      value,
      label: GEAR_CATEGORY_LABELS[value],
    })),
    addError: '',
  } as GearData,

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
    // 全库用于解析已选（含已归档），分组只用未归档的
    const library = getGearLibrary();
    const active = library.filter((item) => !item.archived);
    const selected = entry.gearIds
      .map((id) => library.find((item) => item.id === id))
      .filter((item): item is GearItem => Boolean(item))
      .map((item) => toView(item, entry.gearIds));
    const groups = GEAR_CATEGORY_ORDER.map((category) => {
      const items = active
        .filter((item) => item.category === category)
        .map((item) => toView(item, entry.gearIds));
      return {
        category,
        label: GEAR_CATEGORY_LABELS[category],
        items,
      };
    }).filter((group) => group.items.length > 0);

    this.setData({
      selected,
      groups,
      selectedCount: selected.length,
    });
  },

  persist(ids: string[]) {
    saveGearSelection(this.data.dateKey, ids);
    this.refresh();
  },

  toggleGear(event: TapEvent) {
    const id = String(event.currentTarget.dataset.id || '');
    if (!id) {
      return;
    }
    const current = this.data.selected.map((item) => item.id);
    if (current.includes(id)) {
      this.persist(current.filter((itemId) => itemId !== id));
      return;
    }
    if (current.length >= MAX_GEAR) {
      wx.showToast({ title: `最多选择 ${MAX_GEAR} 件`, icon: 'none' });
      return;
    }
    this.persist([...current, id]);
  },

  removeGear(event: TapEvent) {
    const id = String(event.currentTarget.dataset.id || '');
    this.persist(this.data.selected.filter((item) => item.id !== id).map((item) => item.id));
  },

  moveGear(event: TapEvent) {
    const index = Number(event.currentTarget.dataset.index);
    const direction = String(event.currentTarget.dataset.dir || '');
    const ids = this.data.selected.map((item) => item.id);
    const target = direction === 'up' ? index - 1 : index + 1;
    if (target < 0 || target >= ids.length) {
      return;
    }
    const next = [...ids];
    [next[index], next[target]] = [next[target], next[index]];
    this.persist(next);
  },

  toggleAddForm() {
    this.setData({
      showAddForm: !this.data.showAddForm,
      addError: '',
    });
  },

  onNameInput(event: InputEvent) {
    this.setData({ newName: event.detail.value, addError: '' });
  },

  onBrandInput(event: InputEvent) {
    this.setData({ newBrand: event.detail.value });
  },

  onCategoryTap(event: TapEvent) {
    const value = event.currentTarget.dataset.value as GearCategory;
    this.setData({ newCategory: value });
  },

  submitAdd() {
    const name = this.data.newName.trim();
    if (!name) {
      this.setData({ addError: '给装备起个名字' });
      return;
    }
    const brand = this.data.newBrand.trim() || '自有装备';
    const item = addGear({
      name,
      brand,
      brandId: findBrand(brand)?.id,
      category: this.data.newCategory,
      accent: GEAR_CATEGORY_ACCENT[this.data.newCategory],
    });

    const ids = this.data.selected.map((entry) => entry.id);
    const autoSelected = ids.length < MAX_GEAR;
    if (autoSelected) {
      ids.push(item.id);
    }
    saveGearSelection(this.data.dateKey, ids);

    this.setData({
      showAddForm: false,
      newName: '',
      newBrand: '',
      newCategory: 'shoes',
      addError: '',
    });
    this.refresh();
    wx.showToast({
      title: autoSelected ? '已加入并选中' : `已入库，今天最多 ${MAX_GEAR} 件`,
      icon: 'none',
    });
  },

  openManage() {
    wx.navigateTo({ url: '/pages/gear-manage/gear-manage' });
  },

  goNext() {
    const entry = getDayEntry(this.data.dateKey);
    if (!entry.run) {
      wx.showToast({ title: '先记录今天的跑步', icon: 'none' });
      setTimeout(() => {
        wx.redirectTo({ url: `/pages/run-edit/run-edit?date=${this.data.dateKey}` });
      }, 400);
      return;
    }
    wx.navigateTo({ url: `/pages/poster/poster?date=${this.data.dateKey}` });
  },
});
