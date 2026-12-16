"""Client logos (white on transparent), 3D brand mark and founder photo.
Usage: python3 extract_logos.py <pdf_work_dir> <out_media_dir>"""
import sys, os
from PIL import Image, ImageOps

src, out = sys.argv[1], sys.argv[2]
os.makedirs(os.path.join(out, "clients"), exist_ok=True)
os.makedirs(os.path.join(out, "brand"), exist_ok=True)

page = Image.open(os.path.join(src, "p06hi.png")).convert("L")
s = page.size[0] / 1170.0
xs = [76, 336, 596, 856, 1116]
ys = [193, 329, 466, 603]
names = [["auto-hall", "plan-b", "bauer-energie", "ecohabitat-lux"],
         ["oxima", "campus-international", "proway", "efca"],
         ["rooh", "fairouz", "yuron", "biples"]]
for r in range(3):
    for c in range(4):
        box = (int((xs[c] + 8) * s), int((ys[r] + 8) * s), int((xs[c + 1] - 8) * s), int((ys[r + 1] - 8) * s))
        g = page.crop(box)
        alpha = ImageOps.invert(g)
        alpha = alpha.point(lambda v: 0 if v < 18 else min(255, int(v * 1.08)))
        bbox = alpha.getbbox()
        alpha = alpha.crop(bbox)
        im = Image.new("RGBA", alpha.size, (255, 255, 255, 0))
        im.putalpha(alpha)
        white = Image.new("RGBA", alpha.size, (255, 255, 255, 255))
        white.putalpha(alpha)
        if white.size[1] > 220:
            white = white.resize((int(white.size[0] * 220 / white.size[1]), 220), Image.LANCZOS)
        p = os.path.join(out, "clients", names[r][c] + ".png")
        white.save(p, optimize=True)
        print(p, white.size)

# 3D concrete mark with alpha
a = Image.open(os.path.join(src, "raw/p3-000.png")).convert("RGB")
m = Image.open(os.path.join(src, "raw/p3-001.png")).convert("L")
a.putalpha(m)
a = a.crop(a.getbbox())
a.save(os.path.join(out, "brand", "mark-3d.webp"), "WEBP", quality=85, method=6)
print("mark-3d", a.size)

f = Image.open(os.path.join(src, "raw/p3-002.png")).convert("RGB")
w, h = f.size
side = min(w, h)
f = f.crop(((w - side) // 2 + 80, 0, (w - side) // 2 + 80 + side, side)) if w > side else f.crop((0, 0, side, side))
f = f.resize((640, 640), Image.LANCZOS)
f.save(os.path.join(out, "brand", "founder.webp"), "WEBP", quality=85, method=6)
print("founder", f.size)
