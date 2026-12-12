# Plushie Blast sync server

A Cloudflare Worker that stores one small document per family code, so linked devices share
players and progress. It has no game logic: devices merge on their side (`src/game/merge.ts`).
It runs on Cloudflare's free plan (SQLite-backed Durable Objects; 100,000 requests a day).

## Deploy (once)

1. Make a free Cloudflare account at https://dash.cloudflare.com/sign-up.
2. In this folder:

   ```
   npm install
   npx wrangler login      # opens the browser to sign in
   npm run deploy
   ```

   The last line prints the address, for example `https://plushie-blast-sync.<account>.workers.dev`.
3. In the game's folder, create `.env.production` with that address and push to `main`:

   ```
   VITE_SYNC_URL=https://plushie-blast-sync.<account>.workers.dev
   ```

   The next GitHub Pages build has syncing switched on (Grown-ups → Sync devices).

## Try it locally

```
npm run dev                      # this folder: the server on http://localhost:8787
# in the game's folder, a file .env.local with: VITE_SYNC_URL=http://localhost:8787
npm run dev
```

## API

| Request | Reply |
| --- | --- |
| `GET /v1/family/:code` | 200 `{version, doc}`, 404 (no such family), 410 (syncing was stopped) |
| `PUT /v1/family/:code` with `{base, doc}` | 200 `{version}`, or 409 `{version, doc}` if another device uploaded first |
| `DELETE /v1/family/:code` | 204: the data is deleted and every device stops syncing |

Codes look like `anchor-mango-puffin-27`. Anyone with the code can read and change that family's
document (first names, buddy choices and scores), like a shared door code.
