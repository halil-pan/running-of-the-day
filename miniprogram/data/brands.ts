import type { BrandEntry, GearItem } from '../models/index';

/** Logo 资产目录（相对小程序包根 `miniprogram/`） */
export const BRAND_LOGO_DIR = '/assets/brands';

/**
 * 品牌库。`logo` 为空字符串表示暂未收录，界面上回退到色点 + 品牌首字母。
 *
 * 首批 11 个品牌的 Logo 都是本项目自绘的单色占位标记，不是官方商标；
 * 来源与许可见 `miniprogram/assets/brands/LICENSE.md`。拿到授权后只需要
 * 替换同名 PNG，页面与海报不用改。
 */
export const BRANDS: BrandEntry[] = [
  { id: 'nike', name: 'Nike', aliases: ['nike', '耐克'], logo: 'nike.png' },
  { id: 'adidas', name: 'adidas', aliases: ['adidas', '阿迪达斯', 'adi'], logo: 'adidas.png' },
  { id: 'asics', name: 'ASICS', aliases: ['asics', '亚瑟士'], logo: 'asics.png' },
  { id: 'hoka', name: 'HOKA', aliases: ['hoka', 'hoka one one', '霍卡'], logo: 'hoka.png' },
  { id: 'saucony', name: 'Saucony', aliases: ['saucony', '索康尼'], logo: 'saucony.png' },
  {
    id: 'new-balance',
    name: 'New Balance',
    aliases: ['new balance', 'newbalance', 'nb', '新百伦', '纽巴伦'],
    logo: 'new-balance.png',
  },
  { id: 'brooks', name: 'Brooks', aliases: ['brooks', '布鲁克斯'], logo: 'brooks.png' },
  { id: 'on', name: 'On', aliases: ['on', 'on running', '昂跑'], logo: 'on.png' },
  { id: 'lining', name: '李宁', aliases: ['李宁', 'li-ning', 'lining'], logo: 'lining.png' },
  { id: 'anta', name: '安踏', aliases: ['安踏', 'anta'], logo: 'anta.png' },
  { id: 'xtep', name: '特步', aliases: ['特步', 'xtep'], logo: 'xtep.png' },
];

/** 按 id、名称或别名匹配品牌，输入不需要大小写一致 */
export function findBrand(input: string): BrandEntry | undefined {
  const key = input.trim().toLowerCase();
  if (!key) {
    return undefined;
  }
  return BRANDS.find(
    (brand) =>
      brand.id === key ||
      brand.name.toLowerCase() === key ||
      brand.aliases.some((alias) => alias === key),
  );
}

export function findBrandById(brandId: string | undefined): BrandEntry | undefined {
  if (!brandId) {
    return undefined;
  }
  return BRANDS.find((brand) => brand.id === brandId);
}

/** 品牌 Logo 的小程序内绝对路径；未收录品牌返回空字符串 */
export function brandLogoPath(item: Pick<GearItem, 'brand' | 'brandId'>): string {
  const brand = findBrandById(item.brandId) ?? findBrand(item.brand);
  if (!brand || !brand.logo) {
    return '';
  }
  return `${BRAND_LOGO_DIR}/${brand.logo}`;
}

/** 无 Logo 时的首字母占位；中文品牌取第一个字 */
export function brandInitial(brand: string): string {
  const trimmed = brand.trim();
  if (!trimmed) {
    return '·';
  }
  return Array.from(trimmed)[0].toUpperCase();
}
