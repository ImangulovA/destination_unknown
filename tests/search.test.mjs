// Autocomplete reachability test: every possible answer (mystery pool + frozen days) shows up in the suggestion
// list, typed by name, by its first 3 letters, or by its country. Run: node tests/search.test.mjs
import { readFileSync } from 'node:fs';
import { suggest, MAX_ROWS } from '../app/src/lib/game/search.js';
import { buildIndex } from '../app/src/lib/game/search.js';
import { mysteryRank } from '../app/src/lib/game/daily.js';
import { MYSTERY_POOL } from '../app/src/lib/game/data/mystery_pool.js';
import { FROZEN_DAYS } from '../app/src/lib/game/data/frozen_days.js';

const index = buildIndex(JSON.parse(readFileSync(new URL('../app/static/data/cities.json', import.meta.url), 'utf8')));
let ok = true;
const check = (cond, msg) => { console.log((cond ? 'PASS ' : 'FAIL ') + msg); if (!cond) ok = false; };
const shows = (query, city) => suggest(query, index, MAX_ROWS).some((r) => r.city.idx === city.idx);

// The regression: day 1 (2026-12-06) Бенидорм was 11th for "Бен" and cut by the old 8-row cap.
const day1 = index.cities[mysteryRank(1) - 1];
check(day1.name === 'Бенидорм', `day 1 mystery is Бенидорм (got ${day1.name})`);
for (const q of ['Бен', 'Бени', 'Испания', 'Испан']) check(shows(q, day1), `Бенидорм listed for "${q}"`);

// Every answer the schedule can ever give.
const ranks = new Set([...MYSTERY_POOL.map(([r]) => r), ...Object.values(FROZEN_DAYS)]);
const miss = { name: [], prefix3: [], country: [] };
for (const r of ranks) {
  const c = index.cities[r - 1];
  if (!c) { miss.name.push(`rank ${r} missing from cities.json`); continue; }
  if (!shows(c.name, c)) miss.name.push(c.name);
  if (!shows(c.name.slice(0, 3), c)) miss.prefix3.push(c.name);
  if (!shows(c.country, c)) miss.country.push(`${c.name} (${c.country})`);
}
for (const [k, list] of Object.entries(miss)) check(list.length === 0, `all ${ranks.size} answers listed by ${k}` + (list.length ? `: ${list.slice(0, 10).join(', ')}` : ''));

console.log(ok ? '\nALL PASS' : '\nSOME FAILED');
process.exit(ok ? 0 : 1);
