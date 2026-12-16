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
3. Give that address to the GitHub Pages build as a repo variable (not a committed file, so
   the account name stays out of this public repo), then rebuild the site:

   ```
   gh variable set VITE_SYNC_URL --body "https://plushie-blast-sync.<account>.workers.dev"
   gh workflow run deploy.yml
   ```

   When that run finishes, syncing is switched on (Grown-ups → Sync devices).

Quack!'s rooms run the card game here, with a generated copy of Quack!'s engine in
`src/quack/shared/`. After changing `quack_cards/src/engine`, run `npm run copy-quack` in this folder
(a test fails until the copies match), then redeploy.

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
| `GET /v1/group/:code?since=N` | the crew, this week's and last week's totals, chat after id N |
| `PUT /v1/group/:code` with `{name, timeZone, perMember, ownerToken}` | makes a crew (409 if the code is taken) |
| `POST /v1/group/:code/join` `{device, members}` | adds kids (422 when it would pass 12) |
| `POST /v1/group/:code/leave` `{device, id, ownerToken?}` | a device takes out its own kid; the maker can take out anyone |
| `POST /v1/group/:code/tally` `{device, week, counts}` | this device's level wins per kid this week (or last week, late) |
| `POST /v1/group/:code/chat` `{from, body}` | a sticker, ready-made message or game news or, when the crew allows it, a typed message that passes `src/text-filter.ts` |
| `POST /v1/group/:code/settings` `{device, ownerToken, typing}` | the crew's maker switches typed messages on or off |
| `DELETE /v1/group/:code` `{ownerToken}` | ends the crew |
| `GET /v1/family/:code/rooms` | Quack!'s open Play together rooms `{rooms: [{code, makerName, humans, phase}]}` |
| `POST /v1/family/:code/rooms` `{makerName}` | makes a room: `{room: "duck42"}` (429 past 4 open rooms) |
| `GET /v1/family/:code/room/:room` (WebSocket) | one Quack! room: phones send taps, the room runs the game (`src/quack/`) |
| `GET` / `POST /v1/family/:code/tables` | the same list for two-player tables (Tic-tac-toe, Dots & Boxes); making one also takes `game` |
| `GET /v1/family/:code/table/:room` (WebSocket) | one two-player table: keeps the seats and the moves, and leaves the rules to the phones (`src/quack/table.ts`) |

A crew's chat clears when a new week starts, and the server keeps only this week's and last week's
tallies. Codes look like `anchor-mango-puffin-27`. Anyone with the code can read and change that family's
document (first names, buddy choices and scores), like a shared door code.
