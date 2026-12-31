# Plushie Blast

A kid-friendly match-3 puzzle game starring Captain Quack and his plush crew, made as an installable web
app for iPhone and iPad. No ads, no purchases, no accounts, and it works offline.

**Play:** https://bnlbrght31.github.io/captain-quack-match3/

## Install on an iPhone or iPad

1. Open the link above in **Safari**.
2. Tap **Share**, then **Add to Home Screen**.
3. Open it from the Home Screen icon. It runs full screen and works with no internet.

Saved players live on each device. The Home Screen app keeps its own storage, separate from
Safari, so players made while trying the game in Safari won't appear in the installed app.

## What's in the game

- **Levels:** 300 levels across 21 seas (Toy Bay adds toy crates, soap bubbles and sand; Kelp
  Reef adds lost toy boats to steer home and seaweed that grows; Paint Bay asks you to paint every
  square: burst a paint can to paint its row and column, then any match or blast touching paint
  paints all its squares, though crates must break first; then fifteen more seas, each bringing
  one new item: treasure chests, sandcastles, safes, trunks, gift boxes, cannons, crabs,
  jellyfish, soap, clams with pearls, currents, whirlpools, puzzle squares, palms with coconuts
  and piñatas — see `docs/plans/2026-12-12-seas-76-300.md`), with 1–3 stars, the Captain's bonus, and a crying
  cow when you run out of moves. Levels 1–10 are gentle enough for a 5-year-old. After five
  failed tries on a level, the kid can skip it and come back for stars later.
- **Booster panel (levels only):** pick axe (one cell), rocket (a row), anchor (a column) and
  fan (rearranges the board). Using one costs no move. Kids earn them: 2 of each to start,
  a pick axe for a level's first 3 stars, a rocket and anchor for finishing a sea, and a fan for
  every new badge rank (at most 9 of each).
- **My City:** each kid has an island to build on. Winning levels earns cash (more for later levels
  and more stars, a little for replays, and levels won before cities existed count too), and cash
  buys buildings, roads and plants to put anywhere. New buildings open as levels are won. They're
  only for looks: no timers, nothing to collect. Selling gives all the cash back, moving is free,
  and cities sync between linked devices.
- **Free play:** an endless board with no way to lose; it's saved after every move.
- **Minute Rush:** as many points as you can in 60 seconds, with a top 10 for the device.
- **Boosters:** rocket (4 in a line), helicopter (2×2 square), bomb (T or L) and rainbow
  (5 in a line), plus a combo for every pair.
- **Family sync:** a grown-up links devices with a four-word family code (Grown-ups on the
  start screen, press and hold). Players, stars, badges, boosters and the top 10 merge between
  them; each device keeps its own free-play board. Needs the small server in `worker/` deployed
  once (see `worker/README.md`).
- **Crews (the Titanic):** a grown-up makes a crew of up to 12 family players (Grown-ups →
  Crews). Each week (Monday to Sunday) the crew wins levels together; meeting the goal steers the
  ship past the iceberg and gives every member 1 of each booster and a step toward the Iceberg
  Dodger badge. The Crew screen shows the voyage, the crew total (never per kid) and a chat of
  stickers, ready-made messages and typed messages, read aloud when tapped. Typed messages are
  filtered (no links, emails, phone numbers or rude words) and the crew's maker can switch them
  off under Grown-ups → Crews. Uses the same server as sync.
- **Players, badges and leaderboard:** up to 5 players, ship-rank badges that never run out,
  and a stars leaderboard.

## Development

```
npm install
npm run dev        # play locally (npx vite --host to try it on a phone on the same Wi-Fi)
npm test           # unit tests (engine, rules, saving, levels)
npm run build      # type check + production build in dist/ (with the offline service worker)
npm run levels     # re-tune every level with bots (LEVELS_FROM=76 re-tunes just 76 and up)
```

Every push to `main` runs the tests, builds and publishes to GitHub Pages
(`.github/workflows/deploy.yml`).

## Tuning after playtests

| To change | Edit |
| --- | --- |
| Level goals, shapes, pieces, items | `tools/levels-design.mjs`, then `npm run levels` (sets moves and star scores) |
| Badge rank thresholds | `src/game/achievement-config.ts` |
| Animation speed, hint delay, "big combo" | `src/ui/timing.ts` |
| Points per piece, cascade limits, Captain's bonus per move left | `src/engine/config.ts` (then `npm run levels`) |
| How easy 3 stars are | `SMART_3STAR` and `KID_3STAR_GENTLE` in `tools/calibrate.ts` |
| Tries before Skip is offered | `SKIP_AFTER_FAILS` in `src/game/save.ts` |
| Booster rewards and the cap of 9 | `src/game/boosters.ts` |
| City buildings: prices, sizes, which level opens them | `src/game/city-catalog.ts` (drawings in `src/ui/city-art.ts`) |
| City cash per level, star and replay | `levelPay`, `REPLAY_PAY` and `WELCOME_CASH` in `src/game/city.ts` |
| Crew goal sizes, crew size, chat stickers and messages | `worker/src/group.ts`, `worker/src/chat-catalog.ts` (redeploy the worker) |
| Blocked words and typed-message length | `worker/src/text-filter.ts` (ROT13 lists; redeploy the worker) |
| Tile colors | `src/ui/assets.ts` (`TILE_TINT`) |

The calibration report from the last `npm run levels` is in `tools/calibration-report.md`.

## Art and sound

All original. The character pieces and app icons are rendered from the Captain Quack Shorts
drawing code with pycairo (`tools/render_pieces.py`, `tools/render_icons.py`; run them with a
Python that has pycairo). Booster art is drawn as SVG in code, and every sound is synthesized
with the Web Audio API.

## Project layout

- `src/engine/`: the pure game engine (board, matching, gravity, boosters, combos, scoring). No DOM.
- `src/game/`: rules on top of it: levels, saving, stats, achievements, the Minute Rush clock.
- `src/ui/`: rendering, input, animation, sound and screens.
- `src/levels/levels.json`: the 300 levels (1–75 designed by hand in `tools/levels-design.mjs`, 76–300 generated by `tools/levels-generate.mjs`).
- `src/pwa/`: the offline service worker and its registration.
- `tools/`: art rendering and level calibration.
