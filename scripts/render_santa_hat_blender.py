"""Render the posed Santa hat as lighting maps for the links site (js/lit.js lights it live)
plus a plain lit render for the static page; then pack them with scripts/make_santa_hat.py.

The hat comes from D:/BlenderStuff/SantaHatRig/santa-hat-rig.blend, made by
scripts/rig_santa_hat_blender.py from the house scene: a stock model (its red uses the stock
color.jpg) with a custom white band from Substance Painter (gold "Nattfödd" lettering;
Documents/Adobe/Adobe Substance 3D Painter/export/white_*), upright, with a bone chain down
the tail (pose it there; this renders the hat as posed).
Run from the repo root:
  "G:/SteamLibrary/steamapps/common/Blender/blender.exe" -b "D:/BlenderStuff/SantaHatRig/santa-hat-rig.blend" \
      --python scripts/render_santa_hat_blender.py -- <out_dir> 900
  python scripts/make_santa_hat.py <out_dir>
The hat sits on an invisible "head": a holdout sphere where the avatar's circle is, so what
lies behind the head (the back of the brim, the inside of the hat, the pompom where the
pose swings it back) is cut away and the hat looks like it rests on the picture rather than
over it. Whatever of the hat's body pokes into the head is pushed out to its surface
(smoothly, so the brim widens to fit); the tail is left as posed. HEAD_SCALE sets the
circle's size against the hat; FIT how much the brim has to stretch; hat_head.json gives
where the circle is in the image, for js/seasons.js.
The .blend is never saved. Outputs (all the same framing, transparent background):
  hat_albedo.png  colour (the stock red; the white band's own texture with the gold name)
  hat_normal.png  surface direction in the camera's frame (RGB = XYZ * 0.5 + 0.5)
  hat_metal.png   R: metallic (the gold lettering), G: roughness
  hat_beauty.png  lit render, for the static page
  hat_head.json   the head circle in the image: centre and radius, in pixels
"""
import bpy, bmesh, sys, math, os, json
from mathutils import Vector, Euler, Matrix

FUR_ROUGHNESS = 1.0     # the white fur is fully matte and doesn't reflect (its Substance
                        # roughness map made it shiny); the gold lettering keeps the map's
                        # roughness. js/lit.js reads roughness ~1 as "no reflection".
FUR_NORMAL = "D:/BlenderStuff/assets/objects/santa_hat/Textures/normalmap.jpg"   # the stock
FUR_BUMP = 2.0          # fur detail on the white parts, from the stock normal map, this strong
HEAD_SCALE = 1.08       # the hat's width as a share of the head's (the avatar circle's) width
FIT = 1.12              # the head's width where the brim sits, as a share of the brim's

args = sys.argv[sys.argv.index("--") + 1:]
out = args[0]
size = int(args[1]) if len(args) > 1 else 512
os.makedirs(out, exist_ok=True)
src = bpy.data.objects["SantaHat"]
# the hat as posed, as a plain mesh
posed = bpy.data.meshes.new_from_object(src.evaluated_get(bpy.context.evaluated_depsgraph_get()))

scene = bpy.data.scenes.new("HatOnly")
hat = bpy.data.objects.new("hat", posed)
scene.collection.objects.link(hat)
# the rig file's hat is upright with the lettering to the front: tip it 14 degrees
# anticlockwise on screen
tilt = Euler((0, math.radians(-14), 0)).to_matrix()
hat.rotation_euler = tilt.to_euler()
hat.matrix_world = tilt.to_4x4()          # set directly: this scene isn't evaluated yet

cam_data = bpy.data.cameras.new("cam")
cam_data.type = "ORTHO"
cam = bpy.data.objects.new("cam", cam_data)
scene.collection.objects.link(cam)
scene.camera = cam
bpy.context.view_layer.update()
pts = [hat.matrix_world @ Vector(c) for c in hat.bound_box]
lo = Vector([min(p[i] for p in pts) for i in range(3)])
hi = Vector([max(p[i] for p in pts) for i in range(3)])
w, h = hi.x - lo.x, hi.z - lo.z
cam.location = ((lo.x + hi.x) / 2, lo.y - 5, (lo.z + hi.z) / 2)
cam.rotation_euler = (math.radians(90), 0, 0)
cam_data.ortho_scale = max(w, h) * 1.04
scene.render.resolution_x = scene.render.resolution_y = size
scene.render.film_transparent = True
scene.view_settings.view_transform = "Standard"
scene.view_settings.look = "None"
engines = {e.identifier for e in bpy.types.RenderSettings.bl_rna.properties["engine"].enum_items}
scene.render.engine = "BLENDER_EEVEE_NEXT" if "BLENDER_EEVEE_NEXT" in engines else "BLENDER_EEVEE"
scene.render.image_settings.file_format = "PNG"
scene.render.image_settings.color_mode = "RGBA"
scene.render.image_settings.color_depth = "8"
print("ASPECT", round(w / h, 4))

