"""Reading Natural Earth shapefile zips with nothing but the standard library."""
import struct, zipfile


def records(raw, name):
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
