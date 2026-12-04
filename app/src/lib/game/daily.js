// Daily schedule. Pure and deterministic: the same day index always gives the same mystery city.
//
// RULE (Amal's defaults 04.12.26; pool extended 04.12.26):
//   pool        = the 500 most famous cities (cities_ru.json `rank` <= 500) PLUS every extension city
//                 (`why` == "ext") whose Wikidata sitelink count sl >= the 10th percentile of sl over the top-500
//                 core (134 today). That is 500 + 8 = 508 cities, see data/mystery_pool.js (built by
//                 scripts/build_data.py, which computes the threshold from the data).
//   cycle       = floor(day / N) with N = pool size (508); position = day mod N (floor-based, so negative days work).
//   per cycle   : each continent's cities are shuffled with a seeded PRNG (mulberry32 over an FNV-1a hash of
//                 "worldplay-ru:<cycle>:<continent>"); the n cities of a continent get keys (j + 0.5) / n
//                 (j = 0..n-1) and all N are sorted by key (ties by continent order EU, AS, NA, AF, SA, OC rotated
//                 by `cycle`). This spreads every continent evenly over the cycle, so the rare continents
//                 (OC 17, SA 24 of 508) never bunch up and no continent runs for long.
//   => the N days of one cycle (days Nc .. Nc+N-1) use every pool city exactly once, so days 0..499 are 500
//      distinct cities (no repeat within 500 days, in fact within 508).
//   Across a cycle seam a city can recur earlier than N days later (cycle c's last days vs cycle c+1's first days);
//   the guarantee is "no repeat within the N days of one cycle".
import { MYSTERY_POOL } from './data/mystery_pool.js';
import { distanceKm } from './clues.js';

export const CYCLE = MYSTERY_POOL.length; // 508
const CONT_ORDER = ['EU', 'AS', 'NA', 'AF', 'SA', 'OC'];

function fnv1a(str) {
  let h = 2166136261;
  for (let i = 0; i < str.length; i++) { h ^= str.charCodeAt(i); h = Math.imul(h, 16777619) >>> 0; }
  return h >>> 0;
}
function mulberry32(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const cycleCache = new Map();
/** The N-long list of ranks for one cycle, in play order. */
export function cycleOrder(cycle) {
  if (cycleCache.has(cycle)) return cycleCache.get(cycle);
  const byCont = new Map();
  for (const [rank, cont] of MYSTERY_POOL) {
    if (!byCont.has(cont)) byCont.set(cont, []);
    byCont.get(cont).push(rank);
  }
  const lists = [];
  const rot = ((cycle % CONT_ORDER.length) + CONT_ORDER.length) % CONT_ORDER.length;
  const order = CONT_ORDER.map((_, i) => CONT_ORDER[(i + rot) % CONT_ORDER.length]).filter((c) => byCont.has(c));
  for (const c of byCont.keys()) if (!order.includes(c)) order.push(c);
  for (const cont of order) {
    const arr = byCont.get(cont).slice();
    const rnd = mulberry32(fnv1a(`worldplay-ru:${cycle}:${cont}`));
    for (let i = arr.length - 1; i > 0; i--) {
      const j = Math.floor(rnd() * (i + 1));
      [arr[i], arr[j]] = [arr[j], arr[i]];
    }
    lists.push(arr);
  }
  // Proportional interleave: item j (0-based) of a continent with n cities gets key (j + 0.5) / n; sort all 500 by
  // key (ties by continent order). Each continent is spread evenly over the whole cycle.
  const keyed = [];
  lists.forEach((arr, ci) => arr.forEach((rank, j) => keyed.push({ rank, key: (j + 0.5) / arr.length, ci })));
  keyed.sort((x, y) => x.key - y.key || x.ci - y.ci);
  const seq = keyed.map((x) => x.rank);
  cycleCache.set(cycle, seq);
  return seq;
}

/** Rank (1-based, = index + 1 in the city table) of the mystery city for a day. */
export function mysteryRank(dayIdx) {
  const cycle = Math.floor(dayIdx / CYCLE);
  const pos = ((dayIdx % CYCLE) + CYCLE) % CYCLE;
  return cycleOrder(cycle)[pos];
}

/**
 * Start city: deterministic per day among the 100 most famous cities, on another continent than the mystery and
 * at least 3,000 km from it (so the first flight is informative); falls back to "other continent" only.
 */
export function pickStart(dayIdx, mystery, cities) {
  const top = cities.slice(0, 100).filter((c) => c.idx !== mystery.idx);
  let pool = top.filter((c) => c.cont !== mystery.cont && distanceKm(c.lat, c.lon, mystery.lat, mystery.lon) >= 3000);
  if (!pool.length) pool = top.filter((c) => c.cont !== mystery.cont);
  const rnd = mulberry32(fnv1a(`worldplay-ru:start:${dayIdx}`));
  return pool[Math.floor(rnd() * pool.length)];
}
