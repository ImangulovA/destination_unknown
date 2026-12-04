// Daily schedule. Pure and deterministic: the same day index always gives the same mystery city.
//
// RULE (Amal 04.12.26, from day 1 = 2026-12-06; replaces the 508-city cycle):
//   frozen      : released days (date <= 2026-12-05, i.e. day 0) keep their old mystery, data/frozen_days.js.
//   pool        = the 1500 most famous cities by Wikidata sitelinks among those that are the most famous holder of
//                 their name (lesser namesakes excluded), in fame order; data/mystery_pool.js, built by
//                 scripts/build_data.py. Frozen mysteries are taken out of the pool, so they never repeat.
//   weekday ramp: the pool is cut into 7 tiers of equal size by fame; weekday w (0 = Monday .. 6 = Sunday) draws
//                 from tier w, so Monday is the easiest (most famous) and Sunday the hardest. Day 0 is a Saturday.
//   per weekday : week = floor((day + 5) / 7) (weeks start on Monday); slot = week + w (the shift by w de-aligns
//                 the weekdays: all tiers have a similar continent mix, and without it the same continent came up on
//                 neighbouring days, up to 10 days in a row; with it the longest run over days 1..999 is 7).
//                 The tier of L cities is played in cycles of L slots: cycle = floor(slot / L), position =
//                 slot mod L (floor-based, negative days work).
//   per cycle   : each continent's cities of the tier are shuffled with a seeded PRNG (mulberry32 over an FNV-1a hash
//                 of "worldplay-ru:t<w>:<cycle>:<continent>"); the n cities of a continent get keys (j + 0.5) / n and
//                 the tier is sorted by key (ties by continent order EU, AS, NA, AF, SA, OC rotated by `cycle`), so
//                 each weekday spreads its continents evenly.
//   => tiers are disjoint and a tier repeats only after L (~214) weeks, so no city repeats within ~7 * 214 days
//      (more than the 1000 generated days).
import { MYSTERY_POOL } from './data/mystery_pool.js';
import { FROZEN_DAYS } from './data/frozen_days.js';
import { distanceKm } from './clues.js';

export const POOL_SIZE = MYSTERY_POOL.length; // 1500
export const LAST_FROZEN_DAY = Math.max(...Object.keys(FROZEN_DAYS).map(Number)); // 0 = 2026-12-05
const CONT_ORDER = ['EU', 'AS', 'NA', 'AF', 'SA', 'OC'];
const frozenRanks = new Set(Object.values(FROZEN_DAYS));
const free = MYSTERY_POOL.filter(([rank]) => !frozenRanks.has(rank));
/** TIERS[w] = [[rank, continent], ...] for weekday w (0 = Monday, most famous); sizes differ by at most 1. */
export const TIERS = Array.from({ length: 7 }, (_, w) =>
  free.slice(Math.floor((w * free.length) / 7), Math.floor(((w + 1) * free.length) / 7)));

/** 0 = Monday .. 6 = Sunday (day 0 = Saturday 2026-12-05). */
export const weekday = (dayIdx) => (((dayIdx + 5) % 7) + 7) % 7;
const weekOf = (dayIdx) => Math.floor((dayIdx + 5) / 7);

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
/** The play order (ranks) of weekday tier `w` in cycle `cycle`. */
export function tierOrder(w, cycle) {
  const ck = `${w}:${cycle}`;
  if (cycleCache.has(ck)) return cycleCache.get(ck);
  const byCont = new Map();
  for (const [rank, cont] of TIERS[w]) {
    if (!byCont.has(cont)) byCont.set(cont, []);
    byCont.get(cont).push(rank);
  }
  const rot = ((cycle % CONT_ORDER.length) + CONT_ORDER.length) % CONT_ORDER.length;
  const order = CONT_ORDER.map((_, i) => CONT_ORDER[(i + rot) % CONT_ORDER.length]).filter((c) => byCont.has(c));
  for (const c of byCont.keys()) if (!order.includes(c)) order.push(c);
  const keyed = [];
  order.forEach((cont, ci) => {
    const arr = byCont.get(cont).slice();
    const rnd = mulberry32(fnv1a(`worldplay-ru:t${w}:${cycle}:${cont}`));
    for (let i = arr.length - 1; i > 0; i--) {
      const j = Math.floor(rnd() * (i + 1));
      [arr[i], arr[j]] = [arr[j], arr[i]];
    }
    arr.forEach((rank, j) => keyed.push({ rank, key: (j + 0.5) / arr.length, ci }));
  });
  keyed.sort((x, y) => x.key - y.key || x.ci - y.ci);
  const seq = keyed.map((x) => x.rank);
  cycleCache.set(ck, seq);
  return seq;
}

/** Rank (1-based, = index + 1 in the city table) of the mystery city for a day. */
export function mysteryRank(dayIdx) {
  if (dayIdx in FROZEN_DAYS) return FROZEN_DAYS[dayIdx];
  const w = weekday(dayIdx);
  const L = TIERS[w].length;
  const slot = weekOf(dayIdx) + w;
  return tierOrder(w, Math.floor(slot / L))[((slot % L) + L) % L];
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
