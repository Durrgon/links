"""Pack the Santa hat's Blender renders into the images the site uses.

Renders come from scripts/render_santa_hat_blender.py (run on the house scene .blend,
see its docstring). This crops them to the hat, scales them down and writes:
  images/hat/santa-hat-color.png    RGB: colour, A: coverage
  images/hat/santa-hat-shading.png  R, G: the surface's direction (x, y; js/lit.js rebuilds
                                    z), B: metallic (the gold lettering), A: roughness
  images/santa-hat.webp             the plain lit render, for the static page (and until
                                    the live lighting has started)
js/lit.js lights the first two live; js/seasons.js places the hat, lining up the head circle
the renders were cut by (hat_head.json) with the avatar's circle: this prints its numbers.

Usage: python scripts/make_santa_hat.py <render_dir> [width]
"""
import json
import sys
from pathlib import Path

from PIL import Image

ROOT = Path(__file__).resolve().parent.parent
src = Path(sys.argv[1])
width = int(sys.argv[2]) if len(sys.argv) > 2 else 440

albedo = Image.open(src / "hat_albedo.png").convert("RGBA")
normal = Image.open(src / "hat_normal.png").convert("RGBA")
metal = Image.open(src / "hat_metal.png").convert("RGBA")
beauty = Image.open(src / "hat_beauty.png").convert("RGBA")

# crop to the hat, with a few pixels to spare
left, top, right, bottom = albedo.getbbox()
pad = 6
box = (max(0, left - pad), max(0, top - pad), min(albedo.width, right + pad), min(albedo.height, bottom + pad))
size = (width, round(width * (box[3] - box[1]) / (box[2] - box[0])))


def shrink(im):
    """Crop and scale with premultiplied alpha, so edges don't pick up the black around them."""
    return im.crop(box).convert("RGBa").resize(size, Image.LANCZOS).convert("RGBA")


albedo, normal, metal, beauty = map(shrink, (albedo, normal, metal, beauty))

shading = Image.new("RGBA", size)
px_n, px_m, px_a, px_s = normal.load(), metal.load(), albedo.load(), shading.load()
for y in range(size[1]):
    for x in range(size[0]):
        nr, ng, _, _ = px_n[x, y]
        mr, mg, _, _ = px_m[x, y]
        if px_a[x, y][3] == 0:                 # outside the hat: a flat surface, so blending
            nr, ng, mr, mg = 128, 128, 0, 128  # at the edges (mipmaps) stays sensible
        px_s[x, y] = (nr, ng, mr, mg)

out = ROOT / "images" / "hat"
out.mkdir(exist_ok=True)
albedo.save(out / "santa-hat-color.png", optimize=True)
shading.save(out / "santa-hat-shading.png", optimize=True)
beauty.save(ROOT / "images" / "santa-hat.webp", quality=90, method=6)
print("size", size, "aspect", round(size[0] / size[1], 4))
head = json.load(open(src / "hat_head.json"))
k = size[0] / (box[2] - box[0])
hx, hy, hr = (head["cx"] - box[0]) * k, (head["cy"] - box[1]) * k, head["r"] * k
print(f"js/seasons.js HAT_HEAD = {{ x: {hx / size[0]:.4f}, y: {hy / size[1]:.4f}, r: {hr / size[0]:.4f} }}"
      "   // the head circle: centre (share of width, height) and radius (share of width)")
for p in (out / "santa-hat-color.png", out / "santa-hat-shading.png", ROOT / "images" / "santa-hat.webp"):
    print(p.relative_to(ROOT), p.stat().st_size // 1024, "KB")
