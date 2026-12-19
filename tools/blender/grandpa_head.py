"""Grandpa's head, made with MakeHuman (MPFB) the way Kirk & Pam are (mh_riders.py, mh_look.py).

    python tools/blender/grandpa_head.py -- apps/game/src/farm/grandpa/head.glb [--preview DIR]

(needs `pip install bpy` and the MPFB extension; see tools/blender/README.md)

A 70-year-old: a long, lean face, high cheekbones over hollow cheeks, deep-set eyes with bags
under them, a long, prominent nose, a long chin, thin lips in a closed smile, big ears. His skin is
painted on MakeHuman's UV layout: weathered and ruddy, with forehead lines, crow's feet, folds
from nose to mouth, age spots and bushy grey brows. Short grey hair at the sides and back, thin
on top (his cap covers most of it).

The game builds the rest of him (apps/game/src/farm/grandpa*) and sets this head on his neck in
place of the code-built one, under the same cap. The file holds the head (with the neck down to
his collar), the eyes and lashes, and the hair, in the head's own frame: metres, the centre of
the skull at the origin, the eyes at y = 0.005, facing +z (after glTF's y-up conversion). One
morph target, "smile", turns his easy look into the warm smile he waves his cap with.
"""

import os
import sys

import bpy  # isort: skip (must come first: it provides bmesh and mathutils)
import bmesh
import numpy as np
from mathutils import Matrix, Vector as V

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import mh_look  # noqa: E402
import mh_riders as R  # noqa: E402

argv = sys.argv[sys.argv.index("--") + 1 :] if "--" in sys.argv else []
OUT = argv[0]
PREVIEW = argv[argv.index("--preview") + 1] if "--preview" in argv else None

FACE = {
    # a long, lean face with high cheekbones over hollow cheeks and a long chin
    "head/head-oval": 0.5,
    "head/head-scale-vert-incr": 0.3,
    "head/head-scale-horiz-decr": 0.1,
    "cheek/l-cheek-bones-incr": 0.5,
    "cheek/r-cheek-bones-incr": 0.5,
    "cheek/l-cheek-volume-decr": 0.6,
    "cheek/r-cheek-volume-decr": 0.6,
    "chin/chin-height-incr": 0.35,
    "chin/chin-prominent-incr": 0.2,
    # deep-set eyes with bags under them
    "eyes/l-eye-bag-incr": 0.45,
    "eyes/r-eye-bag-incr": 0.45,
    "eyes/l-eye-height2-decr": 0.3,
    "eyes/r-eye-height2-decr": 0.3,
    "eyes/l-eye-scale-decr": 0.15,
    "eyes/r-eye-scale-decr": 0.15,
    # a long, prominent nose
    "nose/nose-scale-vert-incr": 0.45,
    "nose/nose-scale-depth-incr": 0.35,
    "nose/nose-hump-incr": 0.3,
    "nose/nose-point-down": 0.2,
    # thin lips; big ears
    "mouth/mouth-upperlip-height-decr": 0.3,
    "mouth/mouth-lowerlip-volume-decr": 0.3,
    "ears/l-ear-scale-incr": 0.45,
    "ears/r-ear-scale-incr": 0.45,
    "neck/neck-scale-depth-decr": 0.2,
}
EASY = {  # his usual look: a closed, easy smile
    "expression/units/caucasian/mouth-corner-puller": 0.55,
    "expression/units/caucasian/eye-left-slit": 0.3,
    "expression/units/caucasian/eye-right-slit": 0.3,
}
SMILE = {  # cheeks up, the corners drawn back, eyes crinkled
    "expression/units/caucasian/mouth-corner-puller": 1.0,
    "expression/units/caucasian/mouth-upward-retraction": 0.25,
    "expression/units/caucasian/eye-left-slit": 0.55,
    "expression/units/caucasian/eye-right-slit": 0.55,
}
GRANDPA = dict(who="grandpa", gender=1.0, age=0.85, muscle=0.45, weight=0.3, height=0.8, targets={**FACE, **EASY})

EYES_AT = V((0.0, -0.076, 0.005))  # Blender frame (-y is forward): the code head's eye centres
EYE_HALF = 0.028  # half the distance between them: the head the size of the code one, to fit his cap

bpy.ops.wm.read_factory_settings(use_empty=True)
R._mpfb()


