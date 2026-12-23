"""Downloads the map data from Natural Earth (public domain) and builds the files the app uses.
Called by get-maps.sh. Usage: python3 tools/get_maps.py [--force]"""
import pathlib, shutil, subprocess, sys, time, urllib.request, zipfile
ROOT = pathlib.Path(__file__).resolve().parent.parent
DATA, TOOLS, RAW = ROOT / 'data', ROOT / 'tools', ROOT / '.maps-download'
VERSION = '2'  # raise when the built files change, so an older set gets replaced
NE = 'https://naciscdn.org/naturalearth/10m/'
LINES = [NE + p + '.zip' for p in ('cultural/ne_10m_roads', 'physical/ne_10m_rivers_lake_centerlines', 'cultural/ne_10m_admin_0_boundary_lines_land')]
PICTURES = {
    'relief': NE + 'raster/NE2_HR_LC_SR_W.zip',
}


def fetch(url):
    path = RAW / url.rsplit('/', 1)[1]
    if path.exists():
        return path
    part = path.with_name(path.name + '.part')
    for attempt in range(4):  # picks up where a broken download stopped
        have = part.stat().st_size if part.exists() else 0
        request = urllib.request.Request(url, headers={'User-Agent': 'TravelAnimator-setup/1.0', **({'Range': f'bytes={have}-'} if have else {})})
        try:
            with urllib.request.urlopen(request, timeout=30) as r:
                if r.status != 206:
                    have = 0
                total, shown = have + int(r.headers.get('Content-Length') or 0), 0
                with part.open('ab' if have else 'wb') as f:
                    while block := r.read(1 << 18):
                        f.write(block); have += len(block)
                        if time.time() - shown > 1:
                            shown = time.time(); progress(path.name, have, total)
            if total and have < total:
                raise OSError('connection closed early')
            progress(path.name, have, total); print()
            if path.suffix == '.zip' and not zipfile.is_zipfile(part):
                part.unlink(); raise OSError('not a valid zip file')
            part.rename(path)
            return path
        except OSError as e:
            print(f'\n  {e}' + (', trying again' if attempt < 3 else ''))
            time.sleep(2 * attempt)
    sys.exit(f'Could not download {url}\nRun ./get-maps.sh again later, it continues where it stopped.')


def progress(name, have, total):
    text = f'  {name}: {have / 2**20:.0f}' + (f' of {total / 2**20:.0f}' if total else '') + ' MB'
    print(f'\r{text}' if sys.stdout.isatty() else text, end='' if sys.stdout.isatty() else '\n', flush=True)


def main():
    force = '--force' in sys.argv[1:]
    current = lambda p: len(list((DATA / p).glob('*.jpg'))) == 33 and (DATA / p / 'version').is_file() and (DATA / p / 'version').read_text() == VERSION
    todo = [p for p in PICTURES if force or not current(p)]
    lines = force or not (DATA / 'lines.js').exists()
    if not todo and not lines:
        return print('All map files are already here. Use --force to rebuild them.')
    need = 1.6 if 'relief' in todo else 0.3
    if shutil.disk_usage(ROOT).free < need * 2**30:
        sys.exit(f'This needs about {need} GB of free disk space while it runs.')
    RAW.mkdir(exist_ok=True)
    if lines:
        print('Roads, rivers and borders'); [fetch(u) for u in LINES]
        print('  building ...', flush=True); subprocess.run([sys.executable, '-I', TOOLS / 'build_map.py', RAW], check=True, stdout=subprocess.DEVNULL)
    for name in todo:
        print(f'{name.capitalize()} picture'); picture = fetch(PICTURES[name])
        print('  building ...', flush=True); subprocess.run([sys.executable, TOOLS / 'build_raster.py', picture, name], check=True, stdout=subprocess.DEVNULL)
        (DATA / name / 'version').write_text(VERSION)
    shutil.rmtree(RAW)
    print('Done. Reload the app to see the Relief map.')


main()
