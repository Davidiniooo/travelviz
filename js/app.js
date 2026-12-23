// Timeline, camera, trip editor and player controls.
{
const { resolve, suggest, distance, parseTrip, formatTrip, guessMode, EARTH_KM, DEG } = window.Places;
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
  'Europe by rail': 'Lisbon > Madrid > Barcelona > Lyon > Zürich > Milan > Venice > Vienna > Budapest by train',
  'Nordic coast': 'Copenhagen > Oslo by ship\nOslo > Bergen by train\nBergen > Trondheim > Bodø by ship\nBodø > Tromsø by car\nTromsø > Reykjavik by plane',
};

// ---- Trip state
let legs = [], history = [], trip = null;   // legs: {from, to, mode} exactly as typed
let time = 0, playing = !still, speed = 1, follow = true, morph = 0, morphGoal = 0;
try { const s = JSON.parse(localStorage.getItem('travelviz.trip')); if (Array.isArray(s) && s.length) legs = s.filter(l => l && MODES.includes(l.mode)).map(l => ({ from: String(l.from), to: String(l.to), mode: l.mode })); } catch { /* storage unavailable */ }
if (!legs.length) legs = parseTrip(EXAMPLES['Around the world']).legs;
const stage = createScene($('gl'));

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
  const good = legs.map((l, i) => ({ i, mode: l.mode, a: resolve(l.from), b: resolve(l.to) })).filter(l => l.a && l.b && distance(l.a, l.b) > 1e-5);
  const share = trip && trip.total ? time / trip.total : 0;
  trip = { legs: good, segs: [], total: 0, stops: [], km: 0 };
  let done = 0;
  for (const l of good) {
    l.dist = distance(l.a, l.b); l.before = done; done += l.dist;
    l.pts = slerpPoints(l.a, l.b, l.mode === 'plane' ? clamp(l.dist * 0.16, 0.002, 0.24) : 0, 160);
    l.dur = 2.6 + 3.6 * Math.sqrt(l.dist);
    l.wide = clamp(l.dist * 1.15, 0.07, 2.3); l.near = clamp(l.dist * 0.55, 0.055, 0.55);
  }
  trip.km = done;
  const push = s => { s.t0 = trip.total; trip.total += s.dur; trip.segs.push(s); };
  good.forEach((l, k) => {
    const next = good[k + 1];
    if (!k) push({ type: 'intro', dur: 2, at: l.a, d: l.near, leg: 0 });
    push({ type: 'leg', dur: l.dur, leg: k });
    if (next) { const hop = distance(l.b, next.a) > 0.003; push({ type: 'stop', dur: hop ? 2 : 1.1, at: l.b, to: next.a, hop, d: l.near, d2: next.near, leg: k }); }
    else push({ type: 'outro', dur: 3.2, at: l.b, d: l.near, leg: k });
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
function frameTrip() {
  const pts = trip.legs.flatMap(l => l.pts);
  if (!pts.length) { trip.over = { lon: 0.2, lat: 0.35, globe: 3, map: 6, wide: true }; return; }
  const lons = pts.map(p => wrap(p[0])).sort((a, b) => a - b);
  let gap = lons[0] + 2 * Math.PI - lons.at(-1), from = lons[0];
  for (let i = 1; i < lons.length; i++) if (lons[i] - lons[i - 1] > gap) { gap = lons[i] - lons[i - 1]; from = lons[i]; }
  const span = 2 * Math.PI - gap, lo = Math.min(...pts.map(p => p[1])), hi = Math.max(...pts.map(p => p[1]));
  const c = { lon: wrap(from + span / 2), lat: clamp((lo + hi) / 2, -1.25, 1.25) };
  const reach = Math.max(...pts.map(p => distance({ lon: c.lon / DEG, lat: c.lat / DEG }, { lon: p[0] / DEG, lat: p[1] / DEG })));
  const tan = Math.tan(stage.fov / 2), k = Math.cos(c.lat), merc = x => Math.log(Math.tan(Math.PI / 4 + clamp(x, -1.46, 1.46) / 2));
  trip.over = { ...c, globe: clamp(Math.sin(Math.min(reach, 1.571)) / tan * 1.3, 0.09, 3.1), wide: reach > 1.3, w: span * k / 2 / tan * 1.25, h: (merc(hi) - merc(lo)) * k / 2 / tan * 1.6 };
}
const portrait = () => Math.max(1, 1.05 / (stage.view.w / stage.view.h));
function overview() {
  const o = trip.over, aspect = stage.view.w / stage.view.h;
  const map = o.map || clamp(Math.max(o.w / aspect, o.h), 0.09, 7);
  return { lon: o.lon, lat: o.lat, d: mix(o.globe * portrait(), map, morph), tilt: mix(0.12, 0.3, morph) };
}

// World-spanning trips open on the first stop, seen from afar, instead of on the trip's midpoint.
function opening(p) { const o = overview(); return trip.over.wide && morph < 0.5 ? { ...o, lon: p.lon * DEG - 0.25, lat: p.lat * DEG * 0.6 } : o; }

// ---- What the trip looks like at a moment: head position, vehicle and wanted camera
const tiltFor = d => mix(0.98, 0.42, smooth((d - 0.1) / 1.9));
const between = (a, b, k) => ({ lon: a.lon + wrap(b.lon - a.lon) * k, lat: mix(a.lat, b.lat, k), d: Math.exp(mix(Math.log(a.d), Math.log(b.d), k)), tilt: mix(a.tilt, b.tilt, k) });
const nearShot = (p, d) => ({ lon: p.lon * DEG, lat: p.lat * DEG, d: d * portrait(), tilt: tiltFor(d) });
function moment(t) {
  if (!trip.segs.length) return { head: 0, shot: overview(), seg: null };
  const seg = trip.segs.find(s => t < s.t0 + s.dur) || trip.segs.at(-1), u = clamp((t - seg.t0) / seg.dur, 0, 1), leg = trip.legs[seg.leg];
  if (seg.type === 'intro') return { seg, u, head: -0.0005, shot: between(opening(seg.at), nearShot(seg.at, seg.d), smooth(u)) };
  if (seg.type === 'outro') return { seg, u, head: seg.leg + 1, shot: between(nearShot(seg.at, seg.d), overview(), smooth(u)) };
  if (seg.type === 'stop') return { seg, u, head: seg.leg + 1, shot: between(nearShot(seg.at, seg.d), nearShot(seg.to, seg.d2), smooth(u)) };
  const p = mix(u, smooth(u), 0.85), at = along(leg.pts, p), up = Math.pow(Math.sin(Math.PI * u), 0.7), d = Math.exp(mix(Math.log(leg.near), Math.log(leg.wide), up));
  const next = p < 0.995 ? along(leg.pts, p + 0.004) : at.map((x, i) => x + (i ? x - along(leg.pts, p - 0.004)[i] : wrap(x - along(leg.pts, p - 0.004)[0])));
  return { seg, u, p, head: seg.leg + p, shot: { lon: at[0], lat: at[1], d: d * portrait(), tilt: tiltFor(d), lift: at[2] * 0.6 }, vehicle: { mode: leg.mode, at, next, size: smooth(u / 0.06) * smooth((1 - u) / 0.06) } };
}

// ---- Camera: eases towards the shot, or is steered by hand
const cam = { lon: 0, lat: 0.4, d: 2.6, tilt: 0.2, bearing: 0, morph: 0, lift: 0 }, user = { zoom: 1, tilt: 0, bearing: 0 };
const maxD = () => mix(3.4, 8, morph) * portrait();
function steer(shot, dt) {
  const k = 1 - Math.exp(-dt * 7 * Math.max(1, speed)), was = { ...cam };
  if (follow) {
    cam.lon = wrap(cam.lon + wrap(shot.lon - cam.lon) * k); cam.lat += (clamp(shot.lat, -1.4, 1.4) - cam.lat) * k;
    cam.d *= Math.pow(clamp(shot.d * user.zoom, 0.035, maxD()) / cam.d, k); cam.lift += ((shot.lift || 0) - cam.lift) * k;
  } else { cam.lift += -cam.lift * k; cam.d = clamp(cam.d, 0.035, maxD()); }
  const tilt = follow ? shot.tilt : tiltFor(cam.d / portrait()) * 0.8;
  cam.tilt += (clamp(tilt + user.tilt, 0, 1.25) - cam.tilt) * k; cam.bearing += (user.bearing - cam.bearing) * k; cam.morph = morph;
  return Object.keys(cam).some(i => Math.abs(cam[i] - was[i]) > 1e-6);
}

// ---- Frame loop; idle frames are skipped
let last = performance.now(), dirty = true, spin = 0, pace = 0.016, eased = last;
function frame(now) {
  requestAnimationFrame(frame);
  const dt = Math.min(0.25, (now - last) / 1000); last = now;
  if (playing) { pace += (dt - pace) * 0.1; if (pace > 0.042 && now - eased > 1500) { eased = now; if (stage.lowerQuality()) pace = 0.03; } }
  if (playing && trip.total) { time += dt * speed; if (time >= trip.total) { time = trip.total; setPlaying(false); } dirty = true; }
  if (morph !== morphGoal) { morph = morphGoal > morph ? Math.min(1, morph + dt * 0.9) : Math.max(0, morph - dt * 0.9); dirty = true; }
  const m = moment(time);
  const spinning = !playing && !still && follow && trip.over.wide && morph === 0 && trip.total && time >= trip.total;
  spin = spinning ? spin + dt * 0.16 : 0; if (spinning) m.shot.lon += spin;
  stage.setVisited(new Set(trip.stops.filter(s => Math.min(...s.times) <= m.head).map(s => s.country)));
  const moved = [stage.resize(), stage.fadeCountries(dt), steer(m.shot, dt)].some(Boolean);
  if (!moved && !dirty) return;
  dirty = false;
  cam.morph = smooth(morph);
  stage.render(cam, m.head, m.vehicle); cam.morph = morph;
  placeLabels(m); showStatus(m);
}

// ---- Labels: current places first, the rest where there is room
let tags = [];
function makeLabels() { $('labels').replaceChildren(...(tags = trip.stops.map(s => { const el = document.createElement('span'); el.textContent = s.p.name; return { s, el }; })).map(t => t.el)); for (const t of tags) { t.w = t.el.offsetWidth; t.h = t.el.offsetHeight; } }
function placeLabels(m) {
  const leg = m.seg && trip.legs[m.seg.leg], kept = [], H = stage.view.h;
  const rank = t => !leg ? 0 : m.seg.type === 'intro' ? t.s.p === leg.a ? 2 : 0 : t.s.lat === leg.b.lat * DEG && t.s.lon === leg.b.lon * DEG ? 2 : t.s.lat === leg.a.lat * DEG && t.s.lon === leg.a.lon * DEG ? 1 : 0;
  for (const t of tags.map(t => ({ t, r: rank(t) })).sort((a, b) => b.r - a.r)) {
    const { s, el } = t.t, xy = stage.toScreen(s.lon, s.lat);
    el.className = t.r === 2 ? 'here' : '';
    const { w, h } = t.t, box = xy && [xy[0] - w / 2, xy[1] + 14, xy[0] + w / 2, xy[1] + 14 + h];
    const ok = box && box[3] < H - 84 && kept.every(b => box[0] > b[2] + 4 || box[2] < b[0] - 4 || box[1] > b[3] + 2 || box[3] < b[1] - 2);
    el.style.visibility = ok ? '' : 'hidden';
    if (ok) { kept.push(box); el.style.transform = `translate(${box[0].toFixed(1)}px,${box[1].toFixed(1)}px)`; }
  }
}

// ---- Headline and timeline strip
const say = (id, s) => { if ($(id).textContent !== s) $(id).textContent = s; };
let lit = -1;
function showStatus(m) {
  const { seg } = m;
  if (!seg) { say('nowTitle', 'Add a travel to begin'); say('nowSub', ''); }
  else {
    const leg = trip.legs[seg.leg], n = new Set(trip.stops.map(s => s.country)).size;
    if (seg.type === 'leg') { say('nowTitle', `${leg.a.name} → ${leg.b.name}`); say('nowSub', `${km(leg.dist * m.p)} of ${km(leg.dist)} km by ${leg.mode}`); }
    else if (seg.type === 'stop') { const p = seg.hop && m.u > 0.5 ? seg.to : seg.at; say('nowTitle', p.name); say('nowSub', p.country || p.detail); }
    else if (seg.type === 'intro') { say('nowTitle', leg.a.name); say('nowSub', leg.a.country || leg.a.detail); }
    else { say('nowTitle', `${km(trip.km)} km travelled`); say('nowSub', `${trip.legs.length} ${trip.legs.length === 1 ? 'travel' : 'travels'}, ${n} ${n === 1 ? 'country' : 'countries'}`); }
  }
  [...$('segs').children].forEach((el, i) => { el.firstChild.style.transform = `scaleX(${clamp(m.head - i, 0, 1)})`; });
  const share = headShare(); $('headMark').style.left = share * 100 + '%';
  $('strip').setAttribute('aria-valuenow', Math.round(share * 100)); $('strip').setAttribute('aria-valuetext', $('nowTitle').textContent);
  const now = seg && seg.type !== 'outro' ? trip.legs[seg.leg].i : -1;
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
const headShare = () => trip.total ? time / trip.total : 0;
function drawStrip() {
  lit = -1; $('segs').innerHTML = blocks().map((b, k) => `<div style="flex:${(b.t1 - b.t0).toFixed(2)} 1 0"><i></i>${icon(trip.legs[k].mode)}</div>`).join('');
}
function seek(t) { spin = 0; time = clamp(t, 0, trip.total); follow = true; $('follow').hidden = true; dirty = true; setPlaying(playing && time < trip.total); }
function setPlaying(v) {
  playing = v; const ended = !v && trip.total && time >= trip.total;
  $('play').innerHTML = icon(v ? 'pause' : ended ? 'again' : 'play'); $('play').setAttribute('aria-label', v ? 'Pause' : ended ? 'Play again' : 'Play');
}
const toggle = () => { if (!playing && time >= trip.total) seek(0); setPlaying(!playing && trip.total > 0); };
const jump = dir => { const starts = trip.segs.filter(s => s.type === 'leg').map(s => s.t0); seek(dir > 0 ? starts.find(t => t > time + 0.05) ?? trip.total : starts.findLast(t => t < time - 1) ?? 0); };
$('play').onclick = toggle;
$('speed').onclick = () => { const all = [1, 2, 4, 0.5]; speed = all[(all.indexOf(speed) + 1) % all.length]; $('speed').textContent = (speed === 0.5 ? '½' : speed) + '×'; };
const scrub = e => { const r = $('strip').getBoundingClientRect(); seek((e.clientX - r.left) / r.width * trip.total); };
$('strip').onpointerdown = e => { $('strip').setPointerCapture(e.pointerId); scrub(e); };
$('strip').onpointermove = e => { if (e.buttons) scrub(e); };
addEventListener('keydown', e => {
  if (e.target.closest('input,textarea,select') || e.ctrlKey || e.metaKey || e.altKey) return;
  if (e.key === ' ' && !e.target.closest('button')) { e.preventDefault(); toggle(); }
  if (e.key === 'ArrowRight') jump(1); if (e.key === 'ArrowLeft') jump(-1);
});

// ---- View controls
const setView = v => { morphGoal = v; $('asGlobe').setAttribute('aria-pressed', !v); $('asMap').setAttribute('aria-pressed', !!v); if (still) morph = v; dirty = true; };
$('asGlobe').onclick = () => setView(0); $('asMap').onclick = () => setView(1);
const zoomBy = f => { if (follow) user.zoom = clamp(user.zoom * f, 0.25, 6); else cam.d = clamp(cam.d * f, 0.035, maxD()); dirty = true; };
$('zoomIn').onclick = () => zoomBy(0.7); $('zoomOut').onclick = () => zoomBy(1 / 0.7);
$('follow').onclick = () => { follow = true; Object.assign(user, { zoom: 1, tilt: 0, bearing: 0 }); $('follow').hidden = true; dirty = true; };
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
  legs = next; $('undo').disabled = false; save(); build(true); if (redraw) drawLegs(); else drawNotes();
}
function drawLegs() {
  $('legs').replaceChildren(...legs.map((l, i) => {
    const li = document.createElement('li');
    li.innerHTML = `<label class="mode">${icon(l.mode)}<select id="mode${i}" aria-label="Travel by">${MODES.map(m => `<option value="${m}">${m[0].toUpperCase() + m.slice(1)}</option>`).join('')}</select></label>
      <div class="ends"><input id="from${i}" aria-label="From" placeholder="From" autocomplete="off"><input id="to${i}" aria-label="To" placeholder="To" autocomplete="off"><small></small></div>
      <button class="drop" type="button" aria-label="Remove this travel">×</button>`;
    const mode = li.querySelector('select'); mode.value = l.mode;
    mode.onchange = () => change(legs.map((x, k) => k === i ? { ...x, mode: mode.value } : x));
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
$('add').onclick = () => { change([...legs, { from: legs.at(-1)?.to || '', to: '', mode: 'plane' }]); const n = legs.length - 1; $(legs[n].from ? `to${n}` : `from${n}`).focus(); $('add').scrollIntoView({ block: 'nearest' }); };
$('undo').onclick = () => { if (!history.length) return; legs = JSON.parse(history.pop()); $('undo').disabled = !history.length; save(); build(true); drawLegs(); $('errors').textContent = ''; };
$('examples').innerHTML = '<option value="">Examples</option>' + Object.keys(EXAMPLES).map(n => `<option>${n}</option>`).join('');
$('examples').onchange = e => { if (!e.target.value) return; change(parseTrip(EXAMPLES[e.target.value]).legs); e.target.value = ''; $('errors').textContent = ''; seek(0); setPlaying(true); };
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

build(); drawLegs(); setPlaying(playing);
requestAnimationFrame(frame);
window.travelviz = { seek, setView, setPlaying, get trip() { return trip; }, get time() { return time; }, cam };
}
