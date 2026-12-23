"""Render the zoomable Relief landscape into data/relief/ from elevation, land colours and outlines.
Usage: python3 tools/build_relief.py RAW_DIR [COUNTRY ...]   (called by get_maps.py)

Pieces are 1024 px squares of the Mercator map: Z-X-Y.jpg covers 4 x 4 elevation tiles of zoom level Z. The whole
world exists at level 6; the chosen countries go on to level 9, about 200 m per pixel in central Europe."""
import array, gc, json, math, mmap, multiprocessing, pathlib, sys
from PIL import Image, ImageChops, ImageDraw, ImageMath
from shapes import records
Image.MAX_IMAGE_PIXELS = None
WORLD, FINEST, SIDE, M = 6, 9, 1024, 24  # M: margin around a piece, so shading runs on across its edges
OUT = pathlib.Path(__file__).resolve().parent.parent / 'data' / 'relief'
SHALLOW, DEEP, LAKE, TOWN, HIGH = (158, 196, 214), (104, 150, 182), (120, 172, 204), (206, 190, 180), (222, 205, 165)
calc = getattr(ImageMath, 'unsafe_eval', None) or ImageMath.eval

mx = lambda lon: (lon + 180) / 360
my = lambda lat: 0.5 - math.asinh(math.tan(math.radians(max(-85.0511, min(85.0511, lat))))) / math.tau
lat_of = lambda y: math.degrees(math.atan(math.sinh(math.pi * (1 - 2 * y))))


def shapes(raw, name, keep=lambda a: True):
    """Rings in map units (0 to 1), each with its box; holes are told apart by their direction.
    Points sit in flat arrays: as Python tuples the towns alone would take over a gigabyte."""
    out = []
    for a, rings in records(raw, name):
        if not keep(a): continue
        for r in rings:
            xs, ys = [mx(q[0]) for q in r], [my(q[1]) for q in r]; p = array.array('d', bytes(16 * len(r))); p[::2], p[1::2] = array.array('d', xs), array.array('d', ys)
            hole = sum((b[0] - c[0]) * (b[1] + c[1]) for b, c in zip(r, r[1:])) > 0
            out.append((min(xs), min(ys), max(xs), max(ys), p, hole))
    return out