# ---------- the head: a holdout sphere the brim rests on
# the white band's lowest ring, with the hat upright (before the on-screen tilt)
upright = Matrix.Identity(3)             # the rig file's hat is upright already
white_index = [i for i, m in enumerate(hat.data.materials) if m.name == "white"][0]
white = [p for p in hat.data.polygons if p.material_index == white_index]
# the white parts are the band and the pompom: keep the biggest connected piece (the band)
parent = {}
def find(v):
    while parent.setdefault(v, v) != v:
        parent[v] = parent[parent[v]]
        v = parent[v]
    return v
for p in white:
    vs = list(p.vertices)
    for v in vs[1:]:
        parent[find(v)] = find(vs[0])
pieces = {}
for v in {v for p in white for v in p.vertices}:
    pieces.setdefault(find(v), set()).add(v)
def spread(vs):
    ps = [upright @ hat.data.vertices[i].co for i in vs]
    return max(p.x for p in ps) - min(p.x for p in ps) + max(p.y for p in ps) - min(p.y for p in ps)
band = max(pieces.values(), key=spread)
pompom = min(pieces.values(), key=spread)
print("WHITE PIECES", sorted(len(x) for x in pieces.values())[-4:])
pts_band = [upright @ hat.data.vertices[i].co for i in band]
z_lo = min(p.z for p in pts_band)
z_hi = max(p.z for p in pts_band)
rim = [p for p in pts_band if p.z < z_lo + (z_hi - z_lo) * 0.15]
cx = sum(p.x for p in rim) / len(rim)
cy = sum(p.y for p in rim) / len(rim)
rim_r = sum(math.hypot(p.x - cx, p.y - cy) for p in rim) / len(rim)
R = w / HEAD_SCALE / 2                               # the head's radius
rest = rim_r * FIT                                   # where the brim meets the head
d = math.sqrt(max(R * R - rest * rest, 0.0))         # head centre below the brim's bottom
head_local = Vector((cx, cy, z_lo + (z_hi - z_lo) * 0.25 - d))
head_c = Euler((0, math.radians(-14), 0)).to_matrix() @ head_local   # the same on-screen tilt

# ---------- fit the hat to the head (upright frame; depth is y, as for the camera)
pp = [upright @ hat.data.vertices[i].co for i in pompom]
pom_c = sum(pp, Vector()) / len(pp)
pom_r = max((p - pom_c).length for p in pp)
reach = w * 0.3                                      # how far up the tail the move fades out
soft = R * 0.05
inv = upright.inverted()
for v in hat.data.vertices:
    p = upright @ v.co
    # the pompom and the tail's end (1, fading to 0 up the tail) stay as posed
    t = ((p - pom_c).length - pom_r * 1.2) / reach
    tail = 1.0 if t <= 0 else max(0.0, 1.0 - t) ** 2 * (3 - 2 * max(0.0, 1.0 - t)) if t < 1 else 0.0
    # out of the head: a soft minimum distance from its centre (softplus), so the brim
    # stretches round it without a crease
    off = p - head_local
    dist = off.length
    target = R * 1.004
    want = target + soft * math.log1p(math.exp((dist - target) / soft)) if dist < target + 8 * soft else dist
    if dist > 1e-9 and want > dist:
        p = head_local + off * (dist + (want - dist) * (1.0 - tail)) / dist
    v.co = inv @ p
hat.data.update()

# frame the camera again: the brim is a little wider now
pts = [tilt @ v.co for v in hat.data.vertices]
lo = Vector([min(p[i] for p in pts) for i in range(3)])
hi = Vector([max(p[i] for p in pts) for i in range(3)])
cam.location = ((lo.x + hi.x) / 2, lo.y - 5, (lo.z + hi.z) / 2)
cam_data.ortho_scale = max(hi.x - lo.x, hi.z - lo.z) * 1.04
cam_data.clip_end = 50

