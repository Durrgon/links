"""Make a posable copy of the Santa hat: its own .blend with a bone chain down the tail.

Takes the "santa_hat(BLENDER)" object from D:/BlenderStuff/HouseScene/House-scene.blend
(that file is never saved), stands it upright (Z up, lettering towards -Y, the front view
scripts/render_santa_hat_blender.py uses) and adds "HatRig": a chain of TAIL_BONES bones
from the hat's body to the pompom, with weights by distance to each bone (the band and the
body stay on the fixed root bone; the pompom follows the last bone). POSE bends the chain.
Saves D:/BlenderStuff/SantaHatRig/santa-hat-rig.blend; pose it there by hand if you like
(Pose mode on HatRig), save, and re-run the render script, which reads the posed hat.

Run from the repo root:
  "G:/SteamLibrary/steamapps/common/Blender/blender.exe" -b "D:/BlenderStuff/HouseScene/House-scene.blend" \\
      --python scripts/rig_santa_hat_blender.py
"""
import math
import os

import bpy
from mathutils import Euler, Matrix, Vector

OUT = "D:/BlenderStuff/SantaHatRig/santa-hat-rig.blend"
TAIL_BONES = 6
# bend per tail bone, root end first (degrees, about each bone's own axes, which are lined
# up with the front view: X tips it towards the viewer (+) or away (-), Z curls it within
# the picture); the default swings the tail back so the pompom hangs behind the head
POSE = [(0, 0, 0), (-12, 0, -6), (-16, 0, -8), (-18, 0, -8), (-18, 0, -6), (-12, 0, 0)]

src = bpy.data.objects["santa_hat(BLENDER)"]
bpy.ops.file.make_paths_absolute()            # textures still found from the new file

scene = bpy.data.scenes.new("SantaHat")
mesh = src.data.copy()
mesh.name = "SantaHat"
mesh.transform(Euler((math.radians(90), 0, 0)).to_matrix().to_4x4())   # upright, front view
hat = bpy.data.objects.new("SantaHat", mesh)
scene.collection.objects.link(hat)

# ---------- pieces: the band and the pompom are the two white pieces (the wider is the band)
white_index = [i for i, m in enumerate(mesh.materials) if m.name == "white"][0]
parent = {}


def find(v):
    while parent.setdefault(v, v) != v:
        parent[v] = parent[parent[v]]
        v = parent[v]
    return v


white = [p for p in mesh.polygons if p.material_index == white_index]
for p in white:
    vs = list(p.vertices)
    for v in vs[1:]:
        parent[find(v)] = find(vs[0])
pieces = {}
for v in {v for p in white for v in p.vertices}:
    pieces.setdefault(find(v), set()).add(v)


def spread(vs):
    ps = [mesh.vertices[i].co for i in vs]
    return max(p.x for p in ps) - min(p.x for p in ps) + max(p.y for p in ps) - min(p.y for p in ps)


band = max(pieces.values(), key=spread)
pompom = min(pieces.values(), key=spread)
co = [v.co.copy() for v in mesh.vertices]
pom_c = sum((co[i] for i in pompom), Vector()) / len(pompom)
band_pts = [co[i] for i in band]
band_top = max(p.z for p in band_pts)
body_c = sum(band_pts, Vector()) / len(band_pts)
body_c.z = band_top                            # the top of the band: where the cone starts

# ---------- the tail's centre line: centroids of the red surface in shells round the pompom
red = [i for i in range(len(co)) if i not in band and i not in pompom]
L = (body_c - pom_c).length
centre = []
for k in range(TAIL_BONES + 1):
    f = 1 - k / TAIL_BONES                     # 1 = at the body, 0 = at the pompom
    if f == 0:
        centre.append(pom_c.copy())
        continue
    shell = [co[i] for i in red if abs((co[i] - pom_c).length - f * L) < L * 0.06]
    centre.append(sum(shell, Vector()) / len(shell) if shell else body_c.lerp(pom_c, 1 - f))
centre[0] = body_c.copy()

# ---------- armature
arm_data = bpy.data.armatures.new("HatRig")
rig = bpy.data.objects.new("HatRig", arm_data)
# bones can only be added in edit mode, which needs the active scene (the house scene, in
# background mode): build them there, then move the rig to the hat's scene
bpy.context.scene.collection.objects.link(rig)
bpy.context.view_layer.objects.active = rig
bpy.ops.object.mode_set(mode="EDIT")
root = arm_data.edit_bones.new("Root")
root.head = body_c + Vector((0, 0, -L * 0.4))
root.tail = body_c
prev = root
for k in range(TAIL_BONES):
    b = arm_data.edit_bones.new(f"Tail.{k + 1}")
    b.head, b.tail = centre[k], centre[k + 1]
    b.align_roll(Vector((0, -1, 0)))                 # bone Z towards the viewer
    b.parent = prev
    b.use_connect = k > 0
    prev = b
bpy.ops.object.mode_set(mode="OBJECT")
bpy.context.scene.collection.objects.unlink(rig)
scene.collection.objects.link(rig)
bones = ["Root"] + [f"Tail.{k + 1}" for k in range(TAIL_BONES)]


# ---------- weights: by distance to each tail bone (two nearest, smoothly), the rest on Root
def seg_dist(p, a, b):
    ab = b - a
    t = max(0.0, min(1.0, (p - a).dot(ab) / ab.length_squared))
    return (p - (a + ab * t)).length, t


groups = {name: hat.vertex_groups.new(name=name) for name in bones}
for i, p in enumerate(co):
    if i in band:
        groups["Root"].add([i], 1.0, "REPLACE")
        continue
    if i in pompom:
        groups[bones[-1]].add([i], 1.0, "REPLACE")
        continue
    dists = []
    for k in range(TAIL_BONES):
        d, _ = seg_dist(p, centre[k], centre[k + 1])
        dists.append((d, bones[k + 1]))
    near = (p - pom_c).length < L * 1.05
    if not near:
        groups["Root"].add([i], 1.0, "REPLACE")
        continue
    dists.sort()
    (d1, b1), (d2, b2) = dists[0], dists[1]
    w1 = 1 / (d1 + 1e-4) ** 2
    w2 = 1 / (d2 + 1e-4) ** 2
    # near the body the tail blends into the fixed cone
    body = max(0.0, min(1.0, ((p - pom_c).length / L - 0.85) / 0.2))
    groups[b1].add([i], (1 - body) * w1 / (w1 + w2), "REPLACE")
    groups[b2].add([i], (1 - body) * w2 / (w1 + w2), "ADD")
    if body > 0:
        groups["Root"].add([i], body, "REPLACE")
mod = hat.modifiers.new("HatRig", "ARMATURE")
mod.object = rig
hat.parent = rig

for name, (x, y, z) in zip(bones[1:], POSE):
    pb = rig.pose.bones[name]
    pb.rotation_mode = "XYZ"
    pb.rotation_euler = (math.radians(x), math.radians(y), math.radians(z))

# ---------- keep only this scene and save it as its own file
for other in [s for s in bpy.data.scenes if s != scene]:
    bpy.data.scenes.remove(other)
bpy.data.orphans_purge(do_recursive=True)
os.makedirs(os.path.dirname(OUT), exist_ok=True)
bpy.ops.wm.save_as_mainfile(filepath=OUT, copy=True)
print("SAVED", OUT, "bones", len(bones), "tail length", round(L, 3))
