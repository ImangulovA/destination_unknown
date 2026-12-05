// Map engine: D3 canvas renderer with an orthographic globe and an Equal Earth flat map, flight arcs with a
// plane animation, and shading of the regions ruled out by direction clues.
// Ported from worldplay/map-lab/d3-globe/app.js (prototype); the game logic lives in GameComponent.svelte,
// this module only draws and animates. Own code; world geometry: Natural Earth via world-atlas (see README).
import { geoOrthographic, geoEqualEarth, geoPath, geoGraticule10, geoDistance, geoInterpolate, geoContains } from 'd3-geo';
import { feature, mesh } from 'topojson-client';
import { assetUrl } from './data.js';

const EARTH_KM = 6371.0088;
const sphere = { type: 'Sphere' };
const COLOR_KEYS = ['bg', 'ink', 'ocean', 'land', 'border', 'graticule', 'route', 'trail', 'plane', 'city', 'city-from',
  'city-to', 'halo', 'excluded', 'excluded-alpha', 'excluded-edge', 'history', 'pulse'];

/** Lon/lat rectangle as a spherical polygon (clockwise ring as d3 expects), edges densified every 2 degrees. */
export function rectPolygon(lon0, lon1, lat0, lat1) {
  const ring = [];
  for (let lon = lon0; lon < lon1; lon += 2) ring.push([lon, lat0]);
  ring.push([lon1, lat0]);
  for (let lat = lat0; lat < lat1; lat += 2) ring.push([lon1, lat]);
  ring.push([lon1, lat1]);
  for (let lon = lon1; lon > lon0; lon -= 2) ring.push([lon, lat1]);
  ring.push([lon0, lat1]);
  for (let lat = lat1; lat > lat0; lat -= 2) ring.push([lon0, lat]);
  ring.push([lon0, lat0]);
  return { type: 'Polygon', coordinates: [ring.reverse()] };
}

/** Region ruled out by one direction cut at a city: "N" means the mystery is north, so everything south is excluded. */
export function excludedRegion(cut) {
  switch (cut.dir) {
    case 'N': return rectPolygon(-180, 180, -90, cut.lat);
    case 'S': return rectPolygon(-180, 180, cut.lat, 90);
    case 'E': return rectPolygon(-180, cut.lon, -90, 90);
    default: return rectPolygon(cut.lon, 180, -90, 90);
  }
}