bm = bmesh.new()
bmesh.ops.create_uvsphere(bm, u_segments=64, v_segments=32, radius=1.0)
me = bpy.data.meshes.new("head")
bm.to_mesh(me)
bm.free()
head = bpy.data.objects.new("head", me)
scene.collection.objects.link(head)
head.matrix_world = Matrix.Translation(head_c) @ Matrix.Scale(R, 4)
head.is_holdout = True

# where it lands in the image (x right, y down, pixels)
os_ = cam_data.ortho_scale
hx = (head_c.x - cam.location.x) / os_ * size + size / 2
hy = size / 2 - (head_c.z - cam.location.z) / os_ * size
hr = R / os_ * size
with open(os.path.join(out, "hat_head.json"), "w") as f:
    json.dump({"cx": hx, "cy": hy, "r": hr, "size": size}, f)
print("HEAD", round(hx, 1), round(hy, 1), round(hr, 1))


def image_of(mat, socket):
    """The image feeding a Principled BSDF input of the hat's original material, or None."""
    for l in bpy.data.materials[mat].node_tree.links:
        if l.to_socket.name == socket and l.from_node.type == "TEX_IMAGE":
            return l.from_node.image
    return None


def emit_material(name, build):
    """A material that only emits build(nodes, links) -> colour socket."""
    m = bpy.data.materials.new(name)
    m.use_nodes = True
    nt = m.node_tree
    nt.nodes.clear()
    out_node = nt.nodes.new("ShaderNodeOutputMaterial")
    em = nt.nodes.new("ShaderNodeEmission")
    nt.links.new(build(nt.nodes, nt.links), em.inputs["Color"])
    nt.links.new(em.outputs["Emission"], out_node.inputs["Surface"])
    return m


def tex(nodes, image, non_color=False):
    n = nodes.new("ShaderNodeTexImage")
    n.image = image
    if non_color:
        image.colorspace_settings.name = "Non-Color"
    return n


def rgb(nodes, value):
    n = nodes.new("ShaderNodeRGB")
    n.outputs[0].default_value = value
    return n.outputs[0]


def set_materials(red, white):
    for slot in hat.material_slots:
        slot.material = red if slot.name.startswith("red") or slot.material.name.startswith("red") else white


originals = [s.material for s in hat.material_slots]
red_i, white_i = originals[0].name.startswith("red"), None


def assign(red_mat, white_mat):
    for i, orig in enumerate(originals):
        hat.material_slots[i].material = red_mat if orig.name == "red" else white_mat


def render(name):
    scene.render.filepath = os.path.join(out, name)
    bpy.ops.render.render(write_still=True, scene=scene.name)
    print("RENDERED", name)


# ---------- albedo
red_col = image_of("red", "Base Color")
white_col = image_of("white", "Base Color")
assign(emit_material("a_red", lambda n, l: tex(n, red_col).outputs["Color"]),
       emit_material("a_white", lambda n, l: tex(n, white_col).outputs["Color"]))
render("hat_albedo.png")

# ---------- metal (R) and roughness (G)
white_metal = image_of("white", "Metallic")
white_rough = image_of("white", "Roughness")


def white_mr(nodes, links):
    m = tex(nodes, white_metal, True)
    r = tex(nodes, white_rough, True)
    sep_m = nodes.new("ShaderNodeSeparateColor"); links.new(m.outputs["Color"], sep_m.inputs["Color"])
    sep_r = nodes.new("ShaderNodeSeparateColor"); links.new(r.outputs["Color"], sep_r.inputs["Color"])
    # roughness: matte fur, the map's own value only on the metal (the lettering)
    mix = nodes.new("ShaderNodeMix"); mix.data_type = "FLOAT"
    links.new(sep_m.outputs[0], mix.inputs["Factor"])
    mix.inputs["A"].default_value = FUR_ROUGHNESS
    links.new(sep_r.outputs[0], mix.inputs["B"])
    comb = nodes.new("ShaderNodeCombineColor")
    links.new(sep_m.outputs[0], comb.inputs[0])
    links.new(mix.outputs["Result"], comb.inputs[1])
    return comb.outputs["Color"]


