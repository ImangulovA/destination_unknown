// Data loading: the ONE place that knows where city data lives (static/data/cities.json, built by
// scripts/build_data.py from worldplay/data). Everything else works on the index returned by loadCities().
import { base } from '$app/paths';
import { buildIndex } from './search.js';

let cache = null;
export function loadCities() {
  cache ??= fetch(`${base}/data/cities.json`).then((r) => {
    if (!r.ok) throw new Error('cities.json ' + r.status);
    return r.json();
  }).then(buildIndex);
  return cache;
}

export const assetUrl = (name) => `${base}/data/${name}`;
