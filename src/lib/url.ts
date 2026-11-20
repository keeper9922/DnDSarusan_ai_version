// Ссылки с учётом base из astro.config.mjs (на GitHub Pages сайт живёт в /<репозиторий>/).
const base = import.meta.env.BASE_URL.replace(/\/+$/, '');

export function url(path = '/'): string {
  const clean = path.startsWith('/') ? path : `/${path}`;
  return `${base}${clean}`;
}
