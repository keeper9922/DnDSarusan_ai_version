// Редактор карты: обработчик, который записывает точки в файлы локаций.
//
// Работает ТОЛЬКО в `npm run dev`: хук astro:server:setup вызывается лишь при
// запуске сервера разработки, поэтому в собранном сайте (GitHub Pages) этого
// обработчика нет, а запросы к нему некуда отправить.
//
// Действия (POST JSON на <base>/__map-editor):
//   create — новая локация с точкой на карте;
//   place  — поставить на карту существующую локацию или переместить точку;
//   unplace — убрать точку с карты (файл локации остаётся).

import { readFile, writeFile } from 'node:fs/promises';
import { existsSync } from 'node:fs';
import path from 'node:path';

// Должен совпадать со списком типов в src/content.config.ts.
const LOCATION_TYPES = [
  'continent', 'ocean', 'island', 'region', 'state',
  'city', 'settlement', 'forest', 'landmark', 'dungeon', 'plane',
];

const ID_RE = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;
const MAX_BODY = 16 * 1024;

const TRANSLIT = {
  а: 'a', б: 'b', в: 'v', г: 'g', д: 'd', е: 'e', ё: 'yo', ж: 'zh', з: 'z', и: 'i', й: 'y',
  к: 'k', л: 'l', м: 'm', н: 'n', о: 'o', п: 'p', р: 'r', с: 's', т: 't', у: 'u', ф: 'f',
  х: 'kh', ц: 'ts', ч: 'ch', ш: 'sh', щ: 'shch', ъ: '', ы: 'y', ь: '', э: 'e', ю: 'yu', я: 'ya',
};

function slugify(text) {
  const latin = [...text.toLowerCase()].map((ch) => TRANSLIT[ch] ?? ch).join('');
  return latin.replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '') || 'location';
}

class HttpError extends Error {
  constructor(status, message) {
    super(message);
    this.status = status;
  }
}

function readJson(req) {
  return new Promise((resolve, reject) => {
    let size = 0;
    const chunks = [];
    req.on('data', (chunk) => {
      size += chunk.length;
      if (size > MAX_BODY) {
        reject(new HttpError(413, 'Слишком большой запрос'));
        req.destroy();
        return;
      }
      chunks.push(chunk);
    });
    req.on('end', () => {
      try {
        resolve(JSON.parse(Buffer.concat(chunks).toString('utf8')));
      } catch {
        reject(new HttpError(400, 'Некорректный JSON'));
      }
    });
    req.on('error', reject);
  });
}

function coord(value, name) {
  const n = Number(value);
  if (!Number.isFinite(n) || n < 0 || n > 100000) throw new HttpError(400, `Некорректная координата ${name}`);
  return Math.round(n);
}

function optionalZoom(value) {
  if (value === undefined || value === null || value === '') return undefined;
  const n = Number(value);
  if (!Number.isInteger(n) || n < -5 || n > 10) throw new HttpError(400, 'Некорректный минимальный масштаб');
  return n;
}

function text(value, name, max, required = false) {
  if (value === undefined || value === null || value === '') {
    if (required) throw new HttpError(400, `Не заполнено поле «${name}»`);
    return undefined;
  }
  if (typeof value !== 'string') throw new HttpError(400, `Некорректное поле «${name}»`);
  const clean = value.replace(/[\r\n]+/g, ' ').trim();
  if (required && !clean) throw new HttpError(400, `Не заполнено поле «${name}»`);
  if (clean.length > max) throw new HttpError(400, `Поле «${name}» длиннее ${max} символов`);
  return clean || undefined;
}

function mapLine(x, y, minZoom) {
  return `map: { x: ${x}, y: ${y}${minZoom !== undefined ? `, minZoom: ${minZoom}` : ''} }`;
}

