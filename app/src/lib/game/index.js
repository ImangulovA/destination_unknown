// ===========================================================================
// GAME CONFIG -- "Куда летим?", a Russian daily "find the mystery city by flying" game.
// Contract with the platform: ../../../../docs/GAME_CONTRACT.md
// ===========================================================================
import GameComponent from './GameComponent.svelte';
import WinStamp from './WinStamp.svelte';
import { winStamp } from './celebrate.js';
import { mysteryRank } from './daily.js';
import { fmtTime } from '../platform/timer.js';

const DAYS = 1000; // days 0..999 are generated ahead (daily.js: day 0 frozen, then weekday tiers of the 1500 pool)

export const GAME = {
  id: 'worldplay-ru', // storage + backend namespace; MUST stay stable
  title: 'Куда летим?',
  tagline: 'Найдите загаданный город не больше чем за 15 перелётов: летайте между городами и читайте подсказки.',
  // Rules shown on the start screen and in the «Как играть» fold during play.
  howToPlay: [
    'Загадан город. Вы стартуете в другом городе.',
    'Введите город, куда лететь, и нажмите «Лететь».',
    'После каждого перелёта вы узнаёте что-то новое: букву, длину названия или в какой стороне загаданный город.',
    'Найдите его за наименьшее число перелётов. Всего их 15.',
    'Застряли — возьмите подсказку 💡, их 3. Счёт она не меняет, но видна в результате, которым вы поделитесь.',
  ],
  anchorDate: [2026, 11, 5], // day 0 = 5 December 2026

  component: GameComponent,

  dayIndexes: () => Array.from({ length: DAYS }, (_, i) => i),
  // The puzzle blob is only the day and the mystery's fame rank; the component resolves the city from the data file.
  loadDay: (idx) => (idx >= 0 && idx < DAYS ? { day: idx, rank: mysteryRank(idx) } : null),

  // Higher = better: fewer flights is better, so the score is -flights; null when the mystery was not found.
  scoreOf(result) {
    return result && result.won && typeof result.flights === 'number' ? -result.flights : null;
  },

  // Results table (platform/results.js; RANK 'worldplay-ru' in games-accounts: fewer flights, then less time).
  // Not found (15 flights used or gave up) -> won=false -> 'gave_up' by the platform default.
  scoreLabel: 'Перелёты',
  fmtScore: (s) => String(-s),
  resultCols: (result) => ({ Подсказки: result?.hints ?? 0 }),

  // Optional end-screen hooks for a won day (routes/+page.svelte): the "Вуху!" stamp instead of the plain heading,
  // and a route postcard drawn in the browser (routeImage.js, loaded on demand). The postcard shows the answer.
  WinStamp,
  winStamp,
  resultImage: (record, dayIdx) => import('./routeImage.js').then((m) => m.buildRouteImage(record, dayIdx)),
  resultImageLabel: 'Картинка маршрута (с ответом!)',

  // Spoiler-free: one square per flight, coloured by how far that city was from the mystery
  // (distance d, km): d <= 500 green, <= 2000 yellow, <= 6000 orange, else red; the winning flight is a plane,
  // a lost game (15 flights used, or gave up) ends with ❌.
  //   <url> #<day> -- <flights> перелётов, <km> км[, подсказок H][, время]
  //   <squares>
  shareLine(result, dayIdx, url) {
    const n = result?.flights ?? 0;
    const km = new Intl.NumberFormat('ru-RU').format(result?.km ?? 0);
    const sq = (result?.dists ?? []).map((d, i, a) =>
      result.won && i === a.length - 1 ? '✈️' : d <= 500 ? '🟩' : d <= 2000 ? '🟨' : d <= 6000 ? '🟧' : '🟥'
    );
    const verdict = result?.won ? `${n} ${plural(n, 'перелёт', 'перелёта', 'перелётов')}` : 'не нашёл';
    const hints = result?.hints ? `, подсказок ${result.hints}` : '';
    const t = result?.ms != null ? `, ${fmtTime(result.ms)}` : '';
    return `${url} #${dayIdx} -- ${verdict}, ${km} км${hints}${t}\n${sq.join('')}${result?.won ? '' : '❌'}`;
  }
};

function plural(n, one, few, many) {
  if (n % 10 === 1 && n % 100 !== 11) return one;
  if (n % 10 >= 2 && n % 10 <= 4 && !(n % 100 >= 12 && n % 100 <= 14)) return few;
  return many;
}
