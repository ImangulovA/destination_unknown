// Route postcard: a 1080x1350 PNG of the player's flights, drawn in the player's browser (offscreen canvas).
// Nothing is uploaded or rendered on a server. The route is rebuilt from the saved events (record.state.events)
// with the same replay the game uses on resume. The picture shows the answer, so the end screen labels its button
// «с ответом» (owner's choice (а), 2026-12-05; design: sporcle-dailies/research/win-celebration.md § D, E).
import { geoEqualEarth, geoPath, geoGraticule10, geoInterpolate, geoDistance } from 'd3-geo';
import { feature, mesh } from 'topojson-client';
import { loadCities, assetUrl } from './data.js';
import { mysteryRank, pickStart } from './daily.js';
import { replay } from './engine.js';
import { plural } from './celebrate.js';
import { fmtDate } from '../platform/days.js';
import { fmtTime } from '../platform/timer.js';

const W = 1080, H = 1350;
const C = {
  bg: '#fdf6e3', ink: '#111111', muted: '#6b6b6b', ocean: '#cfe6ff', land: '#fdf6e3', border: '#8a8a8a',
  graticule: '#b3d2f2', win: '#a855f7', halo: '#ffffff'
};
// Same distance thresholds as the share squares (index.js shareLine): <=500 green, <=2000 yellow, <=6000 orange.
const legColor = (d) => (d <= 500 ? '#02b070' : d <= 2000 ? '#e6b400' : d <= 6000 ? '#f08c00' : '#e0404a');
const SANS = "Inter, system-ui, sans-serif", MONO = "'JetBrains Mono', ui-monospace, monospace";

let worldP = null;
const loadWorld = () => (worldP ??= fetch(assetUrl('countries-110m.json')).then((r) => r.json()).then((topo) => ({
  land: feature(topo, topo.objects.land),
  borders: mesh(topo, topo.objects.countries, (a, b) => a !== b)
})));

async function fontsReady() {
  if (!document.fonts?.load) return;
  const wait = Promise.all([`800 60px ${SANS}`, `600 34px ${SANS}`, `500 30px ${MONO}`].map((f) => document.fonts.load(f)));
  await Promise.race([wait, new Promise((r) => setTimeout(r, 1500))]).catch(() => {});
}

function roundRect(ctx, x, y, w, h, r) {
  ctx.beginPath(); ctx.moveTo(x + r, y); ctx.arcTo(x + w, y, x + w, y + h, r); ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r); ctx.arcTo(x, y, x + w, y, r); ctx.closePath();
}

function label(ctx, text, x, y, align = 'left') {
  ctx.font = `700 30px ${SANS}`; ctx.textAlign = align; ctx.textBaseline = 'middle';
  ctx.lineWidth = 8; ctx.strokeStyle = C.halo; ctx.lineJoin = 'round';
  ctx.strokeText(text, x, y); ctx.fillStyle = C.ink; ctx.fillText(text, x, y);
}

