"""Rebuild data/lines.js (roads, rivers, borders, lakes, towns) from Natural Earth shapefile zips.
Usage: python3 -I tools/build_map.py RAW_DIR"""
import base64, json, pathlib, struct, sys, zipfile
raw = pathlib.Path(sys.argv[1]); out = pathlib.Path(__file__).resolve().parent.parent / 'data'
UNIT = 0.002  # degrees per step, about 200 m


def records(name):
    z = zipfile.ZipFile(raw / f'{name}.zip'); shp, dbf = z.read(f'{name}.shp'), z.read(f'{name}.dbf')
    n, head, size = struct.unpack('<IHH', dbf[4:12]); fields, p, off = [], 32, 1
    while dbf[p] != 13:
        fields.append((dbf[p:p + 11].split(b'\0')[0].decode().lower(), off, dbf[p + 16])); off += dbf[p + 16]; p += 32
    pos = 100
    for i in range(n):
        length = struct.unpack('>I', shp[pos + 4:pos + 8])[0] * 2; body = shp[pos + 8:pos + 8 + length]; pos += 8 + length
        row = dbf[head + i * size:head + (i + 1) * size]
        attr = {k: row[o:o + w].decode('utf8', 'replace').strip(' \0') for k, o, w in fields}
        if struct.unpack('<i', body[:4])[0] == 0: continue
        parts, points = struct.unpack('<ii', body[36:44]); starts = list(struct.unpack(f'<{parts}i', body[44:44 + 4 * parts])) + [points]
        xy = struct.unpack(f'<{points * 2}d', body[44 + 4 * parts:44 + 4 * parts + 16 * points])
        yield attr, [[(xy[2 * k], xy[2 * k + 1]) for k in range(a, b)] for a, b in zip(starts, starts[1:])]


def simplify(p, tol):
    keep, stack = {0, len(p) - 1}, [(0, len(p) - 1)]
    while stack:
        a, b = stack.pop(); (x0, y0), (x1, y1) = p[a], p[b]; dx, dy = x1 - x0, y1 - y0; L = dx * dx + dy * dy; best, far = tol * tol, None
        for i in range(a + 1, b):
            t = max(0, min(1, ((p[i][0] - x0) * dx + (p[i][1] - y0) * dy) / L)) if L else 0
            d = (p[i][0] - x0 - t * dx) ** 2 + (p[i][1] - y0 - t * dy) ** 2
            if d > best: best, far = d, i
        if far: keep.add(far); stack += [(a, far), (far, b)]
    return [p[i] for i in sorted(keep)]


def pack(lines):
    buf, px, py = bytearray(), 0, 0
    def put(v):
        v = v * 2 if v >= 0 else -v * 2 - 1
        while v > 127: buf.append(v & 127 | 128); v >>= 7
        buf.append(v)
    for line in sorted(lines, key=lambda l: (round(l[0][0] / 5), l[0][1])):
        q = [(round(x / UNIT), round(y / UNIT)) for x, y in line]; put(len(q))
        for x, y in q: put(x - px); put(y - py); px, py = x, y
    return base64.b64encode(buf).decode()


area = lambda r: sum(a[0] * b[1] - b[0] * a[1] for a, b in zip(r, r[1:])) / 2
num = lambda a, k, d=9: float(a.get(k) or d)
result = {'unit': UNIT}
def lines(name, key, rank, levels, tol):
    groups = [[] for _ in levels]
    for a, parts in records(name):
        r = rank(a); g = next((i for i, top in enumerate(levels) if r <= top), None)
        if g is not None: groups[g] += [simplify(p, tol) for p in parts if len(p) > 1]
    result[key] = [pack(g) for g in groups]; print(key, [(len(g), sum(map(len, g))) for g in groups])
def shapes(name, key, tol, smallest):  # outer rings only
    rings = [simplify(p, tol) for _, parts in records(name) for p in parts if -area(p) > smallest]
    rings = [r for r in rings if len(r) > 3]; result[key] = pack(rings); print(key, len(rings), sum(map(len, rings)))
lines('ne_10m_roads', 'roads', lambda a: 99 if 'erry' in a.get('type', '') or 'erry' in a.get('featurecla', '') else num(a, 'scalerank'), (4, 6, 8), 0.004)
lines('ne_10m_rivers_lake_centerlines', 'rivers', lambda a: num(a, 'scalerank'), (4, 7), 0.004)
lines('ne_10m_admin_0_boundary_lines_land', 'borders', lambda a: 0, (0,), 0.003)
shapes('ne_10m_lakes', 'lakes', 0.004, 0.004)
shapes('ne_10m_urban_areas', 'towns', 0.006, 0.0025)
(out / 'lines.js').write_text('window.LINES=' + json.dumps(result, separators=(',', ':')) + ';\n'); print((out / 'lines.js').stat().st_size)
