"""Rebuild data/*.js from raw downloads. Usage: python3 -I tools/build_data.py RAW_DIR
RAW_DIR needs: countries-50m.json (world-atlas), cities15000.zip (GeoNames), airports.csv (OurAirports)."""
import sys, csv, json, zipfile, io, unicodedata, pathlib
raw = pathlib.Path(sys.argv[1]); out = pathlib.Path(__file__).resolve().parent.parent / 'data'
norm = lambda s: ''.join(c for c in unicodedata.normalize('NFKD', s.lower()) if c.isalnum())
latin = lambda s: all(ord(c) < 0x250 or 0x1E00 <= ord(c) < 0x1F00 or c in "’'- ." for c in s)
clean = lambda s: s.replace('|', ' ').replace(';', ' ').replace('`', "'").replace('\\', '').replace('$', '')

topo = json.loads((raw / 'countries-50m.json').read_text())
del topo['objects']['land']
(out / 'world.js').write_text('window.WORLD=' + json.dumps(topo, ensure_ascii=False, separators=(',', ':')) + ';\n')

rows = []
for line in io.TextIOWrapper(zipfile.ZipFile(raw / 'cities15000.zip').open('cities15000.txt'), 'utf8'):
    f = line.rstrip('\n').split('\t')
    name, ascii_, alts, lat, lon, code, cc, adm, pop = f[1], f[2], f[3], f[4], f[5], f[7], f[8], f[10], int(f[14])
    if code == 'PPLX': continue  # city districts
    keep, seen = [], {norm(name)}
    big = pop > 400000 or code == 'PPLC'
    for a in [ascii_] + (alts.split(',') if big else []):
        n = norm(a)
        if len(n) > 2 and n not in seen and latin(a) and len(a) < 24:
            seen.add(n); keep.append(clean(a))
    rows.append((pop, '|'.join([clean(name), cc, adm if cc == 'US' else '', f'{float(lat):.3f}', f'{float(lon):.3f}', str(round(pop / 1000)), ';'.join(keep)])))
rows.sort(key=lambda r: -r[0])
(out / 'cities.js').write_text('window.CITIES=`' + '\n'.join(r for _, r in rows) + '`;\n')

air = []
for a in csv.DictReader((raw / 'airports.csv').open(encoding='utf8')):
    if len(a['iata_code']) == 3 and a['scheduled_service'] == 'yes' and a['type'] in ('large_airport', 'medium_airport'):
        city = clean(a['municipality'].split('(')[0].split(',')[0].split('/')[0].strip() or a['name'])
        air.append('|'.join([a['iata_code'], city, a['iso_country'], f"{float(a['latitude_deg']):.3f}", f"{float(a['longitude_deg']):.3f}", '1' if a['type'][0] == 'l' else '0', clean(a['name'])]))
(out / 'airports.js').write_text('window.AIRPORTS=`' + '\n'.join(sorted(air)) + '`;\n')
print(len(rows), 'cities', len(air), 'airports')
