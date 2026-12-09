import type { BrandEntry, GearCategory, GearItem } from '../../models/index';
import { BRANDS, brandInitial, brandLogoPath, findBrand } from '../../data/brands';
import {
  GEAR_CATEGORY_ACCENT,
  GEAR_CATEGORY_LABELS,
  GEAR_CATEGORY_ORDER,
} from '../../services/gear-schema';
import {
  addGear,
  archiveGear,
  getActiveGearLibrary,
  getGearLibrary,
  restoreGear,
  updateGear,
} from '../../services/storage';

type InputEvent = WechatMiniprogram.CustomEvent<{ value: string }>;
type TapEvent = WechatMiniprogram.BaseEvent;

interface GearRow extends GearItem {
  categoryLabel: string;
  logo: string;
  initial: string;
  archived: boolean;
}

interface GearGroup {
  category: GearCategory;
  label: string;
  count: number;
  items: GearRow[];
}

interface FormState {
  mode: 'add' | 'edit';
  id: string;
  name: string;
  brand: string;
  category: GearCategory;
}

interface CategoryOption {
  value: GearCategory;
  label: string;
}

interface ManageData {
  groups: GearGroup[];
  archivedItems: GearRow[];
  archivedCount: number;
  showArchived: boolean;
  showForm: boolean;
  total: number;
  form: FormState;
  formTitle: string;
  formError: string;
  formLogo: string;
  brandChips: BrandEntry[];
  categories: CategoryOption[];
}

const EMPTY_FORM: FormState = {
  mode: 'add',
  id: '',
  name: '',
  brand: '',
  category: 'shoes',
};

function toRow(item: GearItem): GearRow {
  return {
    ...item,
    categoryLabel: GEAR_CATEGORY_LABELS[item.category],
    logo: brandLogoPath(item),
    initial: brandInitial(item.brand),
    archived: Boolean(item.archived),
  };
}

Page({
  data: {
    groups: [],
    archivedItems: [],
    archivedCount: 0,
    showArchived: false,
    showForm: false,
    total: 0,
    form: { ...EMPTY_FORM },
    formTitle: '新增装备',
    formError: '',
    formLogo: '',
    brandChips: BRANDS,
    categories: GEAR_CATEGORY_ORDER.map((value) => ({
      value,
      label: GEAR_CATEGORY_LABELS[value],
    })),
  } as ManageData,

  onShow() {
    this.refresh();
  },

  refresh() {
    const library = getGearLibrary();
    const active = getActiveGearLibrary();
    const archived = library.filter((item) => item.archived).map(toRow);
    const groups = GEAR_CATEGORY_ORDER.map((category) => {
      const items = active.filter((item) => item.category === category).map(toRow);
      return {
        category,
        label: GEAR_CATEGORY_LABELS[category],
        count: items.length,
        items,
      };
    }).filter((group) => group.items.length > 0);

    this.setData({
      groups,
      archivedItems: archived,
      archivedCount: archived.length,
      total: active.length,
    });
  },

  openAdd() {
    this.setData({
      showForm: true,
      form: { ...EMPTY_FORM },
      formTitle: '新增装备',
      formError: '',
      formLogo: '',
    });
  },

  openEdit(event: TapEvent) {
    const id = String(event.currentTarget.dataset.id || '');
    const item = getGearLibrary().find((entry) => entry.id === id);
    if (!item) {
      return;
    }
    this.setData({
      showForm: true,
      form: {
        mode: 'edit',
        id: item.id,
        name: item.name,
        brand: item.brand,
        category: item.category,
      },
      formTitle: '编辑装备',
      formError: '',
      formLogo: brandLogoPath(item),
    });
  },

  closeForm() {
    this.setData({
      showForm: false,
      form: { ...EMPTY_FORM },
      formTitle: '新增装备',
      formError: '',
      formLogo: '',
    });
  },

  onNameInput(event: InputEvent) {
    this.setData({ 'form.name': event.detail.value, formError: '' });
  },

  onBrandInput(event: InputEvent) {
    const brand = event.detail.value;
    this.setData({ 'form.brand': brand, formLogo: logoPreview(brand) });
  },

  onBrandChip(event: TapEvent) {
    const brand = String(event.currentTarget.dataset.name || '');
    this.setData({ 'form.brand': brand, formLogo: logoPreview(brand) });
  },

  onCategoryTap(event: TapEvent) {
    const value = event.currentTarget.dataset.value as GearCategory;
    this.setData({ 'form.category': value });
  },

  submitForm() {
    const name = this.data.form.name.trim();
    if (!name) {
      this.setData({ formError: '给装备起个型号名，例如 Vaporfly 3' });
      return;
    }
    const brand = this.data.form.brand.trim() || '自有装备';
    const brandId = findBrand(brand)?.id;
    const category = this.data.form.category;

    if (this.data.form.mode === 'edit' && this.data.form.id) {
      updateGear(this.data.form.id, {
        name,
        brand,
        brandId: brandId ?? '',
        category,
        accent: GEAR_CATEGORY_ACCENT[category],
      });
      wx.showToast({ title: '已保存', icon: 'none' });
    } else {
      addGear({
        name,
        brand,
        brandId,
        category,
        accent: GEAR_CATEGORY_ACCENT[category],
      });
      wx.showToast({ title: '已加入装备库', icon: 'none' });
    }

    this.closeForm();
    this.refresh();
  },

  /** 删除 = 归档，历史海报继续可导出 */
  confirmArchive(event: TapEvent) {
    const id = String(event.currentTarget.dataset.id || '');
    const item = getGearLibrary().find((entry) => entry.id === id);
    if (!item) {
      return;
    }
    wx.showModal({
      title: '归档这件装备？',
      content: `${item.brand} ${item.name} 会从装备库列表里隐藏，已经用它生成的海报不受影响，之后也可以恢复。`,
      confirmText: '归档',
      confirmColor: '#C2410C',
      success: (res) => {
        if (!res.confirm) {
          return;
        }
        archiveGear(id);
        this.refresh();
        wx.showToast({ title: '已归档', icon: 'none' });
      },
    });
  },

  restoreItem(event: TapEvent) {
    const id = String(event.currentTarget.dataset.id || '');
    restoreGear(id);
    this.refresh();
  },

  toggleArchived() {
    this.setData({ showArchived: !this.data.showArchived });
  },

  goSelect() {
    wx.navigateTo({ url: '/pages/gear/gear' });
  },
});

function logoPreview(brand: string): string {
  return brandLogoPath({ brand, brandId: findBrand(brand)?.id });
}
