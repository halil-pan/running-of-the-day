import type { GearCategory, GearItem, RunRecord } from '../models/index';
import { todayKey } from '../utils/date';

export const GEAR_CATEGORY_ORDER: GearCategory[] = ['shoes', 'apparel', 'accessory'];

export const GEAR_CATEGORY_ACCENT: Record<GearCategory, string> = {
  shoes: '#E0C28F',
  apparel: '#38BDF8',
  accessory: '#D8A58C',
};

export const DEMO_GEAR: GearItem[] = [
  {
    id: 'gear-vaporfly',
    name: 'Vaporfly 3',
    brand: 'Nike',
    category: 'shoes',
    accent: '#E0C28F',
  },
  {
    id: 'gear-van-cortlandt',
    name: 'Van Cortlandt Singlet',
    brand: 'Tracksmith',
    category: 'apparel',
    accent: '#38BDF8',
  },
  {
    id: 'gear-forerunner',
    name: 'Forerunner 965',
    brand: 'Garmin',
    category: 'accessory',
    accent: '#D8A58C',
  },
  {
    id: 'gear-aeroswift',
    name: 'Aeroswift Shorts',
    brand: 'Nike',
    category: 'apparel',
    accent: '#8AA9BC',
  },
  {
    id: 'gear-gocap',
    name: 'GOCap',
    brand: 'Ciele',
    category: 'accessory',
    accent: '#E0C28F',
  },
];

export const DEMO_GEAR_IDS = ['gear-vaporfly', 'gear-van-cortlandt', 'gear-forerunner'];

export function buildDemoRun(date = todayKey()): RunRecord {
  return {
    date,
    distanceKm: 10.24,
    durationSec: 3096,
    startedAt: '06:32',
    routeName: '滨江绿道 · 北岸折返',
    feeling: 4,
    note: '风很轻，最后两公里提了点速。',
    isDemo: true,
  };
}
