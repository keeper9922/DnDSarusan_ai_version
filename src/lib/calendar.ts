import calendar from '../data/calendar.json';

export interface WorldDate {
  year: number;
  month?: number;
  day?: number;
}

// Числовой ключ для сортировки. Работает и для отрицательных лет.
export function dateKey(date: WorldDate): number {
  return date.year * 10000 + (date.month ?? 0) * 100 + (date.day ?? 0);
}

export function compareDates(a: WorldDate, b: WorldDate): number {
  return dateKey(a) - dateKey(b);
}

export function eraOf(year: number) {
  const eras = [...calendar.eras].sort((a, b) => b.startYear - a.startYear);
  return eras.find((era) => year >= era.startYear) ?? eras[eras.length - 1];
}

export function formatWorldDate(date: WorldDate, withEra = false): string {
  const parts: string[] = [];
  if (date.day) parts.push(String(date.day));
  if (date.month) parts.push(calendar.months[date.month - 1]?.name ?? `месяц ${date.month}`);
  parts.push(`${date.year} г.`);
  let text = parts.join(' ');
  if (withEra) text += `, ${eraOf(date.year).name}`;
  return text;
}

export function formatRange(start: WorldDate, end?: WorldDate): string {
  return end ? `${formatWorldDate(start)} — ${formatWorldDate(end)}` : formatWorldDate(start);
}
