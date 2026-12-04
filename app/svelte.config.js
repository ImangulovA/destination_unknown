import adapter from '@sveltejs/adapter-static';
import { vitePreprocess } from '@sveltejs/vite-plugin-svelte';
import { existsSync, realpathSync } from 'node:fs';

// Dev machine keeps .svelte-kit (and node_modules) OFF Google Drive: app/.svelte-kit is a symlink into
// ~/.cache/sporcle-dailies/node/worldplay-ru/. SvelteKit writes import paths relative to outDir, so with a symlink
// they break; pointing outDir at the symlink's real path fixes that. On a normal checkout (no symlink) nothing changes.
const outDir = existsSync('.svelte-kit') ? realpathSync('.svelte-kit') : '.svelte-kit';

/** @type {import('@sveltejs/kit').Config} */
const config = {
  preprocess: vitePreprocess(),
  kit: {
    outDir,
    adapter: adapter({
      pages: 'build',
      assets: 'build',
      fallback: '404.html',
      precompress: false,
      strict: true
    }),
    // Project Pages live under /<repo-name>; CI sets BASE_PATH, local dev = ''.
    paths: {
      base: process.env.BASE_PATH || ''
    }
  }
};

export default config;
