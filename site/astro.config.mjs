// @ts-check
import { defineConfig } from 'astro/config';
import sitemap from '@astrojs/sitemap';

// IMPORTANT: put your real domain here (with https://). Used for canonical URLs, hreflang, sitemap and schema.
const SITE_URL = 'https://www.coolvane.com';

export default defineConfig({
  site: SITE_URL,
  trailingSlash: 'always',
  build: { format: 'directory' },
  integrations: [
    sitemap({
      filter: (page) => !page.includes('/404'),
      i18n: {
        defaultLocale: 'en',
        locales: { en: 'en-KW', ar: 'ar-KW' },
      },
    }),
  ],
});
