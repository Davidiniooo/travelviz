// Writes videos without a library: MP4 (the browser compresses the pictures, this packs them into a file) and GIF.
{
const text = s => [...s].map(c => c.charCodeAt(0)), u16 = v => [v >> 8 & 255, v & 255], u32 = v => [v >>> 24, v >> 16 & 255, v >> 8 & 255, v & 255], zeros = n => new Array(n).fill(0);
const join = parts => { const out = new Uint8Array(parts.reduce((n, p) => n + p.length, 0)); let i = 0; for (const p of parts) { out.set(p, i); i += p.length; } return out; };
const box = (name, ...parts) => { const body = join(parts); return join([u32(body.length + 8), text(name), body]); };
const full = (name, version, flags, ...parts) => box(name, [version, ...u32(flags).slice(1)], ...parts);

// ---- MP4
const CODECS = ['avc1.640028', 'avc1.4d0028', 'avc1.42e028', 'vp09.00.40.08'];  // H.264 plays everywhere; VP9 in browsers and most players
async function mp4(w, h, fps) {
  if (!window.VideoEncoder) throw new Error(window.isSecureContext ? 'This browser can’t make MP4 files. Use a current Chrome, Edge, Safari or Firefox, or choose GIF.' : 'Browsers only make MP4 files on pages opened from this computer. Open the app at localhost, or choose GIF.');
  const base = { width: w, height: h, framerate: fps, bitrate: Math.round(w * h * fps * 0.16) }; let config;
  for (const codec of CODECS) {
    const c = { ...base, codec, ...(codec.startsWith('avc') && { avc: { format: 'avc' } }) };
    try { if ((await VideoEncoder.isConfigSupported(c)).supported) { config = c; break; } } catch { /* try the next one */ }
  }
  if (!config) throw new Error('This browser has no encoder for MP4. Choose GIF, or try another browser.');
  const samples = [], step = 1e6 / fps; let info = null, trouble = null, n = 0, bytes = 0;
  const encoder = new VideoEncoder({
    output(chunk, meta) { if (meta?.decoderConfig) info ||= meta.decoderConfig; const data = new Uint8Array(chunk.byteLength); chunk.copyTo(data); samples.push({ data, key: chunk.type === 'key', at: Math.round(chunk.timestamp / step) }); bytes += data.length; },
    error(e) { trouble = e; },
  });
  encoder.configure(config);
  return {
    get bytes() { return bytes; }, type: 'video/mp4', name: 'mp4',
    async add(canvas) {
      if (trouble) throw trouble;
      const f = new VideoFrame(canvas, { timestamp: Math.round(n * step), duration: Math.round(step) }); encoder.encode(f, { keyFrame: n % (fps * 2) === 0 }); f.close(); n++;
      while (encoder.encodeQueueSize > 6 && !trouble) await new Promise(r => { const t = setTimeout(r, 500); encoder.addEventListener('dequeue', () => { clearTimeout(t); r(); }, { once: true }); });
    },
    async finish() { await encoder.flush(); encoder.close(); if (trouble) throw trouble; return new Blob(pack(samples, info, config.codec, w, h, fps), { type: 'video/mp4' }); },
    stop() { if (encoder.state !== 'closed') encoder.close(); },
  };
}
// Firefox doubles the first byte of both parameter sets in the header (not in the stream itself). Players then read a
// wrong picture size until the first picture is decoded, so the header is written again without the extra bytes.
function h264Header(d) {
  const sets = []; let at = 5, doubled = false;
  for (const kind of [7, 8]) {
    const list = [];
    for (let n = d[at++] & 31; n > 0; n--) {
      const size = d[at] << 8 | d[at + 1]; let set = d.subarray(at + 2, at + 2 + size); at += 2 + size;
      if (set.length !== size || (set[0] & 31) !== kind) return d;  // not as expected: leave it alone
      if (kind === 7) doubled = set[1] === set[0] && set[2] === d[1]; if (doubled && set[1] === set[0]) set = set.subarray(1);
      list.push(set);
    }
    sets.push(list);
  }
  if (!doubled) return d;
  const out = [...d.subarray(0, 4), d[4] | 252];
  sets.forEach((list, k) => { out.push(k ? list.length : list.length | 224); for (const s of list) out.push(s.length >> 8, s.length & 255, ...s); });
  return new Uint8Array([...out, ...d.subarray(at)]);
}
function pack(samples, info, codec, w, h, fps) {
  const n = samples.length, unit = 1000, scale = fps * unit, length = n * unit, matrix = [1, 0, 0, 0, 1, 0, 0, 0, 0x4000].flatMap((v, i) => u32(i === 8 ? 0x40000000 : v * 0x10000));
  const late = Math.max(0, ...samples.map((s, i) => i - s.at)), shifted = samples.some((s, i) => s.at !== i);  // encoders may hand pictures over in another order than they are shown
  const desc = info?.description ? new Uint8Array(info.description.buffer || info.description, info.description.byteOffset || 0, info.description.byteLength) : null, h264 = codec.startsWith('avc');
  const cs = info?.colorSpace || {}, nclx = [{ bt709: 1, bt470bg: 5, smpte170m: 6 }[cs.primaries] || 2, { bt709: 1, smpte170m: 6, 'iec61966-2-1': 13 }[cs.transfer] || 2, { rgb: 0, bt709: 1, bt470bg: 5, smpte170m: 6 }[cs.matrix] ?? 2];
  const entry = box(h264 ? 'avc1' : 'vp09', zeros(6), u16(1), zeros(16), u16(w), u16(h), u32(0x480000), u32(0x480000), u32(0), u16(1), zeros(32), u16(24), [255, 255],
    h264 ? box('avcC', h264Header(desc)) : full('vpcC', 1, 0, [0, 40, 8 << 4 | 1 << 1 | (cs.fullRange ? 1 : 0), ...nclx, 0, 0]), box('colr', text('nclx'), ...nclx.map(u16), [cs.fullRange ? 128 : 0]));
  const flat = list => { const out = new Uint8Array(list.length * 4), v = new DataView(out.buffer); list.forEach((x, i) => v.setUint32(i * 4, x)); return out; };
  const keys = samples.flatMap((s, i) => s.key ? [i + 1] : []), size = samples.reduce((s, x) => s + x.data.length, 0);
  const moov = start => box('moov',
    full('mvhd', 0, 0, zeros(8), u32(scale), u32(length), u32(0x10000), u16(0x100), zeros(10), matrix, zeros(24), u32(2)),
    box('trak',
      full('tkhd', 0, 3, zeros(8), u32(1), u32(0), u32(length), zeros(16), matrix, u32(w * 65536), u32(h * 65536)),
      ...(late ? [box('edts', full('elst', 0, 0, u32(1), u32(length), u32(late * unit), u32(0x10000)))] : []),
      box('mdia',
        full('mdhd', 0, 0, zeros(8), u32(scale), u32(length), u16(0x55c4), u16(0)), full('hdlr', 0, 0, u32(0), text('vide'), zeros(12), text('Video'), [0]),
        box('minf', full('vmhd', 0, 1, zeros(8)), box('dinf', full('dref', 0, 0, u32(1), full('url ', 0, 1))),
          box('stbl', full('stsd', 0, 0, u32(1), entry), full('stts', 0, 0, u32(1), u32(n), u32(unit)),
            ...(shifted ? [full('ctts', 0, 0, u32(n), flat(samples.flatMap((s, i) => [1, (s.at - i + late) * unit])))] : []),
            full('stss', 0, 0, u32(keys.length), flat(keys)), full('stsc', 0, 0, u32(1), u32(1), u32(n), u32(1)), full('stsz', 0, 0, u32(0), u32(n), flat(samples.map(s => s.data.length))), full('stco', 0, 0, u32(1), u32(start)))))));
  const ftyp = box('ftyp', text('isom'), u32(512), text('isomiso2mp41')), head = ftyp.length + moov(0).length + 8;
  return [ftyp, moov(head), join([u32(size + 8), text('mdat')]), ...samples.map(s => s.data)];
}

// ---- GIF: one palette for the whole film, made from sample pictures, and only what changed in each frame
function makePalette(pictures, fixed) {
  const count = new Float64Array(32768);
  for (const p of pictures) for (let i = 0; i < p.length; i += 4) count[(p[i] >> 3) << 10 | (p[i + 1] >> 3) << 5 | p[i + 2] >> 3]++;
  const all = []; count.forEach((c, k) => { if (c) all.push({ c: Math.sqrt(c), v: [k >> 10, k >> 5 & 31, k & 31] }); });
  const measure = list => { let best = 0, axis = 0; for (let a = 0; a < 3; a++) { let lo = 31, hi = 0; for (const x of list) { lo = Math.min(lo, x.v[a]); hi = Math.max(hi, x.v[a]); } if ((hi - lo) * [0.8, 1, 0.6][a] > best) { best = (hi - lo) * [0.8, 1, 0.6][a]; axis = a; } } return { list, axis, score: best * Math.sqrt(list.reduce((s, x) => s + x.c, 0)) }; };
  const boxes = [measure(all)], want = 255 - fixed.length;
  while (boxes.length < want) {
    const b = boxes.reduce((x, y) => y.score > x.score ? y : x); if (!b.score) break;
    b.list.sort((x, y) => x.v[b.axis] - y.v[b.axis]); const half = b.list.reduce((s, x) => s + x.c, 0) / 2; let sum = 0, cut = 0; while (cut < b.list.length - 1 && (sum += b.list[cut].c) < half) cut++;
    cut = Math.max(1, cut); boxes.splice(boxes.indexOf(b), 1, measure(b.list.slice(0, cut)), measure(b.list.slice(cut)));
  }
  return [...fixed, ...boxes.map(b => { const w = b.list.reduce((s, x) => s + x.c, 0); return [0, 1, 2].map(a => Math.min(255, Math.round(b.list.reduce((s, x) => s + x.v[a] * x.c, 0) / w * 8.23))); })];
}
function lzw(px, out) {  // 8 bits per pixel
  const table = new Uint16Array(4096 * 256); let block = [], bits = 0, held = 0, size = 9, next = 258;
  const byte = b => { block.push(b); if (block.length === 255) { out.push(255, block); block = []; } };
  const put = code => { held |= code << bits; bits += size; while (bits >= 8) { byte(held & 255); held >>>= 8; bits -= 8; } };
  out.push(8); put(256); let cur = px[0];
  for (let i = 1; i < px.length; i++) {
    const key = cur << 8 | px[i], known = table[key];
    if (known) { cur = known; continue; }
    put(cur);
    if (next < 4096) { table[key] = next++; if (next > 1 << size && size < 12) size++; } else { put(256); table.fill(0); next = 258; size = 9; }
    cur = px[i];
  }
  put(cur); if (next === 1 << size && size < 12) size++; put(257); if (bits) byte(held & 255); if (block.length) out.push(block.length, block); out.push(0);
}
function gif(w, h, fps, palette) {
  const le = v => [v & 255, v >> 8 & 255], CLEAR = 255, delay = Math.round(100 / fps), near = new Int16Array(32768).fill(-1), parts = []; let last = null, bytes = 0, waiting = null;
  const push = list => { const p = join(list.map(x => typeof x === 'number' ? [x] : x)); parts.push(p); bytes += p.length; };
  push([text('GIF89a'), le(w), le(h), 0xf7, 0, 0, Array.from({ length: 256 }, (_, i) => palette[i] || [0, 0, 0]).flat(), [0x21, 0xff, 11], text('NETSCAPE2.0'), [3, 1, 0, 0, 0]]);
  const find = k => { const r = (k >> 10) * 8.23, g = (k >> 5 & 31) * 8.23, b = (k & 31) * 8.23; let best = 1e9, at = 0; palette.forEach((c, i) => { const d = 3 * (c[0] - r) ** 2 + 5 * (c[1] - g) ** 2 + 2 * (c[2] - b) ** 2; if (d < best) { best = d; at = i; } }); return near[k] = at; };
  const write = () => { if (!waiting) return; const { x, y, bw, bh, px, time } = waiting, out = [[0x21, 0xf9, 4, 5], le(time), CLEAR, 0, 0x2c, le(x), le(y), le(bw), le(bh), 0]; lzw(px, out); push(out); waiting = null; };
  return {
    get bytes() { return bytes; }, type: 'image/gif', name: 'gif',
    async add(canvas) {
      const d = canvas.getContext('2d').getImageData(0, 0, w, h).data, now = new Uint8Array(w * h); let x0 = w, x1 = -1, y0 = h, y1 = -1;
      for (let i = 0, j = 0; j < now.length; i += 4, j++) {
        const k = (d[i] >> 3) << 10 | (d[i + 1] >> 3) << 5 | d[i + 2] >> 3, v = near[k] < 0 ? find(k) : near[k]; now[j] = v;
        if (!last || last[j] !== v) { const x = j % w, y = (j - x) / w; if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y; }
      }
      if (x1 < 0) { if (waiting) waiting.time += delay; return; }  // nothing moved: show the last picture longer
      write();
      const bw = x1 - x0 + 1, bh = y1 - y0 + 1, px = new Uint8Array(bw * bh);
      for (let y = 0, o = 0; y < bh; y++) for (let x = 0, j = (y0 + y) * w + x0; x < bw; x++, j++, o++) px[o] = last && last[j] === now[j] ? CLEAR : now[j];
      waiting = { x: x0, y: y0, bw, bh, px, time: delay }; last = now;
    },
    async finish() { write(); push([0x3b]); return new Blob(parts, { type: 'image/gif' }); },
    stop() {},
  };
}
window.Encode = { mp4, gif, makePalette };
}
