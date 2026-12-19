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
from mathutils import Matrix, Vector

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


KIRK = dict(
    who="kirk",
    gender=1.0,
    muscle=0.62,
    weight=0.45,
    height=0.55,
    targets={
        "expression/units/caucasian/mouth-corner-puller": 0.75,
        "expression/units/caucasian/eye-left-slit": 0.05,
        "expression/units/caucasian/eye-right-slit": 0.05,
        "head/head-round": 0.35,
    },
)
PAM = dict(
    who="pam",
    gender=0.0,
    muscle=0.45,
    weight=0.4,
    height=0.4,
    cupsize=0.5,
    targets={
        "expression/units/caucasian/mouth-corner-puller": 0.65,
        "expression/units/caucasian/eyebrows-left-inner-up": 0.15,
        "expression/units/caucasian/eyebrows-right-inner-up": 0.15,
        "head/head-oval": 0.55,
    },
)


def _create(spec):
    HumanService, TargetService, LocationService = _mpfb()
    macro = TargetService.get_default_macro_info_dict()
    for k in ("gender", "muscle", "weight", "height", "cupsize"):
        if k in spec:
            macro[k] = spec[k]
    macro["age"] = 0.5  # 25 years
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
    if spec["who"] == "pam":
        for g in body.vertex_groups:
            if g.name.startswith("helper-") and "eyelashes" in g.name:
                lashes |= set(_group_verts(body, g.name))
    keep |= eyes["l"] | eyes["r"] | lashes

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

    def hairline(p):
        """How far above the hairline p is (m): high over the forehead, lower over the temples,
        down to the nape at the back."""
        back = p.y - eye_y  # 0 at the eyes, about 0.19 at the back of the head
        if spec["who"] == "kirk":
            front, side, nape = eye_z + 0.072, eye_z + 0.03, eye_z - 0.075
        else:
            front, side, nape = eye_z + 0.07, eye_z + 0.025, eye_z - 0.1
        front -= 0.006 * math.exp(-((p.x / 0.03) ** 2))  # a little widow's peak
        if back < 0.0:
            line = front
        elif back < 0.07:
            line = front + (side - front) * smooth(back / 0.07)
        elif back < 0.11:
            line = side
        else:
            line = side + (nape - side) * smooth((back - 0.11) / 0.05)
        return p.z - line

    ear = _texture_mask("mpfb_ears.jpg")
    lips = _texture_mask("mpfb_lips.jpg")
    uv = me.uv_layers[0].data

    names = ["skin", "lips", "shirt", "jeans", "shoes", "eye.l", "eye.r", "lash"]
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
    ear_co = [co[i] for i in ears]

    def ear_clear(p):
        # how far from the ears (eased over 1.5 cm), so the hair thins out round them smoothly
        return smooth(min(((p - e).length for e in ear_co), default=1.0) / 0.015)

    for i in keep:
        if puff[i]:
            gp.add([i], puff[i] / 0.01, "REPLACE")  # a weight of 1 is a centimetre
        if co[i].z > eye_z - 0.2 and i not in eyes["l"] and i not in eyes["r"] and i not in lashes:
            m = hairline(co[i])
            if m > -0.012:
                # thicker on top; eased in from a centimetre under the line, so the shell's edge
                # sinks under the skin in a smooth curve. None on the ears.
                top = smooth((co[i].z - eye_z - 0.03) / 0.08)
                w = max(0.001, smooth((m + 0.012) / 0.02)) * (0.55 + 0.45 * top) * ear_clear(co[i])
                hair.add([i], w, "REPLACE")

    # eyebrows: for each, the skin vertices it lies on, from the bridge of the nose outwards
    face_vs = [i for i in keep if head_w(i) > 0.5 and co[i].y < eye_y - 0.005 and abs(co[i].z - eye_z - 0.025) < 0.02]
    brows = []
    for eye in ("l-eye", "r-eye"):
        ex = J[eye].x
        out = 1 if ex > 0 else -1
        row = []
        for k in range(9):
            t = k / 8
            x = ex + out * (-0.019 + 0.05 * t)
            z = eye_z + 0.021 + 0.008 * math.sin(math.pi * min(1.0, t * 1.25)) - 0.005 * t
            i = min(face_vs, key=lambda i: (co[i].x - x) ** 2 + (co[i].z - z) ** 2 + 0.05 * (co[i].y - eye_y + 0.03) ** 2)
            row.append((i, t))
        brows.append(row)
    orig = me.attributes.new("orig", "INT", "POINT")
    orig.data.foreach_set("value", list(range(len(me.vertices))))
    show = body.vertex_groups.new(name="show")
    show.add(list(keep), 1.0, "REPLACE")
    body.modifiers["Hide helpers"].vertex_group = "show"
    return names, brows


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


