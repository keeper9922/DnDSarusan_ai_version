// Клиентская часть интерактивной карты (Leaflet).
//
// Карта работает в «пиксельных» координатах исходного изображения (CRS.Simple):
// точка { x: 4200, y: 3900 } в frontmatter локации — это пиксель на картинке карты.
// Режимы:
//   image — одно изображение (подходит для черновой карты до ~4096 px);
//   tiles — нарезанные тайлы {z}/{y}/{x} (для большой детальной карты).
// Режим и размеры задаются в src/data/map.json.
//
// Режим разметки: добавьте к адресу ?coords — клик по карте покажет и скопирует
// строку `map: { x: ..., y: ... }` для вставки в файл локации.

import L from 'leaflet';
import 'leaflet/dist/leaflet.css';
import type { MapConfig, MapMarker } from '../../lib/map';

// Крупные области подписываются текстом, остальные — точкой.
const LABEL_TYPES = new Set(['continent', 'ocean', 'region', 'state']);
const DOT_SIZE: Record<string, number> = { city: 16, settlement: 11 };

export interface MarkerRecord {
  data: MapMarker;
  marker: L.Marker;
  group: L.LayerGroup;
}

export function initWorldMap(el: HTMLElement) {
  const config: MapConfig = JSON.parse(el.dataset.config ?? '{}');
  const markers: MapMarker[] = JSON.parse(el.dataset.markers ?? '[]');
  const showIndex = el.dataset.controls !== 'minimal';

  const map = L.map(el, {
    crs: L.CRS.Simple,
    minZoom: config.minZoom,
    maxZoom: config.maxZoom,
    zoomSnap: 0.25,
    zoomDelta: 0.5,
    attributionControl: false,
    scrollWheelZoom: showIndex,
  });

  // Перевод пикселей изображения в координаты Leaflet и обратно.
  const toLatLng = (x: number, y: number) => map.unproject([x, y], config.nativeZoom);
  const toPixel = (latlng: L.LatLng) => map.project(latlng, config.nativeZoom);

  const { width, height } = config.image;
  const bounds = L.latLngBounds(toLatLng(0, height), toLatLng(width, 0));

  if (config.mode === 'tiles') {
    L.tileLayer(config.base + config.tiles, {
      bounds,
      noWrap: true,
      tileSize: 256,
      minZoom: config.minZoom,
      maxZoom: config.maxZoom,
      maxNativeZoom: config.nativeZoom,
    }).addTo(map);
  } else {
    L.imageOverlay(config.base + config.image.src, bounds).addTo(map);
  }

  map.setMaxBounds(bounds.pad(0.2));
  map.fitBounds(bounds);

  // ---------- Маркеры, сгруппированные по типу локации ----------
  const groups = new Map<string, L.LayerGroup>();
  const records = new Map<string, MarkerRecord>();

  for (const data of markers) {
    let group = groups.get(data.type);
    if (!group) {
      group = L.layerGroup().addTo(map);
      groups.set(data.type, group);
    }

    const size = DOT_SIZE[data.type] ?? 14;
    const icon = LABEL_TYPES.has(data.type)
      ? L.divIcon({
          className: `map-marker map-marker--${data.type}`,
          html: `<span class="map-label map-label--${data.type}"></span>`,
          // Без размера: подпись центрируется по точке через CSS.
          iconSize: undefined,
        })
      : L.divIcon({ className: `map-marker map-marker--${data.type}`, iconSize: [size, size] });

    const marker = L.marker(toLatLng(data.x, data.y), { icon, title: data.title, riseOnHover: true });
    marker.bindPopup(() => popupContent(data));
    marker.on('add', () => {
      const label = marker.getElement()?.querySelector('.map-label');
      if (label) label.textContent = data.title;
    });

    records.set(data.id, { data, marker, group });
  }

  // Мелкие объекты появляются только при достаточном приближении (minZoom в локации).
  function updateVisibility() {
    const zoom = map.getZoom();
    for (const { data, marker, group } of records.values()) {
      const visible = data.minZoom === undefined || zoom >= data.minZoom;
      if (visible && !group.hasLayer(marker)) group.addLayer(marker);
      if (!visible && group.hasLayer(marker)) group.removeLayer(marker);
    }
  }
  map.on('zoomend', updateVisibility);
  updateVisibility();

  // Переключатель слоёв по типам локаций.
  if (showIndex && groups.size > 0) {
    const overlays: Record<string, L.Layer> = {};
    for (const [type, group] of groups) {
      const label = markers.find((m) => m.type === type)?.typeLabel ?? type;
      overlays[label] = group;
    }
    L.control.layers(undefined, overlays, { collapsed: true, position: 'topright' }).addTo(map);
  }

  // ---------- Переход к локации ----------
  function focusOn(id: string, openPopup = true) {
    const record = records.get(id);
    if (!record) return;
    const zoom = Math.max(map.getZoom(), record.data.minZoom ?? config.nativeZoom - 2);
    map.flyTo(toLatLng(record.data.x, record.data.y), Math.min(zoom, config.maxZoom), { duration: 0.6 });
    map.once('moveend', () => {
      updateVisibility();
      if (openPopup) record.marker.openPopup();
    });
  }

  const params = new URLSearchParams(location.search);
  const initialFocus = el.dataset.focus || params.get('focus');
  if (initialFocus) {
    const record = records.get(initialFocus);
    if (record) {
      map.setView(toLatLng(record.data.x, record.data.y), Math.max(record.data.minZoom ?? 0, config.nativeZoom - 2));
      updateVisibility();
      if (!el.dataset.focus) record.marker.openPopup();
    }
  }

  // Внешние элементы (список локаций на странице карты) управляют картой через событие.
  el.addEventListener('worldmap:focus', (event) => {
    focusOn((event as CustomEvent<string>).detail);
  });

  // ---------- Режим разметки координат ----------
  if (params.has('coords')) enableCoordinatePicker(map, toPixel, width, height);

  // Карта в скрытом или изменившемся контейнере должна пересчитать размер.
  new ResizeObserver(() => map.invalidateSize()).observe(el);

  // ---------- Редактор точек (только `npm run dev`) ----------
  // import.meta.env.DEV при сборке заменяется на false, и Vite выбрасывает этот
  // блок вместе с модулем редактора: на GitHub Pages его кода нет.
  if (import.meta.env.DEV && el.dataset.editor) {
    const editor = JSON.parse(el.dataset.editor);
    import('./map-editor').then(({ enableEditor }) =>
      enableEditor({ map, toLatLng, toPixel, records, editor, popupContent }),
    );
  }

  return { map, focusOn };
}

