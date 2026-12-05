<script>
  // ===========================================================================
  // GAME SHELL — PLATFORM code. Loads the right day, owns the timer, persistence,
  // backend events, the end screen and the share loop. The actual puzzle is the
  // pluggable <GAME.component>. You should rarely need to touch this per fork.
  // ===========================================================================
  import { onMount, onDestroy, untrack } from 'svelte';
  import { base } from '$app/paths';
  import { GAME } from '$lib/game/index.js';
  import { resolveDay, todayIndex, fmtDate, msUntilLocalMidnight } from '$lib/platform/days.js';
  import { shareResult } from '$lib/platform/share.js';
  import AcctPrompt from '$lib/platform/AcctPrompt.svelte';
  import { shareImageFile, downloadFile } from '$lib/platform/shareImage.js';
  import { loadDay as loadRecord, saveDay } from '$lib/platform/storage.js';
  import { makeTimer, fmtTime } from '$lib/platform/timer.js';
  import { submitStart, submitFinish, fetchAgg, statsEnabled } from '$lib/platform/api.js';
  import { applyUnlockFromUrl, isUnlocked } from '$lib/platform/unlock.js';
  import { computeStats } from '$lib/platform/stats.js';
  import { waitFirstSync } from '$lib/platform/account.js';
  import { resultsEnabled, submitResult, fetchResults, cachedPlace } from '$lib/platform/results.js';

  let dayIdx = $state(0);
  let puzzle = $state(null);
  let record = $state(null);
  let view = $state('loading'); // loading | intro | play | end | empty
  let isFuture = $state(false);
  let agg = $state(null); // global cross-player numbers for this day
  let place = $state(null); // { place, players } in the day's results table
  let untilMidnight = $state('');
  let streak = $state(null); // { current, max, counted } for the end screen
  let justWon = $state(false); // finished a win in this page view (animate the stamp), not a reopened day
  let postcard = $state.raw(null); // { file, url } from GAME.resultImage, built when a won end screen shows
  let postcardMsg = $state('');

  // Optional route postcard (GAME.resultImage): built in the browser as soon as a won end screen shows, so the
  // share button can call navigator.share straight from the click (Safari drops the gesture after an await).
  $effect(() => {
    if (view !== 'end' || !record?.result?.won || !GAME.resultImage) return;
    let off = false, url = null;
    GAME.resultImage(untrack(() => $state.snapshot(record)), dayIdx).then((file) => {
      if (off || !file) return;
      url = URL.createObjectURL(file);
      postcard = { file, url };
    }).catch(() => {});
    return () => { off = true; postcard = null; postcardMsg = ''; if (url) URL.revokeObjectURL(url); };
  });
  async function sharePostcard() {
    if (!postcard) return;
    const how = await shareImageFile(postcard.file, GAME.title);
    postcardMsg = how === 'copied' ? 'Картинка скопирована: вставьте её в чат (Ctrl+V).' : how === 'downloaded' ? 'Картинка скачана.' : '';
  }

  // Re-read the streak whenever the end screen shows (localStorage is the source).
  $effect(() => {
    if (view !== 'end') return;
    const st = computeStats();
    streak = st ? { current: st.currentStreak, max: st.maxStreak, counted: st.streakDays.includes(dayIdx) } : null;
  });

  const daysWord = (n) => {
    const m10 = n % 10, m100 = n % 100;
    if (m10 === 1 && m100 !== 11) return 'день';
    if (m10 >= 2 && m10 <= 4 && (m100 < 12 || m100 > 14)) return 'дня';
    return 'дней';
  };

  let timer = null;
  let tick = null;

  // Accounts: a sync that lands after the page rendered (slow network, first
  // sign-in) re-reads this day, unless the player is mid-game.
  function onSynced(e) {
    if (e.detail?.game !== GAME.id || !e.detail.changed.includes(dayIdx)) return;
    if (view !== 'intro' && view !== 'end') return;
    record = loadRecord(dayIdx);
    if (record.finished && view !== 'end') {
      timer?.destroy();
      timer = makeTimer(record.elapsedMs || 0);
      view = 'end';
    }
  }

  onMount(async () => {
    window.addEventListener('acct:synced', onSynced);
    const unlocked = applyUnlockFromUrl();
    const requested = new URLSearchParams(location.search).get('day');
    dayIdx = resolveDay(requested, new Date(), unlocked);
    puzzle = GAME.loadDay(dayIdx);
    if (!puzzle) {
      view = 'empty';
      return;
    }
    isFuture = dayIdx > todayIndex();
    // Accounts (feature on + signed in): wait up to 1.5 s for the first sync so
    // another device's progress shows; no-op when ACCOUNTS_API is ''.
    await waitFirstSync(GAME.id, 1500);
    record = loadRecord(dayIdx);

    timer = makeTimer(record.elapsedMs || 0);

    if (record.finished) {
      view = 'end';
      loadPlace();
      loadAgg({ settle: true });
    } else if (record.started) {
      timer.start();
      view = 'play';
    } else {
      view = 'intro';
    }

    tick = setInterval(() => {
      untilMidnight = fmtTime(msUntilLocalMidnight());
    }, 30000);
    untilMidnight = fmtTime(msUntilLocalMidnight());
  });

  onDestroy(() => {
    if (typeof window !== 'undefined') window.removeEventListener('acct:synced', onSynced);
    timer?.destroy();
    if (tick) clearInterval(tick);
  });

  function persist() {
    saveDay(dayIdx, record);
  }

  function beginPlay() {
    view = 'play';
  }

  // --- callbacks handed to the game component -------------------------------
  function handleStart() {
    if (!record.started) {
      record.started = true;
      record.startedAt = Date.now();
      record.live = dayIdx === todayIndex();
      timer.start();
      persist();
      submitStart(dayIdx);
    }
  }

  function handleProgress(state) {
    record.state = state;
    record.elapsedMs = timer.elapsed();
    persist();
  }

  async function handleFinish(result) {
    const ms = timer.stop();
    record.finished = true;
    record.finishedAt = Date.now();
    record.elapsedMs = ms;
    record.result = { ...result, ms };
    persist();
    justWon = !!result?.won;
    view = 'end';
    // Wait for the finish to be recorded before reading aggregates, so the end
    // screen counts our own solve. (settle: true adds a short buffer on top, in
    // case D1's read-after-write lags slightly behind the write ack.)
    loadPlace();
    await submitFinish(dayIdx, ms, GAME.scoreOf ? GAME.scoreOf(record.result) : null);
    loadAgg({ settle: true });
  }

  // Results table: send the first finish (once; retried on later visits), then
  // read our place. Silent no-op when accounts/results are off.
  async function loadPlace() {
    if (!resultsEnabled()) return;
    place = cachedPlace(dayIdx);
    const sent = await submitResult(dayIdx, record);
    if (sent) place = sent;
    const d = await fetchResults(dayIdx);
    if (d?.me) place = { place: d.me.place, players: d.players };
  }

  // --- end screen -----------------------------------------------------------
  const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
  async function loadAgg({ settle = false } = {}) {
    if (!statsEnabled()) return;
    agg = await fetchAgg([dayIdx]);
    if (settle) {
      // Give a just-submitted finish a moment to become visible, then refresh
      // so our own solve is reflected in the counts and time distribution.
      await sleep(1200);
      const fresh = await fetchAgg([dayIdx]);
      if (fresh) agg = fresh;
    }
  }

  function dayAgg() {
    return agg?.agg?.[dayIdx] || null;
  }

  function shareText() {
    const url = `${location.origin}${base}/`;
    return GAME.shareLine(record.result, dayIdx, url);
  }

  let shared = $state('');

  let shareFallback = $state(''); // shown when no copy route worked (in-app browsers)

  // Phones: native share sheet; desktop: clipboard (platform/share.js).
  async function share() {
    const text = shareText();
    shareFallback = '';
    const how = await shareResult(text);
    if (how === 'copied') {
      shared = 'Скопировано!';
      setTimeout(() => (shared = ''), 2000);
    } else if (how === 'failed') {
      shared = 'Скопируйте результат вручную:';
      shareFallback = text;
    } else {
      shared = '';
    }
  }

  const pct = (x) => Math.round((x || 0) * 100);
