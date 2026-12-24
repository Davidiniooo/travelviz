// The map styles, and the loaders for what they need: line work (roads, rivers, borders) and the relief picture.
{
const FONT = 'Bahnschrift, "DIN Alternate", "Roboto Condensed", system-ui, sans-serif';
const STYLES = {
  drawn: { label: 'Simple' },
  relief: {
    label: 'Relief', lines: true, picture: 'relief', visited: '#ffcf4a',
    roads: [['#b23a2a', 1.4, 0.8], ['#9c5a3c', 0.9, 0.7], ['#8a6a52', 0.7, 0.55]], rivers: ['#4f8fb0', 1, 0.75], border: ['#5b4a5e', 1.2, 0.75], ink: '#16242f', halo: '#f4f8fae6', sea: '#7fa9c4',
  },
};

let lines = null;
function loadScript(src) {  // a script tag rather than fetch, so it also works from disk
  return new Promise((done, fail) => { const s = document.createElement('script'); s.src = src; s.onload = done; s.onerror = () => { s.remove(); fail(new Error(src)); }; document.head.append(s); });
}
async function loadPieces() {  // which pieces of the landscape exist
  await loadScript('data/relief.js');
  return Object.fromEntries(Object.entries(window.RELIEF).filter(([, l]) => l.length).map(([z, l]) => [z, new Set(l.map(v => Math.floor(v / 1000) + '-' + v % 1000))]));
}
function loadLines() {
  return lines ||= loadScript('data/lines.js').then(() => {
    const { unit, ...raw } = window.LINES, open = b64 => {
      const bytes = Uint8Array.from(atob(b64), c => c.charCodeAt(0)), out = []; let i = 0, x = 0, y = 0;
      const next = () => { let v = 0, s = 0, b; do { b = bytes[i++]; v |= (b & 127) << s; s += 7; } while (b > 127); return v & 1 ? -(v + 1) / 2 : v / 2; };
      while (i < bytes.length) { const n = next(), line = []; for (let k = 0; k < n; k++) { x += next(); y += next(); line.push([x * unit, y * unit]); } out.push(line); }
      return out;
    };
    const all = (Object.fromEntries(Object.entries(raw).map(([k, v]) => [k, Array.isArray(v) ? v.map(open) : Object.fromEntries(Object.entries(v).map(([n, b]) => [n, open(b)]))])));
    delete window.LINES;
    return all;
  }).catch(e => { lines = null; throw e; });
}
async function loadPicture(url) {
  const r = await fetch(url); if (!r.ok) throw new Error(url);
  const img = new Image(), src = URL.createObjectURL(await r.blob());
  try { img.src = src; await img.decode(); return img; } finally { setTimeout(() => URL.revokeObjectURL(src), 1000); }
}

// City and country names on a canvas over the map. Biggest places first, wherever there is room.
function createNames(canvas, countries) {
  const ctx = canvas.getContext('2d'), D = Math.PI / 180, cities = window.Places.cities, n = cities.length, xyz = new Float32Array(n * 3), shown = new Map(), widths = new Map(); let last = '', fading = false;
  cities.forEach((c, i) => { const k = Math.cos(c.lat * D); xyz.set([k * Math.cos(c.lon * D), k * Math.sin(c.lon * D), Math.sin(c.lat * D)], i * 3); });
  const lands = countries.map(c => {  // named at the middle of its largest part
    let best = 0, at = null;
    for (const [r] of c.polys) { let a = 0, x = 0, y = 0; for (let i = 1; i < r.length; i++) { const f = r[i - 1][0] * r[i][1] - r[i][0] * r[i - 1][1]; a += f; x += (r[i - 1][0] + r[i][0]) * f; y += (r[i - 1][1] + r[i][1]) * f; } const size = Math.abs(a / 2) * Math.cos(y / (3 * a) * D); if (size > best) { best = size; at = [x / (3 * a), y / (3 * a)]; } }
    return { name: c.name, at, size: Math.sqrt(best) * D };
  }).filter(l => l.at && l.name !== 'Antarctica').sort((a, b) => b.size - a.size);

  return function draw(style, cam, stage, taken, dt, share) {  // share: of the usual number of names
    const { w, h, film } = stage.view, px = film?.px || Math.min(window.devicePixelRatio || 1, 2);
    if (canvas.width !== Math.round(w * px) || canvas.height !== Math.round(h * px)) { canvas.width = Math.round(w * px); canvas.height = Math.round(h * px); }
    const now = [style?.label, share, w, h, px, cam.ox, cam.oy, ...[cam.lon, cam.lat, cam.d, cam.tilt, cam.bearing, cam.morph, cam.lift].map(v => v.toFixed(5)), ...taken.flat().map(Math.round)].join();
    if (now === last && !fading) return false;
    last = now;
    ctx.setTransform(px, 0, 0, px, 0, 0); ctx.clearRect(0, 0, w, h);
    if (!style?.ink) { shown.clear(); return fading = false; }
    const boxes = taken.slice(), want = new Map(), focal = h / 2 / Math.tan(stage.fov / 2), small = w < 560;
    const fits = b => b[0] > 4 && b[2] < w - 4 && b[1] > 4 && b[3] < h - 4 && boxes.every(o => b[0] > o[2] || b[2] < o[0] || b[1] > o[3] || b[3] < o[1]);
    const measure = (text, size, weight) => {
      const key = text + '|' + size + '|' + weight; let t = widths.get(key);
      if (!t) { ctx.font = `${weight} ${size}px ${FONT}`; widths.set(key, t = ctx.measureText(text).width); }
      return t;
    };
    if (share) for (const l of lands) {
      const r = l.size / cam.d * focal; if (r < 90) break; if (r > 1500) continue;
      const xy = stage.toScreen(l.at[0] * D, l.at[1] * D); if (!xy) continue;
      const size = Math.round(Math.min(22, Math.max(14, r / 14))), t = measure(l.name, size, 700); if (t > r * 1.1) continue;
      const b = [xy[0] - t / 2 - 6, xy[1] - size * 0.7, xy[0] + t / 2 + 6, xy[1] + size * 0.7];
      if (fits(b)) { boxes.push(b); want.set('land ' + l.name, { text: l.name, x: xy[0], y: xy[1], size, land: true }); }
    }
    const reach = Math.cos(Math.min(1.5, cam.d * 1.6)), k = Math.cos(cam.lat), fx = k * Math.cos(cam.lon), fy = k * Math.sin(cam.lon), fz = Math.sin(cam.lat);
    const least = 4000 * Math.pow(cam.d / 1.5, 1.6); let left = Math.round((small ? 18 : 42) * share);
    for (let i = 0; i < n && left; i++) {
      const c = cities[i]; if (c.pop < least) break;
      if (cam.morph < 0.5 || cam.d < 0.8) if (xyz[i * 3] * fx + xyz[i * 3 + 1] * fy + xyz[i * 3 + 2] * fz < reach) continue;
      const xy = stage.toScreen(c.lon * D, c.lat * D); if (!xy) continue;
      const size = c.pop > 3000 ? 15 : c.pop > 700 ? 14 : 13, t = measure(c.name, size, c.pop > 700 ? 600 : 400), b = [xy[0] - 14, xy[1] - 16, xy[0] + t + 20, xy[1] + 16];
      if (!fits(b)) continue;
      boxes.push(b); left--; want.set('c' + i, { text: c.name, x: xy[0], y: xy[1], size, weight: c.pop > 700 ? 600 : 400 });
    }
    let busy = false;
    for (const [key, o] of want) shown.set(key, Object.assign(shown.get(key) || { a: 0 }, o, { on: true }));
    ctx.lineJoin = 'round'; ctx.textBaseline = 'middle';
    for (const [key, o] of shown) {  // fade instead of popping
      const goal = want.has(key) ? 1 : 0; if (!goal) { shown.delete(key); continue; }
      if (o.a < 1) { o.a = Math.min(1, o.a + dt * 5); busy = true; }
      ctx.globalAlpha = o.a * (o.land ? 0.75 : 1); ctx.font = `${o.land ? 700 : o.weight} ${o.size}px ${FONT}`;
      ctx.strokeStyle = style.halo; ctx.fillStyle = style.ink; ctx.lineWidth = 3.5; ctx.textAlign = o.land ? 'center' : 'left';
      const x = o.land ? o.x : o.x + 7, y = o.y + 1;
      if (!o.land) { ctx.beginPath(); ctx.arc(o.x, o.y, 2.6, 0, 7); ctx.lineWidth = 2.5; ctx.stroke(); ctx.fill(); ctx.lineWidth = 3.5; }
      ctx.strokeText(o.text, x, y); ctx.fillText(o.text, x, y);
    }
    ctx.globalAlpha = 1;
    return fading = busy;
  };
}
Object.assign(window, { STYLES, loadLines, loadPieces, loadPicture, createNames });
}