def _shell(body, group, thick, inset, rough=0.0):
    """A shell grown out of the skin faces whose vertices are all in group: the faces copied,
    subdivided once (so the edge is a fine curve, not the body's coarser zigzag), and each vertex
    moved out along its normal by thick * weight - inset (so the edge sinks under the skin).
    Returns a bmesh that keeps the body's vertex groups (its deform layer), weights included."""
    me = body.data
    gi = body.vertex_groups[group].index
    bm = bmesh.new()
    bm.from_mesh(me)
    dl = bm.verts.layers.deform.active
    bmesh.ops.delete(bm, geom=[f for f in bm.faces if not all(gi in v[dl] for v in f.verts)], context="FACES_ONLY")
    bmesh.ops.delete(bm, geom=[v for v in bm.verts if not v.link_faces], context="VERTS")
    bmesh.ops.subdivide_edges(bm, edges=bm.edges[:], cuts=1, use_grid_fill=True, smooth=1.0)
    bm.normal_update()
    moves = []
    for v in bm.verts:
        k = v[dl].get(gi, 0.0)
        d = thick * k - inset
        if rough:
            d += rough * math.sin(v.co.x * 900) * math.sin(v.co.z * 700) * k
        moves.append(v.normal * d)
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


def _brows(body, brows, up, width):
    """Eyebrows: a thin flat strip on the skin along each brow's vertices, thick at the inner end,
    tapering outwards."""
    me = body.data
    orig = [0] * len(me.vertices)
    me.attributes["orig"].data.foreach_get("value", orig)
    new = {o: i for i, o in enumerate(orig)}
    bm = bmesh.new()
    src = {}
    from mathutils.bvhtree import BVHTree

    bvh = BVHTree.FromObject(body, bpy.context.evaluated_depsgraph_get())
    for row in brows:
        row = [(new[i], t) for i, t in row if i in new]
        pos = [me.vertices[i].co.copy() for i, _ in row]
        for _ in range(3):  # smooth out the vertices' zigzag, then put it back on the skin
            pos = [pos[0]] + [(pos[k - 1] + pos[k] * 2 + pos[k + 1]) / 4 for k in range(1, len(pos) - 1)] + [pos[-1]]
        rings = []
        for k, ((vi, t), p) in enumerate(zip(row, pos)):
            loc, n, _f, _d = bvh.find_nearest(p)
            tan = (pos[min(len(pos) - 1, k + 1)] - pos[max(0, k - 1)]).normalized()
            u = n.cross(tan).normalized()
            if u.dot(up) < 0:
                u = -u
            w = width * (1 - 0.6 * t) + 0.0012
            ring = []
            for off_n, off_u in ((0.0016, 1.0), (0.0016, -1.0), (-0.0004, -1.1), (-0.0004, 1.1)):
                nv = bm.verts.new(loc + n * off_n + u * (off_u * w + 0.0015 * (1 - t)))
                src[nv] = vi
                ring.append(nv)
            rings.append(ring)
        for r0, r1 in zip(rings, rings[1:]):
            for j in range(4):
                f = bm.faces.new((r0[j], r0[(j + 1) % 4], r1[(j + 1) % 4], r1[j]))
                f.smooth = True
        for r in (rings[0], rings[-1]):
            bm.faces.new(r)
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    return bm, src


