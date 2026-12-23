"""Rebuild data/*.js from raw downloads. Usage: python3 -I tools/build_data.py RAW_DIR
RAW_DIR needs: countries-50m.json (world-atlas), cities15000.zip, cities1000.zip, admin1CodesASCII.txt, admin2Codes.txt (GeoNames), airports.csv (OurAirports)."""
import sys, csv, json, zipfile, io, unicodedata, pathlib
raw = pathlib.Path(sys.argv[1]); out = pathlib.Path(__file__).resolve().parent.parent / 'data'
norm = lambda s: ''.join(c for c in unicodedata.normalize('NFKD', s.lower()) if c.isalnum())
latin = lambda s: all(ord(c) < 0x250 or 0x1E00 <= ord(c) < 0x1F00 or c in "’'- ." for c in s)
clean = lambda s: s.replace('|', ' ').replace(';', ' ').replace('`', "'").replace('\\', '').replace('$', '')

topo = json.loads((raw / 'countries-50m.json').read_text())
del topo['objects']['land']
(out / 'world.js').write_text('window.WORLD=' + json.dumps(topo, ensure_ascii=False, separators=(',', ':')) + ';\n')

# Places above 15,000 people everywhere, and in Europe every one GeoNames lists: about 1,000 people and up, plus small municipal seats
EUROPE = set('AL AD AT AX BY BE BA BG HR CY CZ DK EE FO FI FR DE GI GR GG HU IS IE IM IT JE XK LV LI LT LU MT MD MC ME NL MK NO PL PT RO RU SM RS SK SI ES SJ SE CH UA GB VA'.split())
def places(name):
    for line in io.TextIOWrapper(zipfile.ZipFile(raw / f'{name}.zip').open(f'{name}.txt'), 'utf8'):
        yield line.rstrip('\n').split('\t')
found = {f[0]: f for f in places('cities15000')}
for f in places('cities1000'):
    if f[8] in EUROPE and (f[8] != 'RU' or float(f[5]) < 60): found.setdefault(f[0], f)
found = sorted((f for f in found.values() if f[7] != 'PPLX'), key=lambda f: -int(f[14]))  # PPLX: city districts
regions = {l.split('\t')[0]: l.split('\t')[1] for n in ('admin1CodesASCII.txt', 'admin2Codes.txt') for l in (raw / n).read_text('utf8').splitlines()}
part = lambda s: clean(s).replace(',', ' ')

# Names that repeat within a European country carry their region, or their district when the region isn't enough
same, label = {}, {}
for f in found: same.setdefault((f[8], norm(f[1])), []).append(f)
for (cc, _), group in same.items():
    if cc not in EUROPE or len(group) < 2: continue
    region = [regions.get(f'{cc}.{f[10]}', '') for f in group]
    for f, r in zip(group, region):
        label[f[0]] = part(r if region.count(r) == 1 else regions.get(f'{cc}.{f[10]}.{f[11]}', '') or r)

rows, taken = [], set()
for f in found:
    name, ascii_, alts, lat, lon, code, cc, pop = f[1], f[2], f[3], f[4], f[5], f[7], f[8], int(f[14])
    adm = f[10] if cc == 'US' else label.get(f[0], '')
    if cc in EUROPE and (norm(name), cc, adm) in taken: continue  # the bigger one keeps the name
    taken.add((norm(name), cc, adm)); keep, seen = [], {norm(name)}
    big = pop > 100000 or code == 'PPLC'
    for a in [ascii_] + (alts.split(',') if big else []):
        n = norm(a)
        if len(n) > 2 and n not in seen and latin(a) and len(a) < 24:
            seen.add(n); keep.append(clean(a))
    rows.append('|'.join([clean(name), cc, adm, f'{float(lat):.3f}', f'{float(lon):.3f}', f'{pop / 1000:.1f}'.removesuffix('.0') if pop < 15000 else str(round(pop / 1000)), ';'.join(keep)]))
(out / 'cities.js').write_text('window.CITIES=`' + '\n'.join(rows) + '`;\n')

air = []
for a in csv.DictReader((raw / 'airports.csv').open(encoding='utf8')):
    if len(a['iata_code']) == 3 and a['scheduled_service'] == 'yes' and a['type'] in ('large_airport', 'medium_airport'):
        city = clean(a['municipality'].split('(')[0].split(',')[0].split('/')[0].strip() or a['name'])
        air.append('|'.join([a['iata_code'], city, a['iso_country'], f"{float(a['latitude_deg']):.3f}", f"{float(a['longitude_deg']):.3f}", '1' if a['type'][0] == 'l' else '0', clean(a['name'])]))
(out / 'airports.js').write_text('window.AIRPORTS=`' + '\n'.join(sorted(air)) + '`;\n')
print(len(rows), 'cities', len(air), 'airports')
