#!/usr/bin/env python3
"""Turns a diary with short handles into a CSV that the Travel animator can import.

    python3 diary-to-csv.py diary.txt               writes diary.csv
    python3 diary-to-csv.py diary.txt other.csv     writes other.csv

Each line of the diary is a date and a handle, such as "16.1.2022  NE". The script asks once what each
handle stands for and remembers it in diary.handles.json, which you can also edit. Lines without a date
or a handle are left out."""
import collections, csv, datetime, json, pathlib, re, sys, unicodedata

LINE = re.compile(r'\s*(?:(\d{1,2})\.(\d{1,2})\.(\d{4}|\d{2})|(\d{4})-(\d{1,2})-(\d{1,2}))(?!\d)[\s;,]*(.*)')
simple = lambda s: ''.join(c for c in unicodedata.normalize('NFKD', s.lower()) if c.isalnum())


def read(path):
    raw = path.read_bytes()
    try:
        text = raw.decode('utf-8-sig')
    except UnicodeDecodeError:
        text = raw.decode('cp1252', 'replace')
    days, skipped = [], []
    for n, line in enumerate(text.splitlines(), 1):
        if not line.strip():
            continue
        m = LINE.match(line)
        handle = m and m[7].strip(' \t;,"')
        if not m or not handle:
            skipped.append((n, line.strip())); continue
        d, mo, y = (m[1], m[2], m[3]) if m[1] else (m[6], m[5], m[4])
        try:
            days.append((datetime.date(int(y) + (2000 if len(y) == 2 else 0), int(mo), int(d)), handle))
        except ValueError:
            skipped.append((n, line.strip()))
    return sorted(days, key=lambda x: x[0]), skipped


def known_places():
    """Names the app can find, or nothing when its data isn't next to this script."""
    try:
        rows = (pathlib.Path(__file__).resolve().parent / 'data' / 'cities.js').read_text('utf8').split('`')[1].splitlines()
    except (OSError, IndexError):
        return set()
    return {simple(n) for r in rows for f in [r.split('|')] for n in [f[0], *f[6].split(';')] if n}


def ask(handle, days, known):
    dates = [d for d, h in days if h == handle]; before = None
    while True:
        place = input(f'  {handle}  ({len(dates)} {"day" if len(dates) == 1 else "days"}, first {dates[0]:%d.%m.%Y}) = ').strip()
        if not place or place == before or '@' in place or not known or simple(place.split(',')[0]) in known:
            return place
        print(f'    The app doesn\'t know "{place}". Try another spelling, or enter it again to keep it.'); before = place


def main():
    if len(sys.argv) not in (2, 3) or sys.argv[1] in ('-h', '--help'):
        sys.exit(__doc__)
    source = pathlib.Path(sys.argv[1]); target = pathlib.Path(sys.argv[2]) if len(sys.argv) == 3 else source.with_suffix('.csv')
    if not source.is_file():
        sys.exit(f"Can't find {source}")
    if target.resolve() == source.resolve():
        sys.exit('The result would overwrite the diary. Please give another name for it.')
    days, skipped = read(source)
    if not days:
        sys.exit(f'No lines with a date and a handle in {source}')
    memory = source.with_suffix('.handles.json')
    handles = json.loads(memory.read_text('utf8')) if memory.exists() else {}
    new = [h for h, _ in collections.Counter(h for _, h in days).most_common() if h not in handles]
    if new:
        print('What do these stand for? For example: B = Berlin. Just press Enter to leave one out.')
        known = known_places()
        try:
            for h in new:
                handles[h] = ask(h, days, known)
        except (EOFError, KeyboardInterrupt):
            sys.exit('\nStopped, nothing written.')
        memory.write_text(json.dumps(handles, ensure_ascii=False, indent=2) + '\n', 'utf8')
    rows = [(d.isoformat(), handles[h]) for d, h in days if handles[h]]
    with target.open('w', newline='', encoding='utf8') as f:
        csv.writer(f, lineterminator='\n').writerows([('date', 'place'), *rows])
    print(f'Wrote {len(rows)} days to {target}')
    if len(days) > len(rows):
        print(f'Left out {len(days) - len(rows)} days whose handle has no place (see {memory.name})')
    if skipped:
        print(f'Ignored {len(skipped)} incomplete lines: ' + ', '.join(f'{n} ("{t[:25]}")' for n, t in skipped[:8]) + (' ...' if len(skipped) > 8 else ''))


if __name__ == '__main__':
    main()
