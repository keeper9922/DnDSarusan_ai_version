// @ts-check
import { defineConfig } from 'astro/config';
import mdx from '@astrojs/mdx';
import mapEditor from './integrations/map-editor.mjs';

// Для GitHub Pages: site — адрес аккаунта, base — имя репозитория.
// Если репозиторий называется <user>.github.io, base нужно убрать.
export default defineConfig({
  // TODO: заменить username на свой логин GitHub.
  site: 'https://username.github.io',
  base: '/DnDSarusan',
  output: 'static',
  // mapEditor работает только в `npm run dev` и в сборку не попадает.
  integrations: [mdx(), mapEditor()],
});
