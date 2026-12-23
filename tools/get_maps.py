"""Downloads the map data and builds the files the app uses. Called by get-maps.sh.
Usage: python3 tools/get_maps.py [--force] [COUNTRY ...]

Sources: Natural Earth (public domain), and the Terrain Tiles open dataset on AWS for elevation
(https://registry.opendata.aws/terrain-tiles/), which is there for anyone to download."""
import concurrent.futures, http.client, json, pathlib, shutil, subprocess, sys, threading, time, urllib.request, zipfile
ROOT = pathlib.Path(__file__).resolve().parent.parent
DATA, TOOLS, RAW = ROOT / 'data', ROOT / 'tools', ROOT / '.maps-download'
VERSION = 3  # raise when the built files change, so an older set gets replaced
NE, AWS = 'https://naciscdn.org/naturalearth/10m/', 's3.amazonaws.com'
OUTLINES = ['cultural/ne_10m_roads', 'cultural/ne_10m_admin_0_boundary_lines_land', 'cultural/ne_10m_admin_0_countries', 'cultural/ne_10m_urban_areas',
            'physical/ne_10m_rivers_lake_centerlines', 'physical/ne_10m_rivers_europe', 'physical/ne_10m_lakes', 'physical/ne_10m_lakes_europe']
AGENT = {'User-Agent': 'TravelAnimator-setup/1.0'}
AGAIN = 'Run ./get-maps.sh again later, it continues where it stopped.'


def fetch(url):
    path = RAW / url.rsplit('/', 1)[1]
    if path.exists():
        return path
    part = path.with_name(path.name + '.part')
    for attempt in range(4):  # picks up where a broken download stopped
        have = part.stat().st_size if part.exists() else 0
        request = urllib.request.Request(url, headers={**AGENT, **({'Range': f'bytes={have}-'} if have else {})})
        try:
            with urllib.request.urlopen(request, timeout=30) as r:
                if r.status != 206:
                    have = 0
                total, shown = have + int(r.headers.get('Content-Length') or 0), 0
                with part.open('ab' if have else 'wb') as f:
                    while block := r.read(1 << 18):
                        f.write(block); have += len(block)
                        if time.time() - shown > 1:
                            shown = time.time(); progress(f'{path.name}: {have / 2**20:.0f} of {total / 2**20:.0f} MB')
            if total and have < total:
                raise OSError('connection closed early')
            progress(f'{path.name}: {have / 2**20:.0f} MB'); print()
            if not zipfile.is_zipfile(part):
                part.unlink(); raise OSError('not a valid zip file')
            part.rename(path)
            return path
        except (OSError, http.client.HTTPException) as e:
            print(f'\n  {e}' + (', trying again' if attempt < 3 else ''))
            time.sleep(2 * attempt)
    sys.exit(f'Could not download {url}\n{AGAIN}')


def fetch_tiles(tiles):
    """Elevation tiles, sixteen at a time over connections that stay open."""
    folder = RAW / 'dem'; folder.mkdir(exist_ok=True); here = threading.local()
    jobs = [t for t in tiles if not (folder / '{}-{}-{}.png'.format(*t)).exists()]; size = done = shown = 0

    def get(t):
        for attempt in range(5):
            try:
                if not getattr(here, 'link', None):
                    here.link = http.client.HTTPSConnection(AWS, timeout=20)
                here.link.request('GET', '/elevation-tiles-prod/terrarium/{}/{}/{}.png'.format(*t), headers=AGENT)
                r = here.link.getresponse(); body = r.read()
                if r.status != 200 or body[:4] != b'\x89PNG':
                    raise OSError(f'answer {r.status}')
                part = folder / '{}-{}-{}.part'.format(*t); part.write_bytes(body); part.rename(part.with_suffix('.png'))
                return len(body)
            except (OSError, http.client.HTTPException):
                here.link = None; time.sleep(attempt * 1.5)
        raise OSError('Could not download the elevation data')

    pool = concurrent.futures.ThreadPoolExecutor(16)
    try:
        for n in pool.map(get, jobs):
            size += n; done += 1
            if time.time() - shown > 1 or done == len(jobs):
                shown = time.time(); progress(f'elevation: {done} of {len(jobs)} parts, {size / 2**20:.0f} MB')
        print()
    except OSError as e:
        sys.exit(f'\n{e}\n{AGAIN}')
    finally:
        pool.shutdown(cancel_futures=True)


def progress(text):
    print(f'\r  {text}   ' if sys.stdout.isatty() else f'  {text}', end='' if sys.stdout.isatty() else '\n', flush=True)


def main():
    asked = [a for a in sys.argv[1:] if a != '--force']; note = DATA / 'relief' / 'built.json'
    try:
        old = json.loads(note.read_text())
    except (OSError, ValueError):
        old = {}
    current = old.get('version') == VERSION and (DATA / 'lines.js').exists() and (DATA / 'relief.js').exists()
    before = old.get('detail', []) if current else []
    detail = before + [a for a in asked or ([] if before else ['Europe']) if a.lower() not in [b.lower() for b in before]]
    if current and detail == before and '--force' not in sys.argv:
        return print(f'All map files are already here, with extra detail for {", ".join(before)}. Use --force to rebuild them.')
    if shutil.disk_usage(ROOT).free < 2.5 * 2**30:
        sys.exit('This needs about 2.5 GB of free disk space while it runs.')
    RAW.mkdir(exist_ok=True)
    print('Roads, rivers, borders, lakes and towns')
    for u in OUTLINES:
        fetch(f'{NE}{u}.zip')
    import build_relief
    pieces, tiles = build_relief.plan(RAW, detail)  # also notices a misspelt country before the big downloads
    print('Land colours'); picture = fetch(f'{NE}raster/NE2_HR_LC.zip')
    print('Landscape'); fetch_tiles([(z, x, y) for z in tiles for x, y in sorted(tiles[z])])
    print('Building the map', flush=True)
    subprocess.run([sys.executable, TOOLS / 'build_map.py', RAW], check=True, stdout=subprocess.DEVNULL)
    if not (RAW / 'NE2_HR_LC.tif').exists():
        with zipfile.ZipFile(picture) as z:
            z.extract('NE2_HR_LC.tif', RAW / 'unpack')
        (RAW / 'unpack' / 'NE2_HR_LC.tif').rename(RAW / 'NE2_HR_LC.tif')
    subprocess.run([sys.executable, TOOLS / 'build_relief.py', RAW, *detail], check=True)
    note.write_text(json.dumps({'version': VERSION, 'detail': detail}))
    shutil.rmtree(RAW)
    print('Done. Reload the app to see the Relief map.')


main()
