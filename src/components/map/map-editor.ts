// Редактор точек карты. Загружается только на сервере разработки (`npm run dev`),
// изменения записываются в src/content/locations через integrations/map-editor.mjs.
//
// Возможности:
//   • клик по карте — новая локация или размещение существующей (без точки);
//   • перетаскивание точки — перемещение;
//   • кнопка во всплывающем окне — убрать точку с карты.

import L from 'leaflet';
import type { MapMarker } from '../../lib/map';
import type { MarkerRecord } from './world-map';

interface EditorData {
  endpoint: string;
  types: Record<string, string>;
  locations: { id: string; title: string; type: string; placed: boolean }[];
}

interface Context {
  map: L.Map;
  toLatLng: (x: number, y: number) => L.LatLng;
  toPixel: (latlng: L.LatLng) => L.Point;
  records: Map<string, MarkerRecord>;
  editor: EditorData;
  popupContent: (data: MapMarker) => HTMLElement;
}

// Состояние для восстановления после перезагрузки. После записи файла страница
// может перезагрузиться дважды (наша перезагрузка и перезагрузка Astro),
// поэтому состояние не стирается при чтении, а действует несколько секунд.
const STATE_KEY = 'sarusan-map-editor-state';
const STATE_TTL = 10_000;

function storage(): Storage | undefined {
  try {
    return window.sessionStorage;
  } catch {
    return undefined;
  }
}

function el<K extends keyof HTMLElementTagNameMap>(
  tag: K,
  props: Partial<HTMLElementTagNameMap[K]> = {},
  children: (Node | string)[] = [],
): HTMLElementTagNameMap[K] {
  const node = Object.assign(document.createElement(tag), props);
  node.append(...children);
  return node;
}

function field(label: string, control: HTMLElement): HTMLLabelElement {
  return el('label', { className: 'map-editor__field' }, [el('span', { textContent: label }), control]);
}

