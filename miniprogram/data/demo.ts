import type { GearItem, RunRecord } from '../models/index';
import { todayKey } from '../utils/date';

export const DEMO_GEAR: GearItem[] = [
  {
    id: 'gear-vaporfly',
    name: 'Vaporfly 3',
    brand: 'Nike',
    brandId: 'nike',
    category: 'shoes',
    accent: '#E0C28F',
  },
  {
    id: 'gear-adizero',
    name: 'Adizero Adios Pro 4',
    brand: 'adidas',
    brandId: 'adidas',
    category: 'shoes',
    accent: '#8AA9BC',
  },
  {
    id: 'gear-aeroswift',
    name: 'Aeroswift Singlet',
    brand: 'Nike',
    brandId: 'nike',
    category: 'top',
    accent: '#38BDF8',
  },
  {
    id: 'gear-gocap',
    name: 'GOCap',
    brand: 'Ciele',
    category: 'hat',
    accent: '#D8A58C',
  },
  {
    id: 'gear-forerunner',
    name: 'Forerunner 965',
    brand: 'Garmin',
    category: 'other',
    accent: '#A5B2BB',
  },
];

export const DEMO_GEAR_IDS = ['gear-vaporfly', 'gear-adizero', 'gear-gocap'];

/** 示例数据的装备 id，用于「清空示例」时把示例装备一起清掉 */
export const DEMO_GEAR_ID_SET = DEMO_GEAR.map((item) => item.id);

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
