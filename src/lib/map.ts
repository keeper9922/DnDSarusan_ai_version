// Данные для интерактивной карты, собираемые при сборке сайта.
// Клиентская часть карты — src/components/map/world-map.ts.
import mapData from '../data/map.json';
import { locationType } from './labels';
import { hrefFor, published } from './content';
import { url } from './url';

export interface MapMarker {
  id: string;
  title: string;
  type: string;
  typeLabel: string;
  x: number;
  y: number;
  minZoom?: number;
  summary?: string;
  href: string;
}

export interface MapConfig {
  mode: 'image' | 'tiles';
  image: { src: string; width: number; height: number };
  tiles: string;
  minZoom: number;
  maxZoom: number;
  // Масштаб, при котором 1 пиксель карты = 1 пикселю исходного изображения.
  nativeZoom: number;
  base: string;
}

export function mapConfig(): MapConfig {
  const { width, height } = mapData.image;
  return {
    mode: mapData.mode === 'tiles' ? 'tiles' : 'image',
    image: mapData.image,
    tiles: mapData.tiles,
    minZoom: mapData.minZoom,
    maxZoom: mapData.maxZoom,
    nativeZoom: Math.ceil(Math.log2(Math.max(width, height) / 256)),
    base: url('/'),
  };
}

export async function mapMarkers(): Promise<MapMarker[]> {
  const locations = await published('locations');
  return locations.flatMap((location) => {
    const point = location.data.map;
    if (!point) return [];
    return [
      {
        id: location.id,
        title: location.data.title,
        type: location.data.type,
        typeLabel: locationType[location.data.type] ?? location.data.type,
        x: point.x,
        y: point.y,
        minZoom: point.minZoom,
        summary: location.data.summary,
        href: hrefFor('locations', location.id),
      },
    ];
  });
}
