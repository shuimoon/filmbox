import os
import sys

from PIL import Image

src = sys.argv[1]
out_dir = sys.argv[2]
im = Image.open(src)
print("source", im.size, im.mode, os.path.getsize(src), "bytes")
for w in (360, 420, 480, 560, 640, 720):
    h = round(im.height * w / im.width)
    canvas = im.convert("RGB").resize((w, h), Image.LANCZOS)
    p = os.path.join(out_dir, "loading-%d.jpg" % w)
    canvas.save(p, "JPEG", quality=72, optimize=True, progressive=True)
    kb = os.path.getsize(p) / 1024.0
    mb = w * h * 4 / 1024.0 / 1024.0
    print("%dx%d  file=%.1fKB  decode=%.2fMB" % (w, h, kb, mb))
