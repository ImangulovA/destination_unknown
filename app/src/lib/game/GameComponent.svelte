<script>
  // ===========================================================================
  // "Куда летим?": find the mystery city by flying. Platform contract (docs/GAME_CONTRACT.md):
  //   props  puzzle {day, rank}, dayIdx, saved (= last onprogress blob)
  //   calls  onstart() once, onprogress(state), onfinish(result) once
  // Game rules live in engine.js, clue maths in clues.js (port of clue_features.py), schedule in daily.js.
  // ===========================================================================
  import { onMount, onDestroy } from 'svelte';
  import { loadCities } from './data.js';
  import { suggest, matchExact, rowText, MAX_ROWS } from './search.js';
  import { fromLatinKeys, lettersRu } from './norm.js';
  import { pickStart } from './daily.js';
  import { createMap } from './globe.js';
  import WinParty from './WinParty.svelte';
  import { winStamp, fireConfetti, PARTY_MS } from './celebrate.js';
  import { newGame, fly, useHint, giveUp, replay, nextHint, knowledge, resultOf, isOver, MAX_FLIGHTS, MAX_HINTS } from './engine.js';

  let { puzzle, dayIdx, saved = null, onstart, onprogress, onfinish } = $props();

  const fmt = new Intl.NumberFormat('ru-RU');
  const HINT_LABEL = { length: 'длина названия', letter: 'одна буква', direction: 'направление' };

  let canvas = $state(null);
  let map = null;
  let index = null;
  let g = null; // engine state (plain object, mutated by engine.js); the UI reads `snap`
  let snap = $state.raw(null);
  let mode = $state('globe');
  let query = $state('');
  let rows = $state.raw([]);
  let active = $state(0);
  let message = $state('');
  let pending = $state.raw(null); // city picked on the map, waiting for confirmation
  let busy = $state(false);
  let loadError = $state('');
  let giveUpArmed = $state(false);
  let startedOnce = !!saved;
  let finished = false;
  let reported = false;
  let finishTimer = 0;
  let party = $state.raw(null); // stamp props while the win overlay plays
  let alive = true;

  function sync() {
    const k = knowledge(g);
    snap = {
      feed: g.feed.slice().reverse(), flights: g.flights, km: g.km, hints: g.hints, current: g.current, start: g.start,
      over: isOver(g), won: g.won, lost: g.lost, gaveUp: g.gaveUp, know: k, next: nextHint(g)
    };
  }
  // inFlight: the engine already knows the new city, but the plane is still in the air, so the map keeps
  // showing the previous position (new direction cuts are drawn right away).
  function drawState(inFlight = false) {
    const seen = inFlight ? g.visited.slice(0, -1) : g.visited;
    const legs = [];
    for (let i = 1; i < seen.length; i++) legs.push({ a: seen[i - 1], b: seen[i] });
    map.set({ current: seen[seen.length - 1], history: legs, visited: new Set(seen), cuts: g.cuts.slice(), target: g.mystery, won: g.won && !inFlight, flight: null });
  }
  function persist() { onprogress?.({ events: g.events.slice() }); }
  function begin() { if (!startedOnce) { startedOnce = true; onstart?.(); } }
  function finishIfOver(delay = 900) {
    if (!isOver(g) || finished) return;
    finished = true;
    finishTimer = setTimeout(finishNow, delay);
  }
  function finishNow() {
    clearTimeout(finishTimer);
    if (!alive || reported) return;
    reported = true;
    onfinish?.(resultOf(g));
  }
  // Win moment: rings on the map, horns + confetti + stamp; the end screen opens after PARTY_MS or on a tap.
  function celebrateWin(city) {
    const r = resultOf(g);
    map.celebrate(city);
    party = winStamp(r);
    setTimeout(() => fireConfetti(r.flights), 300);
    finishIfOver(PARTY_MS);
  }

  onMount(async () => {
    try {
      index = await loadCities();
    } catch (e) {
      loadError = 'Не удалось загрузить города: ' + e.message;
      return;
    }
    if (!alive) return;
    const mystery = index.cities[puzzle.rank - 1];
    const start = pickStart(dayIdx, mystery, index.cities);
    const opts = { key: `worldplay-ru-${dayIdx}`, mystery, start };
    g = saved?.events ? replay(opts, saved.events, index.cities) : newGame(opts);
    map = createMap(canvas, { onCityClick: (c) => { if (!busy && !isOver(g)) { pending = c; message = ''; map.setPulse(c); } }, onHover: null });
    map.setDots(index.cities.slice(0, 150));
    await map.ready;
    if (!alive) return;
    map.centerOn(g.current);
    drawState();
    sync();
    if (isOver(g)) finishIfOver(0);
    if (new URLSearchParams(location.search).get('debug') === '1') exposeDebug(); // testing hook, not part of the game
  });
  onDestroy(() => { alive = false; clearTimeout(finishTimer); map?.destroy(); });

  // ---------- actions ----------
  async function doFly(city, { instant = false } = {}) {
    if (busy || !g || isOver(g)) return false;
    pending = null; map.setPulse(null);
    if (city === g.current) { message = `Вы уже в городе ${city.name}.`; return false; }
    if (g.visited.includes(city)) { message = `В городе ${city.name} вы уже были.`; return false; }
    busy = true; message = ''; query = ''; rows = [];
    begin();
    const from = g.current;
    // Clues, fuel and the feed update now; the animation runs alongside and only the map waits for landing.
    fly(g, city);
    sync(); persist();
    drawState(true);
    await map.flyTo(from, city, { instant });
    if (!alive) return false;
    drawState();
    busy = false;
    if (g.won && !instant) celebrateWin(city);
    else finishIfOver();
    return true;
  }

  function doHint() {
    if (!g || busy || isOver(g)) return;
    begin();
    if (!useHint(g).ok) return;
    drawState(); sync(); persist();
  }

  function doGiveUp() {
    if (!g || busy || isOver(g)) return;
    if (!giveUpArmed) { giveUpArmed = true; setTimeout(() => (giveUpArmed = false), 3500); return; }
    begin(); giveUp(g); giveUpArmed = false;
    drawState(); sync(); persist(); finishIfOver(0);
  }

  function setMode(m) { mode = m; map?.setMode(m); }

  // ---------- search box ----------
  function onInput(e) {
    const v = fromLatinKeys(e.currentTarget.value);
    query = v;
    e.currentTarget.value = v;
    refreshRows();
  }
  function refreshRows() {
    rows = index ? suggest(query, index, MAX_ROWS) : [];
    active = 0;
    map?.setPulse(rows[0]?.city ?? null);
  }
  let listEl = $state(null);
  function setActive(i, scroll = false) {
    active = i; map?.setPulse(rows[i]?.city ?? null);
    if (scroll) listEl?.children[i]?.scrollIntoView({ block: 'nearest' });
  }
  function onKey(e) {
    if (e.key === 'ArrowDown' && rows.length) { e.preventDefault(); setActive((active + 1) % rows.length, true); }
    else if (e.key === 'ArrowUp' && rows.length) { e.preventDefault(); setActive((active - 1 + rows.length) % rows.length, true); }
    else if (e.key === 'Enter') { e.preventDefault(); submit(); }
    else if (e.key === 'Escape') { rows = []; map?.setPulse(null); }
  }
  function submit() {
    if (rows[active]) return doFly(rows[active].city);
    const c = index && matchExact(query, index);
    if (c) return doFly(c);
    if (query.trim()) message = `Города «${query.trim()}» нет в списке.`;
  }

  // ---------- test hook (?debug=1 only) ----------
  function exposeDebug() {
    const by = (n) => index.cities.find((c) => c.name === n);
    window.__wp = {
      mystery: g.mystery, start: g.start, index,
      fly: (name, o) => doFly(typeof name === 'number' ? index.cities[name] : by(name), { instant: !(o && o.animate) }),
      hint: doHint, state: () => ({ flights: g.flights, km: g.km, hints: g.hints, won: g.won, lost: g.lost, feed: g.feed.map((f) => f.texts) }),
      setMode
    };
  }

  const fuelPct = $derived(snap ? Math.min(100, (snap.flights / MAX_FLIGHTS) * 100) : 0);
