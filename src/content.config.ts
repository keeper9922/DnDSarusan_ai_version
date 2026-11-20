// Схемы всех коллекций контента. Astro проверяет каждый файл в src/content
// по этим схемам при сборке, поэтому ошибка в frontmatter (например, ссылка
// на несуществующего NPC) остановит сборку, а не попадёт на сайт.
import { defineCollection, reference } from 'astro:content';
import { glob } from 'astro/loaders';
import { z } from 'astro/zod';

const md = (dir: string) => glob({ pattern: '**/*.{md,mdx}', base: `./src/content/${dir}` });

// Дата во внутриигровом календаре (см. src/data/calendar.json).
// Месяц и день необязательны: для древней истории часто известен только год.
const worldDate = z.object({
  year: z.number().int(),
  month: z.number().int().min(1).optional(),
  day: z.number().int().min(1).optional(),
});

// Кто из команд знает об этой записи. 'all' — общеизвестный факт мира;
// список кампаний — знание, которое есть только у этих команд.
const knownBy = z.union([z.literal('all'), z.array(reference('campaigns'))]).default('all');

const base = {
  title: z.string(),
  summary: z.string().optional(),
  image: z.string().optional(),
  tags: z.array(z.string()).default([]),
  knownBy,
  draft: z.boolean().default(false),
};

// Кампания = одна команда игроков со своей независимой игрой.
const campaigns = defineCollection({
  loader: md('campaigns'),
  schema: z.object({
    ...base,
    players: z.array(z.string()).default([]),
    status: z.enum(['active', 'paused', 'finished']).default('active'),
    startDate: worldDate.optional(),
    currentDate: worldDate.optional(),
    startLocation: reference('locations').optional(),
  }),
});

// Отчёты об игровых сессиях: sessions/<кампания>/<номер>.md
const sessions = defineCollection({
  loader: md('sessions'),
  schema: z.object({
    ...base,
    campaign: reference('campaigns'),
    number: z.number().int().positive(),
    playedOn: z.coerce.date().optional(),
    worldDate: worldDate.optional(),
    events: z.array(reference('events')).default([]),
  }),
});

// Изменение состояния мира, вызванное событием.
// Пример: { target: 'npcs/king-aldric', field: 'status', value: 'dead' }.
const consequence = z.object({
  target: z.string(),
  field: z.string(),
  value: z.union([z.string(), z.number(), z.boolean()]),
  note: z.string().optional(),
});

// Хронология. Каждое событие — отдельный файл.
const events = defineCollection({
  loader: md('events'),
  schema: z.object({
    ...base,
    date: worldDate,
    endDate: worldDate.optional(),
    // global — меняет мир для всех команд; regional — затрагивает регион;
    // campaign — важно только для одной команды.
    scope: z.enum(['global', 'regional', 'campaign']),
    // canon — часть истории мира до начала игр; party — вызвано игроками.
    origin: z.enum(['canon', 'party']).default('canon'),
    causedBy: z.array(reference('campaigns')).default([]),
    session: reference('sessions').optional(),
    locations: z.array(reference('locations')).default([]),
    factions: z.array(reference('factions')).default([]),
    npcs: z.array(reference('npcs')).default([]),
    consequences: z.array(consequence).default([]),
  }),
});

const npcs = defineCollection({
  loader: md('npcs'),
  schema: z.object({
    ...base,
    aliases: z.array(z.string()).default([]),
    race: z.string().optional(),
    // Состояние на момент начала игр. Текущее состояние вычисляется
    // из consequences событий (src/lib/world-state.ts).
    status: z.enum(['alive', 'dead', 'missing', 'unknown']).default('alive'),
    factions: z.array(reference('factions')).default([]),
    location: reference('locations').optional(),
    metBy: z.array(reference('campaigns')).default([]),
  }),
});

const factions = defineCollection({
  loader: md('factions'),
  schema: z.object({
    ...base,
    type: z.enum(['state', 'guild', 'religion', 'order', 'cult', 'clan', 'other']),
    leader: reference('npcs').optional(),
    headquarters: reference('locations').optional(),
    status: z.enum(['active', 'weakened', 'destroyed', 'hidden']).default('active'),
    relations: z
      .array(
        z.object({
          faction: reference('factions'),
          attitude: z.enum(['allied', 'friendly', 'neutral', 'hostile', 'war']),
        }),
      )
      .default([]),
  }),
});

// Иерархия: continent → region → settlement → landmark. Связь через parent.
const locations = defineCollection({
  loader: md('locations'),
  schema: z.object({
    ...base,
    type: z.enum([
      'continent', 'ocean', 'island', 'region', 'state',
      'city', 'settlement', 'forest', 'landmark', 'dungeon', 'plane',
    ]),
    parent: reference('locations').optional(),
    controlledBy: reference('factions').optional(),
    // Координаты на карте мира в пикселях исходного изображения (Leaflet CRS.Simple).
    map: z
      .object({
        x: z.number(),
        y: z.number(),
        minZoom: z.number().int().optional(),
      })
      .optional(),
  }),
});

// Статьи об истории мира: космология, религии, расы, магия, эпохи.
const world = defineCollection({
  loader: md('world'),
  schema: z.object({
    ...base,
    category: z.enum([
      'concepts', 'rules', 'history', 'cosmology', 'politics', 'conflicts',
      'religion', 'races', 'magic', 'items', 'culture', 'other',
    ]),
    order: z.number().default(0),
  }),
});

// Божества пантеона.
const deities = defineCollection({
  loader: md('deities'),
  schema: z.object({
    ...base,
    rank: z.string(),
    domains: z.string(),
    symbol: z.string().optional(),
    order: z.number().default(0),
  }),
});

// Персонажи игроков. Тело файла — предыстория.
const characters = defineCollection({
  loader: md('characters'),
  schema: z.object({
    ...base,
    player: z.string(),
    campaign: reference('campaigns'),
    status: z.enum(['active', 'retired', 'dead']).default('active'),
    race: z.string().optional(),
    class: z.string().optional(),
    origin: reference('locations').optional(),
    // JSON, экспортированный из Long Story Short ("Мои персонажи" → .json).
    sheet: reference('lssSheets').optional(),
    // id листа на longstoryshort.app — для ссылки и будущего встраивания.
    lssId: z.string().optional(),
  }),
});

// Экспорт листа из Long Story Short. Поле data — JSON-строка с содержимым
// листа; её формат описан схемой longstoryshort.app/schema/v1/character.json.
const lssSheets = defineCollection({
  loader: glob({ pattern: '**/*.json', base: './src/data/lss' }),
  schema: z.looseObject({
    jsonType: z.literal('character'),
    version: z.union([z.string(), z.number()]),
    edition: z.string().optional(),
    data: z.string(),
  }),
});

export const collections = {
  campaigns, sessions, events, npcs, factions, locations, world, deities, characters, lssSheets,
};
