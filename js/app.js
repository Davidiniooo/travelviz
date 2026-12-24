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
const EXAMPLES = {
  'Around the world': 'Berlin > Paris by train\nParis > New York by plane\nNew York > Miami by car\nMiami > Nassau by ship\nNassau > Lima by plane\nLima > Sydney by plane\nSydney > Tokyo by plane\nTokyo > Osaka by train\nOsaka > Berlin by plane',
  'A year of trips': `Berlin > Innsbruck by train on 2026-01-17
Innsbruck > Berlin by train on 2026-01-24
Berlin > Lisbon by plane on 2026-03-12
Lisbon > Porto by train on 2026-03-16
Porto > Berlin by plane on 2026-03-20
Berlin > Copenhagen by train on 2026-05-14
Copenhagen > Oslo by ship on 2026-05-17
Oslo > Berlin by plane on 2026-05-21
Berlin > Athens by plane on 2026-07-18
Athens > Heraklion by ship on 2026-07-22
Heraklion > Berlin by plane on 2026-08-02
Berlin > New York by plane on 2026-10-03
New York > Boston by car on 2026-10-08
Boston > Berlin by plane on 2026-10-14
Berlin > Vienna > Berlin by train on 2026-12-05`,
  'Europe by rail': 'Lisbon > Madrid > Barcelona > Lyon > Zürich > Milan > Venice > Vienna > Budapest by train',
  'Nordic coast': 'Copenhagen > Oslo by ship\nOslo > Bergen by train\nBergen > Trondheim > Bodø by ship\nBodø > Tromsø by car\nTromsø > Reykjavik by plane',
};

