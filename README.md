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
python scripts/build_data.py     # rebuild cities.json + mystery_pool.js from ../sporcle-dailies/worldplay/data
```

Testing hook: open `/?debug=1` to get `window.__wp` (mystery, `fly(name)`, `hint()`, `state()`); not part of the game.

## Rules

- Limit: at most 15 flights (`engine.js`: `MAX_FLIGHTS`); the game is lost when the 15th flight misses. Kilometres are
  counted (end screen, share line) but not limited: the old 250,000 km fuel cap and the 50-flight cap were removed 04.12.26.
- Hints: up to 3 (`MAX_HINTS`), each gives the first still-missing of: name length, one letter (next unknown position),
  N/S or E/W direction (`HINT_ORDER` in `engine.js`). Direction clues use С/Ю/З/В.
- Score: `-flights` (fewer is better); share line is spoiler-free (one coloured square per flight, ❌ if not found).
- Progress (flight list, hints) survives reload: state is the event list `{events:[{g:cityIdx}|{h:1}]}`, replayed
  deterministically, stored under `worldplay-ru_day<N>` by the platform storage.

## Daily mystery rule (`app/src/lib/game/daily.js`)

- Released days are frozen: day 0 (2026-12-05) keeps the old rule's mystery (`data/frozen_days.js`: rank 55 Мюнхен,
  start Макао). Old rule: 508-city pool (top-500 core + 8 ext with sl >= 134), one 508-day cycle, commit 5ca51c1.
- Pool (from day 1 = 2026-12-06) = the 1500 most famous cities by Wikidata sitelinks `sl` (cut-off sl >= 82) among
  the cities that are the first (lowest rank) holder of their normalised name, in fame order (`data/mystery_pool.js`,
  built by `scripts/build_data.py`). 78 lesser namesakes (e.g. Бирмингем, США; Сан-Хосе, Коста-Рика) are never
  mysteries, so the name a player types (Enter / first autocomplete row = lowest rank) is the mystery. The win check
  itself compares coordinates (same normalised name and < 1 km), so it was never ambiguous.
- Weekday ramp: the pool minus frozen mysteries is cut into 7 equal tiers by fame; Monday draws from the most famous
  tier, Sunday from the least famous (median fame rank per tier Mon..Sun: 109 320 533 712 883 1028 1161).
  slot = floor((day + 5) / 7) + weekday; tier of L (~214) cities played in cycles of L slots. Tiers are disjoint, so
  days 0..999 are 1000 distinct cities.
- Continents are interleaved proportionally inside each tier: the n cities of a continent get keys (j + 0.5)/n, shuffled
  by a seeded PRNG (FNV-1a of `worldplay-ru:t<weekday>:<cycle>:<continent>` -> mulberry32). Days 1..999: EU 496, AS 229,
  NA 137, AF 68, SA 47, OC 22; longest same-continent run 7 days (Europe is half the pool).
- Day 0 = 5 December 2026 (`anchorDate` in `index.js`). `node tests/dump_schedule.mjs > x.tsv` dumps days 0..999
  (mystery + start) to diff before/after a rule change.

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
