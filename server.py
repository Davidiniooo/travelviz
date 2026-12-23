#!/usr/bin/env python3
"""Serves the Travel animator and, optionally, caches OpenStreetMap tiles on this machine.

    python3 server.py [PORT]

The tile cache follows https://operations.osmfoundation.org/policies/tiles/ :
  - only tiles that someone is looking at are fetched; there is no bulk or offline download, and must not be
  - tiles are kept until OSM's own expiry time (7 days if none is given), then revalidated, not re-downloaded
  - a caching server must say who runs it, so the cache is only on when OSM_CONTACT is set, or a file
    called .osm-contact holds an email or web address. Otherwise browsers load the tiles from OSM directly
    and keep them in their own cache.

TILE_URL switches to another tile server, TILE_CREDIT its credit line, TILE_CACHE the cache folder.
"""
import email.utils, json, os, pathlib, re, sys, tempfile, threading, time, urllib.error, urllib.parse, urllib.request
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer

ROOT = pathlib.Path(__file__).resolve().parent
PUBLIC = re.compile(r'^/(index\.html|style\.css|(js|data|vendor)/[\w.-]+|data/(relief|satellite)/[\w-]+\.jpg)?$')
TILE = re.compile(r'^/tiles/(\d{1,2})/(\d{1,6})/(\d{1,6})\.png$')
MAX_ZOOM, WEEK, CACHE_LIMIT = 12, 7 * 86400, 500 * 2**20
TILE_URL = os.environ.get('TILE_URL', 'https://tile.openstreetmap.org/{z}/{x}/{y}.png')
CREDIT = os.environ.get('TILE_CREDIT', '')
CACHE = pathlib.Path(os.environ.get('TILE_CACHE') or pathlib.Path(os.environ.get('XDG_CACHE_HOME') or pathlib.Path.home() / '.cache') / 'travel-animator' / 'tiles')


def contact():
    value = os.environ.get('OSM_CONTACT', '')
    if not value and (ROOT / '.osm-contact').is_file():
        value = (ROOT / '.osm-contact').read_text()
    return re.sub(r'[^\x21-\x7e]+', ' ', value).strip()[:200]


CONTACT = contact()


class TileCache:
    def __init__(self):
        self.slots = threading.Semaphore(4)      # stay gentle on the tile server
        self.guard, self.busy = threading.Lock(), {}
        self.pause_until = 0

    def get(self, z, x, y, referer):
        """Returns (png bytes, seconds it stays fresh) or None."""
        path = CACHE / str(z) / str(x) / f'{y}.png'
        with self.guard:
            entry = self.busy.setdefault(path, [threading.Lock(), 0]); entry[1] += 1
        try:
            with entry[0]:                       # one request per tile, however many viewers ask
                return self._get(path, z, x, y, referer)
        finally:
            with self.guard:
                entry[1] -= 1
                if not entry[1]:
                    self.busy.pop(path, None)

    def _get(self, path, z, x, y, referer):
        meta_path, body, meta = path.with_suffix('.json'), None, {}
        try:
            body, meta = path.read_bytes(), json.loads(meta_path.read_text())
        except (OSError, ValueError):
            body = None
        now = time.time()
        if body and meta.get('expires', 0) > now:
            return body, meta['expires'] - now
        if now < self.pause_until:
            return (body, 60) if body else None
        headers = {'User-Agent': f'TravelAnimator/0.2 (contact: {CONTACT})'}
        if referer:
            headers['Referer'] = referer
        if body and meta.get('etag'):
            headers['If-None-Match'] = meta['etag']
        if body and meta.get('modified'):
            headers['If-Modified-Since'] = meta['modified']
        url = TILE_URL.format(z=z, x=x, y=y)
        try:
            with self.slots, urllib.request.urlopen(urllib.request.Request(url, headers=headers), timeout=20) as r:
                body, info = r.read(2**21), r.headers
            if not body.startswith((b'\x89PNG', b'\xff\xd8', b'RIFF')):
                return None
        except urllib.error.HTTPError as e:
            if e.code == 304 and body:
                info = e.headers
            else:
                if e.code in (403, 418, 429) or e.code >= 500:
                    wait = e.headers.get('Retry-After', '')
                    self.pause_until = now + (min(int(wait), 3600) if wait.isdigit() else 120)
                    print(f'Tile server answered {e.code}, pausing requests', file=sys.stderr)
                return (body, 60) if body else None
        except OSError as e:
            print(f'Tile server unreachable: {e}', file=sys.stderr)
            self.pause_until = now + 15
            return (body, 60) if body else None
        life = lifetime(info)
        meta = {'expires': now + life, 'etag': info.get('ETag') or meta.get('etag'), 'modified': info.get('Last-Modified') or meta.get('modified')}
        path.parent.mkdir(parents=True, exist_ok=True)
        write(path, body); write(meta_path, json.dumps(meta).encode())
        return body, life


