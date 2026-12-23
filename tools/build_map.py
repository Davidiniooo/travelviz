"""Rebuild data/lines.js (roads, rivers, borders, country outlines) from Natural Earth shapefile zips.
Usage: python3 tools/build_map.py RAW_DIR"""
import base64, json, pathlib, sys
from shapes import records, simplify
raw = pathlib.Path(sys.argv[1]); out = pathlib.Path(__file__).resolve().parent.parent / 'data'
UNIT = 0.002  # degrees per step, about 200 m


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


num = lambda a, k, d=9: float(a.get(k) or d)
result = {'unit': UNIT}
def lines(names, key, rank, levels, tol):
    groups = [[] for _ in levels]
    for a, parts in [r for n in names for r in records(raw, n)]:
        r = rank(a); g = next((i for i, top in enumerate(levels) if r <= top), None)
        if g is not None: groups[g] += [simplify(p, tol) for p in parts if len(p) > 1]
    result[key] = [pack(g) for g in groups]; print(key, [(len(g), sum(map(len, g))) for g in groups])
lines(['ne_10m_roads'], 'roads', lambda a: 99 if 'erry' in a.get('type', '') or 'erry' in a.get('featurecla', '') else num(a, 'scalerank'), (4, 6, 8), 0.003)
lines(['ne_10m_rivers_lake_centerlines', 'ne_10m_rivers_europe'], 'rivers', lambda a: num(a, 'scalerank'), (4, 7, 12), 0.003)
lines(['ne_10m_admin_0_boundary_lines_land'], 'borders', lambda a: 0, (0,), 0.003)
# Exact outlines, so visited countries are coloured right up to the coast
result['lands'] = {a['name']: pack([simplify(p, 0.002) for p in parts if sum((b[0] - c[0]) * (b[1] + c[1]) for b, c in zip(p, p[1:])) <= 0 and max(q[0] for q in p) - min(q[0] for q in p) > 0.01]) for a, parts in records(raw, 'ne_10m_admin_0_countries')}
(out / 'lines.js').write_text('window.LINES=' + json.dumps(result, separators=(',', ':')) + ';\n'); print((out / 'lines.js').stat().st_size)
