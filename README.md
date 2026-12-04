# Куда летим? (worldplay-ru)

Russian daily game: find the mystery city by flying between cities and reading clues. Own implementation
(SvelteKit + adapter-static, Svelte 5, D3 canvas globe / Equal Earth flat map); no third-party game code or assets.
Built on the `daily_github_game` platform template (`docs/GAME_CONTRACT.md`).

## Run

```
scripts/setup_deps.sh            # once: deps live in ~/.cache/sporcle-dailies/node/worldplay-ru, symlinked into app/
cd app && npm run dev            # dev server
cd app && npm run build && npm run preview
node tests/parity.test.mjs       # JS clue engine vs Python reference, 300 seeded pairs
node tests/daily.test.mjs        # daily rotation tests
python3 scripts/build_data.py    # rebuild cities.json + mystery_pool.js from the read-only worldplay inputs
```

Testing hook: open `/?debug=1` to get `window.__wp` (mystery, `fly(name)`, `hint()`, `state()`); not part of the game.

## Rules

- Fuel: 250,000 km or 50 flights, whichever runs out first (`engine.js`: `FUEL_KM`, `MAX_FLIGHTS`).
- Hints: up to 3 (`MAX_HINTS`), each gives the first still-missing of: name length, one letter (next unknown position),
  N/S or E/W direction (`HINT_ORDER` in `engine.js`). Direction clues use С/Ю/З/В.
- Score: `-flights` (fewer is better); share line is spoiler-free (one coloured square per flight).
- Progress (flight list, hints) survives reload: state is the event list `{events:[{g:cityIdx}|{h:1}]}`, replayed
  deterministically, stored under `worldplay-ru_day<N>` by the platform storage.

## Daily mystery rule (`app/src/lib/game/daily.js`)

- Pool = top-500 core (`rank <= 500`) PLUS every extension city (`why == "ext"`) with `sl >= P10_SL_TOP500`.
  `P10_SL_TOP500` = 10th percentile of Wikidata sitelinks over the top-500 core = `sorted(sl)[50]` = 134, computed in
  `scripts/build_data.py` from the data (no hard-coded names). Added today: 8 cities, so N = 500 + 8 = 508.
- Cycle c = floor(day / N), position = day mod N. Within a cycle every pool city appears exactly once, so days 0..507
  give 508 distinct cities (test: days 0..499 = 500/500 distinct).
- Continents are interleaved proportionally: the n cities of a continent get keys (j + 0.5)/n, shuffled by a seeded
  PRNG (FNV-1a hash of `worldplay-ru:<cycle>:<continent>` -> mulberry32). Result, days 0..499: EU 197, AS 112, NA 87,
  AF 63, SA 24, OC 17; longest same-continent run in a cycle: 2 days. Deterministic, no state.
- Day 0 = 5 December 2026 (`anchorDate` in `index.js`).

## Shipped data (gzip sizes = `gzip -c file | wc -c`)

| file | raw bytes | gzip bytes |
|---|---|---|
| `app/static/data/cities.json` | 271,817 | 105,187 |
| `app/static/data/countries-110m.json` | 107,761 | 38,995 |
| `app/static/data/names-ru.json` | 4,806 | 1,879 |
| total | 384,384 | 146,061 |

Total gzip = 105,187 + 38,995 + 1,879 = 146,061 bytes. Loaded once at game start.

## Attribution

City data: GeoNames (CC BY 4.0). Wikidata (CC0): sitelinks, Russian names. Natural Earth via world-atlas
(public domain; `app/static/data/LICENSE-world-atlas`). Shown in the game footer.
