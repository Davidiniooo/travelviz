// Timeline, camera, trip editor and player controls.
{
const { resolve, suggest, distance, parseTrip, parseDiary, formatTrip, guessMode, EARTH_KM, DEG } = window.Places;
const $ = id => document.getElementById(id);
const clamp = (x, a, b) => Math.min(b, Math.max(a, x)), mix = (a, b, k) => a + (b - a) * k;
const smooth = x => { x = clamp(x, 0, 1); return x * x * (3 - 2 * x); };
const wrap = x => x - 2 * Math.PI * Math.round(x / (2 * Math.PI));
const km = rad => Math.round(rad * EARTH_KM).toLocaleString('en');
const still = matchMedia('(prefers-reduced-motion: reduce)').matches;

const PATHS = {
  plane: 'M21 16v-2l-8-5V3.500a1.500 1.500 0 0 0-3 0V9l-8 5v2l8-2.500V19l-2 1.500V22l3.500-1 3.500 1v-1.500L13 19v-5.500z',
  train: 'M12 2c-4 0-8 .5-8 4v9.500A3.500 3.500 0 0 0 7.500 19L6 20.500v.5h2.200l2-2h3.600l2 2H18v-.5L16.500 19a3.500 3.500 0 0 0 3.500-3.500V6c0-3.500-3.600-4-8-4zM7.500 17a1.500 1.500 0 1 1 0-3 1.500 1.500 0 0 1 0 3zM11 10H6V6h5zm2 0V6h5v4zm3.500 7a1.500 1.500 0 1 1 0-3 1.500 1.500 0 0 1 0 3z',
  car: 'M18.900 6a1.500 1.500 0 0 0-1.400-1h-11c-.7 0-1.200.4-1.400 1L3 12v8c0 .6.4 1 1 1h1c.6 0 1-.4 1-1v-1h12v1c0 .6.400 1 1 1h1c.6 0 1-.4 1-1v-8zM6.500 16a1.500 1.500 0 1 1 0-3 1.500 1.500 0 0 1 0 3zm11 0a1.500 1.500 0 1 1 0-3 1.500 1.500 0 0 1 0 3zM5 11l1.500-4.500h11L19 11z',
  ship: 'M3.900 18.500H4c1.600 0 3-.9 4-2 1 1.100 2.400 2 4 2s3-.9 4-2c1 1.100 2.400 2 4 2h.1l1.900-6.700a1 1 0 0 0-.7-1.300l-1.300-.4V6a2 2 0 0 0-2-2h-3V1H9v3H6a2 2 0 0 0-2 2v4.100l-1.300.4a1 1 0 0 0-.7 1.300zM6 6h12v3.500l-6-2-6 2zM4 20.500H2v2h2c1.400 0 2.700-.3 4-1 2.500 1.300 5.500 1.300 8 0 1.300.7 2.600 1 4 1h2v-2h-2c-1.400 0-2.800-.5-4-1.300-2.400 1.700-5.600 1.700-8 0-1.200.8-2.600 1.300-4 1.300z',
  play: 'M8 5v14l11-7z', pause: 'M7 5h4v14H7zM14 5h4v14h-4z', again: 'M12 5V1L7 6l5 5V7a5 5 0 1 1-5 5H5a7 7 0 1 0 7-7z',
};
const icon = n => `<svg viewBox="0 0 24 24" aria-hidden="true"><path fill-rule="evenodd" d="${PATHS[n]}"/></svg>`;
const MODES = ['plane', 'train', 'car', 'ship'];
// Made-up diaries for 2026, read like an imported CSV: the first day in each place, and the last day of the year
const diary2026 = days => 'date,place\n' + days.split(', ').map(d => `2026-${d.slice(0, 5)},${d.slice(6)}`).join('\n');
const EXAMPLES = {
  'Paris, Cologne, Berlin': diary2026(
    '01-01 Berlin, 01-12 Cologne, 01-16 Berlin, 01-26 Paris, 02-01 Cologne, 02-03 Berlin, 02-16 Cologne, 02-20 Paris, 02-26 Berlin, 03-09 Cologne, ' +
    '03-12 Berlin, 03-20 Kraków, 03-24 Berlin, 04-07 Paris, 04-13 Berlin, 04-22 Cologne, 04-26 Paris, 05-03 Berlin, 05-18 Cologne, 05-22 Berlin, ' +
    '06-02 Paris, 06-09 Cologne, 06-12 Berlin, 06-25 Cologne, 06-29 Paris, 07-06 Berlin, 07-20 Paris, 07-26 Berlin, 08-05 Cologne, 08-09 Berlin, ' +
    '08-17 Prague, 08-19 Vienna, 08-22 Budapest, 08-25 Ljubljana, 08-27 Venice, 08-29 Florence, 08-31 Rome, 09-04 Milan, 09-06 Nice, 09-08 Barcelona, ' +
    '09-12 Madrid, 09-15 Lisbon, 09-19 Porto, 09-21 Bordeaux, 09-23 Paris, 09-26 Cologne, 09-27 Berlin, 10-08 Cologne, 10-12 Berlin, 10-21 Paris, ' +
    '10-27 Berlin, 11-06 Edinburgh, 11-11 Berlin, 11-19 Cologne, 11-23 Paris, 11-29 Berlin, 12-10 Cologne, 12-14 Berlin, 12-22 Cologne, 12-28 Berlin, ' +
    '12-31 Berlin'),
  'London, New York, Zürich': diary2026(
    '01-01 London, 01-11 New York, 01-18 London, 01-26 Zürich, 01-30 London, 02-07 Bangkok, 02-11 Chiang Mai, 02-15 Luang Prabang, 02-18 Hanoi, ' +
    '02-22 Da Nang, 02-26 Ho Chi Minh City, 03-01 London, 03-10 Zürich, 03-14 London, 03-23 New York, 04-01 London, 04-13 Zürich, 04-18 New York, ' +
    '04-26 London, 05-11 Zürich, 05-15 London, 05-26 New York, 06-04 Zürich, 06-09 London, 06-22 New York, 07-01 London, 07-13 Zürich, 07-19 London, ' +
    '08-03 New York, 08-14 London, 08-26 Zürich, 08-31 London, 09-13 New York, 09-22 Zürich, 09-26 London, 10-05 Zürich, 10-09 London, 10-18 New York, ' +
    '10-26 London, 11-05 Singapore, 11-08 Kuala Lumpur, 11-11 Penang, 11-15 Yogyakarta, 11-18 Ubud, 11-25 London, 12-03 New York, 12-10 London, ' +
    '12-15 Zürich, 12-19 London, 12-31 London'),
};

// ---- Trip state
let legs = [], history = [], trip = null;   // legs: {from, to, mode, date} exactly as typed; date is '' or yyyy-mm-dd
let time = 0, playing = !still, speed = 1, follow = true, morph = 0, morphGoal = 0;
const { findStays, colourPlaces, inkOn, light } = window.TimePage, tuned = window.Options.values;
const look = { map: false, whole: { globe: false, map: true }, style: 'drawn', year: false, clean: false, span: null, panel: true };  // remembered between visits
let picked = 'relief';  // the style asked for; look.style is the one on screen
try { const s = JSON.parse(localStorage.getItem('travelviz.view')); if (s) for (const k of ['map', 'year', 'clean']) look[k] = !!s[k]; if (s?.panel === false) look.panel = false; if (typeof s?.span === 'number' || s?.span === 'year' || (Number.isFinite(s?.span?.from) && Number.isFinite(s.span.to))) look.span = s.span; if (STYLES[s?.style]) picked = s.style; if (s?.whole) look.whole = { globe: !!s.whole.globe, map: !!s.whole.map }; } catch { /* storage unavailable */ }
const keepLook = () => { try { localStorage.setItem('travelviz.view', JSON.stringify({ ...look, style: picked })); } catch { /* storage unavailable */ } };
const wholeTrip = () => look.whole[look.map ? 'map' : 'globe'];
let emptied = false;  // someone who removed all travels does not want an example back
try { const s = JSON.parse(localStorage.getItem('travelviz.trip')); if (Array.isArray(s)) { emptied = !s.length; const isDay = v => /^\d{4}-\d\d-\d\d$/.test(v); legs = s.filter(l => l && MODES.includes(l.mode)).map(l => ({ from: String(l.from), to: String(l.to), mode: l.mode, date: isDay(l.date) ? l.date : '', ...(isDay(l.since) && { since: l.since }), ...(isDay(l.until) && { until: l.until }) })); } } catch { /* storage unavailable */ }
if (!legs.length && !emptied) { legs = parseTrip(Object.values(EXAMPLES)[0]).legs; look.year = true; }
let stage; try { stage = createScene($('gl')); } catch (e) { $('nowTitle').textContent = 'No 3D graphics here'; $('nowSub').textContent = 'This page needs WebGL. Turn on hardware acceleration in the browser, or try another one.'; throw e; }
const drawNames = createNames($('names'), stage.countries);
const TAN = Math.tan(stage.fov / 2);

// ---- Great circles
function slerpPoints(a, b, lift, n) {
  const v = p => { const c = Math.cos(p.lat * DEG); return [c * Math.cos(p.lon * DEG), c * Math.sin(p.lon * DEG), Math.sin(p.lat * DEG)]; };
  const A = v(a), B = v(b), w = distance(a, b), s = Math.sin(w), out = [];
  for (let i = 0; i <= n; i++) {
    const k = i / n, x = s < 1e-6 ? 1 - k : Math.sin((1 - k) * w) / s, y = s < 1e-6 ? k : Math.sin(k * w) / s;
    const p = A.map((q, j) => q * x + B[j] * y);
    out.push([Math.atan2(p[1], p[0]), Math.atan2(p[2], Math.hypot(p[0], p[1])), lift * Math.pow(Math.sin(Math.PI * k), 0.8)]);
  }
  return out;
}
function along(pts, p) {
  const x = clamp(p, 0, 1) * (pts.length - 1), i = Math.min(pts.length - 2, Math.floor(x)), a = pts[i], b = pts[i + 1], k = x - i;
  return [a[0] + wrap(b[0] - a[0]) * k, mix(a[1], b[1], k), mix(a[2], b[2], k)];
}

// ---- Build the timeline from the travels that resolve
function build(keepTime) {
  const good = legs.map((l, i) => ({ i, mode: l.mode, date: l.date, since: l.since, until: l.until, a: resolve(l.from), b: resolve(l.to) })).filter(l => l.a && l.b && distance(l.a, l.b) > 1e-5);
  const share = trip && trip.total ? time / trip.total : 0;
  const yearly = look.year && good.some(l => l.date);
  if (yearly) byDate(good); else if (good.some(l => l.date)) { let day = dayOf(good.find(l => l.date).date); for (const l of good) l.day = day = l.date ? dayOf(l.date) : day; }
  trip = { legs: good, segs: [], total: 0, stops: [], km: 0, cal: null };
  let done = 0;
  for (const l of good) {
    l.dist = distance(l.a, l.b); l.before = done; done += l.dist;
    l.pts = slerpPoints(l.a, l.b, l.mode === 'plane' ? clamp(l.dist * 0.16, 0.002, 0.24) : 0, 160);
    l.dur = yearly ? 1.6 + 2 * Math.sqrt(l.dist) : 2.6 + 3.6 * Math.sqrt(l.dist);
    l.wide = clamp(l.dist * 1.15, 0.07, 2.3); l.near = clamp(l.dist * 0.55, 0.055, 0.55);
  }
  if (yearly) { const all = good.reduce((s, l) => s + l.dur, 0), quick = Math.min(1, 80 / all); for (const l of good) { l.dur = Math.max(0.9, l.dur * quick); if (good.length > 25) l.near = l.wide = clamp(l.wide, 0.12, 0.6); } }  // many short travels: keep the camera at one height instead of pumping
  trip.km = done;
  const push = s => { s.t0 = trip.total; trip.total += s.dur; trip.segs.push(s); };
  if (yearly) yearSegs(good, push);
  else good.forEach((l, k) => {
    const next = good[k + 1];
    if (!k) push({ type: 'intro', dur: 2, at: l.a, d: l.near, leg: 0, head: -0.0005 });
    push({ type: 'leg', dur: l.dur, leg: k });
    if (next) { const hop = distance(l.b, next.a) > 0.003; push({ type: 'stop', dur: hop ? 2 : 1.1, at: l.b, to: next.a, hop, d: l.near, d2: next.near, leg: k, head: k + 1 }); }
    else push({ type: 'outro', dur: 3.2, at: l.b, d: l.near, leg: k, head: k + 1 });
  });
  // one dot and label per place
  const key = p => `${p.lat.toFixed(2)},${p.lon.toFixed(2)}`, seen = new Map();
  good.forEach((l, k) => { for (const [p, t] of [[l.a, k - 0.001], [l.b, k + 1]]) { let s = seen.get(key(p)); if (!s) seen.set(key(p), s = { p, times: [], lon: p.lon * DEG, lat: p.lat * DEG, t, country: stage.countryAt(p.lon, p.lat) }); s.times.push(t); } });
  trip.stops = [...seen.values()];
  trip.day0 = good.some(l => l.date) ? Math.min(...good.map(l => l.day)) : null; const days = trip.day0 === null ? [] : good.map(l => l.day - trip.day0);  // counted from the first travel
  stage.setRoute(good.map(l => l.pts), trip.stops, days.length ? days : good.map(() => 0)); window.Options.suit(days);
  frameTrip(); makeLabels(); drawStrip();
  time = keepTime ? share * trip.total : 0; if (fitted()) time = clamp(time, ...limits());
  dirty = true;
}
// ---- Calendar: days pass at a steady pace, and each travel plays out in full on its day
const DAY = 86400000, YEAR_SECONDS = 32;
const dayOf = date => Date.parse(date + 'T00:00:00Z') / DAY;
const showDay = (day, year) => new Date(Math.floor(day) * DAY).toLocaleDateString('en-GB', { day: 'numeric', month: 'long', ...(year && { year: 'numeric' }), timeZone: 'UTC' });
function byDate(list) {  // a travel without a date happens right after the one before it in the list
  let day = dayOf(list.find(l => l.date).date);
  for (const l of list) l.day = day = l.date ? dayOf(l.date) : day;
  list.sort((a, b) => a.day - b.day);
}
function yearSegs(list, push) {
  const y0 = new Date(list[0].day * DAY).getUTCFullYear(), y1 = new Date(list.at(-1).day * DAY).getUTCFullYear();
  const start = Date.UTC(y0, 0, 1) / DAY, end = Date.UTC(y1 + 1, 0, 1) / DAY;
  trip.cal = { start, end, y0, y1 };
  const wait = (day0, day1, at, to, d, d2, leg, head) => push({ type: 'wait', dur: Math.max(list.length > 40 ? 0.12 : 0.45, (day1 - day0) * YEAR_SECONDS / 365), day0, day1, at, to, d, d2, hop: distance(at, to) > 0.003, leg, head });
  wait(start, list[0].day, list[0].a, list[0].a, list[0].near, list[0].near, 0, -0.0005);
  list.forEach((l, k) => {
    const next = list[k + 1];
    push({ type: 'leg', dur: l.dur, leg: k, day0: l.day, day1: l.day });
    if (next) wait(l.day, next.day, l.b, next.a, l.near, next.near, k, k + 1);
    else wait(l.day, end - 0.001, l.b, l.b, l.near, l.near, k, k + 1);
  });
  push({ type: 'outro', dur: 2.6, at: list.at(-1).b, d: list.at(-1).near, leg: list.length - 1, head: list.length, day0: end - 0.001, day1: end - 0.001 });
}
const dayAt = t => { const s = trip.segs.find(s => t < s.t0 + s.dur) || trip.segs.at(-1); return mix(s.day0, s.day1, clamp((t - s.t0) / s.dur, 0, 1)); };
const timeOfDay = day => { const s = trip.segs.find(s => s.type === 'wait' && day <= s.day1) || trip.segs.at(-1); return s.t0 + s.dur * clamp((day - s.day0) / (s.day1 - s.day0 || 1), 0, 1); };

function frameTrip() {
  const pts = trip.legs.flatMap(l => l.pts);
  if (!pts.length) { trip.over = { lon: 0.2, lat: 0.35, reach: 1.571, map: 6, mapLat: 0.35, wide: true }; return; }
  const lons = pts.map(p => wrap(p[0])).sort((a, b) => a - b);
  let gap = lons[0] + 2 * Math.PI - lons.at(-1), from = lons[0];
  for (let i = 1; i < lons.length; i++) if (lons[i] - lons[i - 1] > gap) { gap = lons[i] - lons[i - 1]; from = lons[i]; }
  const span = 2 * Math.PI - gap, lo = Math.min(...pts.map(p => p[1])), hi = Math.max(...pts.map(p => p[1]));
  const c = { lon: wrap(from + span / 2), lat: clamp((lo + hi) / 2, -1.25, 1.25) };
  const reach = Math.max(...pts.map(p => distance({ lon: c.lon / DEG, lat: c.lat / DEG }, { lon: p[0] / DEG, lat: p[1] / DEG })));
  const tan = Math.tan(stage.fov / 2), merc = x => Math.log(Math.tan(Math.PI / 4 + clamp(x, -1.46, 1.46) / 2));
  const mapLat = 2 * Math.atan(Math.exp((merc(hi) + merc(lo)) / 2)) - Math.PI / 2, k = Math.cos(mapLat);
  trip.over = { ...c, mapLat, reach: Math.min(reach, 1.571) * 1.06, wide: reach > 1.3, w: span * k / 2 / tan * 1.08, h: (merc(hi) - merc(lo)) * k / 2 / tan * 1.12 };
}
const portrait = () => Math.max(1, 1.05 / (stage.view.w / stage.view.h));
// The part of the picture not covered by the headline, the buttons and the player
let filming = false;  // while a video is made, the picture has its own size and layout
const gaps = { top: 100, right: 200, bottom: 130, boxes: [] };  // what the panels cover
function measure() {
  if (filming) return;
  const s = $('stage').getBoundingClientRect(), box = id => { const b = $(id).getBoundingClientRect(); return [b.left - s.left, b.top - s.top, b.right - s.left, b.bottom - s.top]; };
  const now = box('now'), views = box('views'), player = box('player'), small = s.width < 620;
  gaps.boxes = [now, views, player]; gaps.top = small ? now[3] + 72 : now[3] + 24; gaps.right = small ? 36 : s.width - views[0] + 16; gaps.bottom = s.height - player[1] + 30;
  for (const [k, v] of [['--player', player[3] - player[1]], ['--now', now[3]], ['--views', views[2] - views[0]]]) $('stage').style.setProperty(k, v + 'px'); dirty = true;
}
function freeArea() {
  const { w, h } = stage.view, { top, bottom, right } = gaps, left = w < 620 ? 36 : 40;
  return { w: Math.max(120, w - left - right), h: Math.max(120, h - top - bottom), x: (right - left) / 2, y: (bottom - top) / 2 };
}
function overview() {
  const o = trip.over, { w, h } = stage.view, f = freeArea(), T = TAN * Math.min(f.w, f.h) / h, r = Math.min(o.reach, 1.571);
  const whole = 1 / Math.sin(Math.atan(T)) - 1, globe = clamp(Math.sin(r) / T - (1 - Math.cos(r)), 0.09, whole);
  const map = clamp(o.map || Math.max(o.w * h / f.w, o.h * h / f.h), 0.09, coverD(o.mapLat));
  return { lon: o.lon, lat: mix(o.lat, o.mapLat, morph), d: mix(globe, map, morph), tilt: 0.12 };
}

// World-spanning trips open on the first stop, seen from afar, instead of on the trip's midpoint.
function opening(p) { const o = overview(); return trip.over.wide && morph < 0.5 ? { ...o, lon: p.lon * DEG - 0.25, lat: p.lat * DEG * 0.6 } : o; }

// ---- What the trip looks like at a moment: head position, vehicle and wanted camera
const tiltFor = d => mix(0.98, 0.42, smooth((d - 0.1) / 1.9));
const between = (a, b, k) => ({ lon: a.lon + wrap(b.lon - a.lon) * k, lat: mix(a.lat, b.lat, k), d: Math.exp(mix(Math.log(a.d), Math.log(b.d), k)), tilt: mix(a.tilt, b.tilt, k) });
const nearShot = (p, d) => ({ lon: p.lon * DEG, lat: p.lat * DEG, d: d * portrait(), tilt: tiltFor(d) });
function moment(t) {
  const m = detailed(t);
  if (!m.seg || !wholeTrip()) return m;
  // Whole trip: the camera stands still. If the trip reaches around the globe, it turns to keep the traveller in sight.
  const o = overview();
  if (trip.over.wide && !look.map) Object.assign(o, { lon: m.shot.lon, lat: m.shot.lat * 0.6 });
  if (m.vehicle) m.vehicle.size *= 0.8;
  return { ...m, shot: o };
}
function detailed(t) {
  if (!trip.segs.length) return { head: 0, shot: overview(), seg: null };
  const seg = trip.segs.find(s => t < s.t0 + s.dur) || trip.segs.at(-1), u = clamp((t - seg.t0) / seg.dur, 0, 1), leg = trip.legs[seg.leg];
  if (seg.type === 'intro') return { seg, u, head: seg.head, shot: between(opening(seg.at), nearShot(seg.at, seg.d), smooth(u)) };
  if (seg.type === 'outro') return { seg, u, head: seg.head, shot: between(nearShot(seg.at, seg.d), overview(), smooth(u)) };
  if (seg.type === 'stop') return { seg, u, head: seg.head, shot: between(nearShot(seg.at, seg.d), nearShot(seg.to, seg.d2), smooth(u)) };
  if (seg.type === 'wait') { const back = Math.sin(Math.PI * u) * Math.min(0.5, seg.dur * 0.12); const s = between(nearShot(seg.at, seg.d), nearShot(seg.to, seg.d2), smooth(u)); s.d *= 1 + back; return { seg, u, head: seg.head, shot: s }; }
  const p = mix(u, smooth(u), 0.85), at = along(leg.pts, p), up = Math.pow(Math.sin(Math.PI * u), 0.7), d = Math.exp(mix(Math.log(leg.near), Math.log(leg.wide), up));
  const next = p < 0.995 ? along(leg.pts, p + 0.004) : at.map((x, i) => x + (i ? x - along(leg.pts, p - 0.004)[i] : wrap(x - along(leg.pts, p - 0.004)[0])));
  return { seg, u, p, head: seg.leg + p, shot: { lon: at[0], lat: at[1], d: d * portrait(), tilt: tiltFor(d), lift: at[2] * 0.6 }, vehicle: { mode: leg.mode, at, next, size: smooth(u / 0.06) * smooth((1 - u) / 0.06) } };
}

// ---- Camera: eases towards the shot, or is steered by hand
const cam = { lon: 0, lat: 0.4, d: 2.6, tilt: 0.2, bearing: 0, morph: 0, lift: 0, ox: 0, oy: 34 }, user = { zoom: 1, tilt: 0, bearing: 0 };
const mercY = lat => Math.log(Math.tan(Math.PI / 4 + clamp(lat, -1.466, 1.466) / 2)), latOfY = y => 2 * Math.atan(Math.exp(y)) - Math.PI / 2;
// Furthest zoom on the flat map: the world exactly fills the width, so nothing beyond its edge shows
function coverD(lat) { return Math.PI * Math.cos(lat) / (TAN * (stage.view.w / stage.view.h)) * 0.995; }
const maxD = (lat = cam.lat) => mix(Math.max(3.4 * portrait(), overview().d), coverD(lat), morph);
function keepOnMap(lat, d) {  // and the poles stay outside the picture where there is enough map
  const half = d * TAN / Math.cos(lat), top = mercY(1.466);
  return mix(lat, latOfY(half >= top ? 0 : clamp(mercY(lat), half - top, top - half)), smooth(morph));
}
function steer(shot, dt) {
  const k = 1 - Math.exp(-dt * 7 * Math.max(1, speed)), was = { ...cam };
  if (follow) {
    cam.lon = wrap(cam.lon + wrap(shot.lon - cam.lon) * k); cam.lat += (keepOnMap(clamp(shot.lat, -1.4, 1.4), Math.min(shot.d * user.zoom, maxD(shot.lat))) - cam.lat) * k;
    cam.d *= Math.pow(clamp(shot.d * user.zoom, 0.035, maxD()) / cam.d, k); cam.lift += ((shot.lift || 0) - cam.lift) * k;
  } else { cam.lift += -cam.lift * k; cam.d = clamp(cam.d, 0.035, maxD()); cam.lat = keepOnMap(cam.lat, cam.d); }
  const tilt = (follow ? shot.tilt : tiltFor(cam.d / portrait()) * 0.8) * (1 - smooth(morph));  // the flat map is seen from straight above
  cam.tilt += (clamp(tilt + user.tilt, 0, 1.25) - cam.tilt) * k; cam.bearing += (user.bearing - cam.bearing) * k; cam.morph = morph;
  // Shift the picture so its subject sits in the free area, as far as the flat map reaches
  const f = freeArea(), spare = Math.max(0, (Math.PI * Math.cos(cam.lat) / (cam.d * TAN) * stage.view.h - stage.view.w) / 2);
  const off = follow && wholeTrip(), x = off ? mix(f.x, Math.min(f.x, spare), morph) : 0;
  cam.ox += (x - cam.ox) * k; cam.oy += ((off ? f.y : 34) - cam.oy) * k;
  const moved = Object.keys(cam).some(i => Math.abs(cam[i] - was[i]) > 1e-6);
  if (!moved) Object.assign(cam, was);  // come to a full stop, so the still map can be reused
  return moved;
}

// ---- Frame loop; idle frames are skipped
let last = performance.now(), dirty = true, spin = 0, pace = 0.016, coarse = 1, lastMove = 0, settled = 0;
function frame(now) {
  requestAnimationFrame(frame);
  const dt = Math.min(0.25, (now - last) / 1000); last = now;
  if (filming) return;
  // Machines that can't keep up get a slightly coarser picture, but only while the camera is moving
  const gliding = now - lastMove < 300; settled += dt;
  if (playing && gliding && settled > 3) { pace += (dt - pace) * 0.08; if (pace > 0.05 && coarse > 0.75) { coarse = Math.max(0.75, coarse - 0.125); pace = 0.03; settled = 1.5; } }
  stage.setQuality(playing && gliding ? coarse : 1);
  if (playing && trip.total) { time += dt * speed; const end = limits()[1]; if (time >= end) { time = end; setPlaying(false); } dirty = true; }
  if (morph !== morphGoal) { morph = morphGoal > morph ? Math.min(1, morph + dt * 0.9) : Math.max(0, morph - dt * 0.9); dirty = true; }
  const m = moment(time);
  const spinning = !playing && !still && follow && trip.over.wide && morph === 0 && !wholeTrip() && trip.total && time >= trip.total;
  spin = spinning ? spin + dt * 0.16 : 0; if (spinning) m.shot.lon += spin;
  setVisited(m);
  const steered = steer(m.shot, dt); if (steered) lastMove = now;
  const moved = [stage.resize(), stage.fadeCountries(dt), steered].some(Boolean);
  if (!moved && !dirty) return;
  dirty = false; draw(m, dt);
}
const setVisited = m => stage.setVisited(new Set(!tuned.fill ? [] : trip.stops.filter(s => Math.min(...s.times) <= m.head).map(s => s.country)));
// Clean mode: how much of a past travel still shows, as in the line shader
const fadeDays = () => tuned.by === 'days' && trip.day0 !== null ? window.Options.days() : 0;
function todayOf({ seg, u }) {
  if (!seg || trip.day0 === null) return 0;
  if (trip.cal) { const day = mix(seg.day0, seg.day1, u) - trip.day0, step = filming ? fadeDays() / 24 : 0; return step ? Math.floor(day / step) * step : day; }  // in videos routes get thinner in small steps, so that the pictures in between can be reused
  const day = trip.legs[seg.leg].day; return (seg.type === 'stop' ? mix(day, trip.legs[seg.leg + 1].day, u) : day) - trip.day0;
}
function stillShows(k, m) {
  const ago = m.head - k; if (ago <= 0) return false; if (ago <= 1.0001) return true;
  const n = fadeDays(); return (n ? smooth((todayOf(m) - (trip.legs[k].day - trip.day0) - n / 2) / (n / 2)) : smooth((ago - 1) / tuned.keep)) < 0.9;
}
let sameMap = false, lastMap = '', unsettled = false, moved = 0;  // for videos
function draw(m, dt) {
  cam.morph = smooth(morph);
  if (filming) {  // the same map as in the last picture need not be drawn again
    const now = m.vehicle ? '' : [...Object.values(cam).map(v => v.toFixed(7)), m.head, look.clean && todayOf(m), placeNow(m)?.name, moved].join(); sameMap = !!now && now === lastMap && !unsettled; lastMap = now;
    if (sameMap) { showStatus(m); return false; }
  }
  const waiting = stage.render(cam, m.head, m.vehicle, todayOf(m), fadeDays()); if (waiting) dirty = true;  // map pieces still arriving
  const taken = placeLabels(m), v = m.vehicle && stage.toScreen(m.vehicle.at[0], m.vehicle.at[1]);
  if (v) { const x = Math.round(v[0] / 16) * 16, y = Math.round(v[1] / 16) * 16; taken.push([x - 48, y - 40, x + 48, y + 24]); }  // no names on top of the vehicle
  if (drawNames(STYLES[look.style], { ...cam, morph: smooth(morph) }, stage, taken, dt, tuned.names * (look.clean ? 0.33 : 1))) dirty = unsettled = true; else unsettled = false;
  if (stage.view.loading) unsettled = true;
  showStatus(m);
  return stage.view.loading;
}

// ---- Labels: current places first, the rest where there is room
let tags = [];
function makeLabels() { $('labels').replaceChildren(...(tags = trip.stops.map(s => { const el = document.createElement('span'); el.textContent = s.p.name; return { s, el }; })).map(t => t.el)); for (const t of tags) { t.w = t.el.offsetWidth; t.h = t.el.offsetHeight; } }
const placeNow = m => !m.seg || m.seg.type === 'leg' ? null : m.seg.hop && m.u > 0.5 ? m.seg.to : m.seg.at;  // the place the traveller is at; none on the way
// The city the traveller is in has its color from the calendar; without a calendar, the color of the route
const hereColour = p => trip.cal ? colourOf(p) : labelColour(tuned.colour);
let shownColour = '', ringAt = null;
function placeLabels(m) {
  const leg = m.seg && trip.legs[m.seg.leg], kept = gaps.boxes.slice(), spots = gaps.boxes.slice();
  const here = placeNow(m), is = (t, p) => t.s.lat === p.lat * DEG && t.s.lon === p.lon * DEG, ring = $('here'); let spot = null;
  const rank = t => !leg ? 0 : here ? is(t, here) ? 3 : 0 : is(t, leg.b) ? 2 : is(t, leg.a) ? 1 : 0;
  for (const t of tags.map(t => ({ t, r: rank(t) })).sort((a, b) => b.r - a.r)) {
    const { s, el } = t.t, xy = stage.toScreen(s.lon, s.lat);
    const kind = t.r === 3 ? 'here' : t.r === 2 ? 'next' : ''; if (el.className !== kind) { el.className = kind; t.t.w = el.offsetWidth; t.t.h = el.offsetHeight; }
    if (t.r === 3) { spot = xy; const c = hereColour(here); if (c !== shownColour) { shownColour = c; $('stage').style.setProperty('--here', c); $('stage').style.setProperty('--on-here', inkOn(c)); } }
    const { w, h } = t.t, gap = 14, box = xy && [xy[0] - w / 2, xy[1] + gap, xy[0] + w / 2, xy[1] + gap + h];
    const wanted = !look.clean || t.r >= 1 || s.times.some(x => stillShows(Math.ceil(x) - (x % 1 ? 0 : 1), m));
    const ok = wanted && box && kept.every(b => box[0] > b[2] + 4 || box[2] < b[0] - 4 || box[1] > b[3] + 2 || box[3] < b[1] - 2);
    el.style.visibility = ok ? '' : 'hidden'; t.t.kind = kind; t.t.box = ok ? box : null;
    if (ok) { kept.push(box); el.style.transform = `translate(${box[0].toFixed(1)}px,${box[1].toFixed(1)}px)`; const dot = [xy[0] - 12, xy[1] - 12, xy[0] + 12, xy[1] + 14]; spots.push(box, dot); }
  }
  ringAt = tuned.ring ? spot : null; ring.hidden = !ringAt; if (spot) ring.style.transform = `translate(${spot[0].toFixed(1)}px,${spot[1].toFixed(1)}px)`;
  return spots;
}

// ---- Headline and timeline strip
const say = (id, s) => { if ($(id).textContent !== s) $(id).textContent = s; };
let lit = -1;
function totals(distance = true) {
  const n = new Set(trip.stops.map(s => s.country).filter(c => c >= 0)).size, t = trip.legs.length;
  return `${distance ? km(trip.km) + ' km, ' : ''}${t} ${t === 1 ? 'travel' : 'travels'}, ${n} ${n === 1 ? 'country' : 'countries'}`;
}
// The day the animation is at: exact in the calendar, otherwise the day of the travel; null without dates
function dayOfShow({ seg, u }) {
  if (!seg || trip.day0 === null) return null; if (trip.cal) return mix(seg.day0, seg.day1, u);
  const a = trip.legs[seg.leg].day, b = trip.legs[seg.leg + 1]?.day; return seg.type === 'stop' ? mix(a, b, u) : a;
}
// Year and months in the corner. share: how much of the year has passed
function yearOfShow(m) {
  const day = dayOfShow(m); if (day === null) return null;
  const date = new Date(day * DAY), year = date.getUTCFullYear(), from = Date.UTC(year, 0, 1) / DAY, days = Date.UTC(year + 1, 0, 1) / DAY - from;
  return { year, month: date.getUTCMonth(), into: (day + 1 / 86400 - Date.UTC(year, date.getUTCMonth(), 1) / DAY) / (new Date(Date.UTC(year, date.getUTCMonth() + 1, 0)).getUTCDate()), share: (day - from) / days };
}
$('months').innerHTML = [...'JFMAMJJASOND'].map(c => `<i><b></b>${c}</i>`).join('');
let monthShown = -1;
function showYear(y) {
  if ($('when').hidden !== !y) $('when').hidden = !y; if (!y) return;
  say('year', String(y.year)); const cells = $('months').children;
  if (monthShown !== y.month) { [...cells].forEach((c, i) => { c.className = i === y.month ? 'on' : ''; c.firstChild.style.transform = `scaleX(${i < y.month ? 1 : 0})`; }); monthShown = y.month; }
  cells[y.month].firstChild.style.transform = `scaleX(${clamp(y.into, 0, 1).toFixed(3)})`;
}
function showStatus(m) {
  const { seg } = m; showYear(yearOfShow(m));
  if (seg && trip.cal) {
    const leg = trip.legs[seg.leg], day = mix(seg.day0, seg.day1, m.u), at = placeNow(m), several = trip.cal.y0 !== trip.cal.y1, end = seg.type === 'outro';
    const k = at && !end ? trip.cal.stays.findIndex(s => day >= s.from && day < s.to) : -1, stay = trip.cal.stays[k], n = stay ? Math.round(stay.to - stay.from) : 0;
    say('nowTitle', at && !end ? at.name : end ? several ? `${trip.cal.y0} to ${trip.cal.y1}` : `${trip.cal.y0}` : `${leg.a.name} → ${leg.b.name}`);
    say('nowSub', end ? totals() : showDay(day, several) + (!at ? `, ${km(leg.dist * m.p)} of ${km(leg.dist)} km by ${leg.mode}` : n > 1 ? `, day ${Math.min(n, Math.floor(day - stay.from) + 1)} of ${n}` : ''));
    if (k !== trip.cal.lit) { $('segs').children[trip.cal.lit]?.classList.remove('on'); $('segs').children[k]?.classList.add('on'); trip.cal.lit = k; }
  } else if (!seg) { say('nowTitle', 'Add a travel to begin'); say('nowSub', ''); }
  else {
    const leg = trip.legs[seg.leg];
    if (seg.type === 'leg') { say('nowTitle', `${leg.a.name} → ${leg.b.name}`); say('nowSub', `${trip.day0 === null ? '' : showDay(leg.day) + ', '}${km(leg.dist * m.p)} of ${km(leg.dist)} km by ${leg.mode}`); }
    else if (seg.type === 'stop') { const p = seg.hop && m.u > 0.5 ? seg.to : seg.at; say('nowTitle', p.name); say('nowSub', p.country || p.detail); }
    else if (seg.type === 'intro') { say('nowTitle', leg.a.name); say('nowSub', leg.a.country || leg.a.detail); }
    else { say('nowTitle', `${km(trip.km)} km travelled`); say('nowSub', totals(false)); }
  }
  if (!trip.cal) [...$('segs').children].forEach((el, i) => { el.firstChild.style.transform = `scaleX(${clamp(m.head - i, 0, 1)})`; });
  const share = headShare(); $('headMark').style.left = share * 100 + '%'; rollReel(share);
  $('strip').setAttribute('aria-valuenow', Math.round(share * 100)); $('strip').setAttribute('aria-valuetext', `${$('nowTitle').textContent}, ${$('nowSub').textContent}`);
  const now = seg && seg.type !== 'outro' && seg.type !== 'wait' ? trip.legs[seg.leg].i : -1;
  if (now !== lit) { lit = now; [...$('legs').children].forEach((li, i) => li.classList.toggle('on', i === now)); keepInView($('legs').children[now]); }
}
function keepInView(li) {
  const box = $('panel'); if (!li || box.contains(document.activeElement)) return;
  const a = li.getBoundingClientRect(), b = box.getBoundingClientRect();
  if (a.bottom > b.bottom || a.top < b.top) box.scrollBy({ top: a.top - b.top - b.height / 3, behavior: still ? 'auto' : 'smooth' });
}
// Each travel owns an equal-gapped block; its block covers the travel plus the pause after it.
function blocks() {
  return trip.legs.map((_, k) => { const own = trip.segs.filter(s => s.leg === k); return { t0: own[0].t0, t1: own.at(-1).t0 + own.at(-1).dur }; });
}
const headShare = () => !trip.total ? 0 : trip.cal ? (dayAt(time) - trip.cal.start) / (trip.cal.end - trip.cal.start) : time / trip.total;
const colourOf = p => (trip.colours ||= colourPlaces(trip.legs))(p);
function drawStrip() {
  lit = -1; $('ticks').replaceChildren(); $('stay').hidden = true; $('strip').classList.toggle('stays', !!trip.cal);
  if (trip.cal) drawStays(); else {
    $('reel').style.width = '100%'; $('strip').classList.remove('zoomed');
    $('segs').classList.toggle('tight', $('strip').clientWidth / trip.legs.length < 24);
    $('segs').innerHTML = blocks().map((b, k) => `<div style="flex:${(b.t1 - b.t0).toFixed(2)} 1 0"><i></i>${icon(trip.legs[k].mode)}</div>`).join('');
  }
  drawOverview();
}
// Calendar: a block for each stay, coloured by place, over a scale of days, months or years
const MONTHS = 'Jan Feb Mar Apr May Jun Jul Aug Sep Oct Nov Dec'.split(' ');
function calendarStays() {
  const { start, end } = trip.cal, known = window.TimePage.knownDays(trip.legs);  // a diary says nothing about the days around it
  return findStays(trip.legs, known.diary ? Math.max(start, known.start) : start, known.diary ? Math.min(end, known.end) : end);
}
function drawStays() {
  trip.cal.lit = -1;
  const { start, end, y0, y1 } = trip.cal, list = trip.cal.stays ||= calendarStays(), share = day => (day - start) / (end - start) * 100;
  const zoom = reelZoom(), wide = $('strip').clientWidth * zoom, month = wide / ((y1 - y0 + 1) * 12), several = y1 > y0;
  $('reel').style.width = zoom * 100 + '%'; $('strip').classList.toggle('zoomed', zoom > 1 && !pageNow());
  $('segs').innerHTML = list.map(s => { const c = colourOf(s.p); return `<div style="left:${share(s.from)}%;width:${share(s.to) - share(s.from)}%"><b style="background:${c};color:${inkOn(c)}"><span></span></b></div>`; }).join('');
  const els = [...$('segs').children], names = els.map((el, i) => { const t = el.querySelector('span'); t.textContent = list[i].p.name; return t; }), sizes = names.map((t, i) => [t.offsetWidth, els[i].clientWidth]);
  sizes.forEach(([w, room], i) => { list[i].width = w; list[i].by = 0; list[i].cut = false; if (w + 11 > room) names[i].textContent = ''; });
  const marks = [];
  for (let y = y0; y <= y1; y++) for (let m = 0; m < 12; m++) {
    const at = Date.UTC(y, m, 1) / DAY;
    if (month < 9 ? m : month < 26 && several ? m % 3 : 0) continue;  // whole years, then quarters, then every month
    marks.push([at, !m && several ? (month > 60 ? `Jan ${y}` : y) : MONTHS[m].slice(0, month < 26 && !several ? 1 : 3)]);
    if (month > 200) for (const d of month > 700 ? [3, 5, 7, 9, 11, 13, 15, 17, 19, 21, 23, 25, 27] : [8, 15, 22]) marks.push([at + d - 1, d]);
  }
  $('ticks').innerHTML = marks.map(([d, n]) => `<i style="left:${share(d)}%">${n}</i>`).join('');
}
// The timeline shows look.span days (0: all of them) and rolls along with the marker. Untouched, trips over several
// years start as wide as most place names still fit.
const NEAREST = 14;
function fittingSpan() {
  const { start, end, y0, y1 } = trip.cal, stays = trip.cal.stays ||= calendarStays(), W = $('strip').clientWidth || 600; if (y0 === y1) return 0;
  const need = stays.map(s => (s.p.name.length * 7.5 + 14) / (s.to - s.from)).sort((a, b) => a - b)[Math.floor(stays.length * 0.7)];  // px per day
  return clamp(W / need, 30, end - start);
}
// "Fit year": the timeline shows the calendar year the marker is in, and turns to the next one like a page
const byYear = () => look.span === 'year' && !!trip.cal && trip.cal.y1 > trip.cal.y0;
const yearNow = () => { const y = new Date(dayAt(time) * DAY).getUTCFullYear(), from = Date.UTC(y, 0, 1) / DAY; return { y, from, days: Date.UTC(y + 1, 0, 1) / DAY - from }; };
// "Fit days": it shows the days from one date to another, and only those are played
function fitted() {
  const s = look.span, c = trip.cal; if (!c || !Number.isFinite(s?.from)) return null;
  const from = Math.max(s.from, c.start), to = Math.min(s.to + 1, c.end); return to > from ? { from, days: to - from } : null;  // none of these days are in this trip
}
const limits = () => { const f = trip.cal && fitted(); return f ? [timeOfDay(f.from), timeOfDay(f.from + f.days - 0.01)] : [0, trip.total]; };
const pageNow = () => fitted() || (byYear() ? yearNow() : null);  // the fixed days the timeline shows; none when it rolls along
const reelSpan = () => { const page = pageNow(); if (page) return page.days; const all = trip.cal.end - trip.cal.start, d = (typeof look.span === 'number' ? look.span : null) ?? (trip.cal.fit ??= fittingSpan()); return d && d < all * 0.98 ? Math.max(NEAREST, d) : all; };
const reelZoom = () => trip.cal ? (trip.cal.end - trip.cal.start) / reelSpan() : 1;
let rolled = 0;
function rollReel(share) {
  const page = trip.cal && pageNow(); if (page && trip.cal.page !== page.from) { trip.cal.page = page.from; drawStrip(); dirty = true; }
  const zoom = reelZoom(), W = $('strip').clientWidth; rolled = zoom === 1 ? 0 : page ? (page.from - trip.cal.start) / (trip.cal.end - trip.cal.start) * W * zoom : clamp(share * W * zoom - W / 2, 0, W * zoom - W);
  $('reel').style.transform = `translateX(${-rolled}px)`; if (!trip.cal) { say('range', `${trip.legs.length} ${trip.legs.length === 1 ? 'travel' : 'travels'}, one after another`); return; }
  const { start, end, stays, y0, y1 } = trip.cal, px = day => (day - start) / (end - start) * W * zoom;
  stays.forEach((s, i) => {  // a name stays readable while its block is partly out of view
    const a = px(s.from), b = px(s.to), by = a < rolled && b > rolled ? clamp(rolled - a, 0, Math.max(0, b - a - s.width - 12)) : 0;
    const cut = a + by + 4 < rolled || a + s.width + 8 > rolled + W, name = (s.by !== by || s.cut !== cut) && $('segs').children[i].querySelector('span');
    if (name) { s.by = by; s.cut = cut; name.style.transform = by ? `translateX(${by}px)` : ''; name.style.visibility = cut ? 'hidden' : ''; }  // rather no name than half of one
  });
  const from = start + rolled / (W * zoom) * (end - start), to = from + reelSpan() - 0.01, short = (d, year) => new Date(Math.floor(d) * DAY).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', ...(year && { year: 'numeric' }), timeZone: 'UTC' });
  say('range', page?.y ? `${page.y}` : zoom === 1 ? y0 === y1 ? `All of ${y0}` : `All of ${y0} to ${y1}` : `${short(from, new Date(from * DAY).getUTCFullYear() !== new Date(to * DAY).getUTCFullYear())} to ${short(to, true)}`);
  $('overWindow').style.left = rolled / zoom / W * 100 + '%'; $('overWindow').style.width = 100 / zoom + '%'; $('overHead').style.left = share * 100 + '%';
}
function drawOverview() {
  const show = !!trip.cal && (trip.cal.y1 > trip.cal.y0 || reelZoom() > 1); $('overview').hidden = !show; if (!show) return;
  const { start, end, stays, y0, y1 } = trip.cal, c = $('overBar'), px = Math.min(devicePixelRatio || 1, 2), W = c.width = Math.round(c.clientWidth * px), H = c.height = Math.round(10 * px), g = c.getContext('2d');
  for (const s of stays) { g.fillStyle = colourOf(s.p); const a = (s.from - start) / (end - start) * W; g.fillRect(a, 0, (s.to - start) / (end - start) * W - a, H); }
  $('overYears').innerHTML = Array.from({ length: y1 - y0 + 1 }, (_, i) => y0 + i).map(y => `<i style="left:${(Date.UTC(y, 0, 1) / DAY - start) / (end - start) * 100}%">${y}</i>`).join('');
}
function zoomLine(f) {  // f > 1 shows more time
  if (!trip.cal) return; const all = trip.cal.end - trip.cal.start, to = clamp(reelSpan() * f, NEAREST, all); look.span = to > all * 0.98 ? 0 : to;
  keepLook(); drawStrip(); showLook();
}
const isoDay = d => new Date(Math.floor(d) * DAY).toISOString().slice(0, 10);
function showDays(v) {
  if (v) {
    const { start, end } = trip.cal, [a, b] = shownDays();
    for (const [id, d] of [['daysFrom', a + 0.01], ['daysTo', b - 0.02]]) Object.assign($(id), { min: isoDay(start), max: isoDay(end - 1), value: isoDay(clamp(d, start, end - 1)) });
    $('daysClear').disabled = !fitted() && reelZoom() === 1;
  }
  $('days').hidden = !v; $('fitDays').setAttribute('aria-expanded', v); if (v) $('daysFrom').focus();
}
$('fitDays').onclick = () => showDays($('days').hidden);
$('days').onsubmit = e => {
  e.preventDefault(); const [from, to] = [$('daysFrom'), $('daysTo')].map(i => dayOf(i.value)).sort((a, b) => a - b); if (!Number.isFinite(from + to)) return;
  look.span = { from, to }; keepLook(); drawStrip(); showLook(); showDays(false); seek(limits()[0]); $('fitDays').focus();
};
$('daysClear').onclick = () => { look.span = 0; keepLook(); drawStrip(); showLook(); showDays(false); $('fitDays').focus(); };
$('fitYear').onclick = () => { look.span = byYear() ? null : 'year'; keepLook(); drawStrip(); showLook(); };
$('spanIn').onclick = () => zoomLine(0.5); $('spanOut').onclick = () => zoomLine(2);
$('strip').addEventListener('wheel', e => { if (!trip.cal) return; e.preventDefault(); zoomLine(Math.exp(clamp(e.deltaY * (e.deltaMode ? 16 : 1), -120, 120) * 0.002)); }, { passive: false });
const dayAtX = x => { const { start, end } = trip.cal; return start + (x + rolled) / ($('strip').clientWidth * reelZoom()) * (end - start); };
function showStay(e) {
  if (!trip.cal || !e) { $('stay').hidden = true; return; }
  const r = $('strip').getBoundingClientRect(), x = clamp(e.clientX - r.left, 0, r.width), { start, end, y0, y1, stays } = trip.cal, day = dayAtX(x);
  const s = stays.find(s => day >= s.from && day < s.to); $('stay').hidden = !s; if (!s) return;
  const last = s === stays.at(-1) ? s.to - 1 : s.to, n = Math.round(s.to - s.from);
  say('stay', `${s.p.name}, ${showDay(s.from, y0 !== y1)} to ${showDay(last, y0 !== y1)}, ${n} ${n === 1 ? 'day' : 'days'}`);
  const half = $('stay').offsetWidth / 2, box = $('stage').getBoundingClientRect(), edge = d => clamp((d - start) / (end - start) * r.width * reelZoom() - rolled, 0, r.width), mid = r.left + (edge(s.from) + edge(s.to)) / 2;
  $('stay').style.left = clamp(mid, box.left + half + 8, box.right - half - 8) - r.left + 'px';
}
new ResizeObserver(() => { if (trip) { if (trip.cal) trip.cal.fit = null; drawStrip(); dirty = true; } }).observe($('strip'));
{ const o = new ResizeObserver(measure); for (const id of ['stage', 'now', 'views', 'player']) o.observe($(id)); }

function seek(t) { spin = 0; time = clamp(t, ...limits()); follow = true; $('follow').hidden = true; dirty = true; setPlaying(playing && time < limits()[1]); }
function setPlaying(v) {
  playing = v; document.body.classList.toggle('playing', !!v); const ended = !v && trip.total && time >= limits()[1];
  $('play').innerHTML = icon(v ? 'pause' : ended ? 'again' : 'play'); $('play').setAttribute('aria-label', v ? 'Pause' : ended ? 'Play again' : 'Play');
}
const toggle = () => { if (!playing && time >= limits()[1]) seek(0); setPlaying(!playing && trip.total > 0); };
const jump = dir => { const starts = trip.segs.filter(s => s.type === 'leg').map(s => s.t0); seek(dir > 0 ? starts.find(t => t > time + 0.05) ?? trip.total : starts.findLast(t => t < time - 1) ?? 0); };
$('play').onclick = toggle;
$('speed').onclick = () => { const all = [1, 2, 4, 0.5]; speed = all[(all.indexOf(speed) + 1) % all.length]; showSpeed(); };
const showSpeed = () => { $('speed').textContent = `Speed ${speed === 0.5 ? '½' : speed}×`; }; showSpeed();
// Dragging holds the animation still until the pointer is let go
let grab = null, bye;
const goTo = day => seek(timeOfDay(clamp(day, trip.cal.start, trip.cal.end - 0.01)));
const hold = (el, e) => { el.setPointerCapture(e.pointerId); clearTimeout(bye); grab = { x: e.clientX, day: trip.cal ? dayAt(time) : 0, moved: false, playing }; setPlaying(false); };
const release = () => { if (grab?.playing && time < limits()[1]) setPlaying(true); grab = null; };
const scrubs = () => reelZoom() === 1 || !!pageNow();  // the marker follows the pointer, instead of the reel being pulled
const jumpTo = e => {
  const r = $('strip').getBoundingClientRect(), x = clamp((e.clientX - r.left) / r.width, 0, 1); if (!trip.cal) return seek(x * trip.total);
  const page = pageNow(), day = page ? Math.min(dayAtX(x * r.width), page.from + page.days - 0.02) : dayAtX(x * r.width), perDay = r.width / reelSpan(), k = trip.legs.findIndex(l => Math.abs(l.day - day) * perDay < 6);  // near the start of a stay: play the travel there
  if (k >= 0) seek(trip.segs.find(s => s.type === 'leg' && s.leg === k).t0); else goTo(day);
};
$('strip').onpointerdown = e => { if (e.button) return; hold($('strip'), e); if (scrubs()) jumpTo(e); showStay(e); };
$('strip').onpointermove = e => {
  if (!grab) return showStay(e);
  if (scrubs()) { jumpTo(e); return showStay(e); }
  const dx = e.clientX - grab.x; if (Math.abs(dx) > 4) grab.moved = true;  // zoomed in, the reel is pulled along
  if (grab.moved) { showStay(); goTo(grab.day - dx / $('strip').clientWidth * reelSpan()); }
};
$('strip').onpointerup = e => { if (grab && !grab.moved && !scrubs()) { jumpTo(e); showStay(); } release(); if (e.pointerType !== 'mouse') bye = setTimeout(showStay, 2500); };
$('strip').onpointercancel = release;
$('strip').onpointerleave = e => { if (e.pointerType === 'mouse' && !grab) showStay(); };
const overTo = e => { const r = $('overview').getBoundingClientRect(); goTo(trip.cal.start + clamp((e.clientX - r.left) / r.width, 0, 1) * (trip.cal.end - trip.cal.start)); };
$('overview').onpointerdown = e => { if (e.button) return; hold($('overview'), e); overTo(e); };
$('overview').onpointermove = e => { if (grab) overTo(e); };
$('overview').onpointerup = $('overview').onpointercancel = release;
addEventListener('keydown', e => {
  if (!$('film').hidden) { if (e.key === 'Escape' && !window.Film.busy) window.Film.open(false); return; }
  if (e.key === 'Escape' && !$('time').hidden) return openTime(false);
  if (e.key === 'Escape' && !$('days').hidden) { showDays(false); return $('fitDays').focus(); }
  if (e.key === 'Escape' && !$('options').hidden) { showOptions(false); return $('optButton').focus(); }
  if (e.target.closest('input,textarea,select') || e.ctrlKey || e.metaKey || e.altKey) return;
  if (e.key === ' ' && $('time').hidden && !e.target.closest('button')) { e.preventDefault(); toggle(); }
  if (e.key === 't' || e.key === 'T') return openTime($('time').hidden);
  if (!$('time').hidden) return;
  if (e.key === 'e' || e.key === 'E') return showPanel(!panelOpen());
  if (e.key === 'ArrowRight') jump(1); if (e.key === 'ArrowLeft') jump(-1); if (e.key === 'Home') seek(0); if (e.key === 'End') seek(trip.total);
});

// ---- View controls
const press = (id, v) => $(id).setAttribute('aria-pressed', !!v);
function showLook() {
  press('asGlobe', !look.map); press('asMap', look.map); press('camFollow', !wholeTrip()); press('camWhole', wholeTrip());
  press('full', !look.clean); press('clean', look.clean); stage.setClean(look.clean);
  for (const b of $('style').children) b.setAttribute('aria-pressed', b.value === look.style);
  const cal = !!trip?.cal; press('byTravel', !cal); press('byDate', cal); $('lineZoom').hidden = !cal; $('byDate').disabled = !legs.some(l => l.date);
  $('fitYear').hidden = !cal || trip.cal.y0 === trip.cal.y1; press('fitYear', byYear()); press('fitDays', cal && fitted()); if (!cal) showDays(false);
  if (cal) { $('spanOut').disabled = reelZoom() === 1; $('spanIn').disabled = reelSpan() <= NEAREST; }
  dirty = true;
}
// The list of travels: beside the map on wide screens (hiding it is remembered), over it on small ones
const narrow = matchMedia('(max-width: 860px)'), panelOpen = () => narrow.matches ? document.body.classList.contains('editing') : look.panel;
function showPanel(v) {
  if (narrow.matches) document.body.classList.toggle('editing', v); else { look.panel = v; keepLook(); }
  document.body.classList.toggle('wide', !look.panel); dirty = true;
}
function showOptions(v) {
  $('options').hidden = !v; $('optButton').setAttribute('aria-expanded', v); $('views').classList.toggle('tuning', v);
  if (v) { $('views').classList.remove('open'); $('viewButton').setAttribute('aria-expanded', false); }
}
$('optButton').onclick = () => showOptions($('options').hidden);
// The trip's color, as a background that text stays readable on
function labelColour(hex) {
  let c = hex; if (light(c) < 0.5) while (light(c) > 0.18) c = '#' + [1, 3, 5].map(i => Math.round(parseInt(c.slice(i, i + 2), 16) * 0.95).toString(16).padStart(2, '0')).join('');
  return c;
}
function tune(id) {
  stage.tune({ ...tuned, land: tuned.land === window.Options.standard('land') ? null : tuned.land });
  const c = labelColour(tuned.colour), root = document.documentElement.style; root.setProperty('--route', tuned.colour); root.setProperty('--trip', c);
  if (!id || id === 'label') { root.setProperty('--label', tuned.label); makeLabels(); }
  dirty = true;
}
// What film.js needs to draw the animation into a video
let kept = null;
const shownDays = () => { const { start, end } = trip.cal, W = $('strip').clientWidth * reelZoom(), from = start + rolled / W * (end - start); return [from, from + reelSpan()]; };
window.Film.start({
  trip: () => trip, dated: () => trip.day0 !== null, now: () => time, colourOf, pause: () => setPlaying(false),
  colours: () => [tuned.colour, labelColour(tuned.colour), ...(trip.cal ? trip.cal.stays.map(s => colourOf(s.p)) : [])],
  shown() {  // the part the timeline shows, when it is zoomed in
    if (!trip.cal || reelZoom() === 1) return null;
    return this.between(...(kept?.days || shownDays()));
  },
  range: () => trip.cal && [trip.cal.start, trip.cal.end - 1].map(isoDay),
  asDates: () => trip.cal && ((a, b) => [a + 0.01, Math.min(b, trip.cal.end) - 0.02].map(isoDay))(...(kept?.days || shownDays())),
  between(from, to) {  // days, the last one not included
    from = Math.max(from, trip.cal.start); const last = Math.min(to, trip.cal.end) - 0.01; if (!(last > from)) return null;
    return { t0: timeOfDay(from), t1: timeOfDay(last), days: [from, last + 0.01], text: `${showDay(from, true)} to ${showDay(last, true)}`, file: `${isoDay(from)}-to-${isoDay(last)}` };
  },
  begin(L, want, range, { head, line }) {
    kept ||= { time, follow, speed, cam: { ...cam }, days: trip.cal && shownDays() }; filming = true; speed = want.speed; follow = true;
    const small = L.w < 700, credit = [L.w - (small ? 262 : 330), 3, L.w, small ? 20 : 24]; stage.setQuality(1); stage.resize({ w: L.w, h: L.h, px: L.px * L.sharp });
    Object.assign(gaps, { boxes: [head, credit, ...(line ? [line] : [])], top: head[3] + 20, right: small ? 30 : 50, bottom: (line ? L.h - line[1] : 12) + 34 });
    lastMap = ''; kept.L = { ...L, head, line, days: want.days, credit: look.style === 'relief' ? 'Natural Earth, GeoNames (CC BY), Mapzen Terrain Tiles' : 'Natural Earth, GeoNames (CC BY)' };
  },
  jump(t) { time = t; const m = moment(t); setVisited(m); stage.fadeCountries(9); for (let i = 0; i < 4; i++) steer(m.shot, 9); draw(m, 1); lastMap = ''; },  // names are there at once instead of fading in
  shot(t, dt, clock) {
    time = t; const m = moment(t), { L } = kept; setVisited(m); if (stage.fadeCountries(dt)) moved++; steer(m.shot, dt); const waiting = draw(m, dt);
    const day = trip.cal && dayAt(t), all = trip.cal && trip.cal.end - trip.cal.start, span = trip.cal && (byYear() ? reelSpan() : reelZoom() === 1 ? all : Math.min(all, reelSpan() * L.w / $('strip').clientWidth)), from = byYear() ? yearNow().from : trip.cal && clamp(day - span / 2, trip.cal.start, trip.cal.end - span), at = placeNow(m);
    const labels = tags.filter(t => t.box).map(t => ({ text: t.s.p.name, kind: t.kind, box: t.box, size: (t.kind ? 16 : 14) * tuned.label })).sort((a, b) => (a.kind === 'here') - (b.kind === 'here'));
    return { waiting, same: sameMap, clock, labels, ring: ringAt, colour: at ? hereColour(at) : tuned.colour, trip: labelColour(tuned.colour), year: yearOfShow(m), title: $('nowTitle').textContent, sub: $('nowSub').textContent, head: L.head, line: L.line, credit: L.credit, done: m.head,
      days: trip.cal && (L.days ? { from: L.days[0], to: L.days[1], day } : { from, to: from + span, day }) };
  },
  end() { if (!kept) return; ({ time, follow, speed } = kept); Object.assign(cam, kept.cam); kept = null; filming = false; stage.resize(null); measure(); dirty = true; },
});
// The page with the pie chart. It works from the dates alone, whichever timeline is chosen.
function openTime(v) {
  if (v) {
    setPlaying(false); const good = legs.map(l => ({ ...l, a: resolve(l.from), b: resolve(l.to) })).filter(l => l.a && l.b && distance(l.a, l.b) > 1e-5);
    if (good.some(l => l.date)) byDate(good); window.TimePage.show(good.some(l => l.date) ? good : []);
  }
  $('time').hidden = !v; $(v ? 'timeClose' : 'timeButton').focus({ preventScroll: true });
}
$('timeButton').onclick = () => openTime(true); $('timeClose').onclick = () => openTime(false);
$('viewButton').onclick = () => { showOptions(false); $('viewButton').setAttribute('aria-expanded', $('views').classList.toggle('open')); };
function backToTrip() { follow = true; Object.assign(user, { zoom: 1, tilt: 0, bearing: 0 }); $('follow').hidden = true; }
const setView = v => { look.map = !!v; morphGoal = v; if (still) morph = v; backToTrip(); keepLook(); showLook(); };
const setWhole = v => { look.whole[look.map ? 'map' : 'globe'] = v; backToTrip(); keepLook(); showLook(); };
const setClean = v => { look.clean = v; keepLook(); showLook(); };
$('clean').onclick = () => setClean(true); $('full').onclick = () => setClean(false);
$('camFollow').onclick = () => setWhole(false); $('camWhole').onclick = () => setWhole(true);
function setYear(v) {
  if (v && !legs.some(l => l.date)) { say2('Give at least one travel a date first, then choose Calendar.'); return; }
  $('notice').hidden = true; look.year = v; keepLook(); build(); showLook(); setPlaying(!still);
}
$('byTravel').onclick = () => setYear(false); $('byDate').onclick = () => setYear(true);
let hush;
function say2(text) { $('notice').textContent = text; $('notice').hidden = false; clearTimeout(hush); hush = setTimeout(() => { $('notice').hidden = true; }, 7000); }

let styleRun = 0;
async function setStyle(name, quiet) {
  const s = STYLES[name], run = ++styleRun;
  picked = name; keepLook(); if (s.lines && !quiet) say2(`Loading the ${s.label.toLowerCase()} map…`);
  try { await stage.setStyle(s); if (run !== styleRun) return; look.style = name; $('notice').hidden = true; } catch {
    if (run !== styleRun) return;
    say2(location.protocol === 'file:' ? `The ${s.label} map needs the local server. Run ./start.sh and open the address it prints.` : `The files for the ${s.label} map aren’t here yet. Run ./get-maps.sh once, then reload.`);
  }
  settled = 0; showLook();
}
$('style').replaceChildren(...Object.entries(STYLES).map(([k, v]) => { const b = document.createElement('button'); b.type = 'button'; b.value = k; b.textContent = v.label; b.onclick = () => setStyle(k); return b; }));
$('asGlobe').onclick = () => setView(0); $('asMap').onclick = () => setView(1);
const zoomBy = f => { if (follow) user.zoom = clamp(user.zoom * f, 0.25, 6); else cam.d = clamp(cam.d * f, 0.035, maxD()); dirty = true; };
$('zoomIn').onclick = () => zoomBy(0.7); $('zoomOut').onclick = () => zoomBy(1 / 0.7);
$('follow').onclick = () => { backToTrip(); dirty = true; };
const gl = $('gl'), touches = new Map(); let held = false;  // pressed, but not moved enough yet to be more than a click
gl.addEventListener('wheel', e => { e.preventDefault(); zoomBy(Math.exp(clamp(e.deltaY * (e.deltaMode ? 16 : 1), -200, 200) * 0.0015)); }, { passive: false });
gl.oncontextmenu = e => e.preventDefault();
gl.onpointerdown = e => { gl.setPointerCapture(e.pointerId); touches.set(e.pointerId, [e.clientX, e.clientY]); held = true; };
gl.onpointerup = gl.onpointercancel = e => touches.delete(e.pointerId);
gl.onpointermove = e => {
  const p = touches.get(e.pointerId); if (!p) return;
  const dx = e.clientX - p[0], dy = e.clientY - p[1]; if (held && touches.size < 2 && Math.hypot(dx, dy) < 4) return; held = false;
  if (touches.size === 2) {
    const o = [...touches].find(([id]) => id !== e.pointerId)[1], a = Math.hypot(p[0] - o[0], p[1] - o[1]), b = Math.hypot(e.clientX - o[0], e.clientY - o[1]);
    if (a > 10 && b > 10) zoomBy(a / b);
  } else if (e.buttons & 2 || e.ctrlKey || e.shiftKey) { user.bearing -= dx * 0.006; user.tilt = clamp(user.tilt - dy * 0.005, -1.2, 1.2); }
  else {
    if (follow) { follow = false; $('follow').hidden = false; }
    const s = 2 * Math.tan(stage.fov / 2) * cam.d / stage.view.h, c = Math.cos(cam.bearing), n = Math.sin(cam.bearing);
    cam.lon = wrap(cam.lon - (dx * c - dy * n) * s / Math.max(0.2, Math.cos(cam.lat))); cam.lat = clamp(cam.lat + (dy * c + dx * n) * s, -1.4, 1.4);
  }
  touches.set(e.pointerId, [e.clientX, e.clientY]); dirty = true;
};

// ---- Editor
const save = () => { try { localStorage.setItem('travelviz.trip', JSON.stringify(legs)); } catch { /* storage unavailable */ } };
function change(next, redraw = true) {
  history.push(JSON.stringify(legs)); if (history.length > 100) history.shift();
  legs = next; $('undo').disabled = false; save(); build(true); showLook(); if (redraw) drawLegs(); else drawNotes();
}
// A diary also knows its first and last day. Changing its travels must not lose them.
function keepEnds(next) {
  const since = legs.find(l => l.since)?.since, until = legs.findLast(l => l.until)?.until, same = (a, b) => a.from === b.from && a.to === b.to && a.date === b.date;
  if (!(since && until) || (next.some(l => l.since) && next.some(l => l.until)) || !next.some(n => legs.some(l => same(l, n)))) return next;
  next = next.map(({ since, until, ...l }) => l); next[0].since = since; next.at(-1).until = until; return next;
}
function drawLegs() {
  $('legs').replaceChildren(...legs.map((l, i) => {
    const li = document.createElement('li');
    li.innerHTML = `<label class="mode">${icon(l.mode)}<select id="mode${i}" aria-label="Travel by">${MODES.map(m => `<option value="${m}">${m[0].toUpperCase() + m.slice(1)}</option>`).join('')}</select></label>
      <div class="ends"><input id="from${i}" aria-label="From" placeholder="From" autocomplete="off"><input id="to${i}" aria-label="To" placeholder="To" autocomplete="off"><div class="meta"><small></small><label class="date"><input id="date${i}" type="date" min="1900-01-01" max="2199-12-31" aria-label="Date, optional"></label></div></div>
      <button class="drop" type="button" aria-label="Remove this travel">×</button>`;
    const mode = li.querySelector('select'); mode.value = l.mode;
    mode.onchange = () => { change(legs.map((x, k) => k === i ? { ...x, mode: mode.value } : x), false); li.querySelector('.mode svg').outerHTML = icon(mode.value); };
    const date = li.querySelector(`#date${i}`); date.value = l.date || ''; const mark = () => date.classList.toggle('none', !date.value); mark();
    date.onclick = () => { try { date.showPicker(); } catch { /* typing still works */ } };
    date.onchange = () => { mark(); const v = date.value; if (v && (v < '1900' || v > '2200')) return; if (v !== (legs[i].date || '')) change(legs.map((x, k) => k === i ? { ...x, date: v } : x), false); };
    for (const end of ['from', 'to']) {
      const input = li.querySelector(`#${end}${i}`); input.value = l[end];
      attachHints(input, () => {
        if (input.value.trim() === legs[i][end]) return;
        const x = { ...legs[i], [end]: input.value.trim() };
        const fresh = !legs[i].from || !legs[i].to; if (fresh && resolve(x.from) && resolve(x.to)) x.mode = guessMode(x.from, x.to);
        change(legs.map((y, k) => k === i ? x : y), false);
        mode.value = x.mode; li.querySelector('.mode svg').outerHTML = icon(x.mode);
      });
    }
    li.querySelector('.drop').onclick = () => change(keepEnds(legs.filter((_, k) => k !== i)));
    return li;
  }));
  drawNotes(); if ($('text') !== document.activeElement) $('text').value = formatTrip(legs);
}
function drawNotes() {
  lit = -1;
  [...$('legs').children].forEach((li, i) => {
    const l = legs[i], a = resolve(l.from), b = resolve(l.to), note = li.querySelector('small');
    li.querySelector(`#from${i}`).classList.toggle('bad', !!l.from && !a); li.querySelector(`#to${i}`).classList.toggle('bad', !!l.to && !b);
    const missing = [[l.from, a], [l.to, b]].filter(x => x[0] && !x[1]).map(x => `“${x[0]}”`);
    note.classList.toggle('bad', !!missing.length);
    note.textContent = missing.length ? `Can’t find ${missing.join(' or ')}` : a && b ? distance(a, b) > 1e-5 ? `${km(distance(a, b))} km` : 'Both ends are the same place' : 'Pick both places';
  });
  $('text').value = $('text') === document.activeElement ? $('text').value : formatTrip(legs);
}
$('add').onclick = () => { change([...legs, { from: legs.at(-1)?.to || '', to: '', mode: 'plane', date: '' }]); const n = legs.length - 1; $(legs[n].from ? `to${n}` : `from${n}`).focus(); $('add').scrollIntoView({ block: 'nearest' }); };
// Import a date,place diary
async function readText(file) {
  const bytes = await file.arrayBuffer(), [a, b] = new Uint8Array(bytes); if (a === 255 && b === 254) return new TextDecoder('utf-16le').decode(bytes);  // Excel's "Unicode text"
  const text = new TextDecoder().decode(bytes); return text.includes('\uFFFD') ? new TextDecoder('windows-1252').decode(bytes) : text;  // Excel on Windows
}
async function importFiles(list) {
  const files = [...list]; if (!files.length || window.Film.busy) return;
  const texts = await Promise.all(files.map(readText)), r = parseDiary(...texts), name = files.map(f => f.name).join(' and '); if (window.Film.busy) return;
  const trouble = r.errors.length ? ` ${r.errors.slice(0, 3).join('. ')}${r.errors.length > 3 ? `, and ${r.errors.length - 3} more problems` : ''}.` : '';
  if (!r.legs.length) return say2(`No travels in ${name}${r.days ? ': the place never changes' : ''}.${trouble}`);
  look.year = true; if (look.span !== 'year') look.span = null; keepLook(); change(r.legs); showLook(); seek(0); setPlaying(!still); $('time').hidden = true; if (!$('film').hidden) window.Film.open(false);
  if (narrow.matches) showPanel(false);
  say2(`${r.legs.length} ${r.legs.length === 1 ? 'travel' : 'travels'} from ${r.days} days${files.length > 1 ? ` in ${files.length} files` : ''}.${r.twice ? ` ${r.twice} ${r.twice === 1 ? 'day is' : 'days are'} in more than one file; there the last file counts.` : ''}${trouble}`);
}
$('import').onclick = () => $('file').click();
$('file').onchange = async () => { await importFiles($('file').files); $('file').value = ''; };
addEventListener('dragover', e => { if (e.dataTransfer?.types.includes('Files')) { e.preventDefault(); document.body.classList.toggle('drop', !window.Film.busy); } });
addEventListener('dragleave', e => { if (!e.relatedTarget) document.body.classList.remove('drop'); });
addEventListener('drop', e => { document.body.classList.remove('drop'); if (e.dataTransfer?.files.length) { e.preventDefault(); importFiles(e.dataTransfer.files); } });
addEventListener('beforeunload', e => { if (window.Film.busy) e.preventDefault(); });  // closing the page would lose the video being made
$('undo').onclick = () => { if (!history.length) return; legs = JSON.parse(history.pop()); $('undo').disabled = !history.length; save(); build(true); showLook(); drawLegs(); $('errors').textContent = ''; };
$('examples').innerHTML = '<option value="">Examples</option>' + Object.keys(EXAMPLES).map(n => `<option>${n}</option>`).join('');
$('examples').onchange = e => { if (!e.target.value) return; const next = parseTrip(EXAMPLES[e.target.value]).legs; look.year = next.some(l => l.date); if (look.span !== 'year') look.span = null; keepLook(); $('notice').hidden = true; change(next); showLook(); e.target.value = ''; $('errors').textContent = ''; seek(0); setPlaying(!still); };
const tab = text => { $('listView').hidden = text; $('textView').hidden = !text; $('tabList').setAttribute('aria-pressed', !text); $('tabText').setAttribute('aria-pressed', text); if (text) $('text').value = formatTrip(legs); else drawLegs(); };
$('tabList').onclick = () => tab(false); $('tabText').onclick = () => tab(true);
let typing;
$('text').oninput = () => { clearTimeout(typing); typing = setTimeout(() => { const r = parseTrip($('text').value); $('errors').textContent = r.errors.join('\n'); const next = keepEnds(r.legs); if (JSON.stringify(next) !== JSON.stringify(legs)) change(next); }, 450); };
$('edit').onclick = () => { showPanel(true); $('closePanel').focus(); };
$('closePanel').onclick = () => { showPanel(false); $('edit').focus(); };

// Place suggestions under the focused field
let closeHints = () => {}; $('panel').addEventListener('scroll', () => closeHints(), { passive: true });
function attachHints(input, commit) {
  let list = null, items = [], pick = 0;
  const close = () => { list?.remove(); list = null; };
  const choose = i => { if (items[i]) input.value = items[i].value; close(); commit(); };
  const open = () => {
    items = suggest(input.value); pick = 0; close(); if (!items.length) return; closeHints = close;
    list = document.createElement('div'); list.id = 'hints'; list.setAttribute('role', 'listbox');
    items.forEach((it, i) => { const row = document.createElement('div'), sub = document.createElement('small'); row.setAttribute('role', 'option'); row.textContent = it.name; sub.textContent = it.detail; row.append(sub); row.onpointerdown = e => { e.preventDefault(); choose(i); }; list.append(row); });
    const r = input.getBoundingClientRect(); document.body.append(list);
    const below = innerHeight - r.bottom > list.offsetHeight + 8;
    Object.assign(list.style, { left: r.left - 12 + 'px', width: r.width + 24 + 'px', top: below ? r.bottom + 4 + 'px' : Math.max(4, r.top - list.offsetHeight - 4) + 'px' }); mark();
  };
  const mark = () => [...list.children].forEach((c, i) => c.setAttribute('aria-selected', i === pick));
  input.onfocus = () => input.select();
  input.oninput = open;
  input.onkeydown = e => {
    if (e.key === 'Escape') close();
    if (list && (e.key === 'ArrowDown' || e.key === 'ArrowUp')) { e.preventDefault(); pick = (pick + (e.key === 'ArrowDown' ? 1 : items.length - 1)) % items.length; mark(); }
    if (e.key === 'Enter') { e.preventDefault(); if (list) choose(pick); else commit(); }
  };
  input.onblur = () => { close(); commit(); };
}

morph = morphGoal = look.map ? 1 : 0;
document.body.classList.toggle('wide', !look.panel);
build(); window.Options.start(tune); drawLegs(); setPlaying(playing); showLook(); if (picked !== 'drawn') setStyle(picked, true);
requestAnimationFrame(frame);
window.travelviz = { seek, setView, setWhole, setStyle, setYear, look, stage, setPlaying, get trip() { return trip; }, get time() { return time; }, cam };
}
