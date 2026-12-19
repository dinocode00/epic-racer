"""Kirk and Pam as MakeHuman people, for whitehorse.py --riders mpfb (a draft to compare with the
painted cartoon riders).

The bodies come from MPFB, the MakeHuman plugin for Blender (its base mesh and targets are CC0):
a young man and a young woman, with a smile. Each is posed on the horse with the plugin's
game-engine skeleton, then frozen in that pose; the clothes are the body's own skin, coloured and
puffed out a little (a white T-shirt, blue jeans, boots or sneakers), the hair a shell grown out of
the scalp, the eyebrows a thinner one. Their vertices keep MakeHuman's bone weights, renamed to the
horse rig's rider bones (whitehorse.py builds those bones where these people's joints are).

MPFB has to be installed as a Blender extension first (see README.md). Blender's coordinates
here are the horse's: x = right, y = forward, z = up.
"""

import math
import os

import addon_utils
import bmesh
import bpy
import numpy as np
from mathutils import Matrix, Vector

import mh_look

V = Vector

MOD = "bl_ext.user_default.mpfb"


def _mpfb():
    addon_utils.enable(MOD, default_set=True)
    from bl_ext.user_default.mpfb.services.humanservice import HumanService
    from bl_ext.user_default.mpfb.services.locationservice import LocationService
    from bl_ext.user_default.mpfb.services.targetservice import TargetService

    return HumanService, TargetService, LocationService


def smooth(x):
    x = max(0.0, min(1.0, x))
    return x * x * (3 - 2 * x)


# ---------------------------------------------------------------- the people


# Shapes from MakeHuman's targets, after a photo of the two of them (see mh_look.py).
KIRK = dict(
    who="kirk",
    gender=1.0,
    muscle=0.6,
    weight=0.55,
    height=0.55,
    targets={
        # a round, broad face with full cheeks and a rounded chin
        "head/head-round": 0.25,
        "head/head-square": 0.3,
        "head/head-fat-incr": 0.1,
        "cheek/l-cheek-volume-incr": 0.2,
        "cheek/r-cheek-volume-incr": 0.2,
        "chin/chin-width-incr": 0.35,
        "chin/chin-height-decr": 0.2,
        "forehead/forehead-scale-vert-incr": 0.2,
        # a broad nose, rounded at the tip
        "nose/nose-scale-horiz-incr": 0.35,
        "nose/nose-point-width-incr": 0.45,
        "nose/nose-flaring-incr": 0.3,
        "nose/nose-volume-incr": 0.25,
        # a wide, open, toothy smile, and eyes narrowed by it
        "mouth/mouth-scale-horiz-incr": 0.25,
        "expression/units/caucasian/mouth-corner-puller": 0.95,
        "expression/units/caucasian/mouth-open": 0.1,
        "expression/units/caucasian/mouth-upward-retraction": 0.7,
        "expression/units/caucasian/eye-left-slit": 0.35,
        "expression/units/caucasian/eye-right-slit": 0.35,
        # smaller, lower-lidded eyes with smile-lifted cheeks under them; a grown-up face
        "eyes/l-eye-scale-decr": 0.15,
        "eyes/r-eye-scale-decr": 0.15,
        "eyes/l-eye-height2-decr": 0.25,
        "eyes/r-eye-height2-decr": 0.25,
        "eyes/l-eye-bag-incr": 0.3,
        "eyes/r-eye-bag-incr": 0.3,
        "head/head-age-incr": 0.3,
        "ears/l-ear-wing-incr": 0.25,
        "ears/r-ear-wing-incr": 0.25,
    },
)
PAM = dict(
    who="pam",
    gender=0.0,
    muscle=0.45,
    weight=0.38,
    height=0.45,
    cupsize=0.5,
    targets={
        # a longer oval face: high cheekbones, slim cheeks, a narrow, pointed chin
        "head/head-oval": 0.6,
        "head/head-scale-vert-incr": 0.25,
        "head/head-scale-horiz-decr": 0.15,
        "eyes/l-eye-scale-decr": 0.35,
        "eyes/r-eye-scale-decr": 0.35,
        "eyes/l-eye-height2-decr": 0.35,
        "eyes/r-eye-height2-decr": 0.35,
        "head/head-age-incr": 0.2,
        "forehead/forehead-scale-vert-incr": 0.25,
        "cheek/l-cheek-bones-incr": 0.45,
        "cheek/r-cheek-bones-incr": 0.45,
        "cheek/l-cheek-volume-decr": 0.3,
        "cheek/r-cheek-volume-decr": 0.3,
        "chin/chin-width-decr": 0.35,
        "chin/chin-prominent-incr": 0.3,
        # a slim, straight nose
        "nose/nose-scale-horiz-decr": 0.25,
        "nose/nose-scale-vert-incr": 0.2,
        "nose/nose-point-width-decr": 0.2,
        # thin lips in a gentle, closed smile; eyes smiling a little
        "mouth/mouth-upperlip-height-decr": 0.3,
        "mouth/mouth-lowerlip-volume-decr": 0.25,
        "expression/units/caucasian/mouth-corner-puller": 0.6,
        "expression/units/caucasian/eye-left-slit": 0.3,
        "expression/units/caucasian/eye-right-slit": 0.3,
        "expression/units/caucasian/eyebrows-left-inner-up": 0.15,
        "expression/units/caucasian/eyebrows-right-inner-up": 0.15,
    },
    part_x=-0.03,  # her parting, on her right (MakeHuman's +x is her left)
)


