// Daily-mystery schedule test. Run: node tests/daily.test.mjs
import { readFileSync } from 'node:fs';
import { mysteryRank, cycleOrder, CYCLE } from '../app/src/lib/game/daily.js';
import { MYSTERY_POOL } from '../app/src/lib/game/data/mystery_pool.js';
import { buildIndex } from '../app/src/lib/game/search.js';

const index = buildIndex(JSON.parse(readFileSync(new URL('../app/static/data/cities.json', import.meta.url), 'utf8')));
let ok = true;
const check = (cond, msg) => { console.log((cond ? 'PASS ' : 'FAIL ') + msg); if (!cond) ok = false; };

const poolRanks = new Set(MYSTERY_POOL.map(([r]) => r));
const ext = [...poolRanks].filter((r) => r > 500);
console.log(`pool size N = ${MYSTERY_POOL.length} = 500 (top-500 core) + ${ext.length} ext cities with sl >= p10 of top-500 (134); CYCLE = ${CYCLE}`);
check(CYCLE === MYSTERY_POOL.length && CYCLE === 508, `cycle length ${CYCLE} = pool size 508`);
const ranks = Array.from({ length: 500 }, (_, d) => mysteryRank(d));
check(new Set(ranks).size === 500, `days 0..499 give ${new Set(ranks).size}/500 distinct cities`);
check(ranks.every((r) => poolRanks.has(r)), 'all 500 mysteries are in the pool (top-500 core + qualifying ext)');
const full = Array.from({ length: CYCLE }, (_, d) => mysteryRank(d));
check(new Set(full).size === CYCLE && full.every((r) => poolRanks.has(r)), `days 0..${CYCLE - 1} give all ${CYCLE} pool cities exactly once`);
check(ext.every((r) => r > 1800), 'every extra pool city is an ext city (rank > 1800 = after the 1,800 core)');
console.log('ext pool cities:', ext.map((r) => index.cities[r - 1].name).join(', '));
check(ranks.every((r) => index.cities[r - 1].rank === r), 'rank r matches city index r-1 in cities.json');
const cont = {};
for (const r of ranks) cont[index.cities[r - 1].cont] = (cont[index.cities[r - 1].cont] || 0) + 1;
console.log('continent counts over days 0..499:', JSON.stringify(cont));
const first20 = ranks.slice(0, 20).map((r) => index.cities[r - 1].cont);
console.log('first 20 days continents:', first20.join(' '));
// rotation: continents are spread proportionally, so every 100-day window has about 100 * share of each continent
const win = (a, b) => { const o = {}; for (const r of ranks.slice(a, b)) o[index.cities[r - 1].cont] = (o[index.cities[r - 1].cont] || 0) + 1; return o; };
const oc = [0, 100, 200, 300, 400].map((a) => win(a, a + 100).OC || 0);
check(oc.every((n) => n >= 2 && n <= 5), `OC (17 of 508 = 3.3%) appears 2..5 times in every 100-day window: ${oc.join(', ')}`);
const c1 = Array.from({ length: CYCLE }, (_, d) => mysteryRank(CYCLE + d));
check(new Set(c1).size === CYCLE, `days ${CYCLE}..${2 * CYCLE - 1} (cycle 1) are also ${CYCLE} distinct cities`);
check(JSON.stringify(c1) !== JSON.stringify(ranks), 'cycle 1 order differs from cycle 0');
check(mysteryRank(-1) === cycleOrder(-1)[CYCLE - 1], 'negative day -1 -> cycle -1, last position');
check(mysteryRank(7) === mysteryRank(7), 'deterministic');
const maxRun = full.reduce((acc, r, i) => { const c = index.cities[r - 1].cont; const prev = i ? index.cities[full[i - 1] - 1].cont : null; const run = c === prev ? acc.run + 1 : 1; return { run, max: Math.max(acc.max, run) }; }, { run: 0, max: 0 });
console.log('longest same-continent run in cycle 0 (508 days):', maxRun.max, 'days');
check(maxRun.max <= 4, 'longest same-continent run <= 4 days');
process.exit(ok ? 0 : 1);
