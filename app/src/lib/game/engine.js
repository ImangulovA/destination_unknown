// Game state machine (pure, no DOM): flights, clues, hints, win/lose. Replayable from an event list,
// which is exactly what is stored as resumable state: events = [{ g: cityIdx } | { h: 1 }].
import { norm } from './norm.js';
import { distanceKm, newKnowledge, flightClue, clueTextRu, nameClues, knownPositions, pattern, narrowingAxes, chooseAxis,
  direction, applyDirection } from './clues.js';

// Limit (Amal 04.12.26): at most 15 flights; the game is lost when the 15th flight is not the mystery city.
// Kilometres are only counted (score detail, share line), never limited (the old 250,000 km fuel cap is gone).
export const MAX_FLIGHTS = 15;
export const MAX_HINTS = 3;
export const HINT_ORDER = ['length', 'letter', 'direction']; // research: "next missing clue type"

export function newGame({ key, mystery, start }) {
  return { key, mystery, start, current: start, k: newKnowledge(), feed: [], cuts: [], visited: [start], events: [],
    km: 0, flights: 0, hints: 0, dists: [], won: false, lost: false, gaveUp: false };
}

export const isOver = (g) => g.won || g.lost;

/** Fly to `guess` (a city from the index). Returns { ok, reason? }. Mutates g. */
export function fly(g, guess) {
  if (isOver(g)) return { ok: false, reason: 'over' };
  if (guess === g.current) return { ok: false, reason: 'here' };
  if (g.visited.includes(guess)) return { ok: false, reason: 'visited' };
  const leg = Math.round(distanceKm(g.current.lat, g.current.lon, guess.lat, guess.lon));
  const r = flightClue(guess, g.mystery, g.k, g.flights, g.key);
  g.flights += 1;
  g.km += leg;
  g.events.push({ g: guess.idx });
  g.visited.push(guess);
  g.dists.push(r.distance_km);
  const texts = r.clues.map(clueTextRu);
  for (const c of r.clues) if (c[0] === 'direction') g.cuts.push({ dir: c[1], lat: guess.lat, lon: guess.lon });
  g.feed.push({ type: 'flight', city: guess, leg, km: g.km, toMystery: r.distance_km, clues: r.clues, texts, n: g.flights });
  g.current = guess;
  if (r.solved || guess.idx === g.mystery.idx) g.won = true;
  else if (g.flights >= MAX_FLIGHTS) g.lost = true;
  return { ok: true };
}

/** Which hint the next press would give: first of HINT_ORDER whose information is still missing, or null. */
export function nextHint(g) {
  if (g.hints >= MAX_HINTS || isOver(g)) return null;
  const { k } = g;
  for (const t of HINT_ORDER) {
    if (t === 'length' && k.length === null) return t;
    if (t === 'letter' && k.length !== null && Object.keys(knownPositions(k)).length < k.length) return t;
    if (t === 'direction' && narrowingAxes(g.current, k).length) return t;
  }
  return null;
}

export function useHint(g) {
  const t = nextHint(g);
  if (!t) return { ok: false };
  const { k, mystery: M } = g;
  const m = norm(M.name);
  let tuple;
  if (t === 'length') {
    k.length = k.minLen = k.maxLen = m.length;
    tuple = ['exact', m.length];
  } else if (t === 'letter') {
    const known = knownPositions(k);
    let i = 0;
    while (i in known) i++;
    k.letters[i] = m[i];
    if (i === 0) k.first = m[0];
    if (i === k.length - 1) k.last = m[i];
    tuple = ['hint_letter', i, m[i], pattern(k)];
  } else {
    const axis = chooseAxis(narrowingAxes(g.current, k), g.hints, norm(g.current.name), g.key);
    const d = direction(g.current, M, axis);
    applyDirection(g.current, d, k);
    g.cuts.push({ dir: d, lat: g.current.lat, lon: g.current.lon });
    tuple = ['direction', d, g.current.name];
  }
  g.hints += 1;
  g.events.push({ h: 1 });
  const text = tuple[0] === 'hint_letter'
    ? `${tuple[1] + 1}-я буква ${tuple[2]} · Шаблон: ${tuple[3]}`
    : clueTextRu(tuple);
  g.feed.push({ type: 'hint', kind: t, clues: [tuple], texts: [text], n: g.hints });
  return { ok: true, kind: t };
}

export function giveUp(g) { if (!isOver(g)) { g.lost = true; g.gaveUp = true; } }

/** Rebuild a game from saved events (instant replay; no animation). */
export function replay(opts, events, citiesByIdx) {
  const g = newGame(opts);
  for (const e of events || []) {
    if (e.g !== undefined) fly(g, citiesByIdx[e.g]);
    else if (e.h) useHint(g);
  }
  return g;
}

/** Knowledge summary for the "what we know" panel. */
export function knowledge(g) {
  const k = g.k;
  const known = knownPositions(k);
  return {
    length: k.length, minLen: k.minLen > 1 ? k.minLen : null, maxLen: k.maxLen,
    pattern: pattern(k), first: k.first ?? known[0] ?? null, last: k.last ?? (k.length ? known[k.length - 1] : null) ?? null
  };
}

/** Result blob for the platform (`onfinish`). Keeps the mystery name: it is revealed on the end screen only. */
export function resultOf(g) {
  return {
    won: g.won, gaveUp: g.gaveUp, moves: g.flights, flights: g.flights, km: g.km, hints: g.hints, dists: g.dists,
    mystery: g.mystery.name, country: g.mystery.country
  };
}