def _create(spec):
    HumanService, TargetService, LocationService = _mpfb()
    macro = TargetService.get_default_macro_info_dict()
    for k in ("gender", "muscle", "weight", "height", "cupsize"):
        if k in spec:
            macro[k] = spec[k]
    macro["age"] = spec.get("age", 0.5)  # 0.5 is 25 years, 1.0 is 90
    macro["race"] = {"asian": 0.0, "caucasian": 1.0, "african": 0.0}
    body = HumanService.create_human(macro_detail_dict=macro, scale=0.1)
    tdir = LocationService.get_mpfb_data("targets")
    for rel, w in spec["targets"].items():
        TargetService.load_target(body, os.path.join(tdir, rel + ".target.gz"), weight=w)
    rig = HumanService.add_builtin_rig(body, "game_engine")
    body.name = rig.name = "MH_" + spec["who"]
    return body, rig


def _group_verts(obj, name, min_w=0.5):
    gi = obj.vertex_groups[name].index
    return [v.index for v in obj.data.vertices if any(e.group == gi and e.weight > min_w for e in v.groups)]


def _weights(obj):
    """vertex index -> {group name: weight}"""
    names = {g.index: g.name for g in obj.vertex_groups}
    return [{names[e.group]: e.weight for e in v.groups} for v in obj.data.vertices]


# ---------------------------------------------------------------- regions (on the neutral mesh)


def _texture_mask(name):
    path = os.path.join(_mpfb()[2].get_mpfb_data("textures"), name)
    img = bpy.data.images.load(path, check_existing=True)
    w, h = img.size
    px = list(img.pixels)
    return lambda u, v: px[(min(h - 1, max(0, int(v * h))) * w + min(w - 1, max(0, int(u * w)))) * 4]


def _bake_shape(body):
    """Apply the shape keys (the person's build and expression) to the mesh."""
    bpy.ops.object.select_all(action="DESELECT")
    bpy.context.view_layer.objects.active = body
    body.select_set(True)
    if body.data.shape_keys:
        bpy.ops.object.shape_key_remove(all=True, apply_mix=True)