// Заменяет (или убирает) поле map во frontmatter, не трогая остальной файл.
function rewriteMap(source, line) {
  const match = source.match(/^---\r?\n([\s\S]*?)\r?\n---/);
  if (!match) throw new HttpError(500, 'В файле локации нет frontmatter');
  const out = [];
  let skipping = false;
  let oldZoom;
  for (const row of match[1].split(/\r?\n/)) {
    if (/^map:/.test(row)) {
      skipping = true;
      const z = row.match(/minZoom:\s*(-?\d+)/);
      if (z) oldZoom = Number(z[1]);
      continue;
    }
    if (skipping && /^\s+\S/.test(row)) {
      const z = row.match(/minZoom:\s*(-?\d+)/);
      if (z) oldZoom = Number(z[1]);
      continue;
    }
    skipping = false;
    out.push(row);
  }
  const finalLine = typeof line === 'function' ? line(oldZoom) : line;
  if (finalLine) out.push(finalLine);
  return source.replace(match[0], `---\n${out.join('\n')}\n---`);
}

export default function mapEditor() {
  return {
    name: 'sarusan-map-editor',
    hooks: {
      'astro:server:setup': ({ server, logger }) => {
        const dir = path.resolve('src/content/locations');
        const fileFor = (id) => {
          if (!ID_RE.test(id)) throw new HttpError(400, 'Некорректный id локации');
          return path.join(dir, `${id}.md`);
        };

        server.middlewares.use(async (req, res, next) => {
          if (!req.url || !req.url.split('?')[0].endsWith('/__map-editor')) return next();

          const send = (status, body) => {
            res.statusCode = status;
            res.setHeader('Content-Type', 'application/json; charset=utf-8');
            res.end(JSON.stringify(body));
          };

          try {
            if (req.method !== 'POST') throw new HttpError(405, 'Только POST');
            // Защита от запросов с чужих сайтов, открытых в том же браузере.
            const origin = req.headers.origin;
            if (origin && new URL(origin).host !== req.headers.host) throw new HttpError(403, 'Чужой источник');
            if (!String(req.headers['content-type']).startsWith('application/json')) {
              throw new HttpError(415, 'Ожидается JSON');
            }

            const body = await readJson(req);

            if (body.action === 'create') {
              const title = text(body.title, 'Название', 120, true);
              const type = body.type;
              if (!LOCATION_TYPES.includes(type)) throw new HttpError(400, 'Неизвестный тип локации');
              const summary = text(body.summary, 'Описание', 500);
              const parent = body.parent ? String(body.parent) : undefined;
              if (parent && !existsSync(fileFor(parent))) throw new HttpError(400, 'Родительская локация не найдена');

              let id = slugify(title);
              for (let n = 2; existsSync(fileFor(id)); n++) id = `${slugify(title)}-${n}`;

              const front = [
                `title: ${JSON.stringify(title)}`,
                `type: ${type}`,
                parent && `parent: ${parent}`,
                summary && `summary: ${JSON.stringify(summary)}`,
                mapLine(coord(body.x, 'x'), coord(body.y, 'y'), optionalZoom(body.minZoom)),
              ].filter(Boolean);
              await writeFile(fileFor(id), `---\n${front.join('\n')}\n---\n`, { encoding: 'utf8', flag: 'wx' });
              logger.info(`Карта: создана локация ${id}`);
              return send(200, { ok: true, id });
            }

            if (body.action === 'place' || body.action === 'unplace') {
              const id = String(body.id ?? '');
              const file = fileFor(id);
              if (!existsSync(file)) throw new HttpError(404, 'Локация не найдена');
              const source = await readFile(file, 'utf8');
              let updated;
              if (body.action === 'place') {
                const x = coord(body.x, 'x');
                const y = coord(body.y, 'y');
                const zoom = optionalZoom(body.minZoom);
                updated = rewriteMap(source, (oldZoom) => mapLine(x, y, zoom ?? oldZoom));
              } else {
                updated = rewriteMap(source, null);
              }
              await writeFile(file, updated, 'utf8');
              logger.info(`Карта: ${body.action === 'place' ? 'обновлена точка' : 'убрана точка'} ${id}`);
              return send(200, { ok: true, id });
            }

            throw new HttpError(400, 'Неизвестное действие');
          } catch (error) {
            const status = error instanceof HttpError ? error.status : 500;
            if (status === 500) logger.error(String(error));
            send(status, { ok: false, error: error instanceof Error ? error.message : 'Ошибка' });
          }
        });
      },
    },
  };
}
