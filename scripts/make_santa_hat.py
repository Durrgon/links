"""Pack the Santa hat's Blender renders into the images the site uses.

Renders come from scripts/render_santa_hat_blender.py (run on the rig .blend, see its
docstring). This crops them all to the same box round the hat, scales them down and writes:
  images/hat/santa-hat-color.png         the hat but its tail: RGB colour, A coverage
  images/hat/santa-hat-shading.png       R, G: the surface's direction (x, y; js/lit.js
                                         rebuilds z), B: metallic, A: roughness
  images/hat/santa-hat-tail-color.png    the same two for the tail alone, which js/lit.js
  images/hat/santa-hat-tail-shading.png  bends and bounces against the avatar's circle
  images/santa-hat.webp                  the plain lit render (hat and tail), for the static
                                         page and until the live lighting has started
and prints the numbers js/seasons.js and js/lit.js need: where the head circle the renders
were cut by is (lined up with the avatar's circle), and for the tail where it bends from and
how far it has to swing out for the pompom to rest just touching the circle.

Usage: python scripts/make_santa_hat.py <render_dir> [width]
"""
import json
import math
import sys
from pathlib import Path

from PIL import Image

ROOT = Path(__file__).resolve().parent.parent
src = Path(sys.argv[1])
width = int(sys.argv[2]) if len(sys.argv) > 2 else 440


def load(name):
    return Image.open(src / name).convert("RGBA")


hat = {k: load(f"hat_{k}.png") for k in ("albedo", "normal", "metal")}
tail = {k: load(f"tail_{k}.png") for k in ("albedo", "normal", "metal")}
beauty = load("hat_beauty.png")

# one crop box round both layers, with a few pixels to spare
boxes = [hat["albedo"].getbbox(), tail["albedo"].getbbox()]
pad = 6
W, H = beauty.size
box = (max(0, min(b[0] for b in boxes) - pad), max(0, min(b[1] for b in boxes) - pad),
       min(W, max(b[2] for b in boxes) + pad), min(H, max(b[3] for b in boxes) + pad))
size = (width, round(width * (box[3] - box[1]) / (box[2] - box[0])))
k = size[0] / (box[2] - box[0])


def shrink(im):
    """Crop and scale with premultiplied alpha, so edges don't pick up the black around them."""
    return im.crop(box).convert("RGBa").resize(size, Image.LANCZOS).convert("RGBA")


def pack(maps, color_name, shading_name):
    albedo, normal, metal = (shrink(maps[k]) for k in ("albedo", "normal", "metal"))
    shading = Image.new("RGBA", size)
    px_n, px_m, px_a, px_s = normal.load(), metal.load(), albedo.load(), shading.load()
    for y in range(size[1]):
        for x in range(size[0]):
            nr, ng, _, _ = px_n[x, y]
            mr, mg, _, _ = px_m[x, y]
            if px_a[x, y][3] == 0:                 # outside: a flat surface, so blending at
                nr, ng, mr, mg = 128, 128, 0, 255  # the edges (mipmaps) stays sensible
            px_s[x, y] = (nr, ng, mr, mg)
    albedo.save(out / color_name, optimize=True)
    shading.save(out / shading_name, optimize=True)
    return [out / color_name, out / shading_name]


out = ROOT / "images" / "hat"
out.mkdir(exist_ok=True)
files = pack(hat, "santa-hat-color.png", "santa-hat-shading.png")
files += pack(tail, "santa-hat-tail-color.png", "santa-hat-tail-shading.png")
shrink(beauty).save(ROOT / "images" / "santa-hat.webp", quality=90, method=6)
files.append(ROOT / "images" / "santa-hat.webp")

# ---------- numbers, in the output image's pixels
j = json.load(open(src / "hat_head.json"))
img = lambda p: ((p[0] - box[0]) * k, (p[1] - box[1]) * k)
hx, hy = img((j["cx"], j["cy"]))
hr = j["r"] * k
px, py = img(j["pivot"])
qx, qy = img(j["pompom"])
qr = j["pompom_r"] * k * 0.92        # the fluff's tips can go a little over the circle


def gap(theta):
    """How far the pompom is from the circle with the tail turned by theta (radians; screen
    coordinates, y down; > 0 swings it away from the circle, as in js/lit.js)."""
    dx, dy = qx - px, qy - py
    x = px + dx * math.cos(theta) - dy * math.sin(theta)
    y = py + dx * math.sin(theta) + dy * math.cos(theta)
    return math.hypot(x - hx, y - hy) - hr - qr


lo, hi = -0.5, 0.6                   # the turn at which it just touches (gap 0)
for _ in range(60):
    mid = (lo + hi) / 2
    lo, hi = (mid, hi) if gap(mid) < 0 else (lo, mid)
rest = hi
reach = math.hypot(qx - px, qy - py) * 0.85          # the bend's radius: full by the pompom

print("size", size, "aspect", round(size[0] / size[1], 4))
print(f"js/seasons.js HAT_HEAD = {{ x: {hx / size[0]:.4f}, y: {hy / size[1]:.4f}, r: {hr / size[0]:.4f} }}")
print(f"js/seasons.js HAT_ASPECT = {size[0]} / {size[1]}")
print(f"js/lit.js HAT_TAIL = {{ x: {px / size[0]:.4f}, y: {py / size[1]:.4f}, reach: {reach / size[0]:.4f}, "
      f"rest: {math.degrees(rest):.2f} }}   // pivot (share of w, h), bend radius (share of w), "
      f"rest turn (deg, pompom touching the circle; gap at 0: {gap(0):.1f} px)")
for p in files:
    print(p.relative_to(ROOT), p.stat().st_size // 1024, "KB")
