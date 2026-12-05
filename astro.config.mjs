// @ts-check
import { defineConfig } from 'astro/config';
import sitemap from '@astrojs/sitemap';

// https://astro.build/config
export default defineConfig({
  site: 'https://warbox.org',
  // GitHub Pages serves /page/index.html — keep URLs and links consistent with that.
  trailingSlash: 'always',
  /**
   * URLs that were once live and no longer are. The companion section (the
   * /series/ tree, the Excel companions, the manual cover and the How-to
   * guide) left the site on 2026-12-05 — it carries only the Scenario Picker
   * for now — so every one of them, and the older /games/ and /artwork/ URLs
   * that used to forward into it, lands on the home page. Remove the /series/
   * entries if PUBLISH_COMPANIONS (src/lib/resources.ts) is turned back on:
   * a redirect and a page at the same URL collide.
   */
  redirects: {
    '/manual-cover/': '/',
    '/artwork/': '/',
    '/games/': '/',
    '/games/mc-danube-front-85/': '/',
    '/games/mc-middle-east-67/': '/',
    '/how-to-use/': '/',
    '/series/': '/',
    '/series/modern-campaigns/': '/',
    '/series/panzer-campaigns/': '/',
    '/series/modern-campaigns/mc-danube-front-85/': '/',
    '/series/modern-campaigns/mc-middle-east-67/': '/',
    '/series/panzer-campaigns/manual-cover/': '/',
  },
  integrations: [sitemap()],
});
