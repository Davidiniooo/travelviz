"""Cut a 21600x10800 world picture into data/NAME/world.jpg plus 32 detail pieces.
Usage: python3 tools/build_raster.py PICTURE NAME   (PICTURE: .jpg/.tif, or a .zip holding a .tif)"""
import pathlib, sys, tempfile, zipfile
from PIL import Image
Image.MAX_IMAGE_PIXELS = None
src, name = pathlib.Path(sys.argv[1]), sys.argv[2]
out = pathlib.Path(__file__).resolve().parent.parent / 'data' / name; out.mkdir(parents=True, exist_ok=True)
tmp = tempfile.TemporaryDirectory(dir=src.parent)
if src.suffix == '.zip':  # unpack first: reading a TIFF inside the zip means endless re-decompression
    z = zipfile.ZipFile(src); src = z.extract(next(n for n in z.namelist() if n.endswith('.tif')), tmp.name)
im = Image.open(src).convert('RGB'); w, h = im.size
im.resize((4096, 2048), Image.LANCZOS, reducing_gap=2).save(out / 'world.jpg', quality=84)
for i in range(8):
    for j in range(4):
        im.crop((w * i // 8, h * j // 4, w * (i + 1) // 8, h * (j + 1) // 4)).save(out / f'{i}-{j}.jpg', quality=76)
print(name, sum(p.stat().st_size for p in out.iterdir()) // 1024, 'KB')