def _regions(body, spec):
    """Mark what each face of the body is: skin, lips, shirt, jeans, shoes or eyes, how far each
    vertex is puffed out (clothes), and where the hair grows. Done on the person standing in
    MakeHuman's pose (facing -y), before posing. The hems are clean cuts: the mesh is sliced along
    the neckline, the sleeves, the waistband and the shoe tops first."""
    me = body.data
    W = _weights(body)
    co = [v.co.copy() for v in me.vertices]

    def centre(group):
        vs = _group_verts(body, group, 0.0)
        return sum((co[i] for i in vs), V()) / len(vs)

    J = {n: centre("joint-" + n) for n in ("neck", "pelvis", "l-shoulder", "l-elbow", "r-shoulder", "r-elbow", "l-ankle", "l-eye", "r-eye", "head")}
    eye_z = (J["l-eye"].z + J["r-eye"].z) / 2
    eye_y = J["l-eye"].y  # the front of the face is towards -y
    body_vs = set(_group_verts(body, "body"))
    ARM = ("upperarm", "lowerarm", "hand", "index", "middle", "ring", "pinky", "thumb")
    arm_of = [sum(w for n, w in W[i].items() if n.startswith(ARM)) for i in range(len(co))]

    # ---- the cuts
    neck_co = J["neck"] + V((0, -0.01, -0.035))
    neck_no = V((0, -0.42, 1)).normalized()  # lower at the front: a crew neck
    waist_co = J["pelvis"] + V((0, 0, 0.07))
    ankle_z = J["l-ankle"].z + 0.035
    sleeves = {}
    for s in ("l", "r"):
        a, b = J[s + "-shoulder"], J[s + "-elbow"]
        sleeves[s] = (a.lerp(b, 0.45), (b - a).normalized())

    bm = bmesh.new()
    bm.from_mesh(me)
    bm.verts.ensure_lookup_table()

    def cut(pick, co_, no):
        faces = [f for f in bm.faces if all(v.index in body_vs or v.index >= len(co) for v in f.verts) and pick(f)]
        geom = list({e for f in faces for e in f.edges}) + faces + list({v for f in faces for v in f.verts})
        bmesh.ops.bisect_plane(bm, geom=geom, plane_co=co_, plane_no=no)

    def fc(f):
        return f.calc_center_median()

    def farm(f):
        return sum(arm_of[v.index] if v.index < len(arm_of) else 0.5 for v in f.verts) / len(f.verts)

    cut(lambda f: abs(fc(f).x) < 0.12 and abs(fc(f).z - neck_co.z) < 0.12 and farm(f) < 0.3, neck_co, neck_no)
    cut(lambda f: farm(f) < 0.3 and abs(fc(f).z - waist_co.z) < 0.08, waist_co, V((0, 0, 1)))
    cut(lambda f: fc(f).z < 0.3, V((0, 0, ankle_z)), V((0, 0, 1)))
    for s, (c, n) in sleeves.items():
        side = 1 if c.x > 0 else -1
        cut(lambda f, side=side, c=c: farm(f) > 0.3 and fc(f).x * side > 0 and (fc(f) - c).length < 0.12, c, n)
    bm.to_mesh(me)
    bm.free()
    me.update()

    # the cut added vertices: read everything again
    W = _weights(body)
    co = [v.co.copy() for v in me.vertices]
    n0 = len(arm_of)
    body_vs = {i for i in range(len(co)) if i in body_vs or i >= n0}
    arm_of = [sum(w for n, w in W[i].items() if n.startswith(ARM)) for i in range(len(co))]
    keep = set(body_vs)
    eyes = {"l": set(_group_verts(body, "helper-l-eye")), "r": set(_group_verts(body, "helper-r-eye"))}
    lashes = set()
    for g in body.vertex_groups:
        if g.name.startswith("helper-") and "eyelashes" in g.name:
            lashes |= set(_group_verts(body, g.name))
    teeth = set()
    if spec["who"] == "kirk":  # his smile shows his teeth
        teeth = set(_group_verts(body, "helper-upper-teeth")) | set(_group_verts(body, "helper-lower-teeth"))
    keep |= eyes["l"] | eyes["r"] | lashes | teeth

    def classify(p, arm):
        if p.z < ankle_z and abs(p.x) > 0.03:
            return "shoes"
        if arm >= 0.5:
            c, n = sleeves["l" if p.x > 0 else "r"]
            if (J["l-shoulder"].x > 0) != (p.x > 0):
                c, n = sleeves["r" if p.x > 0 else "l"]
            return "shirt" if (p - c).dot(n) < 0 else "skin"
        if p.z < waist_co.z:
            return "jeans"
        if (p - neck_co).dot(neck_no) < 0:
            return "shirt"
        return "skin"

    PUFF = {"shirt": 0.005, "jeans": 0.0035, "shoes": 0.007}

    part_x = spec.get("part_x", 0.0)
    co_np = np.array([tuple(c) for c in co])
    margin = mh_look.hair_margin(co_np, spec["who"], eye_z, eye_y, part_x)
    groove = mh_look.part_groove(co_np, spec["who"], eye_z, eye_y, part_x)

    ear = _texture_mask("mpfb_ears.jpg")
    lips = _texture_mask("mpfb_lips.jpg")
    uv = me.uv_layers[0].data

    names = ["skin", "lips", "shirt", "jeans", "shoes", "eye.l", "eye.r", "lash", "teeth"]
    for name in names:
        me.materials.append(bpy.data.materials.get("mh_" + name) or bpy.data.materials.new("mh_" + name))
    puff = [0.0] * len(co)
    ears = set()
    for poly in me.polygons:
        vs = poly.vertices
        if all(i in eyes["l"] for i in vs):
            poly.material_index = names.index("eye.l")
            continue
        if all(i in eyes["r"] for i in vs):
            poly.material_index = names.index("eye.r")
            continue
        if all(i in lashes for i in vs):
            poly.material_index = names.index("lash")
            continue
        if all(i in teeth for i in vs):
            poly.material_index = names.index("teeth")
            continue
        if not all(i in keep for i in vs):
            continue
        p = sum((co[i] for i in vs), V()) / len(vs)
        k = classify(p, sum(arm_of[i] for i in vs) / len(vs))
        u, v = sum((uv[li].uv for li in poly.loop_indices), V((0, 0))) / len(poly.loop_indices)
        if k == "skin" and lips(u, v) > 0.5:
            k = "lips"
        if ear(u, v) > 0.25:
            ears.update(vs)
        poly.material_index = names.index(k)
        for i in vs:
            puff[i] = max(puff[i], PUFF.get(k, 0.0))

    def head_w(i):
        return W[i].get("head", 0.0) + W[i].get("neck_01", 0.0) * 0.5

    gp = body.vertex_groups.new(name="puff")
    hair = body.vertex_groups.new(name="hair")
    from mathutils.kdtree import KDTree

    ear_tree = KDTree(max(1, len(ears)))
    for k, i in enumerate(ears):
        ear_tree.insert(co[i], k)
    ear_tree.balance()

    def hair_w(P):
        """How much hair grows at rest positions P (n, 3): eased in from a centimetre under the
        hairline (so the hair's edge is a smooth curve), thicker on top, none on the ears (it
        thins out within 8 mm of them) nor on Pam's parting."""
        m = mh_look.hair_margin(P, spec["who"], eye_z, eye_y, part_x)
        top = mh_look.smooth((P[:, 2] - eye_z - 0.03) / 0.08)
        ear = np.array([ear_tree.find(V(p))[2] if ears else 1.0 for p in P])
        g = mh_look.part_groove(P, spec["who"], eye_z, eye_y, part_x)
        return mh_look.smooth((m + 0.012) / 0.02) * (0.55 + 0.45 * top) * mh_look.smooth(ear / 0.008) * g

    w_all = hair_w(co_np)

    for i in keep:
        if puff[i]:
            gp.add([i], puff[i] / 0.01, "REPLACE")  # a weight of 1 is a centimetre
        if co[i].z > eye_z - 0.2 and i in body_vs:
            if margin[i] > -0.08:  # well past the hairline: the shell is cut smoothly inside this
                hair.add([i], max(w_all[i], 0.001), "REPLACE")

    # where each vertex is now, for painting the skin and combing the hair after posing
    rest = me.attributes.new("rest", "FLOAT_VECTOR", "POINT")
    rest.data.foreach_set("vector", co_np.ravel())
    show = body.vertex_groups.new(name="show")
    show.add(list(keep), 1.0, "REPLACE")
    body.modifiers["Hide helpers"].vertex_group = "show"
    face = dict(eye_z=eye_z, eye_y=eye_y, eye_x=abs(J["l-eye"].x), part_x=part_x, hair_w=hair_w)
    return names, face