export function popupContent(data: MapMarker): HTMLElement {
  const root = document.createElement('div');

  const title = document.createElement('h3');
  title.textContent = data.title;
  root.append(title);

  const type = document.createElement('p');
  type.className = 'muted';
  type.textContent = data.typeLabel;
  root.append(type);

  if (data.summary) {
    const summary = document.createElement('p');
    summary.textContent = data.summary;
    root.append(summary);
  }

  const link = document.createElement('a');
  link.href = data.href;
  link.textContent = 'Открыть статью →';
  root.append(link);

  return root;
}

function enableCoordinatePicker(
  map: L.Map,
  toPixel: (latlng: L.LatLng) => L.Point,
  width: number,
  height: number,
) {
  const CoordsControl = L.Control.extend({
    onAdd() {
      const div = L.DomUtil.create('div', 'map-coords');
      div.textContent = 'x: —, y: —';
      map.on('mousemove', (e: L.LeafletMouseEvent) => {
        const p = toPixel(e.latlng);
        div.textContent = `x: ${Math.round(p.x)}, y: ${Math.round(p.y)}`;
      });
      return div;
    },
  });
  new CoordsControl({ position: 'bottomleft' }).addTo(map);

  map.on('click', (e: L.LeafletMouseEvent) => {
    const p = toPixel(e.latlng);
    const x = Math.round(p.x);
    const y = Math.round(p.y);
    if (x < 0 || y < 0 || x > width || y > height) return;
    const text = `map: { x: ${x}, y: ${y} }`;
    navigator.clipboard?.writeText(text).catch(() => undefined);
    L.popup().setLatLng(e.latlng).setContent(`<code>${text}</code><br><small>Скопировано</small>`).openOn(map);
  });
}