def made(targets):
    body, rig = R._create(dict(GRANDPA, targets=targets))
    R._bake_shape(body)
    return body, rig


# the smile is a second person, the same but smiling: its vertices become a shape key
smiling, rig2 = made({**FACE, **SMILE})
smile_co = np.zeros(len(smiling.data.vertices) * 3)
smiling.data.vertices.foreach_get("co", smile_co)
bpy.data.objects.remove(smiling)
bpy.data.objects.remove(rig2)

body, rig = made(GRANDPA["targets"])
body.shape_key_add(name="Basis")
key = body.shape_key_add(name="smile")
key.data.foreach_set("co", smile_co)

names, face = R._regions(body, GRANDPA)
eye_z = face["eye_z"]
for m in list(body.modifiers):
    body.modifiers.remove(m)
bpy.data.objects.remove(rig)
body.parent = None
me = body.data
R._EYE_FWD[0] = V((0, -1, 0))
R._eye_uvs(body, names)

# ---- keep the head, the neck down to his collar, the eyes and lashes
show = body.vertex_groups["show"].index
shown = {v.index for v in me.vertices if any(g.group == show for g in v.groups)}
mi = {n: names.index(n) for n in names}
keep_mats = {mi["skin"], mi["lips"], mi["eye.l"], mi["eye.r"], mi["lash"]}
CUT = eye_z - 0.25  # well down the neck; cut cleanly below
bm = bmesh.new()
bm.from_mesh(me)
bm.verts.ensure_lookup_table()
bmesh.ops.delete(
    bm,
    geom=[f for f in bm.faces if f.material_index not in keep_mats or any(v.index not in shown or v.co.z < CUT for v in f.verts)],
    context="FACES",
)
bmesh.ops.delete(bm, geom=[v for v in bm.verts if not v.link_faces], context="VERTS")
bm.to_mesh(me)
bm.free()

rest_co = np.zeros(len(me.vertices) * 3)
me.attributes["rest"].data.foreach_get("vector", rest_co)
rest_co = rest_co.reshape(-1, 3)
mat_idx = np.zeros(len(me.polygons), np.int64)
me.polygons.foreach_get("material_index", mat_idx)
keep_poly = np.isin(mat_idx, [mi["skin"], mi["lips"]])
lips_path = os.path.join(R._mpfb()[2].get_mpfb_data("textures"), "mpfb_lips.jpg")
skin = mh_look.skin_material("mh_skin_grandpa", me, rest_co, keep_poly, "grandpa", face, lips_path)
eye = R.eye_material("mh_eye_grandpa", ((0.2, 0.26, 0.32), (0.36, 0.44, 0.52), (0.6, 0.68, 0.75)))
lash = bpy.data.materials.new("mh_lash_grandpa")
lash.use_nodes = True
lash.node_tree.nodes["Principled BSDF"].inputs["Base Color"].default_value = (0.3, 0.27, 0.25, 1)
slot = {"skin": skin, "lips": skin, "eye.l": eye, "eye.r": eye, "lash": lash}
for k, n in enumerate(names):
    me.materials[k] = slot.get(n, skin)
for p in me.polygons:
    p.use_smooth = True

# ---- short grey hair: a thin shell, combed back
hair_bm = R._shell(body, "hair", 0.007, 0.003, face["hair_w"])
hair_me = bpy.data.meshes.new("MH_grandpa_hair")
hair_bm.to_mesh(hair_me)
hair_bm.free()
hair_me.materials.append(mh_look.hair_material("mh_hair_grandpa", "grandpa"))
ey = face["eye_y"]
mh_look.flow_uvs(hair_me, "rest", (0, ey - 0.12, eye_z + 0.03), (0, ey + 0.2, eye_z + 0.02), reps=9, v_scale=3.0)
hair = bpy.data.objects.new("MH_grandpa_hair", hair_me)
bpy.context.scene.collection.objects.link(hair)
for p in hair_me.polygons:
    p.use_smooth = True

# ---- into the code head's frame: eyes where its eyes were, the same distance apart
for ob in (body, hair):
    for n in ("rest", "orig"):
        if n in ob.data.attributes:
            ob.data.attributes.remove(ob.data.attributes[n])
    ob.vertex_groups.clear()