# ---------------------------------------------------------------- posing


class Poser:
    """Poses a MakeHuman skeleton by aiming its bones at points in the scene."""

    def __init__(self, rig):
        self.rig = rig

    @property
    def inv(self):
        return self.rig.matrix_world.inverted()

    def upd(self):
        bpy.context.view_layer.update()

    def head(self, name):
        self.upd()
        return self.rig.matrix_world @ self.rig.pose.bones[name].head

    def tail(self, name):
        self.upd()
        return self.rig.matrix_world @ self.rig.pose.bones[name].tail

    def matrix(self, name):
        self.upd()
        return self.rig.matrix_world @ self.rig.pose.bones[name].matrix

    def aim(self, name, target, twist=0.0):
        """Turn a bone about its head so its tail points at target (world), then twist it."""
        self.upd()
        pb = self.rig.pose.bones[name]
        M = pb.matrix.copy()
        h = M.translation.copy()
        cur = (M.to_3x3() @ V((0, 1, 0))).normalized()
        want = (self.inv @ V(target) - h).normalized()
        R = cur.rotation_difference(want).to_matrix().to_4x4()
        M = Matrix.Translation(h) @ R @ Matrix.Translation(-h) @ M
        if twist:
            M = M @ Matrix.Rotation(twist, 4, "Y")
        pb.matrix = M

    def turn(self, name, axis, angle):
        """Rotate a bone about its head by angle round a world axis."""
        self.upd()
        pb = self.rig.pose.bones[name]
        M = pb.matrix.copy()
        h = M.translation.copy()
        ax = (self.inv.to_3x3() @ V(axis)).normalized()
        pb.matrix = Matrix.Translation(h) @ Matrix.Rotation(angle, 4, ax) @ Matrix.Translation(-h) @ M

    def limb(self, upper, lower, target, pole):
        """Two-bone IK: upper's head stays, lower's tail goes to target, the joint towards pole."""
        a = self.rig.data.bones[upper].length
        b = self.rig.data.bones[lower].length
        s = self.head(upper)
        t = V(target)
        d = t - s
        L = min(d.length, (a + b) * 0.999)
        n = d.normalized()
        x = (a * a - b * b + L * L) / (2 * L)
        h = math.sqrt(max(0.0, a * a - x * x))
        p = V(pole) - s
        perp = (p - n * p.dot(n)).normalized()
        joint = s + n * x + perp * h
        self.aim(upper, joint)
        self.aim(lower, s + n * L)