export function createMap(canvas, { onCityClick, onHover, cityList }) {
  const ctx = canvas.getContext('2d');
  const off = document.createElement('canvas');
  const offCtx = off.getContext('2d');
  const projections = { globe: geoOrthographic().clipAngle(90).precision(0.3), flat: geoEqualEarth() };
  const graticule = geoGraticule10();
  const st = {
    mode: 'globe', center: [10, 25], zoom: 1.3, width: 0, height: 0, dpr: 1, base: 1,
    current: null, history: [], visited: new Set(), cuts: [], target: null, won: false, flight: null, pulse: null, rings: null,
    dots: [] // clickable background cities
  };
  let land, borders, countries, colors = {}, alive = true, pulseRaf = 0;

  const ready = fetch(assetUrl('countries-110m.json')).then((r) => r.json()).then((topo) => {
    countries = feature(topo, topo.objects.countries);
    land = feature(topo, topo.objects.land);
    borders = mesh(topo, topo.objects.countries, (a, b) => a !== b);
    resize();
  });

  function readColors() {
    const cs = getComputedStyle(canvas);
    for (const k of COLOR_KEYS) colors[k] = cs.getPropertyValue('--map-' + k).trim() || '#888';
  }

  const lonlat = (c) => [c.lon, c.lat];

  function proj() {
    const p = projections[st.mode];
    const [lon, lat] = st.center;
    const s = st.base * st.zoom;
    if (st.mode === 'globe') {
      p.rotate([-lon, -lat]).scale(s).translate([st.width / 2, st.height / 2]);
    } else {
      const latEff = lat * Math.min(1, Math.max(0, st.zoom - 1));
      p.rotate([-lon, 0]).scale(s).translate([st.width / 2, st.height / 2]);
      const xy = p([lon, latEff]);
      p.translate([st.width / 2, st.height - xy[1]]);
      const [[, y0], [, y1]] = geoPath(p).bounds(sphere);
      const h = st.height;
      let dy = 0;
      if (y1 - y0 <= h) dy = (h - (y1 - y0)) / 2 - y0;
      else if (y0 > 0) dy = -y0;
      else if (y1 < h) dy = h - y1;
      if (dy) p.translate([st.width / 2, st.height - xy[1] + dy]);
    }
    return p;
  }
  function fitBase() {
    if (st.mode === 'globe') st.base = Math.min(st.width, st.height) * 0.45;
    else st.base = geoEqualEarth().fitSize([st.width - 8, st.height - 8], sphere).scale();
  }
  const isVisible = (ll) => st.mode !== 'globe' || geoDistance(ll, st.center) < Math.PI / 2 - 0.02;

  function isLabelled(c) {
    return c === st.current || st.visited.has(c) || (st.flight && c === st.flight.b) || c === st.pulse || (st.won && c === st.target);
  }
  function role(c) {
    if (st.won && c === st.target) return 'city-to';
    if (c === st.current) return 'city-from';
    if (st.flight && c === st.flight.b) return 'city-to';
    return 'city';
  }

  function draw() {
    if (!alive || !land || !st.width) return;
    readColors();
    const p = proj();
    const path = geoPath(p, ctx);
    const w = st.width, h = st.height;
    ctx.setTransform(st.dpr, 0, 0, st.dpr, 0, 0);
    ctx.fillStyle = colors.bg; ctx.fillRect(0, 0, w, h);
    ctx.beginPath(); path(sphere); ctx.fillStyle = colors.ocean; ctx.fill();
    ctx.beginPath(); path(graticule); ctx.strokeStyle = colors.graticule; ctx.lineWidth = 0.6; ctx.stroke();
    ctx.beginPath(); path(land); ctx.fillStyle = colors.land; ctx.fill();

    // Ruled-out regions: union drawn opaque offscreen, composited once with a single alpha.
    if (st.cuts.length) {
      off.width = canvas.width; off.height = canvas.height;
      offCtx.setTransform(st.dpr, 0, 0, st.dpr, 0, 0);
      const offPath = geoPath(p, offCtx);
      offCtx.fillStyle = colors.excluded;
      const shapes = st.cuts.map(excludedRegion);
      for (const sh of shapes) { offCtx.beginPath(); offPath(sh); offCtx.fill(); }
      ctx.save(); ctx.setTransform(1, 0, 0, 1, 0, 0);
      ctx.globalAlpha = +colors['excluded-alpha'] || 0.3; ctx.drawImage(off, 0, 0); ctx.restore();
      ctx.save(); ctx.setLineDash([6, 4]); ctx.strokeStyle = colors['excluded-edge']; ctx.lineWidth = 1.2;
      for (const sh of shapes) { ctx.beginPath(); path(sh); ctx.stroke(); }
      ctx.restore();
    }

    ctx.beginPath(); path(borders); ctx.strokeStyle = colors.border; ctx.lineWidth = 0.6; ctx.stroke();
    ctx.beginPath(); path(sphere); ctx.strokeStyle = colors.border; ctx.lineWidth = 1; ctx.stroke();

    ctx.save(); ctx.globalAlpha = 0.5; ctx.strokeStyle = colors.history; ctx.lineWidth = 2; ctx.lineCap = 'round';
    for (const leg of st.history) {
      ctx.beginPath(); path({ type: 'LineString', coordinates: [lonlat(leg.a), lonlat(leg.b)] }); ctx.stroke();
    }
    ctx.restore();

    const f = st.flight;
    if (f) {
      ctx.save(); ctx.setLineDash([4, 5]);
      ctx.beginPath(); path({ type: 'LineString', coordinates: [lonlat(f.a), lonlat(f.b)] });
      ctx.strokeStyle = colors.route; ctx.lineWidth = 1.5; ctx.stroke(); ctx.restore();
      const n = 64, k = Math.floor(f.t * n), coords = [];
      for (let i = 0; i <= k; i++) coords.push(f.interp(i / n));
      coords.push(f.interp(f.t));
      ctx.beginPath(); path({ type: 'LineString', coordinates: coords });
      ctx.strokeStyle = colors.trail; ctx.lineWidth = 3; ctx.lineCap = 'round'; ctx.stroke();
    }

    drawCities(p);
    if (f && f.t > 0 && f.t < 1) drawPlane(p, f);
    drawPulse();
    drawRings();
  }

  function drawCities(p) {
    ctx.font = "700 13px system-ui, -apple-system, 'Segoe UI', Roboto, sans-serif";
    ctx.textBaseline = 'middle';
    const shown = new Set([...st.dots, ...st.visited]);
    if (st.current) shown.add(st.current);
    if (st.won && st.target) shown.add(st.target);
    if (st.flight) shown.add(st.flight.b);
    const order = [...shown].sort((a, b) => (isLabelled(a) ? 1 : 0) - (isLabelled(b) ? 1 : 0));
    for (const c of order) {
      const ll = lonlat(c);
      if (!isVisible(ll)) { c.xy = null; continue; }
      const xy = p(ll); c.xy = xy;
      const r = role(c), big = r !== 'city';
      ctx.beginPath(); ctx.arc(xy[0], xy[1], big ? 6.5 : isLabelled(c) ? 4.5 : 2.6, 0, 2 * Math.PI);
      ctx.fillStyle = colors[r]; ctx.fill();
      ctx.lineWidth = 1.3; ctx.strokeStyle = colors.halo; ctx.stroke();
      if (!isLabelled(c)) continue;
      const tw = ctx.measureText(c.name).width;
      const left = xy[0] + 10 + tw > st.width - 4;
      const tx = left ? xy[0] - 10 - tw : xy[0] + 10;
      ctx.lineWidth = 3.5; ctx.strokeStyle = colors.halo; ctx.lineJoin = 'round';
      ctx.strokeText(c.name, tx, xy[1]); ctx.fillStyle = colors.ink; ctx.fillText(c.name, tx, xy[1]);
    }
  }

  function drawPlane(p, f) {
    const pos = f.interp(f.t);
    const a = p(f.interp(Math.max(0, f.t - 0.005))), b = p(f.interp(Math.min(1, f.t + 0.005))), xy = p(pos);
    if (!a || !b || !xy) return;
    ctx.save(); ctx.translate(xy[0], xy[1]); ctx.rotate(Math.atan2(b[1] - a[1], b[0] - a[0]));
    ctx.beginPath();
    ctx.moveTo(11, 0); ctx.lineTo(4, -2); ctx.lineTo(-1, -10); ctx.lineTo(-4, -10); ctx.lineTo(-1, -2);
    ctx.lineTo(-7, -2); ctx.lineTo(-10, -5); ctx.lineTo(-12, -5); ctx.lineTo(-10, 0); ctx.lineTo(-12, 5);
    ctx.lineTo(-10, 5); ctx.lineTo(-7, 2); ctx.lineTo(-1, 2); ctx.lineTo(-4, 10); ctx.lineTo(-1, 10);
    ctx.lineTo(4, 2); ctx.closePath();
    ctx.fillStyle = colors.plane; ctx.strokeStyle = colors.halo; ctx.lineWidth = 1.5;
    ctx.stroke(); ctx.fill(); ctx.restore();
  }

  function drawPulse() {
    const c = st.pulse;
    if (!c || !c.xy) return;
    const ph = (performance.now() % 1200) / 1200;
    ctx.save(); ctx.globalAlpha = 1 - ph; ctx.strokeStyle = colors.pulse; ctx.lineWidth = 2.5;
    ctx.beginPath(); ctx.arc(c.xy[0], c.xy[1], 6 + 16 * ph, 0, 2 * Math.PI); ctx.stroke(); ctx.restore();
  }
  // Win: two rings spread from the landed city (900 ms), then the map is redrawn plain.
  function drawRings() {
    const r = st.rings;
    if (!r || !r.c.xy) return;
    const t = (performance.now() - r.start) / 900;
    ctx.save(); ctx.strokeStyle = colors.pulse; ctx.lineWidth = 3;
    for (const lag of [0, 0.3]) {
      const k = (t - lag) / (1 - 0.3);
      if (k <= 0 || k >= 1) continue;
      ctx.globalAlpha = 1 - k;
      ctx.beginPath(); ctx.arc(r.c.xy[0], r.c.xy[1], 8 + 52 * k, 0, 2 * Math.PI); ctx.stroke();
    }
    ctx.restore();
  }
  function celebrate(c) {
    st.rings = { c, start: performance.now() };
    const loop = (now) => {
      if (!alive) return;
      draw();
      if (now - st.rings.start < 900) requestAnimationFrame(loop); else { st.rings = null; draw(); }
    };
    requestAnimationFrame(loop);
  }
  function setPulse(c) {
    st.pulse = c;
    cancelAnimationFrame(pulseRaf);
    const loop = () => { if (!alive) return; if (!st.flight) draw(); if (st.pulse) pulseRaf = requestAnimationFrame(loop); };
    if (c) pulseRaf = requestAnimationFrame(loop); else draw();
  }

  // ---------- flight ----------
  const easeInOut = (t) => (t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2);
  const smooth = (t) => t * t * (3 - 2 * t);

  /** Animate a flight from a to b; resolves on landing. opts.instant skips the animation (resume, tests). */
  function flyTo(a, b, opts = {}) {
    return new Promise((resolve) => {
      const dist = geoDistance(lonlat(a), lonlat(b));
      if (opts.instant) { st.center = lonlat(b); resolve(); return; }
      const duration = 1500 + 2200 * (dist / Math.PI);
      const zEnd = st.mode === 'globe' ? 1.8 : 2.4;
      const half = Math.min(dist / 2, Math.PI / 2);
      const zMid = st.mode === 'globe'
        ? Math.max(0.9, Math.min(zEnd, 0.95 / Math.max(0.2, Math.sin(half))))
        : Math.max(1, Math.min(zEnd, 1 + 1.6 * (1 - dist / Math.PI) - 0.3));
      const f = { a, b, t: 0, start: performance.now(), duration, zEnd, zMid, cam0: st.center.slice(), zoom0: st.zoom,
        interp: geoInterpolate(lonlat(a), lonlat(b)) };
      st.flight = f;
      const step = (now) => {
        if (!alive) { resolve(); return; }
        const raw = Math.min(1, (now - f.start) / f.duration);
        f.t = easeInOut(raw);
        const lead = smooth(Math.min(1, raw / 0.25));
        st.center = geoInterpolate(f.cam0, f.interp(f.t))(lead);
        const zFlight = f.zEnd + (f.zMid - f.zEnd) * Math.sin(Math.PI * raw);
        st.zoom = f.zoom0 + (zFlight - f.zoom0) * lead;
        draw();
        if (raw < 1) requestAnimationFrame(step);
        else { st.flight = null; resolve(); }
      };
      requestAnimationFrame(step);
    });
  }

  // ---------- interaction ----------
  function cityAt(x, y) {
    let best = null, bestD = 18;
    const all = [...st.dots, ...st.visited];
    for (const c of all) {
      if (!c.xy) continue;
      const d = Math.hypot(c.xy[0] - x, c.xy[1] - y) - (isLabelled(c) ? 4 : 0);
      if (d < bestD) { best = c; bestD = d; }
    }
    return best;
  }
  const pointers = new Map();
  let drag = null;
  const clampZoom = (z) => Math.max(0.8, Math.min(8, z));
  const pinchDist = () => { const [a, b] = [...pointers.values()]; return Math.hypot(a[0] - b[0], a[1] - b[1]) || 1; };

  canvas.addEventListener('pointerdown', (e) => {
    canvas.setPointerCapture(e.pointerId);
    pointers.set(e.pointerId, [e.offsetX, e.offsetY]);
    drag = { x: e.offsetX, y: e.offsetY, x0: e.offsetX, y0: e.offsetY, moved: false, pinch: pointers.size === 2 ? pinchDist() : 0, zoom0: st.zoom };
  });
  canvas.addEventListener('pointermove', (e) => {
    if (!pointers.has(e.pointerId)) {
      if (e.pointerType === 'mouse') {
        const c = cityAt(e.offsetX, e.offsetY);
        canvas.style.cursor = c ? 'pointer' : '';
        onHover?.(c);
      }
      return;
    }
    pointers.set(e.pointerId, [e.offsetX, e.offsetY]);
    if (!drag || st.flight) return;
    if (pointers.size === 2 && drag.pinch) { st.zoom = clampZoom(drag.zoom0 * pinchDist() / drag.pinch); drag.moved = true; draw(); return; }
    const dx = e.offsetX - drag.x, dy = e.offsetY - drag.y;
    if (Math.hypot(e.offsetX - drag.x0, e.offsetY - drag.y0) > 5) drag.moved = true;
    if (!drag.moved) return;
    const degPerPx = 180 / Math.PI / (st.base * st.zoom);
    st.center = [st.center[0] - dx * degPerPx, Math.max(-80, Math.min(80, st.center[1] + dy * degPerPx))];
    drag.x = e.offsetX; drag.y = e.offsetY;
    draw();
  });
  function endPointer(e) {
    pointers.delete(e.pointerId);
    if (drag && !drag.moved && pointers.size === 0) { const c = cityAt(e.offsetX, e.offsetY); if (c) onCityClick?.(c); }
    if (pointers.size === 0) drag = null;
  }
  canvas.addEventListener('pointerup', endPointer);
  canvas.addEventListener('pointercancel', endPointer);
  canvas.addEventListener('wheel', (e) => {
    e.preventDefault();
    if (st.flight) return;
    st.zoom = clampZoom(st.zoom * Math.exp(-e.deltaY * 0.0015));
    draw();
  }, { passive: false });

  function resize() {
    const r = canvas.getBoundingClientRect();
    if (!r.width) return;
    st.width = r.width; st.height = r.height; st.dpr = window.devicePixelRatio || 1;
    canvas.width = Math.round(r.width * st.dpr); canvas.height = Math.round(r.height * st.dpr);
    fitBase(); draw();
  }
  const ro = new ResizeObserver(resize);
  ro.observe(canvas);

  return {
    ready,
    get mode() { return st.mode; },
    setMode(m) { st.mode = m; fitBase(); draw(); },
    /** Replace the drawn game state: current city, completed legs, visited cities, direction cuts, mystery (when won). */
    set(patch) { Object.assign(st, patch); draw(); },
    setDots(cities) { st.dots = cities; draw(); },
    centerOn(c) { st.center = lonlat(c); st.zoom = st.mode === 'globe' ? 1.3 : 1; draw(); },
    flyTo, setPulse, celebrate, resize, draw,
    kmBetween: (a, b) => geoDistance(lonlat(a), lonlat(b)) * EARTH_KM,
    destroy() { alive = false; ro.disconnect(); cancelAnimationFrame(pulseRaf); }
  };
}
