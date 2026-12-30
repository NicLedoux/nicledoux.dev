// @ts-check
import { defineConfig, fontProviders } from 'astro/config';
import react from '@astrojs/react';
import sitemap from '@astrojs/sitemap';

// Static site. Cloudflare Workers serves dist/ as static assets (wrangler.jsonc).
export default defineConfig({
  site: 'https://nicledoux.dev',
  output: 'static',
  trailingSlash: 'ignore',
  integrations: [
    react(),
    sitemap({
      // The 2022 site is not for search engines (D11).
      filter: (page) => !page.includes('/legacy/') && !page.endsWith('/contact/sent/'),
    }),
  ],
  build: {
    // Inline small CSS so the first paint does not wait for a stylesheet.
    inlineStylesheets: 'auto',
  },
  vite: {
    // The CSP blocks inline scripts, so small scripts must stay files. Small CSS stays inline.
    build: { assetsInlineLimit: (file) => (/astro_type_script|type=script/.test(file) ? false : undefined) },
  },
  image: {
    // Strip metadata (GPS, camera) from every generated image.
    service: { entrypoint: 'astro/assets/services/sharp', config: { keepMetadata: false } },
  },
  fonts: [
    {
      provider: fontProviders.fontsource(),
      name: 'Newsreader',
      cssVariable: '--font-display',
      weights: [500],
      styles: ['normal'],
      subsets: ['latin'],
      fallbacks: ['Georgia', 'serif'],
    },
    {
      provider: fontProviders.fontsource(),
      name: 'Inter Tight',
      cssVariable: '--font-body',
      weights: [400, 500],
      styles: ['normal'],
      subsets: ['latin'],
      fallbacks: ['system-ui', 'sans-serif'],
    },
    {
      provider: fontProviders.fontsource(),
      name: 'IBM Plex Mono',
      cssVariable: '--font-mono',
      weights: [400],
      styles: ['normal'],
      subsets: ['latin'],
      fallbacks: ['ui-monospace', 'monospace'],
    },
  ],
});