/** Build the postcard for a finished, won day. Returns a File (image/png) or null. */
export async function buildRouteImage(record, dayIdx) {
  const events = record?.state?.events;
  if (!events?.length || !record.result?.won) return null;
  const [index, world] = await Promise.all([loadCities(), loadWorld(), fontsReady()]);
  const mystery = index.cities[mysteryRank(dayIdx) - 1];
  const start = pickStart(dayIdx, mystery, index.cities);
  const g = replay({ key: `worldplay-ru-${dayIdx}`, mystery, start }, events, index.cities);
  const stops = g.visited; // start, then every city flown to (last = the mystery)
  const ll = (c) => [c.lon, c.lat];

  const canvas = document.createElement('canvas');
  canvas.width = W; canvas.height = H;
  const ctx = canvas.getContext('2d');
  ctx.fillStyle = C.bg; ctx.fillRect(0, 0, W, H);

  // Header
  ctx.textBaseline = 'alphabetic'; ctx.textAlign = 'left'; ctx.fillStyle = C.ink;
  ctx.font = `800 64px ${SANS}`; ctx.fillText('Куда летим?', 64, 118);
  ctx.font = `500 32px ${MONO}`; ctx.fillStyle = C.muted; ctx.fillText(`#${dayIdx} · ${fmtDate(dayIdx)}`, 64, 168);

  // Map card with the site's hard shadow
  const mx = 56, my = 210, mw = W - 2 * mx, mh = 820;
  ctx.fillStyle = C.ink; roundRect(ctx, mx + 12, my + 12, mw, mh, 26); ctx.fill();
  ctx.save(); roundRect(ctx, mx, my, mw, mh, 26); ctx.fillStyle = C.ocean; ctx.fill(); ctx.clip();

  // Equal Earth centred on the route, fitted to the flown arcs (densified so long arcs stay in frame)
  const arcs = [];
  for (let i = 1; i < stops.length; i++) {
    const it = geoInterpolate(ll(stops[i - 1]), ll(stops[i]));
    arcs.push(Array.from({ length: 33 }, (_, k) => it(k / 32)));
  }
  const all = arcs.flat();
  const mid = geoInterpolate(ll(stops[0]), ll(stops[stops.length - 1]))(0.5);
  const proj = geoEqualEarth().rotate([-mid[0], 0]);
  const pad = 110;
  proj.fitExtent([[mx + pad, my + pad], [mx + mw - pad, my + mh - pad]], { type: 'MultiPoint', coordinates: all });
  // A short hop would zoom in past the 110m coastline detail: cap the zoom, keep the route centred.
  const maxScale = 1400;
  if (proj.scale() > maxScale) {
    const c = proj.invert([mx + mw / 2, my + mh / 2]);
    proj.scale(maxScale); const p = proj(c), t = proj.translate();
    proj.translate([t[0] + mx + mw / 2 - p[0], t[1] + my + mh / 2 - p[1]]);
  }
  const path = geoPath(proj, ctx);
  ctx.beginPath(); path(geoGraticule10()); ctx.strokeStyle = C.graticule; ctx.lineWidth = 1.2; ctx.stroke();
  ctx.beginPath(); path(world.land); ctx.fillStyle = C.land; ctx.fill();
  ctx.beginPath(); path(world.borders); ctx.strokeStyle = C.border; ctx.lineWidth = 1.2; ctx.stroke();

  // Flights: halo, then the leg coloured by how close it landed to the mystery; the winning leg in purple
  ctx.lineCap = 'round'; ctx.lineJoin = 'round';
  arcs.forEach((a, i) => {
    const line = { type: 'LineString', coordinates: a };
    const winLeg = i === arcs.length - 1;
    ctx.beginPath(); path(line); ctx.strokeStyle = C.halo; ctx.lineWidth = winLeg ? 15 : 12; ctx.stroke();
    ctx.beginPath(); path(line); ctx.strokeStyle = winLeg ? C.win : legColor(g.dists[i]); ctx.lineWidth = winLeg ? 9 : 7;
    ctx.stroke();
  });

  // Stops: start ring, numbered dots, the mystery as a big purple dot; names for start and finish only
  const pts = stops.map((c) => proj(ll(c)));
  pts.forEach((xy, i) => {
    if (!xy || i === 0 || i === pts.length - 1) return;
    ctx.beginPath(); ctx.arc(xy[0], xy[1], 19, 0, 2 * Math.PI); ctx.fillStyle = '#fff'; ctx.fill();
    ctx.lineWidth = 3.5; ctx.strokeStyle = C.ink; ctx.stroke();
    ctx.fillStyle = C.ink; ctx.font = `800 ${i > 9 ? 19 : 22}px ${SANS}`; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    ctx.fillText(String(i), xy[0], xy[1] + 1);
  });
  const s = pts[0], f = pts[pts.length - 1];
  if (s) {
    ctx.beginPath(); ctx.arc(s[0], s[1], 16, 0, 2 * Math.PI); ctx.fillStyle = C.ink; ctx.fill();
    ctx.beginPath(); ctx.arc(s[0], s[1], 7, 0, 2 * Math.PI); ctx.fillStyle = '#fff'; ctx.fill();
  }
  if (f) {
    ctx.beginPath(); ctx.arc(f[0], f[1], 24, 0, 2 * Math.PI); ctx.fillStyle = C.win; ctx.fill();
    ctx.lineWidth = 5; ctx.strokeStyle = C.ink; ctx.stroke();
  }
  const side = (xy) => (xy[0] > mx + mw * 0.62 ? ['right', -34] : ['left', 34]);
  if (s) { const [al, dx] = side(s); label(ctx, `${stops[0].name} (старт)`, s[0] + dx, s[1], al); }
  if (f) { const [al, dx] = side(f); label(ctx, stops[stops.length - 1].name, f[0] + dx * 1.3, f[1], al); }
  ctx.restore();
  ctx.lineWidth = 5; ctx.strokeStyle = C.ink; roundRect(ctx, mx, my, mw, mh, 26); ctx.stroke();

  // Footer: verdict, squares like the share text (drawn, not emoji), stats, address
  const r = record.result, n = r.flights;
  ctx.textAlign = 'left'; ctx.textBaseline = 'alphabetic'; ctx.fillStyle = C.ink;
  ctx.font = `800 52px ${SANS}`;
  ctx.fillText(`${stops[stops.length - 1].name} за ${n} ${plural(n, 'перелёт', 'перелёта', 'перелётов')}`, 64, 1122);
  const sq = 40, gap = 10, total = g.dists.length;
  const size = total * sq + (total - 1) * gap > W - 128 ? Math.floor((W - 128 - (total - 1) * 6) / total) : sq;
  g.dists.forEach((d, i) => {
    ctx.fillStyle = i === total - 1 ? C.win : legColor(d);
    roundRect(ctx, 64 + i * (size + (size === sq ? gap : 6)), 1150, size, size, 8); ctx.fill();
  });
  ctx.fillStyle = C.muted; ctx.font = `600 32px ${SANS}`;
  const km = new Intl.NumberFormat('ru-RU').format(r.km ?? 0);
  const hints = r.hints ? ` · подсказок ${r.hints}` : '';
  const t = r.ms != null ? ` · ${fmtTime(r.ms)}` : '';
  ctx.fillText(`${km} км${hints}${t}`, 64, 1250);
  ctx.font = `500 28px ${MONO}`;
  ctx.fillText(`${location.host}${location.pathname.replace(/\/$/, '')}`, 64, 1300);

  const blob = await new Promise((res) => canvas.toBlob(res, 'image/png'));
  return blob ? new File([blob], `kuda-letim-${dayIdx}.png`, { type: 'image/png' }) : null;
}
