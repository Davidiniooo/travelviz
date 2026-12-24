// Place lookup and trip-text parsing. No DOM, no three.js.
{
const DEG = Math.PI / 180, EARTH_KM = 6371;
const norm = s => s.toLowerCase().normalize('NFKD').replace(/[^\p{L}\p{N}]/gu, '');
const regionName = (() => {
  let names; try { names = new Intl.DisplayNames(['en'], { type: 'region' }); } catch { /* old browser */ }
  return cc => { try { return names ? names.of(cc) : cc; } catch { return cc; } };
})();

const cities = window.CITIES.split('\n').map(line => {
  const [name, cc, adm, lat, lon, pop, alt] = line.split('|');
  return { name, cc, adm, lat: +lat, lon: +lon, pop: +pop, key: norm(name), alts: alt ? alt.split(';').map(norm) : [] };
});
const airports = new Map(window.AIRPORTS.split('\n').map(line => {
  const [iata, name, cc, lat, lon, large, full] = line.split('|');
  return [iata, { name, cc, iata, full, lat: +lat, lon: +lon, large: large === '1' }];
}));

const canonical = c => c.iata || [c.name, c.adm, c.cc].filter(Boolean).join(', ');
const detail = c => c.iata ? `${c.iata}, ${c.full}` : [c.adm, regionName(c.cc)].filter(Boolean).join(', ');
const place = (c, label) => ({ name: label || c.name, detail: c.cc ? detail(c) : '', country: c.cc ? regionName(c.cc) : '', lat: c.lat, lon: c.lon });

const cache = new Map();
// Accepts "Paris", "Paris, TX", "Paris, France", "CDG", "48.1, 11.5" and "Cabin @ 48.1, 11.5".
function resolve(text) {
  const q = text.trim();
  if (!q) return null;
  if (!cache.has(q)) cache.set(q, lookup(q));
  return cache.get(q);
}
function lookup(q) {
  const xy = q.match(/^(?:(.+?)\s*@\s*)?(-?\d+(?:\.\d+)?)\s*[, ]\s*(-?\d+(?:\.\d+)?)$/);
  if (xy) {
    const lat = +xy[2], lon = +xy[3];
    if (Math.abs(lat) > 90 || Math.abs(lon) > 180) return null;
    return place({ lat, lon }, xy[1] || `${lat.toFixed(2)}, ${lon.toFixed(2)}`);
  }
  if (/^[A-Z]{3}$/.test(q) && airports.has(q)) return place(airports.get(q));
  const [head, ...rest] = q.split(',').map(norm);
  const quals = rest.filter(Boolean);
  let best = null, score = -1; const words = s => s.normalize('NFKD').replace(/\p{M}/gu, '').toLowerCase().split(/[^\p{L}\p{N}]+/u).filter(Boolean).length, count = words(q.split(',')[0]);
  for (const c of cities) {
    const exact = c.key === head;
    if (!exact && !c.alts.includes(head)) continue;
    if (!quals.every(k => k === c.cc.toLowerCase() || k === norm(c.adm) || k === norm(regionName(c.cc)))) continue;
    const s = (c.pop + 1) * (!exact ? 1 : words(c.name) === count ? 100 : 25);  // George Town is not Georgetown
    if (s > score) { best = c; score = s; }
  }
  if (!best) { const long = /^st\.?\s/i.test(q) && ['Saint', 'Sankt'].map(s => lookup(q.replace(/^st\.?/i, s))).find(Boolean); return long ? { ...long, name: q.split(',')[0].trim() } : null; }
  const typed = q.split(',')[0].trim();  // keep the traveller's own name for it: Cologne, not Köln
  return place(best, best.key === head ? best.name : typed.length < 4 ? typed.toUpperCase() : typed.replace(/(^|[\s-])\p{Ll}/gu, m => m.toUpperCase()));
}

function suggest(text, limit = 7) {
  const q = norm(text.split(',')[0]);
  if (!q) return [];
  const hits = [];
  for (const c of cities) {  // sorted by population, so early hits are the big ones
    const s = c.key === q ? 4 : c.key.startsWith(q) ? 3 : c.alts.includes(q) ? 2.5 : q.length > 2 && c.alts.some(a => a.startsWith(q)) ? 1 : 0;
    if (s) hits.push([s * 2 + Math.log10(c.pop + 1), c]);
  }
  const code = q.toUpperCase();
  if (airports.has(code)) hits.push([9.5, airports.get(code)]);
  if (q.length > 2) for (const a of airports.values()) if (a.large && a.iata !== code && norm(a.name).startsWith(q)) hits.push([4, a]);
  return hits.sort((a, b) => b[0] - a[0]).slice(0, limit).map(([, c]) => ({ value: canonical(c), name: c.name, detail: detail(c) }));
}

function distance(a, b) {  // radians on the unit sphere
  const s = Math.sin((b.lat - a.lat) * DEG / 2) ** 2 + Math.cos(a.lat * DEG) * Math.cos(b.lat * DEG) * Math.sin((b.lon - a.lon) * DEG / 2) ** 2;
  return 2 * Math.asin(Math.min(1, Math.sqrt(s)));
}

const WORDS = { plane: 'plane', flight: 'plane', fly: 'plane', air: 'plane', train: 'train', rail: 'train', car: 'car', drive: 'car', road: 'car', bus: 'car', ship: 'ship', boat: 'ship', ferry: 'ship', sea: 'ship', flug: 'plane', flugzeug: 'plane', zug: 'train', bahn: 'train', auto: 'car', schiff: 'ship', 'fähre': 'ship' };
const MODE_RE = new RegExp(`(?:,|\\(|\\bby\\b)\\s*(${Object.keys(WORDS).join('|')})\\s*\\)?\\s*$`, 'i');

const MONTHS = 'jan feb mar apr may jun jul aug sep oct nov dec'.split(' ');
const MON = '(?:jan(?:uary)?|feb(?:ruary)?|mar(?:ch)?|apr(?:il)?|may|june?|july?|aug(?:ust)?|sept?(?:ember)?|oct(?:ober)?|nov(?:ember)?|dec(?:ember)?)\\b\\.?';
const DATE_RE = new RegExp(`(?:,|\\(|\\bon\\b|\\bin\\b)\\s*(\\d{4}-\\d{1,2}-\\d{1,2}|\\d{1,2}\\.\\d{1,2}\\.(?:\\d{4})?|\\d{1,2}\\.?\\s+${MON}(?:\\s+\\d{4})?|${MON}(?:\\s+\\d{1,2}(?!\\d))?(?:,?\\s+\\d{4})?)\\s*\\)?\\s*$`, 'i');
// "2026-03-12", "12.3.2026", "12 Mar", "March 12, 2026" or just "March" (its middle) → "2026-03-12"; '' when impossible
function parseDate(text) {
  const s = text.toLowerCase(), nums = (s.match(/\d+/g) || []).map(Number), word = s.match(/[a-z]+/);
  let y, m, d;
  if (/^\d{4}-/.test(s)) [y, m, d] = nums;
  else if (!word) [d, m, y] = nums;
  else { m = MONTHS.indexOf(word[0].slice(0, 3)) + 1; y = nums.find(n => n > 31); d = nums.find(n => n <= 31) ?? 15; }
  y ??= new Date().getFullYear();
  const t = new Date(Date.UTC(y, m - 1, d));
  return t.getUTCMonth() === m - 1 && t.getUTCDate() === d ? t.toISOString().slice(0, 10) : '';
}

// A location diary: one row per day with a date and a place, columns in any order, separated by , ; or tab.
// Every change of place becomes a travel on the day the new place first appears.
const CSV_DATE = /^(date|day|datum|tag)$/i, CSV_PLACE = /^(place|city|location|town|ort|stadt|wo)$/i, CSV_MODE = /^(by|mode|transport|vehicle|verkehrsmittel|mit)$/i;
function csvRows(text) {
  const lines = text.replace(/^\uFEFF/, '').split(/\r?\n/), head = lines.find(l => l.trim()) || '';
  const sep = [';', '\t', ','].find(s => head.includes(s)) || ',';
  return lines.map(l => {
    const cells = ['']; let quoted = false;
    for (let i = 0; i < l.length; i++) {
      if (l[i] === '"') { if (quoted && l[i + 1] === '"') cells[cells.length - 1] += l[i++]; else quoted = !quoted; }
      else if (l[i] === sep && !quoted) cells.push('');
      else cells[cells.length - 1] += l[i];
    }
    return cells.map(c => c.trim());
  });
}
const csvColumns = rows => { const h = rows.find(r => r.some(Boolean)) || [], d = h.findIndex(c => CSV_DATE.test(c)), p = h.findIndex(c => CSV_PLACE.test(c)); return d >= 0 && p >= 0 ? { d, p, by: h.findIndex(c => CSV_MODE.test(c)), head: rows.indexOf(h) } : null; };
const isDiary = text => !!csvColumns(csvRows(text));
function readDays(text) {
  const rows = csvRows(text), col = csvColumns(rows), errors = [], days = [];
  if (!col) return { days, errors: ['The file needs a header row with a date and a place column'] };
  rows.forEach((r, i) => {
    if (i <= col.head || !r.some(Boolean)) return;
    const raw = (r[col.d] || '').replace(/[T ]\d{1,2}:.*$/, '').replace(/^(\d{4})\/(\d{1,2})\/(\d{1,2})$/, '$1-$2-$3'), date = /^(\d{4}-\d{1,2}-\d{1,2}|\d{1,2}\.\d{1,2}\.\d{4})$/.test(raw) ? parseDate(raw) : '', place = r[col.p] || '';
    if (!date) errors.push(`Row ${i + 1}: “${r[col.d] || ''}” isn’t a date I can read`);
    else if (place) days.push({ date, place, by: WORDS[(r[col.by] || '').toLowerCase()] });
  });
  return { days, errors };
}
// One or more diaries. Where two of them know the same day, the later file counts.
function parseDiary(...texts) {
  const read = texts.map(readDays), errors = read.flatMap(r => r.errors), legs = [], taken = new Set(); let days = [], twice = 0;
  for (const r of read.reverse()) { const own = new Set(r.days.map(d => d.date)); days = [...r.days.filter(d => !taken.has(d.date)), ...days]; for (const d of own) { if (taken.has(d)) twice++; taken.add(d); } }
  days.sort((a, b) => a.date < b.date ? -1 : a.date > b.date ? 1 : 0);
  for (let i = 1; i < days.length; i++) {
    const from = days[i - 1].place, to = days[i].place;
    if (norm(from) !== norm(to)) legs.push({ from, to, mode: days[i].by || guessMode(from, to), date: days[i].date });
  }
  for (const p of new Set(days.map(d => d.place))) if (!resolve(p)) errors.push(`Can’t find “${p}”`);
  if (legs.length) { legs[0].since = days[0].date; legs.at(-1).until = days.at(-1).date; }  // the diary also knows the days before and after the travels
  return { legs, errors, days: days.length, twice };
}

// One travel per line: "Berlin > Paris > New York by train on 2026-03-12". Returns { legs, errors }.
function parseTrip(text) {
  if (isDiary(text)) return parseDiary(text);
  const legs = [], errors = [];
  text.split('\n').forEach((raw, i) => {
    let line = raw.trim();
    if (!line || line.startsWith('#')) return;
    let mode = null, date = '';
    for (let pass = 0; pass < 2; pass++) {  // mode and date come in either order
      const m = !mode && line.match(MODE_RE), d = !date && line.match(DATE_RE);
      if (m) { mode = WORDS[m[1].toLowerCase()]; line = line.slice(0, m.index).trim(); }
      else if (d) { date = parseDate(d[1]); if (!date) errors.push(`Line ${i + 1}: “${d[1]}” isn’t a date`); line = line.slice(0, d.index).trim(); }
    }
    let stops = line.split(/\s*(?:[-–—=]*>|→)\s*/);
    if (stops.length < 2) stops = line.split(/\s+to\s+/i);
    stops = stops.map(s => s.trim());
    if (stops.length < 2 || stops.some(s => !s)) { errors.push(`Line ${i + 1}: write it as “From > To”`); return; }
    for (const s of new Set(stops)) if (!resolve(s)) errors.push(`Line ${i + 1}: can’t find “${s}”`);
    for (let k = 1; k < stops.length; k++) legs.push({ from: stops[k - 1], to: stops[k], mode: mode || guessMode(stops[k - 1], stops[k]), date });
  });
  return { legs, errors };
}
// ---- How one probably travelled when nothing is said about it: by train on land, by ship to a nearby island, else by plane
const TRAIN_KM = 1000, SHIP_KM = 150;
const LINKS = [  // islands with a railway or a road to the next land (tunnel, bridge or train ferry), as lat, lon of both sides
  [51.5, -1, 48.8, 2.3], [55.5, 11.9, 55.5, 9.2], [55.3, 10.4, 55.5, 9.2], [54.4, 13.4, 53.9, 13.2], [37.5, 14.2, 41, 15],
  [43.2, 142.5, 36, 138.5], [32.8, 131, 36, 138.5], [33.7, 133.5, 36, 138.5], [1.35, 103.8, 2, 103.2], [5.38, 100.27, 5.4, 100.7], [40.85, -72.8, 41, -75],
];
let landOf = null;  // place -> number of the island or continent it is on
function landmasses() {
  const { scale: [sx, sy], translate: [tx, ty] } = window.WORLD.transform, shapes = [], owner = new Map(), up = [];
  const arcs = window.WORLD.arcs.map(arc => { let x = 0, y = 0; return arc.map(d => [(x += d[0]) * sx + tx, (y += d[1]) * sy + ty]); });
  const root = i => up[i] === i ? i : up[i] = root(up[i]), join = (i, j) => { up[root(i)] = root(j); };
  for (const g of window.WORLD.objects.countries.geometries) for (const [outer, ...holes] of g.type === 'Polygon' ? [g.arcs] : g.arcs || []) {
    const id = shapes.length, pts = []; up.push(id);
    let last = 0, turn = 0;  // outlines that cross the date line continue past ±180
    for (const a of outer) for (const [x, y] of a < 0 ? arcs[~a].slice().reverse() : arcs[a]) { if (pts.length && Math.abs(x - last) > 180 && y > -89) turn -= 360 * Math.sign(x - last); last = x; pts.push([x + turn, y]); }
    for (const a of [outer, ...holes].flat().map(a => a < 0 ? ~a : a)) if (owner.has(a)) join(id, owner.get(a)); else owner.set(a, id);  // a shared border: the same land
    shapes.push({ pts, x0: Math.min(...pts.map(p => p[0])), x1: Math.max(...pts.map(p => p[0])), y0: Math.min(...pts.map(p => p[1])), y1: Math.max(...pts.map(p => p[1])) });
  }
  const at = p => {
    let near = -1, best = 2; const { lat } = p;
    for (let i = 0; i < shapes.length; i++) for (const lon of [p.lon, p.lon - 360, p.lon + 360]) {
      const { pts, x0, x1, y0, y1 } = shapes[i]; if (lon < x0 - 2 || lon > x1 + 2 || lat < y0 - 2 || lat > y1 + 2) continue;
      let inside = false;
      for (let k = 0, j = pts.length - 1; k < pts.length; j = k++) {
        const [ax, ay] = pts[k], [bx, by] = pts[j], d = Math.hypot((ax - lon) * Math.cos(lat * DEG), ay - lat);
        if ((ay > lat) !== (by > lat) && lon < (bx - ax) * (lat - ay) / (by - ay) + ax) inside = !inside;
        if (d < best) { best = d; near = i; }
      }
      if (inside) return i;
    }
    return near;  // harbours can sit just off the simplified shoreline
  };
  for (const [a, b, c, d] of LINKS) { const i = at({ lat: a, lon: b }), j = at({ lat: c, lon: d }); if (i >= 0 && j >= 0) join(i, j); }
  const known = new Map();
  return p => { const key = p.lat + ',' + p.lon; if (!known.has(key)) { const i = at(p); known.set(key, i < 0 ? -1 : root(i)); } return known.get(key); };
}
function guessMode(from, to) {
  const a = resolve(from), b = resolve(to); if (!a || !b) return 'plane';
  const far = distance(a, b) * EARTH_KM; if (far > TRAIN_KM) return 'plane';
  landOf ||= landmasses(); return landOf(a) === landOf(b) && landOf(a) >= 0 ? 'train' : far < SHIP_KM ? 'ship' : 'plane';
}
const formatTrip = legs => legs.map(l => `${l.from} > ${l.to} by ${l.mode}${l.date ? ` on ${l.date}` : ''}`).join('\n');

window.Places = { landmasses, cities, parseDiary, resolve, suggest, distance, parseTrip, formatTrip, guessMode, EARTH_KM, DEG };
}
