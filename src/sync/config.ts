/**
 * Where the family sync server lives (the Cloudflare Worker in worker/). Set at build time:
 *   .env.production  →  VITE_SYNC_URL=https://plushie-blast-sync.<account>.workers.dev
 *   .env.local       →  VITE_SYNC_URL=http://localhost:8787   (while developing, with `npm run dev` in worker/)
 * Empty means this build has no sync (the Grown-ups screen says so).
 */
export const SYNC_URL: string = (import.meta.env.VITE_SYNC_URL as string | undefined)?.trim() ?? '';