</script>

{#if view === 'loading'}
  <p class="status">Загрузка…</p>
{:else if view === 'empty'}
  <div class="card">
    <h1>Нет данных на этот день</h1>
    <p class="muted">Этого дня ещё нет. <a href="{base}/archive">Открыть архив →</a></p>
  </div>
{:else}
  <div class="daybar">
    <span class="daychip" class:future={isFuture}>
      #{dayIdx} · {fmtDate(dayIdx)}{#if isFuture}{' · превью'}{/if}
    </span>
  </div>

  {#if view === 'intro'}
    <div class="card intro">
      <h1>{GAME.title}</h1>
      <p class="muted">{GAME.tagline}</p>
      {#if GAME.howToPlay?.length}
        <ol class="rules">{#each GAME.howToPlay as rule}<li>{rule}</li>{/each}</ol>
      {/if}
      {#if isFuture}<p class="future-note">🔓 Режим автора: будущий день</p>{/if}
      <button class="primary" onclick={beginPlay}>Играть</button>
    </div>
  {/if}

  {#if view === 'play'}
    <div class="card">
      {#if GAME.howToPlay?.length}
        <details class="rules-mini">
          <summary>Как играть</summary>
          <ol class="rules">{#each GAME.howToPlay as rule}<li>{rule}</li>{/each}</ol>
        </details>
      {/if}
      <GAME.component
        {puzzle}
        {dayIdx}
        saved={record.state}
        onstart={handleStart}
        onprogress={handleProgress}
        onfinish={handleFinish}
      />
    </div>
  {/if}

  {#if view === 'end'}
    <div class="card end">
      {#if record.result?.won && GAME.WinStamp}
        <div class="winstamp"><GAME.WinStamp {...GAME.winStamp(record.result)} animate={justWon} /></div>
      {:else}
        <h1>{record.result?.won ? '✈️ Нашли!' : record.result?.gaveUp ? 'Не нашли' : 'Перелёты кончились'}</h1>
      {/if}
      {#if record.result?.mystery}
        <p class="mystery">Загаданный город: <b>{record.result.mystery}</b>, {record.result.country}</p>
      {/if}
      <div class="bigstats">
        <div><span class="num">{record.result?.flights ?? '—'}</span><span class="lbl">перелётов</span></div>
        <div><span class="num">{new Intl.NumberFormat('ru-RU').format(record.result?.km ?? 0)}</span><span class="lbl">км</span></div>
        <div><span class="num">{record.result?.hints ?? 0}</span><span class="lbl">подсказок</span></div>
        <div><span class="num">{fmtTime(record.elapsedMs)}</span><span class="lbl">время</span></div>
      </div>

      {#if streak}
        <p class="streak">
          <span class="fire">🔥</span> Серия: <b>{streak.current} {daysWord(streak.current)}</b>
          {#if streak.max > streak.current}<span class="rec">· рекорд {streak.max}</span>{/if}
          {#if !streak.counted}<span class="why">Этот день пройден из архива и в серию не идёт.</span>{/if}
        </p>
      {/if}

      {#if dayAgg()}
        <div class="global">
          <h2>Все игроки</h2>
          <div class="grow">
            <div><span class="num">{dayAgg().started}</span><span class="lbl">начали</span></div>
            <div><span class="num">{pct(dayAgg().finishRate)}%</span><span class="lbl">дошли до конца</span></div>
            <div><span class="num">{fmtTime(dayAgg().avgMs)}</span><span class="lbl">среднее время</span></div>
          </div>
        </div>
      {/if}

      {#if place}
        <p class="place">
          {#if place.place}Вы — <b>{place.place}-й</b> из {place.players}{:else}Игроков: {place.players}{/if}
          · <a href="{base}/results?day={dayIdx}">Таблица дня →</a>
        </p>
      {/if}

      <div class="actions">
        <button class="primary" onclick={share}>Поделиться</button>
        <a class="ghost" href="{base}/stats">Вся статистика →</a>
      </div>
      {#if shared}<p class="copied">{shared}</p>{/if}
      {#if record.result?.won && GAME.resultImage}
        <div class="postcard">
          {#if postcard}
            <img src={postcard.url} alt="Карта перелётов этого дня" width="1080" height="1350" />
          {:else}
            <div class="ph" aria-hidden="true"></div>
          {/if}
          <button class="ghost-btn" onclick={sharePostcard} disabled={!postcard}>{GAME.resultImageLabel || 'Картинка'}</button>
          {#if postcardMsg}<p class="copied">{postcardMsg}</p>{/if}
          {#if postcard}<button class="linkish" onclick={() => downloadFile(postcard.file)}>Скачать PNG</button>{/if}
        </div>
      {/if}
      {#if shareFallback}
        <textarea
          class="share-fallback"
          readonly
          rows="5"
          value={shareFallback}
          onfocus={(e) => e.currentTarget.select()}
          onclick={(e) => e.currentTarget.select()}
        ></textarea>
      {/if}

      <AcctPrompt />

      <p class="nextgame">Новая игра через {untilMidnight}</p>
    </div>
  {/if}
{/if}

<style>
  .place {
    margin: 4px 0 14px;
    font-size: 16px;
  }
  .place a {
    color: var(--ink);
    font-weight: 600;
  }
  .streak {
    margin: 4px 0 16px;
    font-size: 17px;
    text-align: center;
  }
  .streak .fire {
    font-size: 22px;
    vertical-align: -2px;
  }
  .streak .rec {
    color: var(--muted);
    font-size: 14px;
  }
  .streak .why {
    display: block;
    margin-top: 4px;
    color: var(--muted);
    font-size: 13px;
  }
  .status {
    text-align: center;
    color: var(--muted);
    margin-top: 40px;
  }
  .daybar {
    display: flex;
    justify-content: center;
    margin-bottom: 12px;
  }
  .daychip {
    font-family: var(--mono);
    font-size: 13px;
    border: var(--border);
    background: var(--surface);
    box-shadow: var(--shadow);
    border-radius: 999px;
    padding: 4px 12px;
  }
  .daychip.future {
    border-style: dashed;
    color: var(--accent-2);
  }
  .card {
    background: var(--surface);
    border: var(--border);
    box-shadow: var(--shadow);
    border-radius: 14px;
    padding: 22px;
  }
  .rules {
    text-align: left;
    max-width: 460px;
    margin: 14px auto 18px;
    padding-left: 22px;
    display: grid;
    gap: 6px;
    line-height: 1.45;
  }
  .rules-mini {
    margin: 0 0 12px;
    font-size: 14px;
  }
  .rules-mini summary {
    cursor: pointer;
    color: var(--muted);
  }
  .rules-mini .rules {
    margin: 8px 0 0;
  }
  .intro,
  .winstamp {
    margin: 8px 0 18px;
  }
  .postcard {
    margin: 18px auto 6px;
    display: flex;
    flex-direction: column;
    align-items: center;
    gap: 10px;
  }
  .postcard img,
  .postcard .ph {
    width: min(100%, 260px);
    height: auto;
    aspect-ratio: 1080 / 1350;
    border: var(--border);
    border-radius: 12px;
    box-shadow: var(--shadow);
    background: var(--surface-2);
  }
  .ghost-btn {
    font: inherit;
    font-weight: 600;
    padding: 8px 16px;
    border: var(--border);
    border-radius: 10px;
    background: var(--surface);
    color: var(--ink);
    cursor: pointer;
  }
  .linkish {
    font: inherit;
    font-size: 14px;
    background: none;
    border: 0;
    padding: 0;
    color: var(--muted);
    text-decoration: underline;
    cursor: pointer;
  }
  .ghost-btn:disabled {
    opacity: 0.5;
    cursor: default;
  }
  .end {
    text-align: center;
    max-width: 600px;
    margin: 0 auto;
  }
  .mystery {
    margin: 0 0 12px;
    font-size: 18px;
  }
  h1 {
    margin: 0 0 8px;
    font-size: 26px;
  }
  h2 {
    font-size: 16px;
    margin: 0 0 10px;
  }
  .muted {
    color: var(--muted);
  }
  .future-note {
    color: var(--accent-2);
    font-weight: 600;
  }
  .primary {
    border: var(--border);
    background: var(--accent);
    color: #111;
    box-shadow: var(--shadow);
    border-radius: 10px;
    padding: 10px 22px;
    font-weight: 800;
    font-size: 16px;
    cursor: pointer;
  }
  .primary:active {
    transform: translate(2px, 2px);
    box-shadow: none;
  }
  .ghost {
    color: var(--ink);
    font-weight: 600;
    text-decoration: none;
    font-size: 15px;
  }
  .ghost:hover {
    text-decoration: underline;
  }
  .bigstats,
  .grow {
    display: flex;
    justify-content: center;
    gap: 26px;
    margin: 16px 0;
  }
  @media (max-width: 420px) {
    .bigstats { gap: 14px; }
    .bigstats .num { font-size: 22px; }
  }
  .bigstats div,
  .grow div {
    display: flex;
    flex-direction: column;
    gap: 2px;
  }
  .num {
    font-family: var(--mono);
    font-size: 28px;
    font-weight: 700;
  }
  .grow .num {
    font-size: 22px;
  }
  .lbl {
    color: var(--muted);
    font-size: 12px;
  }
  .global {
    border-top: var(--border);
    margin-top: 16px;
    padding-top: 14px;
  }
  .actions {
    display: flex;
    align-items: center;
    justify-content: center;
    gap: 18px;
    margin-top: 18px;
  }
  .copied {
    color: var(--good);
    font-size: 14px;
    margin: 8px 0 0;
  }
  .share-fallback {
    display: block;
    width: 100%;
    max-width: 420px;
    margin: 6px auto 0;
    padding: 8px;
    box-sizing: border-box;
    font: inherit;
    font-size: 14px;
    line-height: 1.4;
    color: inherit;
    background: transparent;
    border: 1px solid currentColor;
    border-radius: 8px;
    resize: none;
  }
  .nextgame {
    color: var(--muted);
    font-family: var(--mono);
    font-size: 13px;
    margin: 16px 0 0;
  }
</style>