// ---- Trip state
let legs = [], history = [], trip = null;   // legs: {from, to, mode, date} exactly as typed; date is '' or yyyy-mm-dd
let time = 0, playing = !still, speed = 1, follow = true, morph = 0, morphGoal = 0;
const SPANS = [[0, 'All'], [365, '1 year'], [120, '4 months'], [45, '6 weeks']];  // how much of the calendar the timeline shows
const look = { map: false, whole: { globe: false, map: true }, style: 'drawn', year: false, clean: false, span: null };  // remembered between visits
let picked = 'relief';  // the style asked for; look.style is the one on screen
try { const s = JSON.parse(localStorage.getItem('travelviz.view')); if (s) for (const k of ['map', 'year', 'clean']) look[k] = !!s[k]; if (SPANS.some(([d]) => d === s?.span)) look.span = s.span; if (STYLES[s?.style]) picked = s.style; if (s?.whole) look.whole = { globe: !!s.whole.globe, map: !!s.whole.map }; } catch { /* storage unavailable */ }
const keepLook = () => { try { localStorage.setItem('travelviz.view', JSON.stringify({ ...look, style: picked })); } catch { /* storage unavailable */ } };
const wholeTrip = () => look.whole[look.map ? 'map' : 'globe'];
try { const s = JSON.parse(localStorage.getItem('travelviz.trip')); if (Array.isArray(s) && s.length) legs = s.filter(l => l && MODES.includes(l.mode)).map(l => ({ from: String(l.from), to: String(l.to), mode: l.mode, date: /^\d{4}-\d\d-\d\d$/.test(l.date) ? l.date : '' })); } catch { /* storage unavailable */ }
if (!legs.length) legs = parseTrip(EXAMPLES['Around the world']).legs;
const stage = createScene($('gl')), drawNames = createNames($('names'), stage.countries);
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
  const good = legs.map((l, i) => ({ i, mode: l.mode, date: l.date, a: resolve(l.from), b: resolve(l.to) })).filter(l => l.a && l.b && distance(l.a, l.b) > 1e-5);
  const share = trip && trip.total ? time / trip.total : 0;
  const yearly = look.year && good.some(l => l.date);
  if (yearly) byDate(good);
  trip = { legs: good, segs: [], total: 0, stops: [], km: 0, cal: null };
  let done = 0;
  for (const l of good) {
    l.dist = distance(l.a, l.b); l.before = done; done += l.dist;
    l.pts = slerpPoints(l.a, l.b, l.mode === 'plane' ? clamp(l.dist * 0.16, 0.002, 0.24) : 0, 160);
    l.dur = yearly ? 1.6 + 2 * Math.sqrt(l.dist) : 2.6 + 3.6 * Math.sqrt(l.dist);
    l.wide = clamp(l.dist * 1.15, 0.07, 2.3); l.near = clamp(l.dist * 0.55, 0.055, 0.55);
  }
  if (yearly) { const all = good.reduce((s, l) => s + l.dur, 0), quick = Math.min(1, 80 / all); for (const l of good) l.dur = Math.max(0.5, l.dur * quick); }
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
  stage.setRoute(good.map(l => l.pts), trip.stops);
  frameTrip(); makeLabels(); drawStrip();
  time = keepTime ? share * trip.total : 0;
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
function freeArea() {
  const { w, h } = stage.view, small = w < 560, top = small ? 150 : 100, bottom = 110, right = small ? 12 : 200, left = small ? 12 : 30;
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
  // Machines that can't keep up get a slightly coarser picture, but only while the camera is moving
  const gliding = now - lastMove < 300; settled += dt;
  if (playing && gliding && settled > 3) { pace += (dt - pace) * 0.08; if (pace > 0.05 && coarse > 0.75) { coarse = Math.max(0.75, coarse - 0.125); pace = 0.03; settled = 1.5; } }
  stage.setQuality(playing && gliding ? coarse : 1);
  if (playing && trip.total) { time += dt * speed; if (time >= trip.total) { time = trip.total; setPlaying(false); } dirty = true; }
  if (morph !== morphGoal) { morph = morphGoal > morph ? Math.min(1, morph + dt * 0.9) : Math.max(0, morph - dt * 0.9); dirty = true; }
  const m = moment(time);
  const spinning = !playing && !still && follow && trip.over.wide && morph === 0 && !wholeTrip() && trip.total && time >= trip.total;
  spin = spinning ? spin + dt * 0.16 : 0; if (spinning) m.shot.lon += spin;
  stage.setVisited(new Set(trip.stops.filter(s => Math.min(...s.times) <= m.head).map(s => s.country)));
  const steered = steer(m.shot, dt); if (steered) lastMove = now;
  const moved = [stage.resize(), stage.fadeCountries(dt), steered].some(Boolean);
  if (!moved && !dirty) return;
  dirty = false;
  cam.morph = smooth(morph);
  if (stage.render(cam, m.head, m.vehicle)) dirty = true;  // map pieces still arriving
  const taken = placeLabels(m), v = m.vehicle && stage.toScreen(m.vehicle.at[0], m.vehicle.at[1]);
  if (v) { const x = Math.round(v[0] / 16) * 16, y = Math.round(v[1] / 16) * 16; taken.push([x - 48, y - 40, x + 48, y + 24]); }  // no names on top of the vehicle
  if (drawNames(STYLES[look.style], { ...cam, morph: smooth(morph) }, stage, taken, dt, look.clean)) dirty = true;
  showStatus(m);
}

// ---- Labels: current places first, the rest where there is room
let tags = [];
function makeLabels() { $('labels').replaceChildren(...(tags = trip.stops.map(s => { const el = document.createElement('span'); el.textContent = s.p.name; return { s, el }; })).map(t => t.el)); for (const t of tags) { t.w = t.el.offsetWidth; t.h = t.el.offsetHeight; } }
function placeLabels(m) {
  const leg = m.seg && trip.legs[m.seg.leg], kept = [], spots = [], H = stage.view.h;
  const rank = t => !leg ? 0 : m.seg.type === 'intro' ? t.s.p === leg.a ? 2 : 0 : t.s.lat === leg.b.lat * DEG && t.s.lon === leg.b.lon * DEG ? 2 : t.s.lat === leg.a.lat * DEG && t.s.lon === leg.a.lon * DEG ? 1 : 0;
  for (const t of tags.map(t => ({ t, r: rank(t) })).sort((a, b) => b.r - a.r)) {
    const { s, el } = t.t, xy = stage.toScreen(s.lon, s.lat);
    el.className = t.r === 2 ? 'here' : '';
    const { w, h } = t.t, box = xy && [xy[0] - w / 2, xy[1] + 14, xy[0] + w / 2, xy[1] + 14 + h];
    const wanted = !look.clean || t.r === 2 || (t.r === 1 && m.seg.type === 'leg');
    const ok = wanted && box && box[3] < H - 84 && kept.every(b => box[0] > b[2] + 4 || box[2] < b[0] - 4 || box[1] > b[3] + 2 || box[3] < b[1] - 2);
    el.style.visibility = ok ? '' : 'hidden';
    if (ok) { kept.push(box); el.style.transform = `translate(${box[0].toFixed(1)}px,${box[1].toFixed(1)}px)`; const dot = [xy[0] - 12, xy[1] - 12, xy[0] + 12, xy[1] + 14]; spots.push(box, dot); }
  }
  return spots;
}

