// "Save as video": draws the animation picture by picture, so it comes out smooth however slow the machine is.
{
const $ = id => document.getElementById(id), DAY = 86400000, { inkOn } = window.TimePage;
const FONT = 'Bahnschrift, "DIN Alternate", "Roboto Condensed", system-ui, sans-serif', INK = '#16242f', MUTED = '#52677a', PANEL = 'rgba(238,243,246,.94)', MONTHS = 'Jan Feb Mar Apr May Jun Jul Aug Sep Oct Nov Dec'.split(' ');
const CHOICES = [
  { id: 'type', label: 'Format', of: [['mp4', 'MP4'], ['gif', 'GIF']] },
  { id: 'part', label: 'Part', of: [['all', 'Everything'], ['shown', 'As in timeline'], ['days', 'Days']] },
  { id: 'shape', label: 'Shape', of: [['wide', 'Wide'], ['square', 'Square'], ['tall', 'Tall']] },
  { id: 'size', label: 'Size', of: [['small', ''], ['large', '']] },
  { id: 'speed', label: 'Speed', of: [[0.5, '½×'], [1, '1×'], [2, '2×'], [4, '4×'], [8, '8×']] },
  { id: 'line', label: 'Timeline', of: [[true, 'Show'], [false, 'Hide']] },
];
const want = { type: 'mp4', part: 'all', shape: 'wide', size: 'large', speed: 1, line: true };
try { const s = JSON.parse(localStorage.getItem('travelviz.film')); if (s) for (const c of CHOICES) if (c.of.some(([v]) => v === s[c.id])) want[c.id] = s[c.id]; } catch { /* storage unavailable */ }
want.part = 'all';
const SIDES = { mp4: { small: 720, large: 1080 }, gif: { small: 360, large: 540 } }, FPS = { mp4: 30, gif: 12.5 };
const HOLD = 1;  // seconds the last picture stays
const ground = document.createElement('canvas');  // map and names, kept while they don't change
let app = null, job = null, url = '', drawing = null;

const rest = () => new Promise(r => { const c = new MessageChannel(); c.port1.onmessage = () => { c.port1.close(); r(); }; c.port2.postMessage(0); });  // unlike a timer, this isn't slowed down in a background tab
const clock = s => s < 60 ? `${Math.max(1, Math.round(s))} s` : `${Math.floor(s / 60)} min ${Math.round(s % 60)} s`;
const weight = b => b < 1e6 ? `${Math.max(1, Math.round(b / 1e3))} KB` : `${(b / 1e6).toFixed(b < 1e7 ? 1 : 0)} MB`;
function layout() {
  const short = SIDES[want.type][want.size], long = Math.round(short * 16 / 9 / 2) * 2, W = want.shape === 'wide' ? long : short, H = want.shape === 'tall' ? long : short;
  const px = short / (want.type === 'gif' ? { wide: 480, square: 440, tall: 400 } : { wide: 720, square: 640, tall: 500 })[want.shape];  // how large text and lines come out
  return { W, H, px, w: W / px, h: H / px, sharp: want.type === 'gif' ? 2 : 1 };
}
const days = { from: '', to: '' };  // as typed, for the part "Days"
function section() {  // the days to save, or null for everything
  if (want.part === 'shown') return app.shown();
  if (want.part !== 'days' || !app.trip().cal) return null;
  const [a, b] = [days.from, days.to].map(v => Date.parse(v + 'T00:00:00Z') / DAY).sort((a, b) => a - b); return Number.isFinite(a + b) ? app.between(a, b + 1) : null;
}
const missing = () => want.part === 'days' && !!app.trip().cal && !section();
const part = () => { const s = section(); return s ? [s.t0, s.t1] : [0, app.trip().total]; };

// ---- One picture: map, names, labels, headline and timeline, as on screen
function compose(canvas, L, shot) {
  const g = canvas.getContext('2d', { willReadFrequently: want.type === 'gif' }), small = L.w < 700, font = (size, weight = 400) => { g.font = `${weight} ${size}px ${FONT}`; };
  const panel = (x, y, w, h, r, fill) => { g.fillStyle = fill; g.beginPath(); g.roundRect(x, y, w, h, r); g.fill(); };
  if (!shot.same || ground.width !== L.W || ground.height !== L.H) {
    ground.width = L.W; ground.height = L.H; const b = ground.getContext('2d'); b.imageSmoothingQuality = 'high'; b.drawImage($('gl'), 0, 0, L.W, L.H); b.drawImage($('names'), 0, 0, L.W, L.H);
  }
  g.setTransform(1, 0, 0, 1, 0, 0); g.drawImage(ground, 0, 0);
  g.setTransform(L.px, 0, 0, L.px, 0, 0); g.textBaseline = 'middle'; g.textAlign = 'left';
  if (shot.ring) {
    const u = shot.clock / 1.4 % 1, [x, y] = shot.ring; g.strokeStyle = shot.colour; g.lineWidth = 3; g.beginPath(); g.arc(x, y, 10, 0, 7); g.stroke();
    const k = 1 + 1.6 * (1 - (1 - u) ** 2); g.globalAlpha = 0.9 * (1 - u); g.lineWidth = 3 * k; g.beginPath(); g.arc(x, y, 10 * k, 0, 7); g.stroke(); g.globalAlpha = 1;
  }
  for (const t of shot.labels) {  // the current city comes last, on top
    const [x0, y0, x1, y1] = t.box, here = t.kind === 'here';
    panel(x0, y0, x1 - x0, y1 - y0, 4, here ? shot.colour : INK); font(t.size, t.kind ? 600 : 400); g.fillStyle = here ? inkOn(shot.colour) : '#fff'; g.textAlign = 'center'; g.fillText(t.text, (x0 + x1) / 2, (y0 + y1) / 2 + 1); g.textAlign = 'left';
  }
  const [x, top, x1, y1] = shot.head, y = top + (shot.year ? small ? 32 : 40 : 0), max = x1 - x - 24; let size = small ? 24 : 30; font(size, 600); while (size > 14 && g.measureText(shot.title).width > max) font(--size, 600);
  panel(x, top, x1 - x, y1 - top, 6, PANEL); if (shot.year) yearLine(g, shot, x + 12, top + (small ? 8 : 10), x1 - x - 24, small, font); font(size, 600); g.fillStyle = INK; g.fillText(shot.title, x + 12, y + (small ? 20 : 25)); let under = small ? 14 : 16; font(under); while (under > 10 && g.measureText(shot.sub).width > max) font(--under); g.fillStyle = MUTED; g.fillText(shot.sub, x + 12, y1 - (small ? 14 : 16));
  font(small ? 9 : 11); g.textAlign = 'right'; g.lineJoin = 'round'; g.lineWidth = 3; g.strokeStyle = 'rgba(244,248,250,.8)'; g.strokeText(shot.credit, L.w - 10, 13); g.fillStyle = INK; g.fillText(shot.credit, L.w - 10, 13); g.textAlign = 'left';
  if (shot.line) timeline(g, shot.line, shot, font);
}
function yearLine(g, { year: y, trip }, x, top, w, small, font) {  // the year, and how far into it, as in the corner on screen
  const size = small ? 26 : 34, high = small ? 6 : 8; font(size, 700); g.fillStyle = INK; g.fillText(y.year, x, top + size / 2 + 1);
  const left = x + g.measureText(y.year).width + 12, one = (x + w - left) / 12; g.textAlign = 'center';
  [...'JFMAMJJASOND'].forEach((c, i) => {
    const a = left + i * one, on = i === y.month, part = i < y.month ? 1 : on ? Math.min(1, y.into) : 0;
    g.fillStyle = '#cbd7df'; g.fillRect(a, top + 3, one - 2, high); g.fillStyle = trip; g.fillRect(a, top + 3, (one - 2) * part, high);
    font(small ? 11 : 13, on ? 700 : 400); g.fillStyle = on ? INK : MUTED; g.fillText(c, a + one / 2 - 1, top + high + (small ? 12 : 15));
  });
  g.textAlign = 'left';
}
function timeline(g, [x, y, x1, y1], shot, font) {
  const w = x1 - x - 20, trip = app.trip(), left = x + 10, top = y + 9, H = 24;
  g.fillStyle = PANEL; g.beginPath(); g.roundRect(x, y, x1 - x, y1 - y, 6); g.fill();
  g.save(); g.beginPath(); g.rect(left, y, w, y1 - y); g.clip(); let mark;
  if (trip.cal) {
    const { from, to, day } = shot.days, at = d => left + (d - from) / (to - from) * w, perDay = w / (to - from), several = trip.cal.y0 !== trip.cal.y1;
    for (const s of trip.cal.stays) {
      if (s.to <= from || s.from >= to) continue;
      const a = at(s.from) + 0.75, b = Math.max(a + 1, at(s.to) - 0.75), c = app.colourOf(s.p), on = day >= s.from && day < s.to; g.fillStyle = c; g.beginPath(); g.roundRect(a, top, b - a, H, 3); g.fill();
      if (on && b - a > 6) { g.strokeStyle = INK; g.lineWidth = 1.5; g.stroke(); }
      font(13, on ? 600 : 400); const v0 = Math.max(a, left), v1 = Math.min(b, left + w); if (g.measureText(s.p.name).width + 12 < v1 - v0) { g.fillStyle = inkOn(c); g.fillText(s.p.name, v0 + 6, top + H / 2 + 1); }
    }
    font(12); g.fillStyle = MUTED; const every = perDay * 30 > 34 ? 1 : perDay * 30 > 12 ? 3 : 12, tick = (d, name) => { const t = Math.round(at(d)); if (t < left - 60 || t > left + w) return; g.fillRect(t, top + H + 3, 1, 14); g.fillText(name, t + 4, top + H + 11); };
    const first = new Date(from * DAY); for (let y = first.getUTCFullYear(), m = 0; ; m += every) { const d = Date.UTC(y, m, 1) / DAY; if (d > to) break; if (d < from - 40) continue; const at = new Date(d * DAY), jan = !at.getUTCMonth(); tick(d, jan && several ? (every > 1 ? `${at.getUTCFullYear()}` : `Jan ${at.getUTCFullYear()}`) : MONTHS[at.getUTCMonth()]); if (perDay > 9) for (const k of perDay > 26 ? [5, 9, 13, 17, 21, 25] : [8, 15, 22]) tick(d + k - 1, `${k}`); }
    mark = at(day);
  } else {
    const n = trip.legs.length, one = w / n, gap = one > 6 ? 2 : 0;
    for (let i = 0; i < n; i++) { g.fillStyle = '#cbd7df'; g.fillRect(left + i * one, top, one - gap, H); g.fillStyle = '#7f95a5'; g.fillRect(left + i * one, top, (one - gap) * Math.min(1, Math.max(0, shot.done - i)), H); }
    mark = left + Math.min(n, Math.max(0, shot.done)) * one;
  }
  g.restore(); g.fillStyle = '#eef3f6'; g.fillRect(mark - 3, top - 5, 6, H + 10); g.fillStyle = shot.trip; g.fillRect(mark - 1.75, top - 4, 3.5, H + 8);
}
function boxes(L) {  // where headline, credit and timeline go
  const small = L.w < 700, line = want.line && [12, L.h - 12 - (app.trip().cal ? 58 : 42), L.w - 12, L.h - 12];
  const more = app.dated() ? small ? 32 : 40 : 0;  // the year
  return { head: [12, small ? 22 : 12, 12 + Math.min(L.w - 24, small ? 270 : 340), (small ? 80 : 76) + more], line };
}

// ---- The page
function draw() {  // a preview of the moment the animation is at
  if (job || $('film').hidden) return;
  clearTimeout(drawing); drawing = setTimeout(async () => {
    const me = drawing, L = layout(), c = $('filmView'); clear(); c.width = L.W; c.height = L.H; app.begin(L, { ...want, days: section()?.days }, part(), boxes(L));
    try { const [a, b] = part(), t = Math.min(b, Math.max(a, app.now())); app.jump(t); for (let i = 0; i < 400 && me === drawing && !job; i++) { const s = app.shot(t, 0.05, 0.3); compose(c, L, s); if (!s.waiting && i > 5) break; await new Promise(r => setTimeout(r, 15)); } }
    finally { if (me === drawing && !job) app.end(); }
  }, 60);
}
function clear() { if (url) URL.revokeObjectURL(url); url = ''; $('filmDone').replaceChildren(); $('filmDone').hidden = true; $('filmView').hidden = false; }
function show() {
  const [a, b] = part(), s = (b - a) / want.speed + HOLD, L = layout(), shown = app.shown(), cal = !!app.trip().cal, chosen = section();
  $('filmDays').hidden = $('filmDaysName').hidden = !(cal && want.part === 'days'); for (const i of $('filmDays').querySelectorAll('input')) i.disabled = !!job;
  for (const c of CHOICES) [...$('film-' + c.id).children].forEach((el, i) => { el.setAttribute('aria-pressed', c.of[i][0] === want[c.id]); el.disabled = !!job || (c.id === 'part' && ((i === 1 && !shown) || (i === 2 && !cal))); });
  [...$('film-size').children].forEach((el, i) => { el.textContent = SIDES[want.type][i ? 'large' : 'small'] + 'p'; });
  $('filmStart').textContent = job ? 'Cancel' : `Make ${want.type.toUpperCase()}`; $('filmStart').disabled = !app.trip().total || (!job && missing());
  if (!job) $('filmText').textContent = !app.trip().total ? 'Add a travel first.' : missing() ? 'Choose a first and a last day within the trip.' : `${clock(s)} long, ${L.W} × ${L.H} pixels.${chosen ? ` Shows ${chosen.text}.` : ''}${want.type === 'gif' && s > 20 ? ' GIFs of this length get very large: choose a part, a higher speed, or MP4.' : ''}`;
}
async function make() {
  const me = job = { stop: false }, L = layout(), fps = FPS[want.type], [a, b] = part(), frames = Math.max(1, Math.ceil((b - a) / want.speed * fps)), hold = Math.round(HOLD * fps), c = $('filmView'); let out = null;
  clear(); c.width = L.W; c.height = L.H; show(); $('filmBar').hidden = false; $('filmBar').value = 0; $('filmText').textContent = 'Preparing…'; app.begin(L, { ...want, days: section()?.days }, [a, b], boxes(L));
  const still = async (t, dt, at) => {  // waits for the landscape to load, but not forever
    const end = performance.now() + 8000; let s = app.shot(t, dt, at);
    while (s.waiting && !me.stop && performance.now() < end) { await new Promise(r => setTimeout(r, 8)); s = app.shot(t, 0, at); }
    compose(c, L, s);  // right after drawing: the browser empties the map's canvas at the next pause
  };
  try {
    if (want.type === 'gif') {
      const samples = [], g = c.getContext('2d', { willReadFrequently: true }), hex = v => [1, 3, 5].map(i => parseInt(v.slice(i, i + 2), 16));
      for (let i = 0; i < 14 && !me.stop; i++) { const t = a + (b - a) * (i + 0.5) / 14; app.jump(t); await still(t, 0.05, 0.3); samples.push(g.getImageData(0, 0, L.W, L.H).data); await rest(); }
      out = window.Encode.gif(L.W, L.H, fps, window.Encode.makePalette(samples, [...new Set([...app.colours(), INK, '#ffffff', '#eef3f6'])].map(hex)));
    } else out = await window.Encode.mp4(L.W, L.H, fps);
    app.jump(a); const began = performance.now(); let shown = 0;
    for (let i = 0; i <= frames + hold && !me.stop; i++) {
      if (i <= frames) await still(Math.min(b, a + i / fps * want.speed), 1 / fps, i / fps);
      await out.add(c); if (performance.now() - shown < 80 && i < frames + hold) continue;
      await rest(); shown = performance.now();  // now and then, let the page show the progress and take clicks
      const share = (i + 1) / (frames + hold + 1), spent = (performance.now() - began) / 1000; $('filmBar').value = share;
      $('filmText').textContent = `Picture ${i + 1} of ${frames + hold + 1}, ${weight(out.bytes)}${spent > 3 ? `, about ${clock(spent / share * (1 - share))} left` : ''}`;
    }
    if (!me.stop) {
      const blob = await out.finish(), trip = app.trip(), name = `trip${trip.cal ? '-' + (section()?.file || [...new Set([trip.cal.y0, trip.cal.y1])].join('-')) : ''}.${out.name}`; url = URL.createObjectURL(blob);
      const view = document.createElement(out.name === 'gif' ? 'img' : 'video'); Object.assign(view, { src: url, controls: true, loop: true, muted: true, autoplay: true, playsInline: true, alt: 'The finished GIF' }); $('filmDone').append(view); $('filmDone').hidden = false; c.hidden = true;
      const link = Object.assign(document.createElement('a'), { href: url, download: name, textContent: 'Save it again' }); link.click();
      job = null; show(); $('filmText').textContent = `Saved ${name}, ${weight(blob.size)}. `; $('filmText').append(link);
    }
  } catch (e) { out?.stop(); if (!me.stop) { job = null; show(); $('filmText').textContent = e.message || 'Making the video failed.'; } }
  finally { if (me.stop) { out?.stop(); $('filmText').textContent = 'Cancelled.'; } job = null; app.end(); $('filmBar').hidden = true; const said = [...$('filmText').childNodes]; show(); $('filmText').replaceChildren(...said); }
}
function open(v) {
  if (!v && job) job.stop = true;
  if (!v) { clearTimeout(drawing); drawing = null; if (!job) app.end(); clear(); }
  $('film').hidden = !v; if (v) {
    const range = app.range(), now = app.asDates(); if (!app.trip().cal && want.part === 'days') want.part = 'all';
    if (range) { for (const [k, i] of [['from', 0], ['to', 1]]) { const el = $(k === 'from' ? 'filmFrom' : 'filmTo'); [el.min, el.max] = range; if (!days[k] || days[k] < range[0] || days[k] > range[1]) days[k] = now[i]; el.value = days[k]; } }
    show(); draw(); } $(v ? 'filmClose' : 'filmButton').focus({ preventScroll: true });
}
function start(hooks) {
  app = hooks;
  for (const c of CHOICES) {
    const name = document.createElement('span'), row = document.createElement('div'); name.textContent = c.label; row.className = 'tabs'; row.id = 'film-' + c.id; row.setAttribute('role', 'group'); row.setAttribute('aria-label', c.label);
    for (const [v, text] of c.of) { const b = document.createElement('button'); b.type = 'button'; b.textContent = text; b.onclick = () => { want[c.id] = v; try { localStorage.setItem('travelviz.film', JSON.stringify(want)); } catch { /* storage unavailable */ } show(); draw(); }; row.append(b); }
    $('filmChoices').append(name, row);
    if (c.id === 'part') $('filmChoices').append($('filmDaysName'), $('filmDays'));
  }
  for (const [id, k] of [['filmFrom', 'from'], ['filmTo', 'to']]) $(id).onchange = () => { days[k] = $(id).value; show(); if (!missing()) draw(); };
  $('filmButton').onclick = () => { app.pause(); open(true); }; $('filmClose').onclick = () => open(false);
  $('filmStart').onclick = () => { if (job) job.stop = true; else make(); };
}
window.Film = { start, open, get busy() { return !!job; } };
}