red_rough = bpy.data.materials["red"].node_tree.nodes["Principled BSDF"].inputs["Roughness"].default_value
assign(emit_material("m_red", lambda n, l: rgb(n, (0, red_rough, 0, 1))),
       emit_material("m_white", white_mr))
# these are data, not colours: keep them linear in the file
scene.view_settings.view_transform = "Raw"
render("hat_metal.png")


# ---------- normals in the camera's frame
fur_normal = bpy.data.images.load(FUR_NORMAL, check_existing=True)
fur_normal.colorspace_settings.name = "Non-Color"


def fur_normal_node(nodes, links):
    """The stock normal map's fur detail as a world-space normal (Normal Map node output)."""
    t = nodes.new("ShaderNodeTexImage"); t.image = fur_normal
    nmap = nodes.new("ShaderNodeNormalMap"); nmap.space = "TANGENT"; nmap.uv_map = "UVMap"
    nmap.inputs["Strength"].default_value = FUR_BUMP
    links.new(t.outputs["Color"], nmap.inputs["Color"])
    return nmap.outputs["Normal"]


def normal(nodes, links, fur=False):
    geo = nodes.new("ShaderNodeNewGeometry")
    vt = nodes.new("ShaderNodeVectorTransform")
    vt.vector_type = "NORMAL"; vt.convert_from = "WORLD"; vt.convert_to = "CAMERA"
    links.new(fur_normal_node(nodes, links) if fur else geo.outputs["Normal"], vt.inputs["Vector"])
    # camera space: +x right, +y up, +z away from the viewer; store towards the viewer as +z
    flip = nodes.new("ShaderNodeVectorMath"); flip.operation = "MULTIPLY"
    flip.inputs[1].default_value = (1, 1, -1)
    links.new(vt.outputs["Vector"], flip.inputs[0])
    scale = nodes.new("ShaderNodeVectorMath"); scale.operation = "MULTIPLY_ADD"
    scale.inputs[1].default_value = (0.5, 0.5, 0.5); scale.inputs[2].default_value = (0.5, 0.5, 0.5)
    links.new(flip.outputs["Vector"], scale.inputs[0])
    return scale.outputs["Vector"]


assign(emit_material("n_red", normal), emit_material("n_white", lambda n, l: normal(n, l, fur=True)))
render("hat_normal.png")

# ---------- plain lit render for the static page
scene.view_settings.view_transform = "Standard"
assign(bpy.data.materials["red"], bpy.data.materials["white"])
# the same matte fur in the lit render (in memory only: the file isn't saved)
wnt = bpy.data.materials["white"].node_tree
bsdf = wnt.nodes["Principled BSDF"]
rough_link = next(l for l in wnt.links if l.to_socket == bsdf.inputs["Roughness"])
metal_link = next(l for l in wnt.links if l.to_socket == bsdf.inputs["Metallic"])
mix = wnt.nodes.new("ShaderNodeMix"); mix.data_type = "FLOAT"
wnt.links.new(metal_link.from_socket, mix.inputs["Factor"])
mix.inputs["A"].default_value = FUR_ROUGHNESS
wnt.links.new(rough_link.from_socket, mix.inputs["B"])
wnt.links.new(mix.outputs["Result"], bsdf.inputs["Roughness"])
for l in [l for l in wnt.links if l.to_socket == bsdf.inputs["Specular IOR Level"]]:
    wnt.links.remove(l)                                  # (its specular map is missing anyway)
bsdf.inputs["Specular IOR Level"].default_value = 0.0   # fur: no reflection
wnt.links.new(fur_normal_node(wnt.nodes, wnt.links), bsdf.inputs["Normal"])
for name, energy, rot in [("key", 3.2, (50, -20, -35)), ("fill", 0.9, (60, 30, 140))]:
    o = bpy.data.objects.new(name, bpy.data.lights.new(name, "SUN"))
    o.data.energy = energy
    o.rotation_euler = tuple(math.radians(v) for v in rot)
    scene.collection.objects.link(o)
world = bpy.data.worlds.new("w")
world.use_nodes = True
world.node_tree.nodes["Background"].inputs["Strength"].default_value = 0.55
scene.world = world
render("hat_beauty.png")
