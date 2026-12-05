// Win celebration helpers: the caption on the "Вуху!" stamp and the confetti bursts.
// canvas-confetti (ISC, npm, bundled; never a CDN) is imported on demand, so it costs nothing until someone wins.
// Design notes: sporcle-dailies/research/win-celebration.md, section E.

export const PARTY_MS = 1800; // how long the win overlay plays before the end screen opens

export const reducedMotion = () =>
  typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches;

const COLORS = ['#fdc800', '#a855f7', '#02b070', '#e0404a', '#4aa3ff'];

export function plural(n, one, few, many) {
  if (n % 10 === 1 && n % 100 !== 11) return one;
  if (n % 10 >= 2 && n % 10 <= 4 && !(n % 100 >= 12 && n % 100 <= 14)) return few;
  return many;
}

/** Stamp text for a won result: {title, sub, note}. Fewer flights = a louder note and more confetti. */
export function winStamp(result) {
  const n = result?.flights ?? 0;
  const note = n <= 1 ? 'С первой попытки!' : n <= 3 ? 'Гениально!' : n >= 14 ? 'На последних каплях топлива!' : '';
  return {
    title: 'Вуху!',
    sub: `${result?.mystery ?? ''} за ${n} ${plural(n, 'перелёт', 'перелёта', 'перелётов')}`.trim(),
    note
  };
}

const particles = (n) => (n <= 3 ? 140 : n <= 6 ? 100 : n <= 11 ? 70 : 45);

/** Two bursts from the horns in the bottom corners, then a softer shower from the top. No-op on reduced motion. */
export async function fireConfetti(flights) {
  if (reducedMotion()) return;
  let confetti;
  try {
    confetti = (await import('canvas-confetti')).default;
  } catch {
    return; // celebration is decoration: a failed chunk load must not break the game
  }
  const n = particles(flights);
  const base = { colors: COLORS, disableForReducedMotion: true, zIndex: 1000, ticks: 260 };
  confetti({ ...base, particleCount: n, angle: 58, spread: 55, startVelocity: 64, origin: { x: 0.08, y: 0.9 } });
  confetti({ ...base, particleCount: n, angle: 122, spread: 55, startVelocity: 64, origin: { x: 0.92, y: 0.9 } });
  setTimeout(() => confetti({ ...base, particleCount: Math.round(n / 2), spread: 160, startVelocity: 28,
    gravity: 0.8, origin: { x: 0.5, y: -0.05 } }), 600);
}