</script>

<div class="wp">
  {#if party}<WinParty stamp={party} onskip={finishNow} />{/if}
  {#if loadError}
    <p class="err">{loadError}</p>
  {/if}
  <div class="layout">
    <section class="mapcol">
      <div class="stage">
        <canvas bind:this={canvas} aria-label="Карта мира: глобус или плоская карта"></canvas>
        <button class="modebtn" type="button" onclick={() => setMode(mode === 'globe' ? 'flat' : 'globe')}>
          {mode === 'globe' ? 'Плоская карта' : 'Глобус'}
        </button>
        {#if !snap}<div class="loading">Загрузка карты…</div>{/if}
      </div>
      {#if snap}
        <div class="fuel" aria-label="Перелёты">
          <div class="fuelbar"><span style="width:{fuelPct}%"></span></div>
          <div class="fuelnums">
            <span>Перелётов: <b>{snap.flights}</b> из {MAX_FLIGHTS}</span>
            <span>Пройдено: <b>{fmt.format(snap.km)}</b> км</span>
          </div>
        </div>
      {/if}
    </section>

    <section class="panel">
      {#if snap}
        <p class="here">
          Вы в городе <b>{snap.current.name}</b>, {snap.current.country}.
          {#if snap.flights === 0}Куда летим дальше?{/if}
        </p>

        <div class="search">
          <input
            type="text" class="q" autocomplete="off" spellcheck="false" inputmode="text" enterkeyhint="go"
            placeholder="Город или страна" aria-label="Город, куда лететь"
            role="combobox" aria-autocomplete="list" aria-expanded={rows.length > 0} aria-controls="wp-suggest"
            disabled={snap.over} value={query} oninput={onInput} onkeydown={onKey}
            onblur={() => setTimeout(() => { rows = []; map?.setPulse(null); }, 150)}
          />
          <button class="go" type="button" onclick={submit} disabled={snap.over || busy}>Лететь</button>
          {#if rows.length}
            <ul id="wp-suggest" class="suggest" role="listbox" bind:this={listEl}>
              {#each rows as r, i}
                <li role="option" aria-selected={i === active}
                    onpointerdown={(e) => e.preventDefault()} onpointerenter={() => setActive(i)} onclick={() => doFly(r.city)}>
                  {rowText(r.city)}
                </li>
              {/each}
            </ul>
          {/if}
        </div>

        {#if pending}
          <div class="confirm">
            Лететь в <b>{pending.name}</b>, {pending.country}?
            <button type="button" class="go" onclick={() => doFly(pending)}>Лететь</button>
            <button type="button" class="ghost" onclick={() => { pending = null; map.setPulse(null); }}>Отмена</button>
          </div>
        {/if}
        {#if message}<p class="msg" aria-live="polite">{message}</p>{/if}

        <div class="know" aria-label="Что известно о названии">
          <span class="knowlabel">Что известно</span>
          {#if snap.know.pattern}
            <span class="pattern">{snap.know.pattern}</span>
            <span class="muted">({lettersRu(snap.know.length)})</span>
          {:else}
            <span class="muted">
              {#if snap.know.minLen && snap.know.maxLen}от {snap.know.minLen} до {snap.know.maxLen} букв
              {:else if snap.know.minLen}не меньше {lettersRu(snap.know.minLen)}
              {:else if snap.know.maxLen}не больше {lettersRu(snap.know.maxLen)}
              {:else}длина неизвестна{/if}
              {#if snap.know.first}· начинается на <b>{snap.know.first}</b>{/if}
              {#if snap.know.last}· заканчивается на <b>{snap.know.last}</b>{/if}
            </span>
          {/if}
        </div>

        <div class="tools">
          <button type="button" class="hintbtn" onclick={doHint} disabled={!snap.next || busy || snap.over}
                  title={snap.next ? 'Следующая подсказка: ' + HINT_LABEL[snap.next] : 'Подсказок больше нет'}>
            💡 Подсказка {snap.hints}/{MAX_HINTS}{#if snap.next}<small>{' · ' + HINT_LABEL[snap.next]}</small>{/if}
          </button>
          <button type="button" class="ghost" onclick={doGiveUp} disabled={snap.over || busy}>
            {giveUpArmed ? 'Точно сдаться?' : 'Сдаться'}
          </button>
        </div>

        <ol class="feed" aria-label="Перелёты и подсказки">
          {#each snap.feed as f}
            {#if f.type === 'flight'}
              <li class="flight">
                <div class="fhead"><b>{f.n}. {f.city.name}</b>, {f.city.country}
                  <span class="muted">· {fmt.format(f.leg)} км</span></div>
                {#each f.texts as t}<div class="clue">{t}</div>{/each}
              </li>
            {:else}
              <li class="flight hint">
                <div class="fhead"><b>💡 Подсказка {f.n}</b></div>
                {#each f.texts as t}<div class="clue">{t}</div>{/each}
              </li>
            {/if}
          {/each}
          <li class="flight startrow"><span class="muted">Старт: {snap.start.name}, {snap.start.country}</span></li>
        </ol>
      {/if}
    </section>
  </div>
</div>

<style>
  .wp {
    /* map palette: light (default) and dark follow the platform theme */
    --map-bg: #fff; --map-ink: #111; --map-ocean: #cfe6ff; --map-land: #fdf6e3; --map-border: #6b6b6b;
    --map-graticule: #9ec3ea; --map-route: #6b6b6b; --map-trail: #e0404a; --map-plane: #111;
    --map-city: #7c3aed; --map-city-from: #02b070; --map-city-to: #e0404a; --map-halo: #fff;
    --map-excluded: #111; --map-excluded-alpha: 0.38; --map-excluded-edge: #111; --map-history: #e0404a; --map-pulse: #7c3aed;
  }
  :global([data-theme='dark']) .wp {
    --map-bg: #151d30; --map-ink: #f3f4f6; --map-ocean: #16263f; --map-land: #2b3652; --map-border: #5c6a88;
    --map-graticule: #223552; --map-route: #9aa3b2; --map-trail: #ff7a59; --map-plane: #f3f4f6;
    --map-city: #c084fc; --map-city-from: #02e2ac; --map-city-to: #ff7a59; --map-halo: #151d30;
    --map-excluded: #000; --map-excluded-alpha: 0.6; --map-excluded-edge: #aab4c5; --map-history: #ff7a59; --map-pulse: #c084fc;
  }
  .layout { display: grid; gap: 14px; }
  @media (min-width: 880px) { .layout { grid-template-columns: minmax(0, 1.25fr) minmax(0, 1fr); align-items: start; } }
  .stage {
    position: relative; width: 100%; aspect-ratio: 1 / 1; max-height: 70vh; border: var(--border); border-radius: 12px;
    overflow: hidden; background: var(--map-bg); touch-action: none;
  }
  @media (min-width: 880px) { .stage { aspect-ratio: 4 / 3.4; } }
  canvas { display: block; width: 100%; height: 100%; cursor: grab; }
  .modebtn {
    position: absolute; top: 8px; right: 8px; font: inherit; font-size: 13px; font-weight: 700; color: var(--ink);
    background: var(--surface); border: var(--border); border-radius: 8px; padding: 4px 10px; cursor: pointer; box-shadow: 3px 3px 0 var(--ink);
  }
  .loading { position: absolute; inset: 0; display: grid; place-items: center; color: var(--muted); }
  .fuel { margin-top: 10px; }
  .fuelbar { height: 12px; border: var(--border); border-radius: 999px; background: var(--surface-2); overflow: hidden; }
  .fuelbar span { display: block; height: 100%; background: var(--accent); }
  .fuelnums { display: flex; flex-wrap: wrap; justify-content: space-between; gap: 2px 12px; margin-top: 4px; font-family: var(--mono); font-size: 12px; color: var(--muted); }
  .fuelnums b { color: var(--ink); }
  .panel { display: flex; flex-direction: column; gap: 10px; min-width: 0; text-align: left; }
  .here { margin: 0; font-size: 16px; }
  .search { position: relative; display: flex; gap: 8px; }
  .q {
    flex: 1; min-width: 0; font: inherit; font-size: 16px; color: var(--ink); background: var(--surface-2);
    border: var(--border); border-radius: 10px; padding: 10px 12px;
  }
  .q:focus { outline: 3px solid var(--accent-2); outline-offset: 1px; }
  button { font: inherit; }
  .go, .hintbtn, .ghost {
    color: var(--ink); border: var(--border); border-radius: 10px; padding: 8px 14px; font-weight: 700; cursor: pointer; background: var(--accent);
  }
  .go:active, .hintbtn:active { transform: translate(2px, 2px); }
  .hintbtn { background: var(--surface-2); text-align: left; }
  .hintbtn small { font-weight: 500; color: var(--muted); }
  .ghost { background: var(--surface-2); font-weight: 600; }
  button:disabled { opacity: 0.5; cursor: not-allowed; }
  .suggest {
    position: absolute; z-index: 20; left: 0; right: 0; top: calc(100% + 4px); margin: 0; padding: 4px 0; list-style: none;
    background: var(--surface); border: var(--border); border-radius: 10px; box-shadow: var(--shadow); max-height: 60vh; overflow: auto;
  }
  .suggest li { padding: 9px 12px; cursor: pointer; font-size: 15px; }
  .suggest li[aria-selected='true'] { background: var(--accent); color: #111; }
  .confirm { display: flex; flex-wrap: wrap; align-items: center; gap: 8px; padding: 8px 10px; border: var(--border); border-radius: 10px; background: var(--surface-2); }
  .msg { margin: 0; color: var(--bad); font-size: 14px; }
  .err { color: var(--bad); }
  .know { display: flex; flex-wrap: wrap; align-items: baseline; gap: 4px 10px; padding: 8px 10px; border: 2px dashed var(--muted); border-radius: 10px; }
  .knowlabel { font-size: 12px; text-transform: uppercase; letter-spacing: 0.06em; color: var(--muted); }
  .pattern { font-family: var(--mono); font-size: 20px; font-weight: 700; letter-spacing: 0.08em; }
  .muted { color: var(--muted); }
  .tools { display: flex; flex-wrap: wrap; gap: 8px; }
  .feed { list-style: none; margin: 0; padding: 0; display: flex; flex-direction: column; gap: 8px; }
  .flight { border: var(--border); border-radius: 10px; padding: 8px 10px; background: var(--surface-2); }
  .flight.hint { border-style: dashed; }
  .flight.startrow { border: 0; background: none; padding: 0 2px; font-size: 13px; }
  .fhead { font-size: 15px; }
  .clue { margin-top: 3px; font-size: 15px; color: var(--ink); }
</style>