def _place(rig, hip_at):
    """Turn the person to face +y (MakeHuman faces -y) with the pelvis at hip_at."""
    rig.rotation_euler = (0, 0, math.pi)
    bpy.context.view_layer.update()
    pel = rig.matrix_world @ rig.data.bones["pelvis"].head_local
    rig.location += V(hip_at) - pel
    bpy.context.view_layer.update()


def _fingers(P, side, curl, spread=0.0):
    for f in ("index", "middle", "ring", "pinky"):
        for j in (1, 2, 3):
            n = f"{f}_0{j}_{side}"
            M = P.matrix(n)
            # curl round the bone's own x axis (the knuckle hinge)
            P.turn(n, M.to_3x3() @ V((1, 0, 0)), curl * (0.8 if j == 1 else 1.0))


def pose_kirk(P, at):
    """Kirk: upright at the front of the saddle, knees round the horse, hands up holding the reins."""
    _place(P.rig, at["hip"])
    up = V((0, 0.12, 1)).normalized()
    for n in ("pelvis", "spine_01", "spine_02", "spine_03"):
        P.aim(n, P.head(n) + up)
    P.aim("neck_01", P.head("neck_01") + V((0, 0.18, 1)))
    P.aim("head", P.head("head") + V((0, 0.02, 1)))
    for side, s in (("l", -1), ("r", 1)):
        hip = P.head(f"thigh_{side}")
        P.limb(f"thigh_{side}", f"calf_{side}", hip + V((s * 0.3, 0.1, -0.68)), hip + V((s * 0.5, 0.9, -0.3)))
        a = P.head(f"foot_{side}")
        P.aim(f"foot_{side}", a + V((s * 0.02, 0.11, -0.05)))
        P.aim(f"ball_{side}", P.head(f"ball_{side}") + V((0, 0.1, -0.01)))
        P.limb(f"upperarm_{side}", f"lowerarm_{side}", at["hand"] + V((s * 0.11, 0, 0)), P.head(f"upperarm_{side}") + V((s * 0.5, -0.1, -0.6)))
        w = P.head(f"hand_{side}")
        P.aim(f"hand_{side}", w + V((-s * 0.05, 0.1, 0.0)))
        _fingers(P, side, 1.1)


def pose_pam(P, at, kirk_front):
    """Pam: behind him, leaning into his back with her arms round his waist, her head beside his
    right shoulder turned to look ahead and to the right."""
    _place(P.rig, at["hip"])
    P.aim("pelvis", P.head("pelvis") + V((0.0, 0.2, 1)))
    P.aim("spine_01", P.head("spine_01") + V((0.05, 0.35, 1)))
    P.aim("spine_02", P.head("spine_02") + V((0.15, 0.45, 1)))
    P.aim("spine_03", P.head("spine_03") + V((0.4, 0.55, 1)))
    P.aim("neck_01", P.head("neck_01") + V((0.4, 0.45, 1)))
    P.aim("head", P.head("head") + V((-0.4, 0.1, 1)))
    P.turn("head", (0, 0, 1), -0.55)  # look ahead and to the right
    for side, s in (("l", -1), ("r", 1)):
        hip = P.head(f"thigh_{side}")
        P.limb(f"thigh_{side}", f"calf_{side}", hip + V((s * 0.4, 0.04, -0.6)), hip + V((s * 0.8, 0.8, -0.25)))
        a = P.head(f"foot_{side}")
        P.aim(f"foot_{side}", a + V((s * 0.02, 0.11, -0.05)))
        P.aim(f"ball_{side}", P.head(f"ball_{side}") + V((0, 0.1, -0.01)))
        hand = kirk_front + V((s * 0.07, 0.0, 0.0))
        P.limb(f"upperarm_{side}", f"lowerarm_{side}", hand, P.head(f"upperarm_{side}") + V((s * 0.6, -0.1, -0.2)))
        P.aim(f"hand_{side}", P.head(f"hand_{side}") + V((-s * 0.1, 0.02, -0.03)))
        _fingers(P, side, 0.25)


# ---------------------------------------------------------------- freezing and dressing


