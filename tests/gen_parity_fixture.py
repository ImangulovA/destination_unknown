#!/usr/bin/env python3
"""Generate tests/fixtures/parity.json with the Python reference (worldplay/data/clue_features.py).

300 seeded random cases. A case = one mystery city (any of the 5,000) and 1..6 flights (guess cities, 40 % forced to
the mystery's name length so the same-position-letter clues are exercised), a puzzle key; expected = per flight
{solved, distance_km, texts} from flight_clue() + clue_text_ru(), with the Knowledge carried across the flights.
Run: python tests/gen_parity_fixture.py  (plain Python 3; the build machine used ~/.cache/sporcle-dailies/venv-worldplay-data)
"""
import json, os, random, sys
from collections import Counter
from pathlib import Path

# Sibling Drive folder personal_projects/sporcle-dailies/worldplay/data (override: WORLDPLAY_DATA).
DATA = Path(os.environ.get("WORLDPLAY_DATA") or Path(__file__).resolve().parents[2] / "sporcle-dailies/worldplay/data")
sys.path.insert(0, str(DATA))
from clue_features import Knowledge, flight_clue, clue_text_ru  # noqa: E402
from textnorm import norm  # noqa: E402

N_CASES, SEED = 300, 20261205
doc = json.loads((DATA / "cities_ru.json").read_text(encoding="utf-8"))
cities = sorted(doc["cities"], key=lambda c: c["rank"])
by_len = {}
for i, c in enumerate(cities):
    by_len.setdefault(len(norm(c["name"])), []).append(i)

rng = random.Random(SEED)
cases, kinds = [], Counter()
for n in range(N_CASES):
    m = rng.randrange(len(cities))
    key = f"worldplay-ru-{rng.randrange(10**6)}"
    k = Knowledge()
    guesses, expected = [], []
    for fi in range(rng.randint(1, 6)):
        same = by_len[len(norm(cities[m]["name"]))]
        g = rng.choice(same) if rng.random() < 0.4 else rng.randrange(len(cities))
        if g == m:
            g = (g + 1) % len(cities)
        r = flight_clue(cities[g], cities[m], k, guess_index=fi, puzzle_key=key)
        for c in r["clues"]:
            kinds[c[0]] += 1
        guesses.append(g)
        expected.append({"solved": r["solved"], "distance_km": r["distance_km"],
                         "texts": [clue_text_ru(c) for c in r["clues"]]})
    cases.append({"mystery": m, "key": key, "guesses": guesses, "expected": expected})
out = Path(__file__).parent / "fixtures" / "parity.json"
out.parent.mkdir(exist_ok=True)
out.write_text(json.dumps({"seed": SEED, "cases": cases}, ensure_ascii=False), encoding="utf-8")
print(f"{out}: {len(cases)} cases, {sum(len(c['guesses']) for c in cases)} flights; clue kinds {dict(kinds)}")
