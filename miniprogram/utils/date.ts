const WEEKDAYS = ['周日', '周一', '周二', '周三', '周四', '周五', '周六'];

export function pad2(value: number): string {
  return value < 10 ? `0${value}` : String(value);
}

export function toDateKey(date: Date): string {
  return `${date.getFullYear()}-${pad2(date.getMonth() + 1)}-${pad2(date.getDate())}`;
}

export function parseDateKey(key: string): Date {
  const [year, month, day] = key.split('-').map((part) => Number(part));
  return new Date(year, month - 1, day);
}

export function todayKey(): string {
  return toDateKey(new Date());
}

export function formatDateCn(key: string): string {
  const date = parseDateKey(key);
  return `${date.getMonth() + 1}月${date.getDate()}日`;
}

export function formatDateSlash(key: string): string {
  const date = parseDateKey(key);
  return `${pad2(date.getMonth() + 1)}.${pad2(date.getDate())}`;
}

export function weekdayCn(key: string): string {
  return WEEKDAYS[parseDateKey(key).getDay()];
}

export function dayOfYear(key: string): number {
  const date = parseDateKey(key);
  const start = new Date(date.getFullYear(), 0, 1);
  return Math.floor((date.getTime() - start.getTime()) / 86400000) + 1;
}

export function issueNumber(key: string): string {
  return `NO.${String(dayOfYear(key)).padStart(3, '0')}`;
}