def _freeze(body, rig):
    """Apply the shape keys and the pose to the mesh, drop the helpers, and leave the mesh in
    world space with no parent."""
    bpy.ops.object.select_all(action="DESELECT")
    bpy.context.view_layer.objects.active = body
    body.select_set(True)
    if body.data.shape_keys:
        bpy.ops.object.shape_key_remove(all=True, apply_mix=True)
    bpy.ops.object.modifier_apply(modifier="Armature")
    bpy.ops.object.modifier_apply(modifier="Hide helpers")
    M = body.matrix_world.copy()
    body.parent = None
    body.matrix_world = M
    bpy.ops.object.transform_apply(location=True, rotation=True, scale=True)


def _shell(body, group, thick, inset, weight):
    """A shell grown out of the skin faces whose vertices are all in group: the faces copied and
    subdivided once, each vertex to move out along its normal by thick * weight - inset. Rather
    than let it sink into the skin at the edge (two near-parallel surfaces cross in a ragged
    line), it is cut cleanly along the line where it stands 0.8 mm proud of the skin, so the
    hairline is a smooth curve. Returns a bmesh that keeps the body's vertex groups (its deform
    layer), weights included."""
    me = body.data
    gi = body.vertex_groups[group].index
    bm = bmesh.new()
    bm.from_mesh(me)
    dl = bm.verts.layers.deform.active
    bmesh.ops.delete(bm, geom=[f for f in bm.faces if not all(gi in v[dl] for v in f.verts)], context="FACES_ONLY")
    bmesh.ops.delete(bm, geom=[v for v in bm.verts if not v.link_faces], context="VERTS")
    bmesh.ops.subdivide_edges(bm, edges=bm.edges[:], cuts=2, use_grid_fill=True, smooth=1.0)
    # how much hair, worked out afresh at each new vertex from where it was on the rest pose
    rl = bm.verts.layers.float_vector["rest"]
    verts = list(bm.verts)
    k = weight(np.array([tuple(v[rl]) for v in verts]))
    edge = 0.0008
    val = {v: thick * w - inset for v, w in zip(verts, k)}
    cut = set()
    for e in list(bm.edges):
        a, b = e.verts
        da, db = val[a] - edge, val[b] - edge
        if da * db < 0:
            _e, nv = bmesh.utils.edge_split(e, a, da / (da - db))
            val[nv] = edge
            cut.add(nv)
    for f in list(bm.faces):
        cv = [v for v in f.verts if v in cut]
        if len(cv) == 2 and not any(e.other_vert(cv[0]) is cv[1] for e in cv[0].link_edges):
            bmesh.ops.connect_verts(bm, verts=cv)
    bmesh.ops.delete(bm, geom=[v for v in bm.verts if val.get(v, edge) < edge - 1e-6], context="VERTS")
    bm.normal_update()
    moves = [v.normal * val.get(v, edge) for v in bm.verts]
    for v, m in zip(bm.verts, moves):
        v.co += m
    for f in bm.faces:
        f.material_index = 0
        f.smooth = True
    return bm


def _puff(body):
    """Clothes stand off the skin a little: move vertices out along their normals by 'puff'."""
    me = body.data
    gi = body.vertex_groups["puff"].index
    bm = bmesh.new()
    bm.from_mesh(me)
    bm.verts.ensure_lookup_table()
    normals = [v.normal.copy() for v in bm.verts]
    bm.free()
    for v in me.vertices:
        for e in v.groups:
            if e.group == gi:
                v.co += normals[v.index] * e.weight * 0.01


def _eye_uvs(body, names):
    """The helper eyeballs: a planar map from the front, so the game can paint an iris in the
    middle of the texture (u, v = 0.5 at the pupil; the eye's radius maps to 0.5)."""
    me = body.data
    uv = me.uv_layers[0].data
    for side in ("l", "r"):
        mi = names.index("eye." + side)
        polys = [p for p in me.polygons if p.material_index == mi]
        vs = {i for p in polys for i in p.vertices}
        if not vs:
            continue
        c = sum((me.vertices[i].co for i in vs), V()) / len(vs)
        r = max((me.vertices[i].co - c).length for i in vs)
        fwd = _EYE_FWD[0]
        right = V((0, 0, 1)).cross(fwd).normalized() * -1
        up = fwd.cross(right).normalized() * -1
        for p in polys:
            for li in p.loop_indices:
                d = me.vertices[me.loops[li].vertex_index].co - c
                uv[li].uv = (0.5 + d.dot(right) / (2 * r), 0.5 + d.dot(up) / (2 * r))


_EYE_FWD = [V((0, 1, 0))]


