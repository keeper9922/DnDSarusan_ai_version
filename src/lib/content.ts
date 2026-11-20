import { getCollection, getEntry, type CollectionKey, type CollectionEntry } from 'astro:content';
import { url } from './url';

export interface Link {
  href: string;
  title: string;
}

interface Ref {
  collection: string;
  id: string;
}

export function hrefFor(collection: string, id: string): string {
  if (collection === 'events') return url(`/timeline/#${id}`);
  return url(`/${collection}/${id}/`);
}

// Все записи коллекции, кроме черновиков (draft: true).
export async function published<C extends CollectionKey>(collection: C): Promise<CollectionEntry<C>[]> {
  const entries = await getCollection(collection);
  return entries.filter((entry) => !(entry.data as { draft?: boolean }).draft);
}

export function byTitle(a: { data: { title: string } }, b: { data: { title: string } }): number {
  return a.data.title.localeCompare(b.data.title, 'ru');
}

export async function resolveRef(ref: Ref | undefined): Promise<Link | undefined> {
  if (!ref) return undefined;
  const entry = await getEntry(ref.collection as CollectionKey, ref.id);
  if (!entry) return undefined;
  const data = entry.data as { title?: string };
  return { href: hrefFor(ref.collection, ref.id), title: data.title ?? ref.id };
}

export async function resolveRefs(refs: Ref[] = []): Promise<Link[]> {
  const links = await Promise.all(refs.map(resolveRef));
  return links.filter((link): link is Link => Boolean(link));
}

// Путь вида "npcs/example-npc" — так записываются цели в consequences.
export async function resolvePath(path: string): Promise<Link | undefined> {
  const [collection, ...rest] = path.split('/');
  return resolveRef({ collection, id: rest.join('/') });
}

export const refIds = (refs: Ref[] = []) => refs.map((ref) => ref.id);