export function enableEditor(ctx: Context) {
  const { map, toLatLng, toPixel, records, editor, popupContent } = ctx;
  let active = false;

  // Вид карты и режим сохраняются, чтобы после перезагрузки страницы вернуться туда же.
  let restoreActive = false;
  try {
    const saved = JSON.parse(storage()?.getItem(STATE_KEY) ?? 'null');
    if (saved && Date.now() - saved.time < STATE_TTL) {
      map.setView([saved.lat, saved.lng], saved.zoom, { animate: false });
      restoreActive = Boolean(saved.active);
    }
  } catch {
    // повреждённое значение — просто игнорируем
  }

  function saveState() {
    const center = map.getCenter();
    storage()?.setItem(
      STATE_KEY,
      JSON.stringify({ lat: center.lat, lng: center.lng, zoom: map.getZoom(), active, time: Date.now() }),
    );
  }

  async function send(payload: Record<string, unknown>) {
    // Astro перезагружает страницу после любой записи в контент — сохраняем вид заранее.
    saveState();
    const response = await fetch(editor.endpoint, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    });
    const result = await response.json().catch(() => ({ ok: false, error: `Ошибка ${response.status}` }));
    if (!response.ok || !result.ok) throw new Error(result.error ?? `Ошибка ${response.status}`);
    return result as { ok: true; id: string };
  }

  // Файлы контента изменились — перезагружаем страницу, сохранив вид карты.
  function reloadKeepingView() {
    saveState();
    location.reload();
  }

  // ---------- Кнопка режима и строка состояния ----------
  const status = el('div', { className: 'map-editor__status', hidden: true });
  const toggle = el('button', {
    type: 'button',
    className: 'map-editor__toggle',
    textContent: '✎ Редактировать',
    title: 'Режим редактирования точек (только локально)',
  });

  const EditorControl = L.Control.extend({
    onAdd() {
      const box = el('div', { className: 'map-editor leaflet-bar' }, [toggle, status]);
      L.DomEvent.disableClickPropagation(box);
      return box;
    },
  });
  new EditorControl({ position: 'topleft' }).addTo(map);

  function say(message: string, tone: 'info' | 'error' = 'info') {
    status.hidden = false;
    status.textContent = message;
    status.dataset.tone = tone;
  }

  // ---------- Точки: перетаскивание и меню ----------
  function editPopup(record: MarkerRecord): HTMLElement {
    const remove = el('button', { type: 'button', className: 'button', textContent: 'Убрать с карты' });
    remove.addEventListener('click', async () => {
      if (!confirm(`Убрать «${record.data.title}» с карты? Статья о локации останется.`)) return;
      try {
        await send({ action: 'unplace', id: record.data.id });
        reloadKeepingView();
      } catch (error) {
        say((error as Error).message, 'error');
      }
    });
    return el('div', { className: 'map-editor__popup' }, [
      el('h3', { textContent: record.data.title }),
      el('p', { className: 'muted', textContent: 'Перетащите точку, чтобы переместить.' }),
      remove,
    ]);
  }

  for (const record of records.values()) {
    const { marker } = record;
    marker.on('add', () => {
      if (active) marker.dragging?.enable();
    });
    marker.on('dragend', async () => {
      const p = toPixel(marker.getLatLng());
      try {
        await send({ action: 'place', id: record.data.id, x: p.x, y: p.y });
        record.data.x = Math.round(p.x);
        record.data.y = Math.round(p.y);
        say(`«${record.data.title}» перемещена: x ${record.data.x}, y ${record.data.y}`);
      } catch (error) {
        marker.setLatLng(toLatLng(record.data.x, record.data.y));
        say((error as Error).message, 'error');
      }
    });
  }

  function setActive(next: boolean) {
    active = next;
    toggle.textContent = active ? '✓ Готово' : '✎ Редактировать';
    toggle.setAttribute('aria-pressed', String(active));
    map.getContainer().classList.toggle('world-map--editing', active);
    for (const record of records.values()) {
      const { marker } = record;
      if (active) marker.dragging?.enable();
      else marker.dragging?.disable();
      marker.unbindPopup();
      marker.bindPopup(active ? () => editPopup(record) : () => popupContent(record.data));
    }
    map.closePopup();
    if (active) say('Щёлкните по карте, чтобы добавить точку.');
    else status.hidden = true;
  }

  toggle.addEventListener('click', () => setActive(!active));

  // ---------- Новая точка ----------
  function pointForm(latlng: L.LatLng): HTMLElement {
    const p = toPixel(latlng);
    const x = Math.round(p.x);
    const y = Math.round(p.y);

    const modeNew = el('input', { type: 'radio', name: 'map-editor-mode', value: 'new', checked: true });
    const modeExisting = el('input', { type: 'radio', name: 'map-editor-mode', value: 'existing' });
    const unplaced = editor.locations.filter((l) => !l.placed);
    modeExisting.disabled = unplaced.length === 0;

    const title = el('input', { type: 'text', required: true, maxLength: 120, placeholder: 'Например, Астралис' });
    const type = el('select');
    for (const [value, label] of Object.entries(editor.types)) {
      type.append(el('option', { value, textContent: label, selected: value === 'city' }));
    }
    const parent = el('select');
    parent.append(el('option', { value: '', textContent: '— нет —' }));
    for (const l of editor.locations) {
      parent.append(el('option', { value: l.id, textContent: `${l.title} (${editor.types[l.type] ?? l.type})` }));
    }
    const summary = el('textarea', { rows: 2, maxLength: 500, placeholder: 'Необязательно' });
    const existing = el('select');
    for (const l of unplaced) {
      existing.append(el('option', { value: l.id, textContent: `${l.title} (${editor.types[l.type] ?? l.type})` }));
    }
    const minZoom = el('input', { type: 'number', step: '1', min: '-5', max: '10', placeholder: 'всегда видна' });

    const newFields = el('div', { className: 'map-editor__group' }, [
      field('Название', title),
      field('Тип', type),
      field('Входит в', parent),
      field('Кратко', summary),
    ]);
    const existingFields = el('div', { className: 'map-editor__group', hidden: true }, [field('Локация', existing)]);

    const syncMode = () => {
      const isNew = modeNew.checked;
      newFields.hidden = !isNew;
      existingFields.hidden = isNew;
      title.required = isNew;
    };
    modeNew.addEventListener('change', syncMode);
    modeExisting.addEventListener('change', syncMode);

    const error = el('p', { className: 'map-editor__error', hidden: true });
    const save = el('button', { type: 'submit', className: 'button', textContent: 'Сохранить' });
    const cancel = el('button', { type: 'button', className: 'button', textContent: 'Отмена' });
    cancel.addEventListener('click', () => map.closePopup());

    const form = el('form', { className: 'map-editor__form' }, [
      el('p', { className: 'muted', textContent: `Точка x ${x}, y ${y}` }),
      el('div', { className: 'map-editor__modes' }, [
        el('label', {}, [modeNew, ' Новая локация']),
        el('label', {}, [modeExisting, ` Существующая (${unplaced.length})`]),
      ]),
      newFields,
      existingFields,
      field('Видна с масштаба', minZoom),
      error,
      el('div', { className: 'map-editor__actions' }, [save, cancel]),
    ]);

    form.addEventListener('submit', async (event) => {
      event.preventDefault();
      save.disabled = true;
      error.hidden = true;
      try {
        const zoom = minZoom.value === '' ? undefined : Number(minZoom.value);
        if (modeNew.checked) {
          const result = await send({
            action: 'create',
            title: title.value,
            type: type.value,
            parent: parent.value || undefined,
            summary: summary.value || undefined,
            minZoom: zoom,
            x,
            y,
          });
          say(`Создан файл src/content/locations/${result.id}.md`);
        } else {
          await send({ action: 'place', id: existing.value, minZoom: zoom, x, y });
        }
        reloadKeepingView();
      } catch (err) {
        error.textContent = (err as Error).message;
        error.hidden = false;
        save.disabled = false;
      }
    });

    L.DomEvent.disableClickPropagation(form);
    setTimeout(() => title.focus(), 50);
    return form;
  }

  map.on('click', (event: L.LeafletMouseEvent) => {
    if (!active) return;
    L.popup({ minWidth: 260, maxWidth: 320, className: 'map-editor-popup' })
      .setLatLng(event.latlng)
      .setContent(pointForm(event.latlng))
      .openOn(map);
  });

  if (restoreActive) setActive(true);
}
