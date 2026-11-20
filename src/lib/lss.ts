// Разбор листа персонажа, экспортированного из Long Story Short.
// Формат: https://longstoryshort.app/schema/v1/character.json
// Содержимое листа лежит в поле data в виде JSON-строки. Незнакомые или
// отсутствующие поля пропускаются, чтобы обновление формата не ломало сборку.

export interface SheetSummary {
  name?: string;
  level?: string;
  className?: string;
  subclass?: string;
  race?: string;
  background?: string;
  stats: { key: string; label: string; score: number; mod: string }[];
}

const STATS: [string, string][] = [
  ['str', 'СИЛ'],
  ['dex', 'ЛОВ'],
  ['con', 'ТЕЛ'],
  ['int', 'ИНТ'],
  ['wis', 'МДР'],
  ['cha', 'ХАР'],
];

type Json = Record<string, unknown>;

function unwrap(value: unknown): unknown {
  if (value && typeof value === 'object' && 'value' in value) return (value as Json).value;
  return value;
}

function text(source: Json | undefined, ...keys: string[]): string | undefined {
  if (!source) return undefined;
  for (const key of keys) {
    const value = unwrap(source[key]);
    if (typeof value === 'string' && value.trim()) return value.trim();
    if (typeof value === 'number') return String(value);
  }
  return undefined;
}

export function summarizeSheet(sheet: { data: string }): SheetSummary | undefined {
  let data: Json;
  try {
    data = JSON.parse(sheet.data);
  } catch {
    return undefined;
  }

  const info = data.info as Json | undefined;
  const stats = (data.stats ?? {}) as Record<string, Json | undefined>;

  return {
    name: text(data, 'name'),
    level: text(info, 'level'),
    className: text(info, 'charClass', 'class'),
    subclass: text(info, 'charSubclass', 'subclass'),
    race: text(info, 'race'),
    background: text(info, 'background'),
    stats: STATS.flatMap(([key, label]) => {
      const score = Number(unwrap(stats[key]?.score));
      if (!Number.isFinite(score)) return [];
      const mod = Math.floor((score - 10) / 2);
      return [{ key, label, score, mod: mod >= 0 ? `+${mod}` : String(mod) }];
    }),
  };
}