def touched(z, rings, box=None):
    """Tiles of a zoom level that the rings touch."""
    n, k = 2 ** z, 4; im = Image.new('L', (n * k, n * k)); d = ImageDraw.Draw(im)
    for r in rings: d.polygon([v * n * k for v in r[4]], fill=255, outline=255)
    if box:
        w, s, e, t = box; m = Image.new('L', im.size); ImageDraw.Draw(m).rectangle((mx(w) * n * k, my(t) * n * k, mx(e) * n * k, my(s) * n * k), fill=255); im = ImageChops.multiply(im, m)
    data = im.reduce(k).point(lambda v: 255 if v else 0).tobytes()
    return {(i % n, i // n) for i, v in enumerate(data) if v}


EUROPE = (-25, 34, 45, 72)  # keeps overseas parts and the Urals out


def children(x, y):
    return [(2 * x + i, 2 * y + j) for i in (0, 1) for j in (0, 1)]


def covered(tiles, z, t):  # can this tile be averaged from finer ones?
    return z < FINEST and t not in tiles[z] and all(c in tiles[z + 1] or covered(tiles, z + 1, c) for c in children(*t))


def plan(raw, names):
    """Which pieces to render, and which elevation tiles that takes: ({z: pieces}, {z: tiles})."""
    land = shapes(raw, 'ne_10m_admin_0_countries'); known = {a['name'].lower(): a['name'] for a, _ in records(raw, 'ne_10m_admin_0_countries')}
    pieces, tiles, ground = {}, {4: {(x, y) for x in range(16) for y in range(16)}}, {}
    groups = []
    for name in names:
        if name.lower() == 'europe': groups.append((shapes(raw, 'ne_10m_admin_0_countries', lambda a: a['continent'] == 'Europe' and a['name'] != 'Russia'), EUROPE))
        elif name.lower() in known: groups.append((shapes(raw, 'ne_10m_admin_0_countries', lambda a, n=name.lower(): a['name'].lower() == n), None))
        else: sys.exit(f'I don\'t know the country "{name}". Please use its English name, for example Japan or "New Zealand".')
    for z in range(WORLD, FINEST + 1):
        ground[z] = touched(z, land)
        want = ground[z] if z == WORLD else set().union(*[touched(z, g, box) for g, box in groups])
        pieces[z] = {(x // 4, y // 4) for x, y in want}
        tiles[z] = {(x % 2 ** z, y) for px, py in pieces[z] for x in range(px * 4 - 1, px * 4 + 5) for y in range(py * 4 - 1, py * 4 + 5)} & ground[z]
    for z in range(FINEST - 1, WORLD, -1):  # what the finer level covers completely is averaged from there instead
        tiles[z] = {t for t in tiles[z] if any(c in ground[z + 1] and c not in tiles[z + 1] and not covered(tiles, z + 1, c) for c in children(*t))}
    return pieces, tiles


def tile(raw, z, x, y):
    """One elevation tile in metres, averaged from finer ones where it wasn't downloaded; None is open sea."""
    p = raw / 'dem' / f'{z}-{x}-{y}.png'
    if p.exists():
        r, g, b = Image.open(p).convert('RGB').split()
        return calc('float(r)*256+float(g)+float(b)/256-32768', r=r, g=g, b=b)
    if not WORLD < z < FINEST: return None
    parts = [tile(raw, z + 1, *c) for c in children(x, y)]
    if not any(parts): return None
    im = Image.new('F', (512, 512))
    for q, at in zip(parts, ((0, 0), (0, 256), (256, 0), (256, 256))):
        if q: im.paste(q, at)
    return im.resize((256, 256), Image.Resampling.BOX)


def heights(raw, z, x0, y0, w, h, margin):
    """Elevation for w x h tiles in one float image."""
    im = Image.new('F', (w * 256 + 2 * margin, h * 256 + 2 * margin)); e = 1 if margin else 0
    for x in range(x0 - e, x0 + w + e):
        for y in range(y0 - e, y0 + h + e):
            t = tile(raw, z, x % 2 ** z, y)
            if t: im.paste(t, ((x - x0) * 256 + margin, (y - y0) * 256 + margin))
    if z > 7:  # the European source comes in 5 degree sheets with a visible edge: bridge it
        n, (W, H) = 256 * 2 ** z, im.size
        for deg in range(-180, 181, 5):
            c = round(mx(deg) * n) - x0 * 256 + margin
            if 4 <= c < W - 5: bridge(im, (c - 4, 0, c - 3, H), (c + 4, 0, c + 5, H), (c - 4, 0, c + 5, H), (2, H))
            c = round(my(deg) * n) - y0 * 256 + margin if abs(deg) < 85 else -1
            if 4 <= c < H - 5: bridge(im, (0, c - 4, W, c - 3), (0, c + 4, W, c + 5), (0, c - 4, W, c + 5), (W, 2))
    return im


def bridge(im, a, b, gap, size):
    two = Image.new('F', size); two.paste(im.crop(a), (0, 0)); two.paste(im.crop(b), (size[0] - (a[2] - a[0]), size[1] - (a[3] - a[1])))
    im.paste(two.resize((gap[2] - gap[0], gap[3] - gap[1]), Image.Resampling.BILINEAR), gap[:2])


def gradient(e):
    w, h = e.size; at = lambda dx, dy: e.crop((1 + dx, 1 + dy, w - 1 + dx, h - 1 + dy))
    return calc('a-b', a=at(1, 0), b=at(-1, 0)), calc('a-b', a=at(0, 1), b=at(0, -1))


class Colours:
    """Rows of the 700 MB land colour TIFF, read straight from disk instead of loading it whole."""
    def __init__(self, tif):
        im = Image.open(tif); self.w, self.h = im.size; strips = im.tile
        assert strips[0][0] == 'raw' and im.mode == 'RGB'
        self.start = strips[0][2]; row = self.w * 3
        assert all(t[2] == self.start + t[1][1] * row for t in strips)
        self.file = open(tif, 'rb'); self.map = mmap.mmap(self.file.fileno(), 0, access=mmap.ACCESS_READ)

    def cut(self, x, y, s):  # a square of the Mercator map (0 to 1), as a SIDE px picture
        row, px = self.w * 3, self.w / 360; top, bottom = (90 - lat_of(y)) * px, (90 - lat_of(y + s)) * px
        a, b = max(0, int(top) - 4), min(self.h, int(bottom) + 5); left, right = x * self.w, (x + s) * self.w
        im = Image.frombytes('RGB', (self.w, b - a), self.map[self.start + a * row:self.start + b * row]).crop((int(left) - 4, 0, int(right) + 5, b - a)); left0 = int(left) - 4
        if left0 < 0 or right + 5 > self.w: ImageDraw.Draw(im)  # past the date line stays black, then:
        if left0 < 0: im.paste(im.crop((-left0, 0, -left0 + 1, b - a)).resize((-left0, b - a)), (0, 0))
        over = int(right) + 5 - self.w
        if over > 0: im.paste(im.crop((im.width - over - 1, 0, im.width - over, b - a)).resize((over, b - a)), (im.width - over, 0))
        mesh, step = [], 32
        for i in range(0, SIDE, step):
            t, u = ((90 - lat_of(y + s * k / SIDE)) * px - a for k in (i, i + step)); l, r = left - left0, right - left0
            mesh.append(((0, i, SIDE, i + step), (l, t, l, u, r, u, r, t)))
        return im.transform((SIDE, SIDE), Image.Transform.MESH, mesh, Image.Resampling.BICUBIC)


def mask(rings, x, y, s, start=0, outer=255, scale=2):
    """Antialiased picture of the rings within a square of the map."""
    im = Image.new('L', (SIDE * scale, SIDE * scale), start); d = ImageDraw.Draw(im); k = SIDE * scale / s; any_ = False
    for x0, y0, x1, y1, p, hole in rings:
        if x1 < x or x0 > x + s or y1 < y or y0 > y + s or (max(x1 - x0, y1 - y0) * k < 1): continue
        q = [0.0] * len(p); q[::2], q[1::2] = [(v - x) * k for v in p[::2]], [(v - y) * k for v in p[1::2]]
        d.polygon(q, fill=(255 - outer if hole else outer)); any_ = True
    return im.reduce(scale) if any_ else None


def shade(e, z, lat):
    """Light from the north-west: broad shapes from the smoothed terrain, plus the fine detail."""
    metres = 40075017 * math.cos(math.radians(lat)) / (256 * 2 ** z); w, h = e.size
    lift = {6: 7.5, 7: 5.5, 8: 4, 9: 3}[z] / (2 * metres)
    smooth = e.resize((w // 8, h // 8), Image.Resampling.BOX).resize((w, h), Image.Resampling.BICUBIC)
    (gx, gy), (bx, by) = gradient(e), gradient(smooth)
    # Lambert shading, 1 on level ground
    s = calc('((gx*.5+bx*.9+gy*.5+by*.9)*k*.5 + .7071) / (1+((gx*.5+bx*.9)*k)**2+((gy*.5+by*.9)*k)**2)**.5 / .7071', gx=gx, gy=gy, bx=bx, by=by, k=lift)
    c = M - 1
    return s.crop((c, c, c + SIDE, c + SIDE))


def to_l(expr, **kw):
    return calc(f'convert(min(max({expr},0),255),"L")', **kw)


def tint(pairs, t):  # a colour ramp by a 0..1 float image
    return Image.merge('RGB', [to_l(f'{a}+({b}-{a})*t', t=t) for a, b in zip(*pairs)])


def sea(depths, x, y, s):
    n = depths.width; d = depths.resize((SIDE, SIDE), Image.Resampling.BICUBIC, box=(x * n, y * n, (x + s) * n, (y + s) * n))
    return tint((SHALLOW, DEEP), calc('(min(max(-d,0),5000)/5000)**.5', d=d))


def piece(job):
    try:
        return render(job)
    finally:
        gc.collect()  # Pillow's image maths leaves reference cycles that hold on to about 100 MB per piece


def render(job):
    z, px, py = job; s = 4 / 2 ** z; x, y = px * s, py * s
    ground = mask(G['land'], x, y, s)
    if ground is None: return None
    im = G['colours'].cut(x, y, s); e = heights(G['raw'], z, px * 4, py * 4, 4, 4, M); light = shade(e, z, lat_of(y + s / 2))
    im.paste(HIGH, mask=to_l('(e-250)/1800*110', e=e.crop((M, M, M + SIDE, M + SIDE))).point(lambda v: min(v, 90)))  # higher ground turns warmer
    im = ImageChops.multiply(im, Image.merge('RGB', [to_l(f'255-(1-s)*{k}', s=light) for k in (185, 172, 145)]))  # bluish shadows
    im = ImageChops.screen(im, to_l('(s-1)*150', s=light).convert('RGB'))
    if z >= 7 and (towns := mask(G['towns'], x, y, s)): im.paste(TOWN, mask=towns.point(lambda v: int(v * .6)))
    if lakes := mask(G['lakes'], x, y, s): im.paste(LAKE, mask=lakes)
    if ground.getextrema()[0] < 255: im = Image.composite(im, sea(G['depths'], x, y, s), ground)
    im.save(OUT / f'{z}-{px}-{py}.jpg', quality=88, optimize=True)
    return z, px, py


def world_picture(done):
    """The whole globe in one 4096 x 2048 picture, from the level 6 pieces."""
    big = Image.new('RGB', (4096, 4096)); n = 2 ** WORLD // 4
    big.paste(sea(G['depths'], 0, 0, 1).resize((4096, 4096), Image.Resampling.BICUBIC), (0, 0))
    for z, x, y in done:
        if z == WORLD: big.paste(Image.open(OUT / f'{z}-{x}-{y}.jpg').resize((4096 // n, 4096 // n), Image.Resampling.LANCZOS), (x * 4096 // n, y * 4096 // n))
    mesh = [((0, i, 4096, i + 4), (0, a, 0, b, 4096, b, 4096, a)) for i in range(0, 2048, 4) for a, b in [[min(4095.5, max(.5, my(90 - k * 180 / 2048) * 4096)) for k in (i, i + 4)]]]
    big.transform((4096, 2048), Image.Transform.MESH, mesh, Image.Resampling.BICUBIC).save(OUT / 'world.jpg', quality=90)


G = {}


def build(raw, names, only=None):
    OUT.mkdir(parents=True, exist_ok=True)
    pieces, _ = plan(raw, names)
    G.update(raw=raw, land=shapes(raw, 'ne_10m_admin_0_countries'), lakes=shapes(raw, 'ne_10m_lakes') + shapes(raw, 'ne_10m_lakes_europe'), towns=shapes(raw, 'ne_10m_urban_areas'),
             depths=heights(raw, 4, 0, 0, 16, 16, 0), colours=Colours(raw / 'NE2_HR_LC.tif'))
    G['land'] = [r[:5] + (False,) for r in G['land']]  # holes in a country are other countries
    jobs = only or [(z, x, y) for z in pieces for x, y in sorted(pieces[z])]; done = []
    with multiprocessing.get_context('fork').Pool(min(2, multiprocessing.cpu_count())) as pool:
        for i, r in enumerate(pool.imap_unordered(piece, jobs, 4), 1):
            if r: done.append(r)
            if i % 25 == 0 or i == len(jobs): print(f'  {i} of {len(jobs)} pieces', flush=True)
    if only: return
    world_picture(done)
    keep = {f'{z}-{x}-{y}.jpg' for z, x, y in done} | {'world.jpg'}
    for p in OUT.iterdir():
        if p.name not in keep: p.unlink()
    levels = {z: sorted(x * 1000 + y for q, x, y in done if q == z) for z in range(WORLD, FINEST + 1)}
    (OUT.parent / 'relief.js').write_text('window.RELIEF=' + json.dumps(levels, separators=(',', ':')) + ';\n')


if __name__ == '__main__':
    build(pathlib.Path(sys.argv[1]), sys.argv[2:] or ['Europe'])
