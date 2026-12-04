// Dump the generated daily schedule (day, date, mystery rank/name/country, start city) as TSV, one line per day.
// Used to prove that already-released days never change: dump before/after a schedule change and diff.
// Run: node tests/dump_schedule.mjs [fromDay=0] [toDay=999] > out.tsv
import { readFileSync } from 'node:fs';
import { mysteryRank, pickStart } from '../app/src/lib/game/daily.js';
import { buildIndex } from '../app/src/lib/game/search.js';

const index = buildIndex(JSON.parse(readFileSync(new URL('../app/static/data/cities.json', import.meta.url), 'utf8')));
const [from = 0, to = 999] = process.argv.slice(2).map(Number);
const day0 = Date.UTC(2026, 11, 5); // anchorDate [2026, 11, 5] in index.js
const lines = [];
for (let d = from; d <= to; d++) {
  const r = mysteryRank(d);
  const m = index.cities[r - 1];
  const s = pickStart(d, m, index.cities);
  const date = new Date(day0 + d * 86400000).toISOString().slice(0, 10);
  lines.push([d, date, r, m.name, m.country, s.idx + 1, s.name].join('\t'));
}
process.stdout.write(lines.join('\n') + '\n');