def lifetime(info):
    age = re.search(r'max-age=(\d+)', info.get('Cache-Control', ''))
    if age:
        spent = info.get('Age', '0')
        return max(60, int(age[1]) - (int(spent) if spent.isdigit() else 0))
    try:
        return max(60, email.utils.parsedate_to_datetime(info['Expires']).timestamp() - time.time())
    except (KeyError, TypeError, ValueError):
        return WEEK


def write(path, data):
    fd, tmp = tempfile.mkstemp(dir=path.parent)
    with os.fdopen(fd, 'wb') as f:
        f.write(data)
    os.replace(tmp, path)


def trim_cache():
    """Drop the oldest tiles once the cache passes its limit."""
    files = sorted(((p.stat().st_mtime, p.stat().st_size, p) for p in CACHE.glob('*/*/*.png')), reverse=True)
    total = 0
    for _, size, path in files:
        total += size
        if total > CACHE_LIMIT:
            path.unlink(missing_ok=True); path.with_suffix('.json').unlink(missing_ok=True)


tiles = TileCache()


class Handler(SimpleHTTPRequestHandler):
    def __init__(self, *args, **kw):
        super().__init__(*args, directory=str(ROOT), **kw)

    def do_GET(self):
        path = urllib.parse.urlsplit(self.path).path
        if path == '/tiles/config.json':
            url = 'tiles/{z}/{x}/{y}.png' if CONTACT else TILE_URL
            return self.reply(200, 'application/json', json.dumps({'url': url, 'maxZoom': MAX_ZOOM, 'credit': CREDIT, 'cached': bool(CONTACT)}).encode(), 'no-store')
        m = TILE.match(path)
        if m:
            return self.tile(*map(int, m.groups()))
        if not PUBLIC.match(path):               # keeps .git, notes and settings private
            return self.send_error(404)
        super().do_GET()

    def do_HEAD(self):
        if PUBLIC.match(urllib.parse.urlsplit(self.path).path):
            super().do_HEAD()
        else:
            self.send_error(404)

    def tile(self, z, x, y):
        referer = self.headers.get('Referer', '')
        if not CONTACT or z > MAX_ZOOM or x >= 2**z or y >= 2**z:
            return self.send_error(404)
        if urllib.parse.urlsplit(referer).netloc != self.headers.get('Host'):
            return self.send_error(403, 'These tiles are only for the Travel animator')
        found = tiles.get(z, x, y, referer)
        if not found:
            return self.send_error(503, 'Tile not available')
        self.reply(200, 'image/png', found[0], f'max-age={int(found[1])}')

    def reply(self, code, kind, body, cache):
        self.send_response(code)
        for k, v in (('Content-Type', kind), ('Content-Length', str(len(body))), ('Cache-Control', cache)):
            self.send_header(k, v)
        self.end_headers()
        self.wfile.write(body)

    def end_headers(self):
        if self.path.split('?')[0].endswith(('/', '.html', '.js', '.css')):
            self.send_header('Cache-Control', 'no-cache')   # pick up a git pull right away
        super().end_headers()

    def log_message(self, *args):
        pass


if __name__ == '__main__':
    if CONTACT and CACHE.is_dir():
        trim_cache()
    server = ThreadingHTTPServer((os.environ.get('HOST', '0.0.0.0'), int(sys.argv[1]) if len(sys.argv) > 1 else 8090), Handler)
    print('Map tiles: ' + (f'cached in {CACHE}' if CONTACT else 'loaded by the browser. To cache them on this machine, put your email or website in .osm-contact'), flush=True)
    try:
        server.serve_forever()
    except KeyboardInterrupt:
        pass
