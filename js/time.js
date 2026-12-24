// Where the days went: stays worked out from dated travels, their colours, and the "Time per city" page.
{
const DAY = 86400000, $ = id => document.getElementById(id), { distance, EARTH_KM } = window.Places;
// Checked for colour vision deficiencies in this order; the ninth and later places share grey
const PLACE_COLOURS = ['#257de0', '#f47230', '#00b894', '#f2a600', '#ee7fac', '#008a17', '#6a4ce2', '#ec4647'], OTHER = '#9fb1be';
const dayOf = date => Date.parse(date + 'T00:00:00Z') / DAY;
const same = (a, b) => distance(a, b) < 0.0005;

// travels: [{ a, b, day }] in order; start and end are days, end not included
function findStays(travels, start, end) {
  const list = [], add = (p, from, to) => {
    from = Math.max(from, start); to = Math.min(to, end);
    const last = list.at(-1);
    if (to <= from) return;
    if (last && same(last.p, p) && last.to >= from) last.to = to; else list.push({ p, from, to });
  };
  add(travels[0].a, start, travels[0].day);
  travels.forEach((l, k) => {
    const next = travels[k + 1], to = next ? next.day : end, moved = next && distance(l.b, next.a) > 0.003, half = moved ? (l.day + to) / 2 : to;
    add(l.b, l.day, half); if (moved) add(next.a, half, to);
  });
  return list;
}
// The days the travels really tell something about: a diary knows its first and last day, otherwise first to last travel
function knownDays(travels) {
  const since = travels.find(l => l.since)?.since, until = travels.findLast(l => l.until)?.until, first = travels[0].day, last = travels.at(-1).day;
  return { start: since ? Math.min(dayOf(since), first) : first, end: until ? Math.max(dayOf(until) + 1, last) : last, diary: !!(since && until) };
}
function sumUp(stays) {  // places by days, longest first
  const all = [];
  for (const s of stays) { let q = all.find(q => same(q.p, s.p)); if (!q) all.push(q = { p: s.p, days: 0, stays: 0 }); q.days += s.to - s.from; q.stays++; }
  return all.sort((a, b) => b.days - a.days);
}
// One colour per place for the whole app, by its days over the whole trip
function colourPlaces(travels) {
  const { start, end } = knownDays(travels), ranked = sumUp(findStays(travels, start, end));
  return p => PLACE_COLOURS[ranked.findIndex(q => same(q.p, p))] || OTHER;
}
const light = hex => { const [r, g, b] = [1, 3, 5].map(i => { const v = parseInt(hex.slice(i, i + 2), 16) / 255; return v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; }); return 0.2126 * r + 0.7152 * g + 0.0722 * b; };
const inkOn = hex => light(hex) > 0.24 ? '#16242f' : '#ffffff';

const date = day => new Date(day * DAY).toLocaleDateString('en-GB', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC' });
const num = (v, d = 0) => v.toLocaleString('en', { maximumFractionDigits: d }), many = (n, one, more) => `${num(n)} ${Math.round(n) === 1 ? one : more}`;
let travels = [], year = 0;
function show(list) {
  travels = list; const { start, end } = travels.length ? knownDays(travels) : { start: 0, end: 0 };
  const y0 = new Date(start * DAY).getUTCFullYear(), y1 = new Date((end - 1) * DAY).getUTCFullYear();
  if (year < y0 || year > y1) year = 0;
  $('ranges').replaceChildren(...(end > start && y1 > y0 ? [0, ...Array.from({ length: y1 - y0 + 1 }, (_, i) => y0 + i)] : []).map(y => {
    const b = document.createElement('button'); b.type = 'button'; b.textContent = y || 'All years'; b.setAttribute('aria-pressed', y === year);
    b.onclick = () => { year = y; for (const o of $('ranges').children) o.setAttribute('aria-pressed', o === b); draw(); }; return b;
  }));
  draw();
}
function draw() {
  const known = travels.length ? knownDays(travels) : { start: 0, end: 0 };
  const start = year ? Math.max(known.start, Date.UTC(year, 0, 1) / DAY) : known.start, end = year ? Math.min(known.end, Date.UTC(year + 1, 0, 1) / DAY) : known.end;
  $('timeBody').hidden = !(end > start); $('pie').replaceChildren(); $('timeRows').replaceChildren(); $('tip').hidden = true;
  if (!(end > start)) { $('timeWays').textContent = ''; $('timeText').textContent = 'This needs at least two travels with different dates, or a CSV with your days.'; return; }
  const total = end - start, colour = colourPlaces(travels), places = sumUp(findStays(travels, start, end)).map(q => ({ ...q, colour: colour(q.p) }));
  $('timeText').textContent = `${many(total, 'day', 'days')} from ${date(start)} to ${date(end - (known.diary || end < known.end ? 1 : 0))}. A travel day counts for the city you arrive in.`;
  const made = travels.filter(l => l.day >= start && (l.day < end || (!year && l.day === end))), far = list => many(list.reduce((s, l) => s + distance(l.a, l.b), 0) * EARTH_KM, 'km', 'km');
  const ways = ['train', 'plane', 'car', 'ship'].map(m => [m, made.filter(l => l.mode === m)]).filter(([, l]) => l.length).sort((a, b) => b[1].length - a[1].length);
  $('timeWays').textContent = made.length ? `${many(made.length, 'travel', 'travels')}, ${far(made)}: ${ways.map(([m, l]) => `${num(l.length)} by ${m} (${far(l)})`).join(', ')}.` : '';
  const own = places.filter(q => q.colour !== OTHER), rest = places.filter(q => q.colour === OTHER), slices = own.map(q => ({ name: q.p.name, days: q.days, colour: q.colour, keys: [q] }));
  if (rest.length) slices.push({ name: rest.length === 1 ? rest[0].p.name : `${rest.length} other places`, days: rest.reduce((s, q) => s + q.days, 0), colour: OTHER, keys: rest });
  const NS = 'http://www.w3.org/2000/svg', el = (tag, at, text) => { const e = document.createElementNS(NS, tag); for (const k in at) e.setAttribute(k, at[k]); if (text) e.textContent = text; return e; };
  const share = d => d / total * 100, pct = d => share(d) < 1 ? 'under 1 %' : num(share(d)) + ' %', rows = new Map(), R = 112; let a = -Math.PI / 2;
  const mark = slice => {
    for (const s of slices) { s.path.classList.toggle('dim', !!slice && s !== slice); for (const q of s.keys) rows.get(q).classList.toggle('on', s === slice); }
    $('tip').hidden = !slice; if (slice) $('tip').innerHTML = '<b></b><span></span>', $('tip').firstChild.textContent = slice.name, $('tip').lastChild.textContent = `${many(slice.days, 'day', 'days')}, ${pct(slice.days)}`;
  };
  for (const q of places) {
    const tr = document.createElement('tr'); tr.innerHTML = '<th scope="row"><i></i><span></span></th><td></td><td></td><td></td>';
    tr.querySelector('i').style.background = q.colour; tr.querySelector('span').textContent = q.p.name;
    [num(q.days), pct(q.days), num(q.stays)].forEach((t, i) => { tr.children[i + 1].textContent = t; });
    rows.set(q, tr); $('timeRows').append(tr);
  }
  const sum = document.createElement('tr'); sum.innerHTML = `<th scope="row">All</th><td>${num(total)}</td><td>100 %</td><td>${num(places.reduce((s, q) => s + q.stays, 0))}</td>`; $('timeRows').append(sum);
  for (const s of slices) {
    const b = a + s.days / total * 2 * Math.PI, mid = (a + b) / 2, at = (r, t) => `${(r * Math.cos(t)).toFixed(2)} ${(r * Math.sin(t)).toFixed(2)}`;
    s.path = s.days > total * 0.9999 ? el('circle', { r: R, fill: s.colour }) : el('path', { d: `M0 0L${at(R, a)}A${R} ${R} 0 ${b - a > Math.PI ? 1 : 0} 1 ${at(R, b)}Z`, fill: s.colour });
    s.path.onpointerenter = () => mark(s); s.path.onpointermove = e => { const r = $('pieBox').getBoundingClientRect(); $('tip').style.left = Math.min(r.width - $('tip').offsetWidth - 4, e.clientX - r.left + 14) + 'px'; $('tip').style.top = e.clientY - r.top + 14 + 'px'; }; s.path.onpointerleave = () => mark(null);
    $('pie').append(s.path);
    if (share(s.days) >= 4) {  // smaller slices are named in the table and on hover
      const x = Math.cos(mid), t = el('text', { x: (R + 12) * x, y: (R + 14) * Math.sin(mid), 'text-anchor': x > 0.25 ? 'start' : x < -0.25 ? 'end' : 'middle', 'dominant-baseline': 'middle' });
      t.append(el('tspan', {}, s.name.length > 16 ? s.name.slice(0, 15) + '…' : s.name)); $('pie').append(t);
    }
    for (const q of s.keys) { rows.get(q).onpointerenter = () => { mark(s); $('tip').hidden = true; }; rows.get(q).onpointerleave = () => mark(null); }
    a = b;
  }
}
window.TimePage = { findStays, knownDays, colourPlaces, inkOn, light, show };
}