def _long_hair(body, joints, head_obj_src):
    """Pam's long hair: a thick sheet from the back of her head down her back, with loose locks
    on it. Returns (bmesh, {vert: rig bone weights})."""
    import kit

    from mathutils.bvhtree import BVHTree

    fwd, up = joints["face_fwd"], joints["head_up"]
    hh, ht = joints["head"]
    c = hh.lerp(ht, 0.55)  # middle of the skull
    back = -fwd
    side = up.cross(fwd).normalized()
    bvh = BVHTree.FromObject(body, bpy.context.evaluated_depsgraph_get())
    # It hangs: from the back of her head, down and a little back, lying on her back.
    pts = [c + back * 0.04 + up * 0.03, c + back * 0.075 - up * 0.06]
    s3, s2 = joints["spine_03"][0], joints["spine_02"][0]
    for p in (joints["neck_01"][0] + V((0, -0.1, -0.02)), s3 + V((0, -0.13, 0.02)), s3.lerp(s2, 0.7) + V((0, -0.13, -0.02))):
        for _ in range(3):
            loc, nrm, _i, _d = bvh.find_nearest(p)
            if loc is not None and (p - loc).dot(nrm) < 0.035:
                p = loc + nrm * 0.035
        pts.append(p)
    chest_back = V((0, -1, 0.7)).normalized()
    bm = bmesh.new()
    rows = kit.tube(
        bm,
        pts,
        [dict(t=0, w=0.07, h=0.06), dict(t=0.25, w=0.085, h=0.04), dict(t=0.75, w=0.095, h=0.03), dict(t=1, w=0.065, h=0.014)],
        segs=24,
        around=16,
        up=chest_back,
    )
    import random

    rnd = random.Random(3)
    for k in range(11):
        off = (k - 5) * 0.02
        lock = [p + V((off * (0.6 + 0.4 * i / 4), 0, 0)) + chest_back * 0.02 for i, p in enumerate(pts)]
        lock[-1] = lock[-1] + V(((rnd.random() - 0.5) * 0.04, -0.02 * rnd.random(), -0.04 * rnd.random()))
        kit.tube(bm, lock[1:], [dict(t=0, w=0.016, h=0.009), dict(t=0.8, w=0.014, h=0.008), dict(t=1, w=0.003, h=0.003)], segs=14, around=6, up=chest_back)
    for f in bm.faces:
        f.smooth = True
    return bm, pts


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
    materials: name -> bpy material for skin, lips, shirt, denim, shoes, eye, lash, hair, brow.
    Returns (objects, joints) - the objects weighted to MakeHuman's bone names, and the world
    positions of the joints the horse rig's rider bones are built on."""
    spec = KIRK if who == "kirk" else PAM
    body, rig = _create(spec)
    _bake_shape(body)
    names, brows = _regions(body, spec)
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

    # hair and eyebrows: shells over the scalp and brows
    hair_bm = _shell(body, "hair", 0.017 if who == "kirk" else 0.011, 0.0035, rough=0.0012 if who == "kirk" else 0.0006)
    brow_bm, brow_src = _brows(body, brows, joints["head_up"], 0.0042 if who == "kirk" else 0.0032)

    # materials, in the slot order _regions made
    slot = {
        "skin": materials["skin"],
        "lips": materials["lips"],
        "shirt": materials["shirt"],
        "jeans": materials["denim"],
        "shoes": materials["shoes"],
        "eye.l": materials["eye"],
        "eye.r": materials["eye"],
        "lash": materials["lash"],
    }
    me = body.data
    for k, n in enumerate(names):
        me.materials[k] = slot[n]
    for p in me.polygons:
        p.use_smooth = True
    body.name = "MH_" + who

    objs = [body]
    mesh = bpy.data.meshes.new(f"MH_{who}_hair")
    hair_bm.to_mesh(mesh)
    hair_bm.free()
    mesh.materials.append(materials["hair"])
    ob = bpy.data.objects.new(mesh.name, mesh)
    bpy.context.scene.collection.objects.link(ob)
    for g in body.vertex_groups:  # the same groups in the same order, so the weights carry over
        ob.vertex_groups.new(name=g.name)
    objs.append(ob)
    for nm, bm_, src, mat in (("brow", brow_bm, brow_src, materials["brow"]),):
        if not bm_.faces:
            continue
        mesh = bpy.data.meshes.new(f"MH_{who}_{nm}")
        bm_.verts.index_update()
        order = [(v.index, src[v]) for v in bm_.verts]
        bm_.to_mesh(mesh)
        bm_.free()
        mesh.materials.append(mat)
        for p in mesh.polygons:
            p.material_index = 0
            p.use_smooth = True
        ob = bpy.data.objects.new(mesh.name, mesh)
        bpy.context.scene.collection.objects.link(ob)
        # copy the body's bone weights onto the shell, vertex by vertex
        bw = _weights(body)
        for i, s in order:
            for g, wt in bw[s].items():
                if g in ("puff", "hair", "brow", "show") or g.startswith(("helper-", "joint-")):
                    continue
                (ob.vertex_groups.get(g) or ob.vertex_groups.new(name=g)).add([i], wt, "REPLACE")
        objs.append(ob)
    if who == "pam":
        bm_, pts = _long_hair(body, joints, None)
        joints["hair"] = pts
        mesh = bpy.data.meshes.new("MH_pam_long_hair")
        bm_.to_mesh(mesh)
        bm_.free()
        mesh.materials.append(materials["hair"])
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
            w_head = 1 - smooth((along - 0.1) / 0.25)
            w2 = smooth((along - 0.55) / 0.35)
            w1 = max(0.0, 1 - w_head - w2)
            for n, w in (("head", w_head), ("w_hair1", w1), ("w_hair2", w2)):
                if w > 0.001:
                    groups[n].add([v.index], w, "REPLACE")
        objs.append(ob)
    # only bone weights remain
    for g in list(body.vertex_groups):
        if g.name in ("puff", "hair", "show") or g.name.startswith(("helper-", "joint-")) or g.name in ("body", "Left", "Right", "Mid", "HelperGeometry", "JointCubes"):
            body.vertex_groups.remove(g)
    return objs, joints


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