def eye_material(name, iris):
    """An eyeball's material: white, with an iris (iris: outer, middle and inner rgb, 0-1) and a
    pupil in the middle of its texture, which _eye_uvs maps onto the front of the eye."""
    import numpy as np

    n = 256
    y, x = np.mgrid[0:n, 0:n]
    r = np.hypot(x - n / 2 + 0.5, y - n / 2 + 0.5) / n  # 0.5 at the eye's edge
    a = np.arctan2(y - n / 2, x - n / 2)
    img = np.ones((n, n, 4))
    img[..., :3] = (0.95, 0.94, 0.92)
    outer, mid, inner = (np.array(c) for c in iris)
    t = np.clip(r / 0.2, 0, 1)[..., None]
    col = np.where(t < 0.55, inner + (mid - inner) * (t / 0.55), mid + (outer - mid) * ((t - 0.55) / 0.45))
    col = col * (0.85 + 0.15 * np.sin(a * 23)[..., None] * (r > 0.07)[..., None])  # fibres
    col = np.where((r > 0.18)[..., None], col * 0.55, col)  # dark ring round the iris
    iris_in = (r < 0.2)[..., None]
    img[..., :3] = np.where(iris_in, col, img[..., :3])
    img[..., :3] = np.where((r < 0.075)[..., None], 0.03, img[..., :3])  # pupil
    hl = np.hypot(x - n * 0.42, y - n * 0.6) / n < 0.03  # a highlight
    img[..., :3] = np.where(hl[..., None], 1.0, img[..., :3])
    im = bpy.data.images.new(name, n, n)
    im.pixels.foreach_set(img.astype(np.float32).ravel())
    im.pack()
    m = bpy.data.materials.new(name)
    m.use_nodes = True
    tex = m.node_tree.nodes.new("ShaderNodeTexImage")
    tex.image = im
    bsdf = m.node_tree.nodes["Principled BSDF"]
    m.node_tree.links.new(tex.outputs[0], bsdf.inputs["Base Color"])
    bsdf.inputs["Roughness"].default_value = 0.15
    return m