// ---- Headline and timeline strip
const say = (id, s) => { if ($(id).textContent !== s) $(id).textContent = s; };
let lit = -1;
function totals(distance = true) {
  const n = new Set(trip.stops.map(s => s.country)).size, t = trip.legs.length;
  return `${distance ? km(trip.km) + ' km, ' : ''}${t} ${t === 1 ? 'travel' : 'travels'}, ${n} ${n === 1 ? 'country' : 'countries'}`;
}
function showStatus(m) {
  const { seg } = m;
  if (seg && trip.cal) {
    const leg = trip.legs[seg.leg], day = mix(seg.day0, seg.day1, m.u), at = seg.hop && m.u > 0.5 ? seg.to : seg.at;
    say('nowTitle', seg.type === 'outro' ? trip.cal.y0 === trip.cal.y1 ? `${trip.cal.y0}` : `${trip.cal.y0} to ${trip.cal.y1}` : showDay(day, trip.cal.y0 !== trip.cal.y1));
    say('nowSub', seg.type === 'leg' ? `${leg.a.name} → ${leg.b.name}, ${km(leg.dist * m.p)} of ${km(leg.dist)} km by ${leg.mode}` : seg.type === 'outro' ? totals() : `In ${at.name}`);
  } else if (!seg) { say('nowTitle', 'Add a travel to begin'); say('nowSub', ''); }
  else {
    const leg = trip.legs[seg.leg];
    if (seg.type === 'leg') { say('nowTitle', `${leg.a.name} → ${leg.b.name}`); say('nowSub', `${km(leg.dist * m.p)} of ${km(leg.dist)} km by ${leg.mode}`); }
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
function drawStrip() {
  lit = -1; $('ticks').replaceChildren(); $('stay').hidden = true; $('strip').classList.toggle('stays', !!trip.cal);
  if (trip.cal) return drawStays();
  $('segs').innerHTML = blocks().map((b, k) => `<div style="flex:${(b.t1 - b.t0).toFixed(2)} 1 0"><i></i>${icon(trip.legs[k].mode)}</div>`).join('');
}
// Year view: a block for each stay, coloured by place, over a scale of months (or years, when the travels span many)
const STAY_COLOURS = ['#1d6a86', '#f4bd3a', '#7fb069', '#b9a2dc', '#eb9a6b', '#6cc0c4', '#dc8fb0', '#b5a642'], OTHER = '#c3ced3';
function findStays() {
  const { start, end } = trip.cal, list = [];
  const add = (p, from, to) => {
    const last = list.at(-1);
    if (last && distance(last.p, p) < 0.0005) last.to = to; else if (to > from) list.push({ p, from, to });
  };
  add(trip.legs[0].a, start, trip.legs[0].day);
  trip.legs.forEach((l, k) => {
    const next = trip.legs[k + 1], to = next ? next.day : end, moved = next && distance(l.b, next.a) > 0.003, half = moved ? (l.day + to) / 2 : to;
    add(l.b, l.day, half); if (moved) add(next.a, half, to);
  });
  const places = [];  // the places with the most days get their own colours, the rest share grey
  for (const s of list) { let q = places.find(q => distance(q.p, s.p) < 0.0005); if (!q) places.push(q = { p: s.p, days: 0 }); q.days += s.to - s.from; s.place = q; }
  places.sort((a, b) => b.days - a.days).forEach((q, i) => { q.colour = STAY_COLOURS[i] || OTHER; q.light = i === 0; });
  return list;
}
function drawStays() {
  const { start, end, y0, y1 } = trip.cal, share = day => (day - start) / (end - start) * 100, zoom = reelZoom(), wide = $('strip').clientWidth * zoom, months = (y1 - y0 + 1) * 12, yearly = wide / months < 9, room = wide / months, many = y1 > y0;
  $('reel').style.width = zoom * 100 + '%'; $('strip').classList.toggle('zoomed', zoom > 1);
  const list = trip.cal.stays = findStays();
  $('segs').innerHTML = list.map(s => `<div style="left:${share(s.from)}%;width:${share(s.to) - share(s.from)}%"><b style="background:${s.place.colour}${s.place.light ? ';color:#fff' : ''}"><span></span></b></div>`).join('');
  [...$('segs').children].forEach((el, i) => { const t = el.querySelector('span'); t.textContent = list[i].p.name; list[i].width = t.offsetWidth; if (list[i].width + 12 > el.clientWidth) t.textContent = ''; });
  const marks = [];
  for (let y = y0; y <= y1; y++) for (let m = 0; m < (yearly ? 1 : 12); m++) marks.push([Date.UTC(y, m, 1) / DAY, yearly || (many && !m && room >= 30) ? (room > 60 ? `Jan ${y}` : y) : 'Jan Feb Mar Apr May Jun Jul Aug Sep Oct Nov Dec'.split(' ')[m].slice(0, room < 30 ? 1 : 3)]);
  if (room > 250) for (const [d] of marks.slice()) for (const k of [7, 14, 21]) marks.push([d + k, k + 1]);  // close up, days of the month too
  $('ticks').innerHTML = marks.map(([d, n]) => `<i style="left:${share(d)}%">${n}</i>`).join('');
}
// The timeline can be zoomed: the reel is then wider than the strip and rolls along with the marker
// (left alone, it shows trips over several years as wide as most of the names still fit)
function fittingSpan() {
  const { start, end, y0, y1 } = trip.cal, W = $('strip').clientWidth, stays = trip.cal.stays || findStays();
  if (y0 === y1) return 0;
  return SPANS.map(([d]) => d).find(d => stays.filter(s => (s.to - s.from) / (d || end - start) * W > s.p.name.length * 7.5 + 14).length > stays.length * 0.7) ?? SPANS.at(-1)[0];
}
const reelSpan = () => { const { start, end } = trip.cal, d = look.span ?? (trip.cal.fit ??= fittingSpan()); return d && d < end - start - 1 ? d : 0; };
const reelZoom = () => trip.cal && reelSpan() ? (trip.cal.end - trip.cal.start) / reelSpan() : 1;
let rolled = 0;
function rollReel(share) {
  const zoom = reelZoom(), W = $('strip').clientWidth; rolled = zoom === 1 ? 0 : clamp(share * W * zoom - W / 2, 0, W * zoom - W);
  $('reel').style.transform = `translateX(${-rolled}px)`; if (!trip.cal) { $('reel').style.width = '100%'; return; }
  const { start, end, stays } = trip.cal, px = day => (day - start) / (end - start) * W * zoom;
  stays.forEach((s, i) => {  // a name stays readable while its block is partly out of view
    const t = $('segs').children[i].querySelector('span'), a = px(s.from), b = px(s.to), cut = zoom > 1 && a < rolled && b > rolled, by = cut ? clamp(rolled - a, 0, Math.max(0, b - a - (s.width || 0) - 16)) : 0;
    if (s.by !== by) { s.by = by; t.style.transform = by ? `translateX(${by}px)` : ''; }
  });
}
function setSpan(step) {
  const { start, end } = trip.cal, all = SPANS.filter(([d]) => d < end - start - 1), at = all.findIndex(([d]) => d === reelSpan());
  const to = step ? clamp(at + step, 0, all.length - 1) : (at + 1) % all.length; if (to === at) return;
  look.span = all[to][0]; keepLook(); drawStrip(); showLook();
}
$('span').onclick = () => setSpan();
let rolledBy = 0;
$('strip').addEventListener('wheel', e => { if (!trip.cal) return; e.preventDefault(); rolledBy += e.deltaY * (e.deltaMode ? 16 : 1); if (Math.abs(rolledBy) > 60) { setSpan(rolledBy < 0 ? 1 : -1); rolledBy = 0; } }, { passive: false });
const dayAtX = x => { const { start, end } = trip.cal; return start + (x + rolled) / ($('strip').clientWidth * reelZoom()) * (end - start); };
function showStay(e) {
  if (!trip.cal || !e) { $('stay').hidden = true; return; }
  const r = $('strip').getBoundingClientRect(), x = clamp(e.clientX - r.left, 0, r.width), { start, end, y0, y1 } = trip.cal, day = dayAtX(x);
  const s = trip.cal.stays.find(s => day < s.to) || trip.cal.stays.at(-1), last = s.to === end ? end - 1 : s.to, many = y0 !== y1;
  say('stay', `${s.p.name}, ${showDay(s.from, many)} to ${showDay(last, many)}`); $('stay').hidden = false;
  const half = $('stay').offsetWidth / 2, box = $('stage').getBoundingClientRect(), edge = d => clamp((d - start) / (end - start) * r.width * reelZoom() - rolled, 0, r.width), mid = r.left + (edge(s.from) + edge(s.to)) / 2;
  $('stay').style.left = clamp(mid, box.left + half + 8, box.right - half - 8) - r.left + 'px';
}
new ResizeObserver(() => { if (trip?.cal) drawStrip(); }).observe($('strip'));

function seek(t) { spin = 0; time = clamp(t, 0, trip.total); follow = true; $('follow').hidden = true; dirty = true; setPlaying(playing && time < trip.total); }
function setPlaying(v) {
  playing = v; const ended = !v && trip.total && time >= trip.total;
  $('play').innerHTML = icon(v ? 'pause' : ended ? 'again' : 'play'); $('play').setAttribute('aria-label', v ? 'Pause' : ended ? 'Play again' : 'Play');
}
const toggle = () => { if (!playing && time >= trip.total) seek(0); setPlaying(!playing && trip.total > 0); };
const jump = dir => { const starts = trip.segs.filter(s => s.type === 'leg').map(s => s.t0); seek(dir > 0 ? starts.find(t => t > time + 0.05) ?? trip.total : starts.findLast(t => t < time - 1) ?? 0); };
$('play').onclick = toggle;
$('speed').onclick = () => { const all = [1, 2, 4, 0.5]; speed = all[(all.indexOf(speed) + 1) % all.length]; $('speed').textContent = (speed === 0.5 ? '½' : speed) + '×'; };
const scrub = e => {
  const r = $('strip').getBoundingClientRect(), x = clamp((e.clientX - r.left) / r.width, 0, 1);
  if (!trip.cal) return seek(x * trip.total);
  const day = dayAtX(x * r.width), width = r.width * reelZoom(), span = trip.cal.end - trip.cal.start;  // clicking near the start of a stay plays the travel there
  const k = trip.legs.findIndex(l => Math.abs(l.day - day) / span * width < 6);
  seek(k >= 0 ? trip.segs.find(s => s.type === 'leg' && s.leg === k).t0 : timeOfDay(day));
};
let bye;
let grab = null;  // zoomed in, dragging pulls the reel along; a plain click still jumps there
$('strip').onpointerdown = e => {
  $('strip').setPointerCapture(e.pointerId); clearTimeout(bye); showStay(e);
  if (trip.cal && reelZoom() > 1) grab = { x: e.clientX, day: dayAt(time), moved: false }; else scrub(e);
};
$('strip').onpointermove = e => {
  if (grab && e.buttons) {
    const dx = e.clientX - grab.x; if (Math.abs(dx) > 4) grab.moved = true;
    if (grab.moved) { seek(timeOfDay(clamp(grab.day - dx / ($('strip').clientWidth * reelZoom()) * (trip.cal.end - trip.cal.start), trip.cal.start, trip.cal.end - 0.01))); showStay(); return; }
  } else if (e.buttons) scrub(e);
  showStay(e);
};
$('strip').onpointercancel = () => { grab = null; };
$('strip').onpointerup = e => { if (grab && !grab.moved) scrub(e); grab = null; if (e.pointerType !== 'mouse') bye = setTimeout(showStay, 2500); };
$('strip').onpointerleave = e => { if (e.pointerType === 'mouse') showStay(); };
addEventListener('keydown', e => {
  if (e.target.closest('input,textarea,select') || e.ctrlKey || e.metaKey || e.altKey) return;
  if (e.key === ' ' && !e.target.closest('button')) { e.preventDefault(); toggle(); }
  if (e.key === 'ArrowRight') jump(1); if (e.key === 'ArrowLeft') jump(-1);
});

// ---- View controls
const press = (id, v) => $(id).setAttribute('aria-pressed', !!v);
function showLook() {
  press('asGlobe', !look.map); press('asMap', look.map); press('camFollow', !wholeTrip()); press('camWhole', wholeTrip());
  $('style').value = look.style; press('year', !!trip?.cal); press('clean', look.clean); stage.setClean(look.clean);
  $('span').hidden = !trip?.cal; if (trip?.cal) { const name = SPANS.find(([d]) => d === reelSpan())[1]; $('span').textContent = name; $('span').setAttribute('aria-label', `Timeline shows: ${name}. Change`); }
  dirty = true;
}
function backToTrip() { follow = true; Object.assign(user, { zoom: 1, tilt: 0, bearing: 0 }); $('follow').hidden = true; }
const setView = v => { look.map = !!v; morphGoal = v; if (still) morph = v; backToTrip(); keepLook(); showLook(); };
const setWhole = v => { look.whole[look.map ? 'map' : 'globe'] = v; backToTrip(); keepLook(); showLook(); };
$('clean').onclick = () => { look.clean = !look.clean; keepLook(); showLook(); };
$('camFollow').onclick = () => setWhole(false); $('camWhole').onclick = () => setWhole(true);
function setYear(v) {
  if (v && !legs.some(l => l.date)) { say2('Give at least one travel a date first, then press Year.'); return; }
  $('notice').hidden = true; look.year = v; keepLook(); build(); showLook(); setPlaying(!still);
}
$('year').onclick = () => setYear(!trip.cal);
let hush;
function say2(text) { $('notice').textContent = text; $('notice').hidden = false; clearTimeout(hush); hush = setTimeout(() => { $('notice').hidden = true; }, 7000); }

let styleRun = 0;
async function setStyle(name, quiet) {
  const s = STYLES[name], run = ++styleRun;
  picked = name; keepLook(); $('style').value = name; if (s.lines && !quiet) say2(`Loading the ${s.label.toLowerCase()} map…`);
  try { await stage.setStyle(s); if (run !== styleRun) return; look.style = name; $('notice').hidden = true; } catch {
    if (run !== styleRun) return;
    say2(location.protocol === 'file:' ? `The ${s.label} map needs the local server. Run ./start.sh and open the address it prints.` : `The files for the ${s.label} map aren’t here yet. Run ./get-maps.sh once, then reload.`);
  }
  settled = 0; showLook();
}
$('style').innerHTML = Object.entries(STYLES).map(([k, v]) => `<option value="${k}">${v.label}</option>`).join('');
$('style').onchange = () => setStyle($('style').value);
$('asGlobe').onclick = () => setView(0); $('asMap').onclick = () => setView(1);
const zoomBy = f => { if (follow) user.zoom = clamp(user.zoom * f, 0.25, 6); else cam.d = clamp(cam.d * f, 0.035, maxD()); dirty = true; };
$('zoomIn').onclick = () => zoomBy(0.7); $('zoomOut').onclick = () => zoomBy(1 / 0.7);
$('follow').onclick = () => { backToTrip(); dirty = true; };
const gl = $('gl'), touches = new Map();
gl.addEventListener('wheel', e => { e.preventDefault(); zoomBy(Math.exp(clamp(e.deltaY * (e.deltaMode ? 16 : 1), -200, 200) * 0.0015)); }, { passive: false });
gl.oncontextmenu = e => e.preventDefault();
gl.onpointerdown = e => { gl.setPointerCapture(e.pointerId); touches.set(e.pointerId, [e.clientX, e.clientY]); };
gl.onpointerup = gl.onpointercancel = e => touches.delete(e.pointerId);
gl.onpointermove = e => {
  const p = touches.get(e.pointerId); if (!p) return;
  const dx = e.clientX - p[0], dy = e.clientY - p[1];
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
  legs = next; $('undo').disabled = false; save(); build(true); press('year', trip.cal); if (redraw) drawLegs(); else drawNotes();
}
function drawLegs() {
  $('legs').replaceChildren(...legs.map((l, i) => {
    const li = document.createElement('li');
    li.innerHTML = `<label class="mode">${icon(l.mode)}<select id="mode${i}" aria-label="Travel by">${MODES.map(m => `<option value="${m}">${m[0].toUpperCase() + m.slice(1)}</option>`).join('')}</select></label>
      <div class="ends"><input id="from${i}" aria-label="From" placeholder="From" autocomplete="off"><input id="to${i}" aria-label="To" placeholder="To" autocomplete="off"><div class="meta"><small></small><label class="date"><input id="date${i}" type="date" min="1900-01-01" max="2199-12-31" aria-label="Date, optional"></label></div></div>
      <button class="drop" type="button" aria-label="Remove this travel">×</button>`;
    const mode = li.querySelector('select'); mode.value = l.mode;
    mode.onchange = () => change(legs.map((x, k) => k === i ? { ...x, mode: mode.value } : x));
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
    li.querySelector('.drop').onclick = () => change(legs.filter((_, k) => k !== i));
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
async function importFile(file) {
  if (!file) return;
  const bytes = await file.arrayBuffer(); let text = new TextDecoder().decode(bytes);
  if (text.includes('\uFFFD')) text = new TextDecoder('windows-1252').decode(bytes);  // Excel on Windows
  const r = parseDiary(text), trouble = r.errors.length ? ` ${r.errors.slice(0, 3).join('. ')}${r.errors.length > 3 ? `, and ${r.errors.length - 3} more problems` : ''}.` : '';
  if (!r.legs.length) return say2(`No travels in ${file.name}${r.days ? ': the place never changes' : ''}.${trouble}`);
  look.year = true; keepLook(); change(r.legs); showLook(); seek(0); setPlaying(!still);
  document.body.classList.remove('editing');
  say2(`${r.legs.length} ${r.legs.length === 1 ? 'travel' : 'travels'} from ${r.days} days.${trouble}`);
}
$('import').onclick = () => $('file').click();
$('file').onchange = () => { importFile($('file').files[0]); $('file').value = ''; };
addEventListener('dragover', e => { if (e.dataTransfer?.types.includes('Files')) { e.preventDefault(); document.body.classList.add('drop'); } });
addEventListener('dragleave', e => { if (!e.relatedTarget) document.body.classList.remove('drop'); });
addEventListener('drop', e => { document.body.classList.remove('drop'); if (e.dataTransfer?.files.length) { e.preventDefault(); importFile(e.dataTransfer.files[0]); } });
$('undo').onclick = () => { if (!history.length) return; legs = JSON.parse(history.pop()); $('undo').disabled = !history.length; save(); build(true); press('year', trip.cal); drawLegs(); $('errors').textContent = ''; };
$('examples').innerHTML = '<option value="">Examples</option>' + Object.keys(EXAMPLES).map(n => `<option>${n}</option>`).join('');
$('examples').onchange = e => { if (!e.target.value) return; const next = parseTrip(EXAMPLES[e.target.value]).legs; look.year = next.some(l => l.date); keepLook(); $('notice').hidden = true; change(next); showLook(); e.target.value = ''; $('errors').textContent = ''; seek(0); setPlaying(true); };
const tab = text => { $('listView').hidden = text; $('textView').hidden = !text; $('tabList').setAttribute('aria-pressed', !text); $('tabText').setAttribute('aria-pressed', text); if (text) $('text').value = formatTrip(legs); else drawLegs(); };
$('tabList').onclick = () => tab(false); $('tabText').onclick = () => tab(true);
let typing;
$('text').oninput = () => { clearTimeout(typing); typing = setTimeout(() => { const r = parseTrip($('text').value); $('errors').textContent = r.errors.join('\n'); if (JSON.stringify(r.legs) !== JSON.stringify(legs)) change(r.legs); }, 450); };
$('edit').onclick = () => { document.body.classList.add('editing'); $('closePanel').focus(); };
$('closePanel').onclick = () => { document.body.classList.remove('editing'); $('edit').focus(); };

// Place suggestions under the focused field
function attachHints(input, commit) {
  let list = null, items = [], pick = 0;
  const close = () => { list?.remove(); list = null; };
  const choose = i => { if (items[i]) input.value = items[i].value; close(); commit(); };
  const open = () => {
    items = suggest(input.value); pick = 0; close(); if (!items.length) return;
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
build(); drawLegs(); setPlaying(playing); showLook(); if (picked !== 'drawn') setStyle(picked, true);
requestAnimationFrame(frame);
window.travelviz = { seek, setView, setWhole, setStyle, setYear, look, stage, setPlaying, get trip() { return trip; }, get time() { return time; }, cam };
}
