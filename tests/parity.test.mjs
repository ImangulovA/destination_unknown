// Clue-engine parity: JS (src/lib/game/clues.js) vs Python reference fixtures. Run: node tests/parity.test.mjs
import { readFileSync } from 'node:fs';
import { buildIndex } from '../app/src/lib/game/search.js';
import { newKnowledge, flightClue, clueTextRu } from '../app/src/lib/game/clues.js';

const here = (p) => new URL(p, import.meta.url);
const index = buildIndex(JSON.parse(readFileSync(here('../app/static/data/cities.json'), 'utf8')));
const fx = JSON.parse(readFileSync(here('./fixtures/parity.json'), 'utf8'));

let pass = 0;
const fails = [];
for (const [n, c] of fx.cases.entries()) {
  const m = index.cities[c.mystery];
  const k = newKnowledge();
  const got = c.guesses.map((g, fi) => {
    const r = flightClue(index.cities[g], m, k, fi, c.key);
    return { solved: r.solved, distance_km: r.distance_km, texts: r.clues.map(clueTextRu) };
  });
  if (JSON.stringify(got) === JSON.stringify(c.expected)) pass++;
  else fails.push({ n, got, expected: c.expected });
}
console.log(`parity: ${pass}/${fx.cases.length} cases identical (clue text + distance_km + solved, every flight)`);
if (fails.length) { console.log(JSON.stringify(fails.slice(0, 2), null, 1)); process.exit(1); }