def build(who, at, materials, kirk_front=None):
    """Build Kirk or Pam on the horse. at: {"hip": seat point, "hand": where Kirk's fists meet}.
    materials: name -> bpy material for shirt, denim, shoes, eye and lash (skin and hair are
    made here, textured: mh_look.py).
    Returns (objects, joints) - the objects weighted to MakeHuman's bone names, and the world
    positions of the joints the horse rig's rider bones are built on."""
    spec = KIRK if who == "kirk" else PAM
    body, rig = _create(spec)
    _bake_shape(body)
    names, face = _regions(body, spec)
    P = Poser(rig)
    if who == "kirk":
        pose_kirk(P, at)
    else:
        pose_pam(P, at, kirk_front)
    joints = {}
    for n in ("pelvis", "spine_01", "spine_02", "spine_03", "neck_01", "head", "upperarm_l", "upperarm_r", "lowerarm_l", "lowerarm_r", "hand_l", "hand_r"):
        joints[n] = (P.head(n), P.tail(n))
    hm = P.matrix("head")
    # the face's forward direction: MakeHuman's -y, carried by the head's pose
    rest = rig.matrix_world @ rig.data.bones["head"].matrix_local
    turn = (hm @ rest.inverted()).to_3x3()
    fwd = (turn @ (rig.matrix_world.to_3x3() @ V((0, -1, 0)))).normalized()
    joints["face_fwd"] = fwd
    joints["head_up"] = (turn @ V((0, 0, 1))).normalized()
    _freeze(body, rig)
    bpy.data.objects.remove(rig)
    _puff(body)
    _EYE_FWD[0] = fwd
    _eye_uvs(body, names)
    me = body.data

    # the skin, painted (face, hairline, lips...) on the head and neck
    rest_co = np.zeros(len(me.vertices) * 3)
    me.attributes["rest"].data.foreach_get("vector", rest_co)
    rest_co = rest_co.reshape(-1, 3)
    mat_idx = np.zeros(len(me.polygons), np.int64)
    me.polygons.foreach_get("material_index", mat_idx)
    head_z = rest_co[:, 2] > face["eye_z"] - 0.3
    poly_head = np.array([head_z[list(p.vertices)].any() for p in me.polygons])
    keep_poly = np.isin(mat_idx, [names.index("skin"), names.index("lips")]) & poly_head
    lips_path = os.path.join(_mpfb()[2].get_mpfb_data("textures"), "mpfb_lips.jpg")
    skin = mh_look.skin_material(f"mh_skin_{who}", me, rest_co, keep_poly, who, face, lips_path)
    hair_mat = mh_look.hair_material(f"mh_hair_{who}", who)

    # the hair: a shell over the scalp, combed (its texture runs) front to back
    hair_bm = _shell(body, "hair", 0.017 if who == "kirk" else 0.012, 0.0035, face["hair_w"])

    slot = {
        "skin": skin,
        "lips": skin,
        "shirt": materials["shirt"],
        "jeans": materials["denim"],
        "shoes": materials["shoes"],
        "eye.l": materials["eye"],
        "eye.r": materials["eye"],
        "lash": materials["lash"],
        "teeth": materials.get("teeth") or _teeth(),
    }
    for k, n in enumerate(names):
        me.materials[k] = slot[n]
    for p in me.polygons:
        p.use_smooth = True
    body.name = "MH_" + who

    objs = [body]
    mesh = bpy.data.meshes.new(f"MH_{who}_hair")
    hair_bm.to_mesh(mesh)
    hair_bm.free()
    mesh.materials.append(hair_mat)
    ez, ey = face["eye_z"], face["eye_y"]
    if who == "kirk":  # combed back from the forehead
        mh_look.flow_uvs(mesh, "rest", (0, ey - 0.12, ez + 0.02), (0, ey + 0.2, ez + 0.06), reps=7, v_scale=3.0)
    else:  # swept back from the parting to the nape
        mh_look.flow_uvs(mesh, "rest", (face["part_x"], ey - 0.12, ez + 0.05), (0.0, ey + 0.18, ez - 0.08), reps=7, v_scale=3.0)
    ob = bpy.data.objects.new(mesh.name, mesh)
    bpy.context.scene.collection.objects.link(ob)
    for g in body.vertex_groups:  # the same groups in the same order, so the weights carry over
        ob.vertex_groups.new(name=g.name)
    objs.append(ob)
    if who == "pam":
        bm_, pts, face_from = mh_look.long_hair(body, joints)
        joints["hair"] = pts
        mesh = bpy.data.meshes.new("MH_pam_long_hair")
        bm_.to_mesh(mesh)
        bm_.free()
        mesh.materials.append(hair_mat)
        ob = bpy.data.objects.new(mesh.name, mesh)
        bpy.context.scene.collection.objects.link(ob)
        # the top follows her head; down her back, the two hair bones swing it
        segs = list(zip(pts, pts[1:]))
        lens = [(b - a).length for a, b in segs]
        total = sum(lens)
        groups = {n: ob.vertex_groups.new(name=n) for n in ("head", "w_hair1", "w_hair2")}
        for v in mesh.vertices:
            best, along = None, 0.0
            acc = 0.0
            for (a, b), L in zip(segs, lens):
                t = max(0.0, min(1.0, (v.co - a).dot(b - a) / (L * L)))
                d = (a.lerp(b, t) - v.co).length
                if best is None or d < best:
                    best, along = d, (acc + t * L) / total
                acc += L
            w_head = 1.0 if v.index >= face_from else 1 - smooth((along - 0.15) / 0.2)
            w2 = smooth((along - 0.55) / 0.35)
            w1 = max(0.0, 1 - w_head - w2)
            for n, w in (("head", w_head), ("w_hair1", w1), ("w_hair2", w2)):
                if w > 0.001:
                    groups[n].add([v.index], w, "REPLACE")
        objs.append(ob)
    # only bone weights remain, and no working attributes
    for g in list(body.vertex_groups):
        if g.name in ("puff", "hair", "show") or g.name.startswith(("helper-", "joint-")) or g.name in ("body", "Left", "Right", "Mid", "HelperGeometry", "JointCubes"):
            body.vertex_groups.remove(g)
    for o in objs:
        for name in ("rest", "orig"):
            if name in o.data.attributes:
                o.data.attributes.remove(o.data.attributes[name])
    return objs, joints


def _teeth():
    m = bpy.data.materials.get("mh_teeth") or bpy.data.materials.new("mh_teeth")
    m.use_nodes = True
    m.node_tree.nodes["Principled BSDF"].inputs["Base Color"].default_value = (0.92, 0.89, 0.83, 1)
    m.node_tree.nodes["Principled BSDF"].inputs["Roughness"].default_value = 0.3
    return m


def remap(obj, table):
    """Rename MakeHuman bone weights to the horse rig's bones. table(mh bone) -> {rig bone: share},
    or None for a bone to drop."""
    W = _weights(obj)
    for g in list(obj.vertex_groups):
        obj.vertex_groups.remove(g)
    for i, ws in enumerate(W):
        out = {}
        for n, w in ws.items():
            for b, share in (table(n) or {}).items():
                out[b] = out.get(b, 0.0) + w * share
        tot = sum(out.values())
        if tot <= 0:
            continue
        for b, w in out.items():
            (obj.vertex_groups.get(b) or obj.vertex_groups.new(name=b)).add([i], w / tot, "REPLACE")
