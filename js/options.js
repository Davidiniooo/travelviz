// The options menu: what can be fine-tuned, the values (remembered between visits), and the controls for them.
{
const $ = id => document.getElementById(id);
const COLOURS = ['#ff4a36', '#f2a600', '#00a37f', '#257de0', '#6a4ce2', '#16242f'], yes = [[true, 'On'], [false, 'Off']];
const DAYS = [0, 3, 5, 7, 10, 14, 21, 30, 45, 60, 90, 120, 180, 365];
let auto = 0, refresh = () => {};  // the number of days that suits the trip
const LIST = [
  ['Vehicle'],
  { id: 'vehicle', label: 'Size', type: 'range', min: 0.3, max: 3, step: 0.1, std: 1, show: v => v.toFixed(1) + '×' },
  ['Route'],
  { id: 'colour', label: 'Color', type: 'colour', std: COLOURS[0] },
  { id: 'width', label: 'Width', type: 'range', min: 1, max: 12, step: 0.5, std: 3.5, show: v => v + ' px' },
  { id: 'line', label: 'Travelled', type: 'pick', of: [['solid', 'Solid'], ['dashes', 'Dashed'], ['dots', 'Dotted']], std: 'solid' },
  { id: 'edge', label: 'White edge', type: 'pick', of: yes, std: true },
  { id: 'ahead', label: 'Upcoming', type: 'pick', of: [['dashes', 'Dashed'], ['dots', 'Dotted'], ['none', 'Hidden']], std: 'dashes' },
  { id: 'by', label: 'Clean hides', type: 'pick', of: [['days', 'By days'], ['travels', 'By travels']], std: 'days', title: 'When Clean hides a past route: some days after the travel, or after some more travels' },
  { id: 'days', label: 'Hide after', type: 'range', min: 0, max: DAYS.length - 1, step: 1, std: 0, show: v => v ? DAYS[v] + ' days' : auto ? `Auto, ${auto} days` : 'No dates', when: v => v.by === 'days' },
  { id: 'keep', label: 'Hide after', type: 'range', min: 1, max: 12, step: 1, std: 3, show: v => v === 1 ? '1 travel' : v + ' travels', when: v => v.by === 'travels' },
  ['Cities'],
  { id: 'ring', label: 'Pulse', type: 'pick', of: yes, std: true, title: 'Circles around the city you are in' },
  { id: 'label', label: 'Label size', type: 'range', min: 0.7, max: 1.8, step: 0.1, std: 1, show: v => v.toFixed(1) + '×' },
  { id: 'names', label: 'Other names', type: 'pick', of: [[1, 'Many'], [0.33, 'Few'], [0, 'None']], std: 1, title: 'Cities on the relief map that are not part of the trip' },
  ['Countries'],
  { id: 'fill', label: 'Fill visited', type: 'pick', of: yes, std: true },
  { id: 'land', label: 'Color', type: 'colour', std: '#ffcf4a', colours: ['#ffcf4a', '#f7a08a', '#8fd3b6', '#9cc4f0', '#c4b5f2', '#ffffff'] },
];
const items = LIST.filter(o => o.id), values = Object.fromEntries(items.map(o => [o.id, o.std]));
const valid = (o, v) => o.type === 'range' ? typeof v === 'number' && v >= o.min && v <= o.max : o.type === 'colour' ? /^#[0-9a-f]{6}$/i.test(v) : o.of.some(([k]) => k === v);
try { const s = JSON.parse(localStorage.getItem('travelviz.options')); if (s) for (const o of items) if (valid(o, s[o.id])) values[o.id] = s[o.id]; } catch { /* storage unavailable */ }

function start(changed) {
  const sync = [], make = (tag, props) => Object.assign(document.createElement(tag), props);
  const update = () => { for (const f of sync) f(); $('optReset').disabled = items.every(o => values[o.id] === o.std); };
  const set = (o, v) => { if (!valid(o, v)) return; values[o.id] = v; try { localStorage.setItem('travelviz.options', JSON.stringify(values)); } catch { /* storage unavailable */ } update(); changed(o.id); };
  for (const o of LIST) {
    if (!o.id) { $('optList').append(make('h3', { textContent: o[0] })); continue; }
    const name = make('span', { textContent: o.label, title: o.title || '' }), box = make('div');
    if (o.type === 'range') {
      const input = make('input', { type: 'range', id: 'opt-' + o.id, min: o.min, max: o.max, step: o.step }), out = make('output'); box.className = 'slide'; input.setAttribute('aria-label', o.label); box.append(input, out);
      input.oninput = () => set(o, Number(input.value)); sync.push(() => { input.value = values[o.id]; out.textContent = o.show(values[o.id]); input.setAttribute('aria-valuetext', out.textContent); });
    } else {
      box.className = o.type === 'pick' ? 'tabs' : 'swatches'; box.id = 'opt-' + o.id; box.setAttribute('role', 'group'); box.setAttribute('aria-label', o.label);
      for (const [v, text] of o.of || (o.colours || COLOURS).map(c => [c, ''])) {
        const b = make('button', { type: 'button', textContent: text, onclick: () => set(o, v) }); if (!o.of) { b.style.background = v; b.setAttribute('aria-label', `Color ${v}`); }
        box.append(b); sync.push(() => b.setAttribute('aria-pressed', values[o.id] === v));
      }
      if (!o.of) { const own = make('input', { type: 'color', title: 'Your own color' }); own.setAttribute('aria-label', 'Your own color'); own.oninput = () => set(o, own.value); box.append(own); sync.push(() => { own.value = values[o.id]; }); }
    }
    if (o.when) sync.push(() => { name.hidden = box.hidden = !o.when(values); });
    $('optList').append(name, box);
  }
  $('optReset').onclick = () => { for (const o of items) values[o.id] = o.std; try { localStorage.removeItem('travelviz.options'); } catch { /* storage unavailable */ } update(); changed(); };
  refresh = update; update(); changed();
}
// Long enough that the last three travels usually still show
function suit(days) {
  const gaps = days.map((d, i) => d - days[Math.max(0, i - 3)]).slice(Math.min(3, days.length - 1)).sort((a, b) => a - b), mid = gaps[gaps.length >> 1] || 0;
  auto = days.length ? DAYS.slice(1).reduce((a, b) => Math.abs(b - mid) < Math.abs(a - mid) ? b : a) : 0; refresh();
}
window.Options = { values, start, suit, days: () => auto && (DAYS[values.days] || auto), standard: id => items.find(o => o.id === id).std };
}
