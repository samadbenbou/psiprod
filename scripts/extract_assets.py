"""Extract web-ready images from the PSIPROD portfolio PDF renders.
Usage: python3 extract_assets.py <render_dir> <out_media_dir>
Expects pages rendered with: pdftoppm -r 220 -png portfolio.pdf <render_dir>/p
"""
import sys, os
from PIL import Image

src, out = sys.argv[1], sys.argv[2]
REF_W = 1170.0

def page(n):
    return Image.open(os.path.join(src, f"p-{n:02d}.png")).convert("RGB")

def crop(n, box, name, max_w=1920, inset=3):
    im = page(n)
    s = im.size[0] / REF_W
    x0, y0, x1, y1 = box
    b = (int(x0 * s) + (inset if x0 else 0), int(y0 * s) + (inset if y0 else 0),
         int(x1 * s) - (inset if x1 < REF_W else 0), int(min(y1 * s, im.size[1])) - (inset if y1 < 748 else 0))
    c = im.crop(b)
    if c.size[0] > max_w:
        c = c.resize((max_w, int(c.size[1] * max_w / c.size[0])), Image.LANCZOS)
    path = os.path.join(out, "works", name + ".webp")
    os.makedirs(os.path.dirname(path), exist_ok=True)
    c.save(path, "WEBP", quality=80, method=6)
    print(path, c.size)

FULL = (0, 0, 1170, 749)
L, R = (0, 0, 533, 749), (535, 0, 1170, 749)
TL, BL = (0, 0, 533, 373), (0, 376, 533, 749)
TR, BR = (535, 0, 1170, 373), (535, 376, 1170, 749)
HEAD = (523, 194, 1110, 552)

jobs = [
    (8, HEAD, "oxima-brand-flag"),
    (9, FULL, "ecohabitat-billboard"),
    (10, L, "ecohabitat-rollups"),
    (10, R, "ecohabitat-merch"),
    (11, TL, "ecohabitat-wall-sign"),
    (11, BL, "planb-billboard"),
    (11, R, "ecohabitat-stationery"),
    (12, HEAD, "rooh-mobile"),
    (13, FULL, "rooh-desktop"),
    (14, L, "oxima-platform"),
    (14, R, "yuron-terminal"),
    (15, HEAD, "autohall-interview"),
    (16, L, "autohall-presenter"),
    (16, R, "autohall-interior"),
    (17, TL, "cagor-motion"),
    (17, TR, "efca-aerial"),
    (17, BL, "skoda-animation"),
    (17, BR, "music-video"),
    (18, HEAD, "events-audience"),
    (19, TL, "ecohabitat-belge-stand"),
    (19, BL, "fairouz-stand"),
    (19, R, "matarat-gala"),
    (20, FULL, "green-eyes-awards"),
    (21, (522, 193, 1110, 551), "ecohabitat-hq-3d"),
    (22, L, "ecohabitat-reception-3d"),
    (22, R, "ecohabitat-lounge-3d"),
    (23, TL, "cheikh-bedroom-3d"),
    (23, BL, "cheikh-house-3d"),
    (23, R, "cheikh-kitchen-3d"),
    (24, HEAD, "ecohabitat-website"),
    (25, L, "bauer-app"),
    (25, R, "oxima-website"),
    (26, TL, "hvac-website"),
    (26, BL, "biples-app"),
    (26, R, "powergroup-platform"),
]
for n, box, name in jobs:
    crop(n, box, name)
