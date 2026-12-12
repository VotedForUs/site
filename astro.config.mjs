// @ts-check
import { defineConfig } from 'astro/config';

// BASE_URL env var sets the deploy subpath (e.g. '/site' on GitHub Pages).
// Defaults to '/' so local dev works at http://localhost:4321/
const base = process.env.BASE_URL ?? '/';

/**
 * Routes that exist only under `astro dev`.
 *
 * `/social-card-capture` renders one share card and nothing else, at exactly
 * 1200×630, for `npm run social-cards` to screenshot. It is injected here
 * rather than kept in `src/pages/` so no build can ever emit it.
 */
/** @type {import('astro').AstroIntegration} */
const devOnlyRoutes = {
  name: 'vfu-dev-only-routes',
  hooks: {
    'astro:config:setup': ({ command, injectRoute }) => {
      if (command !== 'dev') return;
      injectRoute({
        pattern: '/social-card-capture',
        entrypoint: './src/dev/social-card-capture.astro',
        prerender: false,
      });
    },
  },
};

// https://astro.build/config
export default defineConfig({
  // SITE_URL moves the origin for a PR preview; see utils/seoConfig.ts.
  site: process.env.SITE_URL?.replace(/\/+$/, '') || 'https://votedfor.us',
  base,
  outDir: './dist',
  cacheDir: './.astro',
  output: 'static',
  integrations: [devOnlyRoutes],
  devToolbar: {
    enabled: false,
  },
  /*
   * ClientRouter turns prefetching on, and its default is to fetch a link's
   * page as soon as the pointer touches it. Every destination here is a whole
   * document — a member page is 334 KB — and the lists are 545 and 606 rows
   * long, so hovering down one would pull hundreds of megabytes for pages
   * nobody asked for. `tap` waits for the press instead, which still starts
   * the fetch before the click completes.
   */
  prefetch: {
    defaultStrategy: 'tap',
  },
  /*
   * The content store holds every member's cast on every vote (over 400,000
   * entries, about 150 MB). Stored as one file, Astro bundles it as a single
   * module, and Node 26 aborts compiling it ("Zone Allocation failed -
   * process out of memory") during "Building static entrypoints" of a full
   * build. Chunked storage splits it into 20 MB parts. A full build emits
   * byte-identical pages either way, and is faster chunked.
   */
  experimental: {
    collectionStorage: 'chunked',
  },
  /*
   * Required by `storybook build`: @storybook-astro/framework 2 pre-renders
   * stories with `astro build`, and Astro 7 pre-renders in the `prerender`
   * Vite environment, which does not read the framework's `ssr.noExternal`.
   * Without this the build fails with ERR_UNSUPPORTED_ESM_URL_SCHEME
   * ('virtual:'). Remove once the framework sets it itself (devx's
   * storybook/README.md tracks this).
   */
  vite: {
    environments: {
      prerender: { resolve: { noExternal: ['@storybook-astro/framework'] } },
    },
  },
});
