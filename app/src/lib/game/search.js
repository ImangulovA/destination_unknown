// City autocomplete. Rules follow worldplay/data/autocomplete.py (baseline "substring" + country "prefix",
// ranking tier 0 prefix, 1 other word start, 2 inner substring, 3 city of a matched country; ties by fame rank)
// with the UI limits of this game: from 2 letters, every match is listed (the list scrolls; a cap hid mystery cities
// such as day 1 Бенидорм, 11th for "Бен").
// The data source (the only place that knows the file format) is data.js loadCities().
import { norm, wordStarts, fromLatinKeys, lettersRu } from './norm.js';

export const MIN_QUERY = 2;
export const MAX_ROWS = Infinity;

/** Build the in-memory index from the parsed cities.json. */
export function buildIndex(raw) {
  const countries = raw.countries.map(([cc, name, cont]) => ({ cc, name, cont, key: norm(name) }));
  const cities = raw.cities.map(([name, ci, letters, lat, lon], i) => {
    const keys = [name, ...(raw.alt[i] || [])].map((s) => ({ k: norm(s), starts: wordStarts(s) })).filter((x) => x.k);
    return {
      idx: i, rank: i + 1, name, country: countries[ci].name, cc: countries[ci].cc, cont: countries[ci].cont,
      letters, lat, lon, keys, old: (raw.old[i] || []).map(norm), nameKey: norm(name)
    };
  });
  return { cities, countries };
}

function tier(city, q) {
  let best = null;
  for (const { k, starts } of city.keys) {
    if (k.startsWith(q)) return 0;
    if (starts.slice(1).some((s) => k.startsWith(q, s))) best = 1;
    else if (best === null && k.includes(q)) best = 2;
  }
  return best;
}

/** Up to `limit` rows for a typed query (Latin keys are mapped to ЙЦУКЕН first). Row = { city, tier, text }. */
export function suggest(query, index, limit = MAX_ROWS) {
  const q = norm(fromLatinKeys(query));
  if (q.length < MIN_QUERY) return [];
  const hits = [];
  const direct = new Set();
  for (const c of index.cities) {
    const t = tier(c, q);
    if (t !== null) { hits.push({ city: c, tier: t }); direct.add(c.idx); }
  }
  const ccs = new Set(index.countries.filter((x) => x.key.startsWith(q)).map((x) => x.cc));
  if (ccs.size) for (const c of index.cities) if (ccs.has(c.cc) && !direct.has(c.idx)) hits.push({ city: c, tier: 3 });
  hits.sort((a, b) => a.tier - b.tier || a.city.rank - b.city.rank);
  return hits.slice(0, limit).map((h) => ({ ...h, text: rowText(h.city) }));
}

/** "Город, Страна (N букв)" */
export const rowText = (c) => `${c.name}, ${c.country} (${lettersRu(c.letters)})`;

/** Exact answer on Enter: name, alt or old spelling, normalised. Returns a unique-best city or null (ambiguous -> best fame rank). */
export function matchExact(text, index) {
  const q = norm(fromLatinKeys(text));
  if (!q) return null;
  for (const c of index.cities) if (c.keys.some((x) => x.k === q) || c.old.includes(q)) return c;
  return null;
}
