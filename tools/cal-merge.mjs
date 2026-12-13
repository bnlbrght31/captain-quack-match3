// Put tuned ranges back together: tools/.cal/part-*.json (from `CAL_PART=1 LEVELS_FROM=… LEVELS_TO=…
// npm run levels`) go on top of the levels before them in src/levels/levels.json. Rewrites
// levels.json and tools/calibration-report.md. Run: node tools/cal-merge.mjs
import { readdirSync, readFileSync, writeFileSync } from 'node:fs';

const parts = readdirSync('tools/.cal')
  .filter((f) => /^part-\d+\.json$/.test(f))
  .sort()
  .map((f) => JSON.parse(readFileSync(`tools/.cal/${f}`, 'utf8')));
if (parts.length === 0) throw new Error('No tools/.cal/part-*.json files');

const tuned = parts.flatMap((p) => p.levels).sort((a, b) => a.id - b.id);
const first = tuned[0].id;
const base = JSON.parse(readFileSync('src/levels/levels.json', 'utf8')).slice(0, first - 1);
const levels = [...base, ...tuned];
levels.forEach((l, i) => {
  if (l.id !== i + 1) throw new Error(`Level ${i + 1} is missing (found ${l.id}): run every range first`);
});

const json = levels.map(({ id, name, moves, shape, pieces, goal, stars, items, toys, jigsaw, flow, portals, pearls }) => ({
  id,
  name,
  moves,
  ...(shape && { shape }),
  pieces,
  goal,
  stars,
  ...(items && { items }),
  ...(toys && { toys }),
  ...(jigsaw && { jigsaw }),
  ...(flow && { flow }),
  ...(portals && { portals }),
  ...(pearls && { pearls }),
}));
writeFileSync('src/levels/levels.json', JSON.stringify(json, null, 2) + '\n');

const old = readFileSync('tools/calibration-report.md', 'utf8').split('\n');
const headerEnd = old.findIndex((line) => line.startsWith('|---'));
const keep = old.filter((line) => /^\| \d+ \|/.test(line) && Number(line.split('|')[1]) < first);
const rows = parts.flatMap((p) => p.rows);
const warnings = parts.flatMap((p) => p.warnings);
const misses = parts.flatMap((p) => p.misses);
const report = [...old.slice(0, headerEnd + 1), ...keep, ...rows];
if (warnings.length) report.push('', '## Warnings', '', ...warnings.map((w) => `- ${w}`));
writeFileSync('tools/calibration-report.md', report.join('\n') + '\n');
console.log(`levels.json: ${json.length} levels (${tuned.length} tuned). Warnings: ${warnings.length}. 3-star misses: ${misses.length}`);
for (const w of [...warnings, ...misses]) console.log(`  ${w}`);
