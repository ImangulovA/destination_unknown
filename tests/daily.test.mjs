// Daily-mystery schedule test. Run: node tests/daily.test.mjs
import { readFileSync } from 'node:fs';
import { mysteryRank, pickStart, tierOrder, TIERS, POOL_SIZE, LAST_FROZEN_DAY, weekday } from '../app/src/lib/game/daily.js';
import { MYSTERY_POOL } from '../app/src/lib/game/data/mystery_pool.js';
import { FROZEN_DAYS } from '../app/src/lib/game/data/frozen_days.js';
import { buildIndex } from '../app/src/lib/game/search.js';

const index = buildIndex(JSON.parse(readFileSync(new URL('../app/static/data/cities.json', import.meta.url), 'utf8')));
const city = (r) => index.cities[r - 1];
let ok = true;
const check = (cond, msg) => { console.log((cond ? 'PASS ' : 'FAIL ') + msg); if (!cond) ok = false; };
const DAYS = 1000;

// Released days never change (rule 04.12.26): day 0 = 2026-12-05 keeps the old rule's mystery and start.
check(LAST_FROZEN_DAY === 0, 'last frozen day = 0 (2026-12-05)');
const d0 = city(mysteryRank(0));
check(mysteryRank(0) === 55 && d0.name === 'Мюнхен' && pickStart(0, d0, index.cities).name === 'Макао',
  'day 0 unchanged: Мюнхен (rank 55), start Макао');

// Pool: 1500 by fame, only the first holder of each normalised name.
const poolRanks = new Set(MYSTERY_POOL.map(([r]) => r));
check(POOL_SIZE === 1500 && poolRanks.size === 1500, `pool size ${POOL_SIZE} = 1500 distinct cities`);
const firstRank = new Map();
for (const c of index.cities) if (!firstRank.has(c.nameKey)) firstRank.set(c.nameKey, c.rank);
check([...poolRanks].every((r) => firstRank.get(city(r).nameKey) === r), 'no pool city has a more famous namesake (first by rank)');
const keys = [...poolRanks].map((r) => city(r).nameKey);
check(new Set(keys).size === keys.length, 'pool names are unique after norm()');
check(MYSTERY_POOL.every(([r, cont]) => city(r).cont === cont), 'pool continent codes match cities.json');

// Weekday tiers: disjoint, cover the pool minus the frozen mysteries, Monday most famous.
const tierSizes = TIERS.map((t) => t.length);
console.log('tier sizes Mon..Sun:', tierSizes.join(' '));
check(tierSizes.reduce((a, b) => a + b, 0) === POOL_SIZE - Object.keys(FROZEN_DAYS).filter((d) => poolRanks.has(FROZEN_DAYS[d])).length,
  'tiers cover the pool minus the frozen mysteries');
check(Math.max(...tierSizes) - Math.min(...tierSizes) <= 1, 'tier sizes differ by at most 1');
const medRank = (t) => { const a = t.map(([r]) => r).sort((x, y) => x - y); return a[a.length >> 1]; };
console.log('median fame rank per tier Mon..Sun:', TIERS.map(medRank).join(' '));
check(TIERS.every((t, w) => w === 0 || medRank(t) > medRank(TIERS[w - 1])), 'tiers get harder Mon -> Sun (median rank grows)');
check(weekday(0) === 5 && weekday(2) === 0 && weekday(1) === 6, 'day 0 = Saturday, day 1 = Sunday, day 2 = Monday');

// Generated days 1..999.
const ranks = Array.from({ length: DAYS }, (_, d) => mysteryRank(d));
check(new Set(ranks).size === DAYS, `days 0..${DAYS - 1}: ${new Set(ranks).size}/${DAYS} distinct mysteries`);
check(ranks.slice(1).every((r) => poolRanks.has(r)), 'days 1..999 all come from the pool');
check(ranks.slice(1).every((r, i) => TIERS[weekday(i + 1)].some(([x]) => x === r)), 'every day uses its weekday tier');
const L = TIERS[0].length;
check(new Set(tierOrder(0, 0)).size === L, `a tier cycle (Monday, ${L} weeks) has no repeat`);
const cont = {};
for (const r of ranks.slice(1)) cont[city(r).cont] = (cont[city(r).cont] || 0) + 1;
console.log('continent counts over days 1..999:', JSON.stringify(cont));
let run = 1, maxRun = 1;
for (let i = 2; i < DAYS; i++) { run = city(ranks[i]).cont === city(ranks[i - 1]).cont ? run + 1 : 1; maxRun = Math.max(maxRun, run); }
console.log('longest same-continent run over days 1..999:', maxRun, 'days');
check(maxRun <= 7, 'longest same-continent run <= 7 days');
check(Number.isInteger(mysteryRank(-1)) && mysteryRank(-1) === mysteryRank(-1), 'negative day works and is deterministic');
check(ranks.every((r, d) => pickStart(d, city(r), index.cities).idx !== r - 1), 'start city is never the mystery');
process.exit(ok ? 0 : 1);