mid = V((0, face["eye_y"], eye_z))
k = EYE_HALF / face["eye_x"]
xf = Matrix.Translation(EYES_AT) @ Matrix.Scale(k, 4) @ Matrix.Translation(-mid)
body.data.transform(xf)
for kb in body.data.shape_keys.key_blocks:
    for d in kb.data:
        d.co = xf @ d.co
hair.data.transform(xf)

# ---- the neck: tucked in towards the bottom so it ends inside the game's own neck (radius about
# 5.4 cm, its centre 0.8 cm behind the eyes' plane, here at y = +0.008), and cut off cleanly
# under the jaw
NECK_AXIS, NECK_R, NECK_CUT = 0.008, 0.049, -0.135


def tuck(c):
    t = mh_look.smooth((-0.075 - c[:, 2]) / 0.045)
    d = c[:, :2] - np.array([0.0, NECK_AXIS])
    r = np.linalg.norm(d, axis=1) + 1e-9
    r2 = np.minimum(r, r + (NECK_R - r) * t)
    c[:, :2] = np.array([0.0, NECK_AXIS]) + d * (r2 / r)[:, None]
    return c


for kb in body.data.shape_keys.key_blocks:
    c = np.zeros(len(kb.data) * 3)
    kb.data.foreach_get("co", c)
    kb.data.foreach_set("co", tuck(c.reshape(-1, 3)).ravel())
basis = np.zeros(len(body.data.vertices) * 3)
body.data.shape_keys.key_blocks["Basis"].data.foreach_get("co", basis)
body.data.vertices.foreach_set("co", basis)
bm = bmesh.new()
bm.from_mesh(body.data)
bmesh.ops.bisect_plane(bm, geom=list(bm.verts) + list(bm.edges) + list(bm.faces), plane_co=(0, 0, NECK_CUT), plane_no=(0, 0, 1), clear_inner=True)
bm.to_mesh(body.data)
bm.free()
body.name = body.data.name = "MH_grandpa_head"
print("SCALE", round(k, 3), "eye_x", round(face["eye_x"], 4))

if PREVIEW:
    import math

    os.makedirs(PREVIEW, exist_ok=True)
    scene = bpy.context.scene
    cam = bpy.data.objects.new("cam", bpy.data.cameras.new("cam"))
    scene.collection.objects.link(cam)
    scene.camera = cam
    cam.data.type = "ORTHO"
    cam.data.ortho_scale = 0.34
    sun = bpy.data.objects.new("sun", bpy.data.lights.new("sun", "SUN"))
    sun.data.energy = 3.5
    sun.rotation_euler = (math.radians(55), 0, math.radians(160))
    scene.collection.objects.link(sun)
    w = bpy.data.worlds.new("w")
    w.use_nodes = True
    w.node_tree.nodes["Background"].inputs[0].default_value = (0.75, 0.8, 0.9, 1)
    scene.world = w
    scene.render.engine = "CYCLES"
    scene.cycles.samples = 16
    scene.render.resolution_x = scene.render.resolution_y = 500
    scene.view_settings.view_transform = "Standard"
    c = V((0, 0, -0.01))
    for name, yaw, smile in (("front", 0, 0), ("34", 35, 0), ("side", 90, 0), ("smile", 20, 1)):
        body.data.shape_keys.key_blocks["smile"].value = smile
        a = math.radians(yaw)
        cam.location = c + V((math.sin(a), -math.cos(a), 0.02)) * 1.5
        cam.rotation_euler = (c - cam.location).to_track_quat("-Z", "Y").to_euler()
        scene.render.filepath = os.path.join(PREVIEW, f"grandpa-{name}.png")
        bpy.ops.render.render(write_still=True)
    body.data.shape_keys.key_blocks["smile"].value = 0

bpy.ops.object.select_all(action="DESELECT")
for ob in (body, hair):
    ob.select_set(True)
os.makedirs(os.path.dirname(os.path.abspath(OUT)), exist_ok=True)
bpy.ops.export_scene.gltf(
    filepath=OUT,
    export_format="GLB",
    use_selection=True,
    export_yup=True,
    export_image_format="JPEG",
    export_morph=True,
    export_morph_normal=False,
    export_skins=False,
    export_animations=False,
    export_cameras=False,
    export_lights=False,
    export_apply=False,
)
print("WROTE", OUT, os.path.getsize(OUT) // 1024, "KB")
