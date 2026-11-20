// Подписи для значений из схем контента и описание разделов сайта.

export type Tone = 'success' | 'warning' | 'error' | 'neutral';

export const sections = [
  { key: 'world', href: '/world/', label: 'История', description: 'Космология, эпохи, религии и народы мира.' },
  { key: 'locations', href: '/locations/', label: 'География', description: 'Континенты, регионы, города и подземелья.' },
  { key: 'map', href: '/map/', label: 'Карта', description: 'Интерактивная карта мира.' },
  { key: 'factions', href: '/factions/', label: 'Фракции', description: 'Государства, гильдии, ордены и культы.' },
  { key: 'npcs', href: '/npcs/', label: 'Персонажи', description: 'Неигровые персонажи мира.' },
  { key: 'deities', href: '/deities/', label: 'Боги', description: 'Пантеон, ранги и домены божеств.' },
  { key: 'timeline', href: '/timeline/', label: 'Хронология', description: 'События мира и последствия действий команд.' },
  { key: 'campaigns', href: '/campaigns/', label: 'Кампании', description: 'Команды игроков и отчёты о сессиях.' },
  { key: 'characters', href: '/characters/', label: 'Герои', description: 'Персонажи игроков и их предыстории.' },
] as const;

// Меню в шапке сайта. Пункт с items — выпадающий список, с href — обычная ссылка.
// Карточки разделов на главной странице берутся из sections выше и от меню не зависят.
export interface NavLink {
  label: string;
  href: string;
}

export interface NavItem {
  label: string;
  href?: string;
  items?: NavLink[];
  // Выделенный пункт со значком — заметен среди остальных.
  icon?: 'player';
}

export const navigation: NavItem[] = [
  {
    label: 'Игроку',
    icon: 'player',
    items: [
      { label: 'Введение', href: '/world/ponyatiya/' },
      { label: 'Создание персонажей', href: '/world/sozdanie-personazhey/' },
    ],
  },
  {
    label: 'Лор',
    items: [
      { label: 'Государства и организации', href: '/world/putevoditel/' },
      { label: 'География', href: '/locations/' },
      { label: 'Фракции', href: '/factions/' },
      { label: 'Персонажи', href: '/npcs/' },
    ],
  },
  {
    label: 'Религии',
    items: [
      { label: 'Боги', href: '/deities/' },
      { label: 'Домены', href: '/world/domeny/' },
    ],
  },
  { label: 'Хронология', href: '/timeline/' },
  { label: 'Карта', href: '/map/' },
  {
    label: 'Кампании',
    items: [
      { label: 'Кампании', href: '/campaigns/' },
      { label: 'Герои', href: '/characters/' },
    ],
  },
];

type Badged =Record<string, [string, Tone]>;

export const npcStatus: Badged = {
  alive: ['Жив', 'success'],
  dead: ['Мёртв', 'error'],
  missing: ['Пропал', 'warning'],
  unknown: ['Неизвестно', 'neutral'],
};

export const factionStatus: Badged = {
  active: ['Действует', 'success'],
  weakened: ['Ослаблена', 'warning'],
  destroyed: ['Уничтожена', 'error'],
  hidden: ['Скрыта', 'neutral'],
};

export const campaignStatus: Badged = {
  active: ['Идёт', 'success'],
  paused: ['На паузе', 'warning'],
  finished: ['Завершена', 'neutral'],
};

export const characterStatus: Badged = {
  active: ['В игре', 'success'],
  retired: ['На покое', 'neutral'],
  dead: ['Погиб', 'error'],
};

export const factionType: Record<string, string> = {
  state: 'Государство',
  guild: 'Гильдия',
  religion: 'Религия',
  order: 'Орден',
  cult: 'Культ',
  clan: 'Клан',
  other: 'Иное',
};

export const locationType: Record<string, string> = {
  continent: 'Континент',
  ocean: 'Океан',
  island: 'Остров',
  region: 'Регион',
  state: 'Государство',
  city: 'Город',
  settlement: 'Поселение',
  forest: 'Лес',
  landmark: 'Достопримечательность',
  dungeon: 'Подземелье',
  plane: 'План бытия',
};

// Порядок ключей = порядок групп на странице «История».
export const worldCategory: Record<string, string> = {
  concepts: 'Введение',
  rules: 'Правила',
  cosmology: 'Космология',
  history: 'История',
  politics: 'Государства и организации',
  conflicts: 'Конфликты',
  religion: 'Религия',
  races: 'Народы',
  magic: 'Магия',
  items: 'Предметы',
  culture: 'Культура',
  other: 'Разное',
};

export const eventScope: Record<string, string> = {
  global: 'Глобальное',
  regional: 'Региональное',
  campaign: 'Локальное',
};

export const attitude: Record<string, string> = {
  allied: 'союз',
  friendly: 'дружба',
  neutral: 'нейтралитет',
  hostile: 'вражда',
  war: 'война',
};

export function badge(map: Badged, key: string): { label: string; tone: Tone } {
  const [text, tone] = map[key] ?? [key, 'neutral'];
  return { label: text, tone };
}
