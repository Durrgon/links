"""Render the Santa hat from the house scene as lighting maps for the links site (js/lit.js
lights it live) plus a plain lit render for the static page; then pack them with
scripts/make_santa_hat.py.

The hat is the "santa_hat(BLENDER)" object in D:/BlenderStuff/HouseScene/House-scene.blend: a
stock model (its red uses the stock color.jpg) with a custom white band from Substance
Painter (gold "Nattfödd" lettering; Documents/Adobe/Adobe Substance 3D Painter/export/white_*).
Run from the repo root:
  "G:/SteamLibrary/steamapps/common/Blender/blender.exe" -b "D:/BlenderStuff/HouseScene/House-scene.blend" \
      --python scripts/render_santa_hat_blender.py -- <out_dir> 900
  python scripts/make_santa_hat.py <out_dir>
The .blend is never saved. Outputs (all the same framing, transparent background):
  hat_albedo.png  colour (the stock red; the white band's own texture with the gold name)
  hat_normal.png  surface direction in the camera's frame (RGB = XYZ * 0.5 + 0.5)
  hat_metal.png   R: metallic (the gold lettering), G: roughness
  hat_beauty.png  lit render, for the static page
"""
import bpy, sys, math, os
from mathutils import Vector, Euler

args = sys.argv[sys.argv.index("--") + 1:]
out = args[0]
size = int(args[1]) if len(args) > 1 else 512
os.makedirs(out, exist_ok=True)
src = bpy.data.objects["santa_hat(BLENDER)"]

scene = bpy.data.scenes.new("HatOnly")
hat = src.copy()
hat.data = src.data.copy()
scene.collection.objects.link(hat)
hat.location = (0, 0, 0)
hat.scale = (1, 1, 1)
# front view (lettering to the camera), tipped 14 degrees anticlockwise on screen
tilt = Euler((0, math.radians(-14), 0)).to_matrix() @ Euler((math.radians(90), 0, 0)).to_matrix()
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
    comb = nodes.new("ShaderNodeCombineColor")
    links.new(sep_m.outputs[0], comb.inputs[0])
    links.new(sep_r.outputs[0], comb.inputs[1])
    return comb.outputs["Color"]


red_rough = bpy.data.materials["red"].node_tree.nodes["Principled BSDF"].inputs["Roughness"].default_value
assign(emit_material("m_red", lambda n, l: rgb(n, (0, red_rough, 0, 1))),
       emit_material("m_white", white_mr))
# these are data, not colours: keep them linear in the file
scene.view_settings.view_transform = "Raw"
render("hat_metal.png")


# ---------- normals in the camera's frame
def normal(nodes, links):
    geo = nodes.new("ShaderNodeNewGeometry")
    vt = nodes.new("ShaderNodeVectorTransform")
    vt.vector_type = "NORMAL"; vt.convert_from = "WORLD"; vt.convert_to = "CAMERA"
    links.new(geo.outputs["Normal"], vt.inputs["Vector"])
    # camera space: +x right, +y up, +z away from the viewer; store towards the viewer as +z
    flip = nodes.new("ShaderNodeVectorMath"); flip.operation = "MULTIPLY"
    flip.inputs[1].default_value = (1, 1, -1)
    links.new(vt.outputs["Vector"], flip.inputs[0])
    scale = nodes.new("ShaderNodeVectorMath"); scale.operation = "MULTIPLY_ADD"
    scale.inputs[1].default_value = (0.5, 0.5, 0.5); scale.inputs[2].default_value = (0.5, 0.5, 0.5)
    links.new(flip.outputs["Vector"], scale.inputs[0])
    return scale.outputs["Vector"]


nm = emit_material("n", normal)
assign(nm, nm)
render("hat_normal.png")

# ---------- plain lit render for the static page
scene.view_settings.view_transform = "Standard"
assign(bpy.data.materials["red"], bpy.data.materials["white"])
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
