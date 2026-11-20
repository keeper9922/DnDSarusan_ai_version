// Текущее состояние мира вычисляется из последствий событий (consequences).
// Статьи хранят состояние на начало игр, события — всё, что изменилось потом.
import { compareDates, type WorldDate } from './calendar';
import { published } from './content';

export interface Change {
  field: string;
  value: string | number | boolean;
  note?: string;
  event: { id: string; title: string; date: WorldDate };
}

let cache: Promise<Map<string, Change[]>> | undefined;

async function build(): Promise<Map<string, Change[]>> {
  const events = (await published('events')).sort((a, b) => compareDates(a.data.date, b.data.date));
  const changes = new Map<string, Change[]>();
  for (const event of events) {
    for (const c of event.data.consequences) {
      const list = changes.get(c.target) ?? [];
      list.push({
        field: c.field,
        value: c.value,
        note: c.note,
        event: { id: event.id, title: event.data.title, date: event.data.date },
      });
      changes.set(c.target, list);
    }
  }
  return changes;
}

export function getWorldState() {
  cache ??= build();
  return cache;
}

// История изменений сущности, например changesFor('npcs', 'example-npc').
export async function changesFor(collection: string, id: string): Promise<Change[]> {
  return (await getWorldState()).get(`${collection}/${id}`) ?? [];
}

// Текущее значение поля: последнее изменение или исходное значение.
export function current<T>(changes: Change[], field: string, initial: T): T | Change['value'] {
  const last = changes.filter((c) => c.field === field).at(-1);
  return last ? last.value : initial;
}
