"""Kirk & Pam: a white horse carrying the two of them, built, rigged and animated in Blender.

Run headless:  python tools/blender/whitehorse.py -- OUT.glb [--preview DIR [--faces]] [--riders painted] [--head plain]
(needs `pip install bpy` and the MPFB extension; see tools/blender/README.md). The riders are
MakeHuman people (mh_riders.py); --riders painted builds the earlier, simpler riders with
painted-on faces instead.

The horse is the Nazgûl's (tools/blender/nazgul.py) in a white coat with a cream mane and tail,
under a long brown leather saddle with room for two. Kirk sits up front holding the reins:
short brown hair, a broad, round face and a big smile. Pam sits behind him with her arms round
his waist and her chin on his right shoulder, her head by his: blonde hair parted on one side
swept back, loose locks framing her face, long down her back (it streams out behind her at a gallop), a
slimmer face and a gentle smile. His eyes are blue, hers green; both wear white T-shirts and blue jeans.
Their faces follow a photo of them. Pam's face is seen from the horse's right and from ahead.

Two keyframed clips, "Idle" and "Gallop", which the game blends by speed.

Coordinates: x = the horse's right, y = forward, z = up, metres.
"""

import math
import os
import random
import sys

import bpy  # isort: skip (must come first: it provides bmesh and mathutils)
import bmesh
from mathutils import Matrix, Quaternion, Vector

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import kit  # noqa: E402
from kit import TAU, V, bump, rx, ry, rz, smooth, wrap  # noqa: E402

argv = sys.argv[sys.argv.index("--") + 1 :] if "--" in sys.argv else []
OUT = argv[0] if argv else "whitehorse.glb"
PREVIEW = argv[argv.index("--preview") + 1] if "--preview" in argv else None
# The riders: "painted" (cartoon heads with faces the game paints on) or "mpfb" (a draft:
# MakeHuman people, from mh_riders.py).
RIDERS = argv[argv.index("--riders") + 1] if "--riders" in argv else "mpfb"
# The horse's head: "draft" (sculpted and painted with a lifelike face: horse_head.py), or
# "plain" (the Nazgûl's, as built here). --head-preview DIR renders close-ups of the head and stops.
HEAD = argv[argv.index("--head") + 1] if "--head" in argv else "draft"
HEAD_PREVIEW = argv[argv.index("--head-preview") + 1] if "--head-preview" in argv else None

bpy.ops.wm.read_factory_settings(use_empty=True)
scene = bpy.context.scene
rnd = random.Random(7)

# Only the names matter to the game (render/rigged.ts dresses them); the colours are for the
# preview pictures.
MAT = {
    name: kit.material(name, colour)
    for name, colour in {
        "coat": (0.92, 0.91, 0.88),
        "eye_horse": (0.035, 0.02, 0.014),
        "hair": (0.95, 0.92, 0.84),
        "mane": (0.96, 0.93, 0.85),
        "hoof": (0.3, 0.28, 0.27),
        "eye": (0.02, 0.02, 0.02),
        "dark": (0.18, 0.12, 0.12),
        "steel": (0.62, 0.64, 0.68),
        "leather": (0.3, 0.18, 0.1),
        "saddle": (0.36, 0.2, 0.1),
        "skin": (0.92, 0.66, 0.55),
        "skin_pam": (0.93, 0.74, 0.62),
        "face_kirk": (0.92, 0.66, 0.55),
        "face_pam": (0.93, 0.74, 0.62),
        "shirt": (0.97, 0.97, 0.96),
        "denim": (0.2, 0.3, 0.52),
        "brown_hair": (0.3, 0.18, 0.1),
        "blonde_hair": (0.92, 0.78, 0.45),
        "boot": (0.28, 0.17, 0.1),
        "sneaker": (0.95, 0.95, 0.95),
        "lips_kirk": (0.78, 0.45, 0.42),
        "lips_pam": (0.85, 0.47, 0.5),
        "brow_kirk": (0.24, 0.14, 0.08),
        "brow_pam": (0.62, 0.46, 0.25),
    }.items()
}

# ======================================================================== skeleton (rest)

REST = {}  # name -> (head, tail, parent)


def bone(name, head, tail, parent=None):
    REST[name] = (V(head), V(tail), parent)


def chain(names, points, parent):
    for n, a, b in zip(names, points, points[1:]):
        bone(n, a, b, parent)
        parent = n


# ---- the horse (as nazgul.py)
bone("body", (0, -0.05, 1.45), (0, 0.2, 1.45))
chain(["loin", "croup"], [(0, -0.05, 1.52), (0, -0.6, 1.56), (0, -1.0, 1.62)], "body")
chain(
    ["tail1", "tail2", "tail3", "tail4"],
    [(0, -1.02, 1.74), (0, -1.12, 1.44), (0, -1.18, 1.14), (0, -1.19, 0.84), (0, -1.18, 0.5)],
    "croup",
)
chain(["ribs", "chest"], [(0, -0.05, 1.52), (0, 0.5, 1.52), (0, 0.82, 1.6)], "body")
NECK = [(0, 0.78, 1.62), (0, 1.02, 1.98), (0, 1.24, 2.34), (0, 1.40, 2.56)]
chain(["neck1", "neck2", "neck3"], NECK, "chest")
bone("head", (0, 1.40, 2.56), (0, 1.98, 2.02), "neck3")
SIDES = (("L", -1), ("R", 1))
FRONT = [(0.70, 1.55), (0.62, 1.20), (0.66, 0.70), (0.66, 0.25), (0.76, 0.03)]
HIND = [(-0.72, 1.50), (-0.57, 1.12), (-0.76, 0.71), (-0.74, 0.25), (-0.64, 0.03)]
for side, s in SIDES:
    chain(
        [f"f_arm.{side}", f"f_forearm.{side}", f"f_cannon.{side}", f"f_pastern.{side}"],
        [(s * 0.19, y, z) for y, z in FRONT],
        "chest",
    )
    chain(
        [f"h_thigh.{side}", f"h_gaskin.{side}", f"h_cannon.{side}", f"h_pastern.{side}"],
        [(s * 0.2, y, z) for y, z in HIND],
        "croup",
    )
bone("saddle", (0, -0.05, 1.84), (0, 0.2, 1.84), "body")

# ---- the riders. He sits up front; she sits behind, leaning into his back.
M_HIP = V((0, 0.15, 1.95))
M_SPINE = [M_HIP, V((0, 0.17, 2.15)), V((0, 0.19, 2.33)), V((0, 0.2, 2.47))]
M_HEAD = V((0, 0.215, 2.65))  # centre of the skull
chain(["m_hips", "m_spine", "m_chest"], M_SPINE, "saddle")
bone("m_head", (0, 0.2, 2.49), (0, 0.22, 2.8), "m_chest")
M_ARM = {}
for side, s in SIDES:
    M_ARM[side] = [V((s * 0.2, 0.19, 2.42)), V((s * 0.25, 0.33, 2.18)), V((s * 0.11, 0.52, 2.1))]
    chain([f"m_upperarm.{side}", f"m_forearm.{side}"], M_ARM[side], "m_chest")

W_HIP = V((0, -0.2, 1.94))
# Her shoulders turn a little to the right, so her head comes out beside his right shoulder
# (her face to be seen from that side), leaning in towards his.
W_SPINE = [W_HIP, V((0.01, -0.15, 2.1)), V((0.035, -0.075, 2.25)), V((0.075, -0.01, 2.37))]
W_HEAD = V((0.22, 0.05, 2.57))  # her chin on his shoulder, her head by his
chain(["w_hips", "w_spine", "w_chest"], W_SPINE, "saddle")
bone("w_head", (0.1, -0.0, 2.4), W_HEAD + V((-0.02, 0.0, 0.14)), "w_chest")
# Her hair falls from the back of her head down her back (her back leans forward, so it faces
# up and back): the curve it hangs along, and two bones that swing it.
BACK_N = V((0, -0.88, 0.47)).normalized()
HAIR = [
    W_HEAD + V((-0.06, -0.07, 0.03)),
    V((0.08, -0.12, 2.47)),
    V((0.05, -0.2, 2.32)),
    V((0.035, -0.26, 2.2)),
    V((0.02, -0.31, 2.07)),
]
bone("w_hair1", HAIR[1], HAIR[3], "w_head")
bone("w_hair2", HAIR[3], HAIR[4] + V((0, -0.03, -0.05)), "w_hair1")
W_ARM = {}
for side, s in SIDES:
    W_ARM[side] = [V((s * 0.18 + 0.04, -0.06, 2.29)), V((s * 0.26, 0.1, 2.14)), V((s * 0.045, 0.285, 2.07 + 0.015 * s))]

# Mane: one flap bone per neck bone, from the crest down the right side of the neck.
neck_pts = NECK + [(0, 1.62, 2.44), (0, 1.86, 2.20), (0, 1.98, 2.02)]
neck_pos, neck_tan = kit.spline(neck_pts, 100)
NECK_RINGS = [
    dict(t=0, w=0.28, h=0.36),
    dict(t=0.18, w=0.2, h=0.3, dy=0.02),
    dict(t=0.42, w=0.14, h=0.2, dy=0.02),
    dict(t=0.52, w=0.12, h=0.15),  # poll
    dict(t=0.6, w=0.15, h=0.18, dy=-0.04),  # cheeks and jaw
    dict(t=0.75, w=0.115, h=0.13, dy=-0.01),
    dict(t=0.9, w=0.1, h=0.105),
    dict(t=0.97, w=0.095, h=0.1),  # muzzle
    dict(t=1, w=0.04, h=0.04),
]
NECK_UP = V((0, -0.3, 1)).normalized()

if RIDERS == "mpfb":
    # MakeHuman's Kirk and Pam, posed where the painted riders sit; the rider bones are then
    # rebuilt on their joints.
    import mh_riders

    MAT["mh_eye_kirk"] = mh_riders.eye_material("mh_eye_kirk", ((0.17, 0.36, 0.56), (0.36, 0.59, 0.8), (0.66, 0.85, 0.96)))
    MAT["mh_eye_pam"] = mh_riders.eye_material("mh_eye_pam", ((0.2, 0.38, 0.18), (0.44, 0.64, 0.35), (0.77, 0.9, 0.64)))
    look = dict(shirt=MAT["shirt"], denim=MAT["denim"], lash=MAT["dark"])
    kirk_parts, KJ = mh_riders.build(
        "kirk",
        {"hip": M_HIP, "hand": V((0, 0.52, 2.1))},
        dict(look, skin=MAT["skin"], lips=MAT["lips_kirk"], shoes=MAT["boot"], eye=MAT["mh_eye_kirk"], hair=MAT["brown_hair"], brow=MAT["brow_kirk"]),
    )
    pam_parts, PJ = mh_riders.build(
        "pam",
        {"hip": V((0, -0.13, 1.94))},
        dict(look, skin=MAT["skin_pam"], lips=MAT["lips_pam"], shoes=MAT["sneaker"], eye=MAT["mh_eye_pam"], hair=MAT["blonde_hair"], brow=MAT["brow_pam"]),
        kirk_front=KJ["spine_01"][0] + V((0, 0.15, 0.06)),
    )

    def rider_bones(p, J):
        """The rider bones on a person's joints. p: "m" or "w"."""
        chain([f"{p}_hips", f"{p}_spine", f"{p}_chest"], [J["pelvis"][0], J["spine_02"][0], J["spine_03"][0], J["neck_01"][0]], "saddle")
        bone(f"{p}_head", J["neck_01"][0], J["head"][1], f"{p}_chest")

    rider_bones("m", KJ)
    rider_bones("w", PJ)
    for side, mh in (("L", "l"), ("R", "r")):
        wrist = KJ[f"hand_{mh}"][0]
        fist = wrist + (KJ[f"hand_{mh}"][1] - wrist).normalized() * 0.07
        M_ARM[side] = [KJ[f"upperarm_{mh}"][0], KJ[f"lowerarm_{mh}"][0], fist]
        chain([f"m_upperarm.{side}", f"m_forearm.{side}"], M_ARM[side], "m_chest")
    HAIR = PJ["hair"]
    bone("w_hair1", HAIR[1], HAIR[3], "w_head")
    bone("w_hair2", HAIR[3], HAIR[4] + (HAIR[4] - HAIR[3]).normalized() * 0.06, "w_hair1")

    def mh_map(p, hands):
        """MakeHuman bone -> the horse rig's, for Kirk (p "m") or Pam ("w"). Legs grip the
        saddle; hands: where the hands go (Kirk's with his forearms, Pam's with his body)."""

        def f(name):
            side = {"l": "L", "r": "R"}.get(name[-1]) if name[-2:] in ("_l", "_r") else None
            if name == "pelvis":
                return {f"{p}_hips": 1}
            if name == "spine_01":
                return {f"{p}_hips": 0.5, f"{p}_spine": 0.5}
            if name == "spine_02":
                return {f"{p}_spine": 1}
            if name.startswith(("spine_03", "clavicle")):
                return {f"{p}_chest": 1}
            if name == "neck_01":
                return {f"{p}_chest": 0.4, f"{p}_head": 0.6}
            if name == "head":
                return {f"{p}_head": 1}
            if name.startswith("thigh"):
                return {f"{p}_hips": 0.5, "saddle": 0.5}
            if name.startswith(("calf", "foot", "ball")):
                return {"saddle": 1}
            if name.startswith("upperarm"):
                return {f"m_upperarm.{side}": 1} if p == "m" else {"w_chest": 1}
            if name.startswith("lowerarm"):
                return {f"m_forearm.{side}": 1} if p == "m" else {"w_chest": 0.5, "m_spine": 0.5}
            if name.startswith(("hand", "index", "middle", "ring", "pinky", "thumb")):
                return {f"m_forearm.{side}": 1} if p == "m" else {"m_spine": 1}
            if name.startswith("w_hair"):
                return {name: 1}
            return None

        return f

    MH_PARTS = []
    for objs, p in ((kirk_parts, "m"), (pam_parts, "w")):
        for obj in objs:
            mh_riders.remap(obj, mh_map(p, None))
            MH_PARTS.append(obj)


def head_at(t):
    return neck_pos[round(t * 100)].copy()


def neck_frame(t):
    i = round(t * 100)
    side = neck_tan[i].cross(NECK_UP).normalized()
    up = side.cross(neck_tan[i]).normalized()
    return neck_pos[i], side, up


def crest_at(t):
    """Top of the neck (the mane's root line) at t along the neck-and-head curve."""
    c, _, up = neck_frame(t)
    _, h, dy, _ = kit._ring_at(NECK_RINGS, t)
    return c + up * (h + dy - 0.02)


MANE_T = [(0.05, 0.2), (0.2, 0.35), (0.35, 0.5)]
for i, (a, b) in enumerate(MANE_T):
    root = crest_at((a + b) / 2)
    bone(f"mane{i + 1}", root, root + V((0.2, -0.05, -0.28)), f"neck{i + 1}")

ORDER = list(REST)
LEN = {n: (t - h).length for n, (h, t, _) in REST.items()}
ANG = {n: math.atan2(t.z - h.z, t.y - h.y) for n, (h, t, _) in REST.items()}  # sagittal rest angle

# ======================================================================== horse skin

BARREL = [
    dict(y=-1.06, w=0.09, top=1.68, bottom=1.50),
    dict(y=-0.97, w=0.27, top=1.80, bottom=1.26),
    dict(y=-0.75, w=0.35, top=1.85, bottom=1.14),
    dict(y=-0.45, w=0.37, top=1.83, bottom=1.10),
    dict(y=-0.10, w=0.38, top=1.77, bottom=1.04),
    dict(y=0.30, w=0.37, top=1.80, bottom=1.06),
    dict(y=0.62, w=0.33, top=1.90, bottom=1.12),
    dict(y=0.85, w=0.26, top=1.86, bottom=1.20),
    dict(y=0.98, w=0.16, top=1.76, bottom=1.32),
    dict(y=1.04, w=0.07, top=1.68, bottom=1.44),
]
bm = bmesh.new()
kit.loft(bm, BARREL, around=32)
for s in (-1, 1):
    kit.ellipsoid(bm, (s * 0.22, -0.68, 1.50), (0.17, 0.38, 0.34))  # haunch
    kit.ellipsoid(bm, (s * 0.21, 0.66, 1.56), (0.13, 0.22, 0.36), rot_x=0.35)  # shoulder
    kit.ellipsoid(bm, (s * 0.1, 1.5, 2.47), (0.07, 0.13, 0.11), rot_x=-0.75)  # cheek
kit.ellipsoid(bm, (0, 0.93, 1.44), (0.21, 0.14, 0.2))  # breast
kit.tube(bm, neck_pts, NECK_RINGS, segs=48, around=20, up=NECK_UP)
for s in (-1, 1):
    base = head_at(0.53) + V((s * 0.07, -0.03, 0.1))
    kit.cone(bm, base, base + V((s * 0.04, -0.02, 0.21)), 0.05, 0.004, segs=10, squash=0.6)  # ear
    kit.tube(
        bm,
        [(s * 0.19, 0.70, 1.58)] + [(s * 0.19, y, z) for y, z in FRONT[1:4]] + [(s * 0.19, 0.76, 0.05)],
        [
            dict(t=0, w=0.11, h=0.17),
            dict(t=0.247, w=0.09, h=0.125),
            dict(t=0.4, w=0.075, h=0.1),
            dict(t=0.53, w=0.05, h=0.062),
            dict(t=0.563, w=0.056, h=0.068),  # knee
            dict(t=0.62, w=0.04, h=0.05),
            dict(t=0.8, w=0.037, h=0.045),
            dict(t=0.848, w=0.05, h=0.06),  # fetlock
            dict(t=0.93, w=0.04, h=0.046),
            dict(t=1, w=0.05, h=0.054),
        ],
        segs=44,
        around=14,
        up=(0, 1, 0),
    )
    kit.tube(
        bm,
        [(s * 0.2, -0.72, 1.52)] + [(s * 0.2, y, z) for y, z in HIND[1:4]] + [(s * 0.2, HIND[4][0], 0.05)],
        [
            dict(t=0, w=0.15, h=0.25),
            dict(t=0.277, w=0.12, h=0.17),  # stifle
            dict(t=0.42, w=0.09, h=0.125),
            dict(t=0.55, w=0.055, h=0.078),
            dict(t=0.573, w=0.058, h=0.082),  # hock
            dict(t=0.63, w=0.042, h=0.054),
            dict(t=0.81, w=0.04, h=0.048),
            dict(t=0.858, w=0.052, h=0.062),  # fetlock
            dict(t=0.94, w=0.042, h=0.048),
            dict(t=1, w=0.05, h=0.054),
        ],
        segs=44,
        around=14,
        up=(0, 1, 0),
    )
horse = kit.to_object("Horse", bm, MAT["coat"])
kit.fuse(horse, voxel=0.013, smooth=5, target_tris=15000)
kit.unwrap(horse, scale=2.0)
if HEAD == "draft":
    import horse_head

    MAT["eye_horse"].node_tree.nodes["Principled BSDF"].inputs["Roughness"].default_value = 0.06
    ear = head_at(0.53) + V((0.07, -0.03, 0.1))
    HEAD_EYES = horse_head.sculpt(horse, horse_head.Frame(neck_pos, neck_tan, NECK_UP), ear, ear + V((0.04, -0.02, 0.21)))

# ======================================================================== everything else

PARTS = []  # (object, how to weight it)


def part(name, bm, mat, weigh, smooth_shade=True, uv=True):
    obj = kit.to_object(name, bm, MAT[mat], smooth=smooth_shade)
    if uv:
        kit.unwrap(obj)
    weigh(obj)
    PARTS.append(obj)
    return obj


def seg(name):
    return REST[name][0], REST[name][1]


def rigid(name):
    return lambda o: kit.weight_rigid(o, name)


def near(*names, power=4.0):
    return lambda o: kit.weight_near(o, names, {n: seg(n) for n in names}, power)


def along(a_bone, b_bone, p0, p1, power=1.0):
    """From a_bone at p0 to b_bone at p1, by how far along p0 -> p1 each vertex lies."""

    def weigh(obj):
        ga = obj.vertex_groups.get(a_bone) or obj.vertex_groups.new(name=a_bone)
        gb = obj.vertex_groups.get(b_bone) or obj.vertex_groups.new(name=b_bone)
        d = V(p1) - V(p0)
        for v in obj.data.vertices:
            t = max(0.0, min(1.0, (v.co - V(p0)).dot(d) / d.length_squared)) ** power
            ga.add([v.index], 1 - t, "REPLACE")
            gb.add([v.index], t, "REPLACE")

    return weigh


def cap(bm, centre, radii, margin, segs=24, rough=0.0):
    """A hair cap: an ellipsoid shell where margin(local point) > 0, sunk into the head elsewhere,
    easing in over a centimetre so the hairline is a smooth edge rather than a cut one."""
    verts = kit.ellipsoid(bm, (0, 0, 0), radii, segs=segs)
    for v in verts:
        k = smooth(margin(v.co) / 0.02 + 0.5)
        v.co *= 0.86 + 0.14 * k
        if rough and k > 0.5:
            v.co += v.co.normalized() * rough * rnd.random()
        v.co += V(centre)


# ---- hooves
for side, s in SIDES:
    for pre, x, y in (("f", 0.19, FRONT[4][0] + 0.005), ("h", 0.2, HIND[4][0] + 0.005)):
        bm = bmesh.new()
        kit.cone(bm, (s * x, y + 0.012, 0.0), (s * x, y - 0.006, 0.105), 0.072, 0.05, segs=14)
        part(f"Hoof.{pre}.{side}", bm, "hoof", rigid(f"{pre}_pastern.{side}"))

# ---- tail: a full bundle of wavy strands
bm = bmesh.new()
dock = V((0, -1.02, 1.74))
for i in range(18):
    a = i / 18 * TAU
    spread = 0.05 + rnd.random() * 0.07
    ln = 1.0 + rnd.random() * 0.4
    cx = math.cos(a) * spread
    kit.tube(
        bm,
        [
            dock,
            dock + V((cx, -0.12, -ln * 0.35)),
            dock + V((cx * 2 + (rnd.random() - 0.5) * 0.1, -0.18, -ln * 0.7)),
            dock + V((cx * 2.5, -0.16, -ln)),
        ],
        [dict(t=0, w=0.035, h=0.035), dict(t=0.6, w=0.028, h=0.032), dict(t=1, w=0.004, h=0.004)],
        segs=10,
        around=6,
        up=(0, 1, 0),
    )
part("Tail", bm, "hair", near("tail1", "tail2", "tail3", "tail4", power=2.5))


# ---- mane: fine cards, cut into strands by the game's tatter texture
def frame(origin, x_axis, down):
    """A card frame: top edge centred on `origin`, running along x_axis, hanging along `down`."""
    z = -V(down).normalized()
    x = V(x_axis).normalized()
    y = z.cross(x).normalized()
    x = y.cross(z)
    m = Matrix((x, y, z)).transposed().to_4x4()
    m.translation = V(origin)
    return m


def gradient(obj, rows, top_bone, flap_bone, power=0.8):
    """Top edge follows one bone; the further down the card, the more it follows the flap."""
    top = obj.vertex_groups.get(top_bone) or obj.vertex_groups.new(name=top_bone)
    flap = obj.vertex_groups.get(flap_bone) or obj.vertex_groups.new(name=flap_bone)
    for j, row in enumerate(rows):
        f = (j / (len(rows) - 1)) ** power
        for i in row:
            top.add([i], 1 - f, "REPLACE")
            flap.add([i], f, "REPLACE")


bm = bmesh.new()
spec = []
for i in range(34):
    t = 0.06 + i / 33 * 0.42
    k = next(j for j, (a, b) in enumerate(MANE_T) if t <= b or j == 2)
    ln = 0.26 + rnd.random() * 0.22
    hang = V((0.62 + rnd.random() * 0.2, -0.22 - rnd.random() * 0.15, -0.75))
    m = frame(crest_at(t) + V((0.015, 0, 0)), neck_tan[round(t * 100)], hang)
    spec.append((kit.card(bm, m, 0.09, ln, 1, 3, taper=0.7), f"neck{k + 1}", f"mane{k + 1}"))
# forelock between the ears
for j in range(4):
    m = frame(head_at(0.54) + V(((j - 1.5) * 0.025, 0.02, 0.13)), (1, 0, 0), (0, 0.55, -0.8))
    spec.append((kit.card(bm, m, 0.04, 0.16, 1, 2, taper=0.6), "head", "head"))
bm.verts.index_update()
spec = [([[v.index for v in row] for row in rows], a, b) for rows, a, b in spec]
mane = kit.to_object("Mane", bm, MAT["mane"], fix_normals=False)
for rows, a, b in spec:
    gradient(mane, rows, a, b)
PARTS.append(mane)


# ---- tack: a long brown saddle for two, a girth, a bridle and reins
def barrel_at(y):
    """The horse's lofted cross-section at y (interpolated between the loft's sections)."""
    for a, b in zip(BARREL, BARREL[1:]):
        if a["y"] <= y <= b["y"]:
            k = (y - a["y"]) / (b["y"] - a["y"])
            return {key: a[key] + (b[key] - a[key]) * k for key in ("w", "top", "bottom")}
    return BARREL[-1]


bm = bmesh.new()
layer = bm.loops.layers.uv.verify()
NY, NA = 14, 22
grid = []
for j in range(NY + 1):
    y = -0.5 + 0.98 * j / NY
    sec = barrel_at(y)
    mid = (sec["top"] + sec["bottom"]) / 2
    row = []
    for i in range(NA + 1):
        th = math.pi * (0.13 + 0.74 * i / NA)  # over the back, down to the flanks
        c, sn = math.cos(th), math.sin(th)
        x = (sec["w"] + 0.018) * kit._sp(c, 0.9)
        z = mid + (sec["top"] + 0.018 - mid) * abs(sn) ** 0.9
        row.append(bm.verts.new((x, y, z)))
    grid.append(row)
for j in range(NY):
    for i in range(NA):
        f = bm.faces.new((grid[j][i], grid[j][i + 1], grid[j + 1][i + 1], grid[j + 1][i]))
        for loop, (uu, vv) in zip(f.loops, ((i, j), (i + 1, j), (i + 1, j + 1), (i, j + 1))):
            loop[layer].uv = (uu / NA, vv / NY)
# A low pommel in front of him and a roll of cantle behind her.
kit.tube(bm, [(-0.16, 0.47, 1.84), (0, 0.5, 1.9), (0.16, 0.47, 1.84)], [dict(t=0, w=0.035, h=0.03), dict(t=0.5, w=0.05, h=0.04), dict(t=1, w=0.035, h=0.03)], segs=10, around=10, up=(0, 1, 0))
kit.tube(bm, [(-0.2, -0.49, 1.86), (0, -0.52, 1.9), (0.2, -0.49, 1.86)], [dict(t=0, w=0.03, h=0.025), dict(t=0.5, w=0.04, h=0.035), dict(t=1, w=0.03, h=0.025)], segs=10, around=10, up=(0, 1, 0))
part("Saddle", bm, "saddle", rigid("saddle"), uv=False)


def ring_round(bm, t, grow, r, mat_rows=16):
    """A strap round the horse's head at t along the head curve."""
    c, side, up = neck_frame(t)
    w, h, dy, _ = kit._ring_at(NECK_RINGS, t)
    pts = [c + side * ((w + grow) * math.cos(a)) + up * ((h + grow) * math.sin(a) + dy) for a in (k / mat_rows * TAU for k in range(mat_rows + 1))]
    kit.tube(bm, pts, [dict(t=0, w=r, h=r), dict(t=1, w=r, h=r)], segs=mat_rows * 2, around=5, caps=False)


bm = bmesh.new()
ring_round(bm, 0.86, 0.012, 0.011)  # noseband
ring_round(bm, 0.56, 0.02, 0.011)  # behind the ears
for s in (-1, 1):  # cheek straps
    a, b = neck_frame(0.56), neck_frame(0.86)
    pa = a[0] + a[1] * (s * (kit._ring_at(NECK_RINGS, 0.56)[0] + 0.02))
    pb = b[0] + b[1] * (s * (kit._ring_at(NECK_RINGS, 0.86)[0] + 0.012))
    kit.tube(bm, [pa, pa.lerp(pb, 0.5), pb], [dict(t=0, w=0.011, h=0.011), dict(t=1, w=0.011, h=0.011)], segs=8, around=5)
part("Bridle", bm, "leather", rigid("head"), uv=False)

bm = bmesh.new()  # girth, holding the saddle on
pts = []
for k in range(41):
    th = k / 40 * TAU
    sec = barrel_at(0.3)
    mid = (sec["top"] + sec["bottom"]) / 2
    c, sn = math.cos(th), math.sin(th)
    half = sec["top"] - mid if sn >= 0 else mid - sec["bottom"]
    grow = 0.03 if sn >= 0 else 0.012
    pts.append(V(((sec["w"] + grow) * kit._sp(c, 0.9), 0.3, mid + math.copysign((half + grow) * abs(sn) ** 0.9, sn))))
kit.tube(bm, pts, [dict(t=0, w=0.008, h=0.035), dict(t=1, w=0.008, h=0.035)], segs=80, around=6, caps=False, up=(0, 1, 0))
part("Girth", bm, "leather", rigid("saddle"), uv=False)

BIT = head_at(0.94)
bm = bmesh.new()
for s in (-1, 1):
    c = BIT + V((s * 0.1, 0, -0.04))
    pts = [c + V((0, 0.03 * math.cos(a), 0.03 * math.sin(a))) for a in (k / 12 * TAU for k in range(13))]
    kit.tube(bm, pts, [dict(t=0, w=0.007, h=0.007), dict(t=1, w=0.007, h=0.007)], segs=12, around=6, caps=False)
part("Bit", bm, "steel", rigid("head"), uv=False)

if HEAD == "draft":  # almond eyes behind the lids, lashes; the nostrils are cut in the skin
    be, bl = horse_head.eyes_and_lashes(HEAD_EYES)
    part("Eyes", be, "eye_horse", rigid("head"), uv=False)
    part("Lashes", bl, "dark", rigid("head"), uv=False)
else:
    bm = bmesh.new()
    for s in (-1, 1):
        kit.ellipsoid(bm, head_at(0.62) + V((s * 0.128, 0.0, 0.045)), (0.026, 0.026, 0.026), segs=10)
    part("Eyes", bm, "eye", rigid("head"), uv=False)
    bm = bmesh.new()
    for s in (-1, 1):
        kit.ellipsoid(bm, head_at(0.97) + V((s * 0.05, 0.06, 0.02)), (0.02, 0.02, 0.016), segs=8)
    part("Nostrils", bm, "dark", rigid("head"), uv=False)
if HEAD_PREVIEW:
    import horse_head

    horse_head.preview(HEAD_PREVIEW, F=horse_head.Frame(neck_pos, neck_tan, NECK_UP))
    sys.exit(0)


# ======================================================================== the couple


def arm_tube(bm, pts, r0, r1, r2):
    kit.tube(bm, pts, [dict(t=0, w=r0, h=r0), dict(t=0.5, w=r1, h=r1), dict(t=1, w=r2, h=r2)], segs=16, around=12, up=(0, 0, 1))


def point_on(pts, t):
    pos, _ = kit.spline(pts, 40)
    return pos[round(t * 40)]


def torso(bm, spine, rings):
    kit.tube(bm, spine, rings, segs=20, around=24, up=(0, 1, 0))


def face(M, who):
    """Kirk's or Pam's head, cartoon style, in the head's own frame (skull centre at the origin,
    facing +y, z up): one smooth, rounded head (his round and full, hers an oval with a softly
    pointed chin), a button nose and ears. The eyes, brows, mouth and rosy cheeks are painted on
    by the game (render/riderFaces.ts), on the head's front: u = 0.5 + x / 0.2, v = 0.5 + z / 0.2
    (the back of the head maps to the texture's blank edge). Returns material -> bmesh."""
    kirk = who == "kirk"
    out = {}
    bm = bmesh.new()
    for v in kit.ellipsoid(bm, (0, 0, 0), (1, 1, 1), segs=40):
        x, y, z = v.co
        if kirk:  # round and full, widest at the cheeks
            w = 0.092 * (1 + 0.06 * math.exp(-(((z + 0.3) / 0.45) ** 2)))
            v.co = V((x * w, y * 0.1, z * 0.104))
        else:  # an oval, narrowing to a softly pointed chin
            w = 0.084 * (1 - 0.16 * max(0.0, -z) ** 2)
            v.co = V((x * w, y * (0.095 + 0.006 * max(0.0, -z)), z * 0.108))
    layer = bm.loops.layers.uv.verify()
    for f in bm.faces:
        for loop in f.loops:
            c = loop.vert.co
            u = 0.5 + c.x / 0.2 if c.y > 0.01 else (0.0 if c.x < 0 else 1.0)
            loop[layer].uv = (u, 0.5 + c.z / 0.2)
    out["face_kirk" if kirk else "face_pam"] = bm
    bm = bmesh.new()
    if kirk:
        kit.ellipsoid(bm, (0, 0.096, -0.012), (0.02, 0.017, 0.017), segs=14)  # round button nose
    else:
        kit.ellipsoid(bm, (0, 0.09, -0.006), (0.012, 0.014, 0.012), segs=14)  # small, a little turned up
    for s in (-1, 1):
        ex = 0.091 if kirk else 0.078
        kit.ellipsoid(bm, (s * ex, -0.006, -0.006), (0.011, 0.017, 0.024) if kirk else (0.008, 0.014, 0.019), segs=12)
    out["skin" if kirk else "skin_pam"] = bm
    for b in out.values():
        b.transform(M)
    return out


def hairline(y, front_z, side_z, nape_z):
    """The lowest the hair reaches at depth y: high over the forehead, lower at the temples,
    down to the nape at the back."""
    if y >= 0.06:
        return front_z
    if y >= -0.02:
        return side_z + (front_z - side_z) * (y + 0.02) / 0.08
    return nape_z + (side_z - nape_z) * max(0.0, (y + 0.11) / 0.09)


if RIDERS == "painted":
    # ---- him
    bm = bmesh.new()  # T-shirt, short sleeves
    torso(
        bm,
        [M_HIP + V((0, 0.005, 0.05)), M_SPINE[1], M_SPINE[2], M_SPINE[3] + V((0, 0, 0.02))],
        [
            dict(t=0, w=0.17, h=0.115),
            dict(t=0.3, w=0.155, h=0.105),
            dict(t=0.7, w=0.185, h=0.118),
            dict(t=0.88, w=0.2, h=0.105),
            dict(t=1, w=0.09, h=0.07),
        ],
    )
    for side, s in SIDES:
        sh, el, _ = M_ARM[side]
        kit.tube(bm, [sh + V((-s * 0.03, 0, 0.02)), sh.lerp(el, 0.45)], [dict(t=0, w=0.07, h=0.075), dict(t=1, w=0.062, h=0.062)], segs=8, around=14)
    part("M_Shirt", bm, "shirt", near("m_hips", "m_spine", "m_chest", "m_upperarm.L", "m_upperarm.R", power=4.0))

    bm = bmesh.new()  # neck and arms
    kit.tube(bm, [M_SPINE[3] - V((0, 0, 0.04)), M_HEAD + V((0, -0.01, -0.07))], [dict(t=0, w=0.068, h=0.064), dict(t=1, w=0.062, h=0.058)], segs=6, around=12)
    part("M_Neck", bm, "skin", near("m_chest", "m_head", power=3.0))
    for side, s in SIDES:
        bm = bmesh.new()
        sh, el, hd = M_ARM[side]
        arm_tube(bm, [sh.lerp(el, 0.3), el, hd - (hd - el).normalized() * 0.04], 0.052, 0.044, 0.034)
        kit.ellipsoid(bm, hd, (0.036, 0.044, 0.034), segs=12)  # fist round the reins
        part(f"M_Arm.{side}", bm, "skin", near(f"m_upperarm.{side}", f"m_forearm.{side}", power=5.0))

    MH = Matrix.Translation(M_HEAD) @ Matrix.Scale(1.2, 4)
    for mat, b in face(MH, "kirk").items():
        part(f"Kirk_{mat}", b, mat, rigid("m_head"), uv=False)
    bm = bmesh.new()  # short brown hair: a close cap, a hairline over the forehead, the nape at the back
    cap(bm, (0, -0.006, 0.01), (0.094, 0.108, 0.11), lambda p: p.z - hairline(p.y, 0.068, 0.02, -0.06), segs=56, rough=0.004)
    for k in range(9):  # a few tufts on top, combed forward
        a = k / 9 * TAU
        root = V((0.045 * math.cos(a), 0.03 * math.sin(a) - 0.01, 0.103))
        kit.cone(bm, root, root + V((0.0, 0.03, 0.01)), 0.018, 0.004, segs=6)
    bm.transform(MH)
    part("M_Hair", bm, "brown_hair", rigid("m_head"), uv=False)

    bm = bmesh.new()  # jeans: seat and legs round the horse's sides
    kit.ellipsoid(bm, M_HIP + V((0, -0.01, -0.02)), (0.175, 0.14, 0.1), segs=20)
    M_LEG = {}
    for side, s in SIDES:
        M_LEG[side] = [V((s * 0.12, 0.16, 1.93)), V((s * 0.3, 0.27, 1.78)), V((s * 0.4, 0.36, 1.6)), V((s * 0.41, 0.31, 1.42)), V((s * 0.415, 0.26, 1.26))]
        kit.tube(
            bm,
            M_LEG[side],
            [dict(t=0, w=0.088, h=0.09), dict(t=0.45, w=0.068, h=0.068), dict(t=0.55, w=0.06, h=0.062), dict(t=0.85, w=0.052, h=0.052), dict(t=1, w=0.056, h=0.056)],
            segs=24,
            around=14,
            up=(0, 1, 0),
        )
    part("M_Jeans", bm, "denim", along("m_hips", "saddle", (0, 0.16, 1.95), (0, 0.33, 1.65), power=0.7))
    bm = bmesh.new()  # boots
    for side, s in SIDES:
        kit.tube(
            bm,
            [V((s * 0.415, 0.255, 1.32)), V((s * 0.418, 0.25, 1.2)), V((s * 0.42, 0.3, 1.165)), V((s * 0.42, 0.39, 1.165))],
            [dict(t=0, w=0.05, h=0.052), dict(t=0.4, w=0.046, h=0.05), dict(t=0.7, w=0.044, h=0.042), dict(t=1, w=0.03, h=0.03)],
            segs=14,
            around=12,
        )
    part("M_Boots", bm, "boot", rigid("saddle"))

    # ---- her
    bm = bmesh.new()  # T-shirt
    torso(
        bm,
        [W_HIP + V((0, 0.01, 0.05)), W_SPINE[1], W_SPINE[2], W_SPINE[3] + V((0, 0.01, 0.02))],
        [
            dict(t=0, w=0.16, h=0.105),
            dict(t=0.32, w=0.135, h=0.09),
            dict(t=0.68, w=0.155, h=0.105, dy=0.012),
            dict(t=0.88, w=0.17, h=0.09),
            dict(t=1, w=0.08, h=0.06),
        ],
    )
    for s in (-1, 1):  # bust, pressed to his back
        kit.ellipsoid(bm, W_SPINE[2] + V((s * 0.065, 0.075, -0.02)), (0.06, 0.05, 0.06), segs=14)
    for side, s in SIDES:
        sh, el, _ = W_ARM[side]
        kit.tube(bm, [sh + V((-s * 0.03, 0, 0.02)), sh.lerp(el, 0.42)], [dict(t=0, w=0.06, h=0.066), dict(t=1, w=0.054, h=0.054)], segs=8, around=14)
    part("W_Shirt", bm, "shirt", near("w_hips", "w_spine", "w_chest", power=4.0))

    bm = bmesh.new()
    kit.tube(bm, [W_SPINE[3] - V((0, 0.02, 0.03)), W_HEAD + V((-0.05, -0.03, -0.075))], [dict(t=0, w=0.048, h=0.046), dict(t=1, w=0.042, h=0.042)], segs=6, around=12)
    part("W_Neck", bm, "skin_pam", near("w_chest", "w_head", power=3.0))
    for side, s in SIDES:
        # Her arms round his waist: the shoulder end follows her, the hands follow him.
        bm = bmesh.new()
        sh, el, hd = W_ARM[side]
        arm_tube(bm, [sh.lerp(el, 0.3), el, hd - (hd - el).normalized() * 0.035], 0.045, 0.038, 0.03)
        kit.ellipsoid(bm, hd + V((0, 0.005, 0)), (0.05, 0.04, 0.022), segs=12)  # hand, flat on his front
        part(f"W_Arm.{side}", bm, "skin_pam", along("w_chest", "m_spine", sh, hd, power=1.4))

    # Head: beside his right shoulder, looking ahead and to the right, tipped in towards him.
    WH = Matrix.Translation(W_HEAD) @ Matrix.Rotation(-0.7, 4, "Z") @ Matrix.Rotation(-0.22, 4, "Y") @ Matrix.Scale(1.15, 4)
    for mat, b in face(WH, "pam").items():
        part(f"Pam_{mat}", b, mat, rigid("w_head"), uv=False)
    # Hair parted in the middle and swept back off her face, behind the ears: two halves, a hair
    # apart at the parting.
    bm = bmesh.new()
    for s in (-1, 1):
        cap(
            bm,
            (s * 0.003, -0.008, 0.008),
            (0.092, 0.107, 0.114),
            lambda p, s=s: min(s * p.x + 0.004, p.z - hairline(p.y, 0.074, 0.0, -0.085)),
            segs=40,
            rough=0.002,
        )
    bm.transform(WH)
    part("W_HairCap", bm, "blonde_hair", rigid("w_head"), uv=False)

    # Long hair: a thick sheet down her back with loose strands on it, and locks by her face.
    bm = bmesh.new()
    kit.tube(
        bm,
        HAIR,
        [dict(t=0, w=0.08, h=0.05), dict(t=0.2, w=0.115, h=0.035), dict(t=0.7, w=0.12, h=0.028), dict(t=1, w=0.075, h=0.012)],
        segs=26,
        around=16,
        up=BACK_N,
    )
    for k in range(11):
        off = (k - 5) * 0.022
        pts = [p + V((off * (0.6 + 0.4 * i / 4), 0, 0)) + BACK_N * 0.022 for i, p in enumerate(HAIR)]
        pts[-1] = pts[-1] + V(((rnd.random() - 0.5) * 0.04, -0.02 * rnd.random(), -0.04 * rnd.random()))
        kit.tube(bm, pts[1:], [dict(t=0, w=0.018, h=0.01), dict(t=0.8, w=0.015, h=0.009), dict(t=1, w=0.003, h=0.003)], segs=16, around=6, up=BACK_N)
    part("W_Hair", bm, "blonde_hair", near("w_head", "w_hair1", "w_hair2", power=3.0), uv=False)
    bm = bmesh.new()  # jeans
    kit.ellipsoid(bm, W_HIP + V((0, -0.015, -0.02)), (0.17, 0.135, 0.095), segs=20)
    for side, s in SIDES:
        pts = [V((s * 0.12, -0.19, 1.92)), V((s * 0.29, -0.1, 1.77)), V((s * 0.39, -0.02, 1.61)), V((s * 0.405, -0.07, 1.44)), V((s * 0.41, -0.11, 1.29))]
        kit.tube(
            bm,
            pts,
            [dict(t=0, w=0.082, h=0.085), dict(t=0.45, w=0.062, h=0.062), dict(t=0.55, w=0.054, h=0.056), dict(t=0.85, w=0.045, h=0.045), dict(t=1, w=0.048, h=0.048)],
            segs=24,
            around=14,
            up=(0, 1, 0),
        )
    part("W_Jeans", bm, "denim", along("w_hips", "saddle", (0, -0.19, 1.94), (0, -0.04, 1.65), power=0.7))
    bm = bmesh.new()  # white sneakers
    for side, s in SIDES:
        kit.tube(
            bm,
            [V((s * 0.41, -0.115, 1.33)), V((s * 0.412, -0.12, 1.24)), V((s * 0.414, -0.08, 1.2)), V((s * 0.415, 0.02, 1.2))],
            [dict(t=0, w=0.043, h=0.045), dict(t=0.4, w=0.042, h=0.046), dict(t=0.7, w=0.042, h=0.036), dict(t=1, w=0.03, h=0.026)],
            segs=14,
            around=12,
        )
    part("W_Sneakers", bm, "sneaker", rigid("saddle"))
else:  # MakeHuman people (mh_riders.py), weighted to the same rider bones
    for obj in MH_PARTS:
        PARTS.append(obj)

# Reins: from his fists to both bit rings. One end follows his hands, the other the horse's
# head, so they stay attached however either moves.
bm = bmesh.new()
rein_rows = []
for side, s in SIDES:
    a, b = M_ARM[side][2] + V((0, 0.03, 0)), BIT + V((s * 0.1, 0, -0.04))
    mid = a.lerp(b, 0.5) + V((s * 0.1, 0, -0.1))
    curve = [a.lerp(mid, t).lerp(mid.lerp(b, t), t) for t in (i / 12 for i in range(13))]
    rein_rows.append((kit.tube(bm, curve, [dict(t=0, w=0.01, h=0.01), dict(t=1, w=0.01, h=0.01)], segs=14, around=5), side))
bm.verts.index_update()
rein_rows = [([[v.index for v in row] for row in rows], side) for rows, side in rein_rows]
reins = kit.to_object("Reins", bm, MAT["leather"])
for rows, side in rein_rows:
    gradient(reins, rows, f"m_forearm.{side}", "head", power=1.0)
PARTS.append(reins)

# ======================================================================== armature and binding

arm = bpy.data.armatures.new("WhiteHorseRig")
rig = bpy.data.objects.new("WhiteHorseRig", arm)
scene.collection.objects.link(rig)
kit.only(rig)
bpy.ops.object.mode_set(mode="EDIT")
for name in ORDER:
    h, t, parent = REST[name]
    eb = arm.edit_bones.new(name)
    eb.head, eb.tail = h, t
    if parent:
        eb.parent = arm.edit_bones[parent]
bpy.ops.object.mode_set(mode="OBJECT")

SKIN_BONES = {n for n in ORDER if n.split(".")[0] in {"loin", "croup", "ribs", "chest", "neck1", "neck2", "neck3", "head", "f_arm", "f_forearm", "f_cannon", "f_pastern", "h_thigh", "h_gaskin", "h_cannon", "h_pastern"}}
if not kit.bind_auto(horse, rig, SKIN_BONES):
    print("WARNING automatic weights failed; falling back to nearest-bone weights")
    for g in list(horse.vertex_groups):
        horse.vertex_groups.remove(g)
    kit.weight_near(horse, sorted(SKIN_BONES), {n: seg(n) for n in SKIN_BONES}, 4.0, keep=3)
    if not horse.modifiers:
        kit.bind_manual(horse, rig)
for obj in PARTS:
    kit.bind_manual(obj, rig)

# Fewer, larger meshes: one per material.
by_mat = {}
for obj in PARTS:
    by_mat.setdefault(obj.data.materials[0].name, []).append(obj)
MESHES = [horse] + [kit.join(objs, mat.capitalize()) for mat, objs in by_mat.items()]

# ======================================================================== posing


class Pose:
    """Each bone's rotation away from rest, in the skeleton's own axes (not the parent's)."""

    def __init__(self):
        self.D = {}
        self.shift = V((0, 0, 0))

    def get(self, name):
        while name is not None:
            if name in self.D:
                return self.D[name]
            name = REST[name][2]
        return Quaternion()

    def set(self, name, q):
        self.D[name] = q

    def rel(self, name, q):
        """Rotate relative to wherever the parent has ended up."""
        self.D[name] = self.get(REST[name][2]) @ q

    def head(self, name):
        h, _, parent = REST[name]
        if parent is None:
            return h + self.shift
        return self.head(parent) + self.get(parent) @ (h - REST[parent][0])


def leg(P, names, hoof, pastern_angle, follow, knee_forward):
    """Place a leg from a hoof target (y, z in the skeleton's frame) by two-bone IK."""
    upper, mid, low, pastern = names
    R = P.head(upper)
    pd = V((0, math.cos(pastern_angle), math.sin(pastern_angle)))
    F = V((R.x, hoof[0], hoof[1])) - pd * LEN[pastern]  # fetlock
    rest_line = REST[low][1] - REST[upper][0]
    a_up = follow * wrap(math.atan2(F.z - R.z, F.y - R.y) - math.atan2(rest_line.z, rest_line.y))
    P.set(upper, rx(a_up))
    J = R + rx(a_up) @ (REST[mid][0] - REST[upper][0])
    a, b = LEN[mid], LEN[low]
    to = F - J
    d = max(abs(a - b) + 1e-3, min(a + b - 1e-4, to.length))
    base = math.atan2(to.z, to.y)
    alpha = math.acos(max(-1, min(1, (a * a + d * d - b * b) / (2 * a * d))))
    best = None
    for sign in (-1, 1):
        ang = base + sign * alpha
        K = J + V((0, math.cos(ang), math.sin(ang))) * a
        # Which side of the line the joint sits: knees fold forward, hocks back.
        off = (K - J).y * to.z - (K - J).z * to.y
        if best is None or (off > best[0]) == knee_forward:
            best = (off, ang, K)
    _, ang, K = best
    P.set(mid, rx(wrap(ang - ANG[mid])))
    Fd = J + to.normalized() * d
    P.set(low, rx(wrap(math.atan2(Fd.z - K.z, Fd.y - K.y) - ANG[low])))
    P.set(pastern, rx(wrap(pastern_angle - ANG[pastern])))


F_HOOF, H_HOOF = FRONT[4], HIND[4]
F_NAMES = lambda side: [f"{n}.{side}" for n in ("f_arm", "f_forearm", "f_cannon", "f_pastern")]  # noqa: E731
H_NAMES = lambda side: [f"{n}.{side}" for n in ("h_thigh", "h_gaskin", "h_cannon", "h_pastern")]  # noqa: E731


def hermite(s, m):
    """0 -> 1 with the same slope m at both ends (negative m: draws back before reaching)."""
    return (s**3 - 2 * s * s + s) * m + (-2 * s**3 + 3 * s * s) + (s**3 - s * s) * m


# Transverse gallop on the right lead: left hind, right hind, left fore, right fore, then air.
GALLOP_LEGS = [("h", "L", 0.00), ("h", "R", 0.10), ("f", "L", 0.36), ("f", "R", 0.48)]
STANCE = 0.25


def gallop(p):
    P = Pose()
    c = lambda at: math.cos(TAU * (p - at))  # noqa: E731
    pitch = 0.075 * c(0.03)  # forehand up as the hind feet land, down onto the forelegs
    P.shift = V((0, 0, -0.1 + 0.06 * c(0.86)))  # highest in the airborne phase
    P.set("body", rx(pitch))
    gather = c(0.88)  # +1 with the legs gathered under in the air, -1 at full stretch
    P.rel("loin", rx(0.07 * gather))
    P.rel("croup", rx(0.1 * gather))
    P.rel("ribs", rx(-0.03 * gather))
    P.rel("chest", rx(-0.06 * gather))
    nod = c(0.5)  # the neck dips as the forelegs take the weight
    P.rel("neck1", rx(-0.2 - 0.07 * nod))
    P.rel("neck2", rx(-0.15 - 0.04 * nod))
    P.rel("neck3", rx(-0.08))
    P.rel("head", rx(0.36 + 0.06 * c(0.6)))
    for kind, side, at in GALLOP_LEGS:
        q = (p - at) % 1
        front = kind == "f"
        rest = F_HOOF if front else H_HOOF
        land, off = (0.56, -0.6) if front else (0.6, -0.56)
        rest_pa = ANG[f"{kind}_pastern.{side}"]
        if q < STANCE:
            u = q / STANCE
            y, z = land + (off - land) * u, 0.0
            pa = rest_pa + 0.4 * math.sin(math.pi * u) - 0.25 * smooth((u - 0.7) / 0.3)
        else:
            s = (q - STANCE) / (1 - STANCE)
            y = off + (land - off) * hermite(s, -0.9)
            z = (0.5 if front else 0.36) * math.sin(math.pi * s**0.85) ** 1.3
            # Toe trails as the leg folds, then reaches for the ground.
            pa = rest_pa - 0.25 - (1.5 if front else 1.1) * bump(s, -0.15, 0.75) + 0.3 * bump(s, 0.7, 1.15)
        leg(P, F_NAMES(side) if front else H_NAMES(side), (rest[0] + y, rest[1] + z), pa, 0.45 if front else 0.5, front)
    for i in range(4):
        w = math.sin(TAU * 2 * p - i * 0.9)
        P.rel(f"tail{i + 1}", rz(0.08 * math.sin(TAU * p - i)) @ rx((-0.8, -0.3, -0.12, 0.05)[i] + (0.1, 0.14, 0.18, 0.22)[i] * w))
    for i in range(3):
        w = math.sin(TAU * 2 * p - i * 0.9)
        P.rel(f"mane{i + 1}", rx(-0.45 + 0.12 * w) @ ry(-0.3 + 0.22 * math.sin(TAU * 2 * p - i * 0.9 + 1)))
    # Him: forward with the stride, hands following the horse's mouth, head held level.
    P.rel("m_hips", rx(-0.06 + 0.05 * c(0.3)))
    P.rel("m_spine", rx(-0.06 + 0.04 * c(0.24)))
    P.rel("m_chest", rx(-0.04 + 0.03 * c(0.18)))
    P.set("m_head", rx(-0.06 + 0.02 * c(0.1)))
    for side, _ in SIDES:
        P.rel(f"m_upperarm.{side}", rx(0.05 - 0.08 * nod))
        P.rel(f"m_forearm.{side}", rx(0.04 - 0.05 * nod))
    # Her: moving with him a beat later, holding on, her hair streaming out behind.
    P.rel("w_hips", rx(-0.05 + 0.05 * c(0.34)))
    P.rel("w_spine", rx(-0.05 + 0.04 * c(0.28)))
    P.rel("w_chest", rx(-0.04 + 0.03 * c(0.22)))
    P.rel("w_head", rx(0.02 * c(0.16)))
    P.rel("w_hair1", rx(-0.55 + 0.1 * math.sin(TAU * 2 * p)) @ rz(0.08 * math.sin(TAU * p)))
    P.rel("w_hair2", rx(-0.35 + 0.16 * math.sin(TAU * 2 * p - 1.1)) @ rz(0.12 * math.sin(TAU * p - 0.8)))
    return P


def idle(u):
    """Four seconds standing: breathing, pawing, a toss of the head; she nestles into him."""
    P = Pose()
    breath = math.sin(TAU * 2 * u)
    P.shift = V((0, 0, 0.006 * breath))
    P.set("body", rx(0.0))
    P.rel("ribs", rx(0.006 * breath))
    toss = bump(u, 0.56, 0.74)
    dip = bump(u, 0.46, 0.6)
    P.rel("neck1", rx(0.03 * math.sin(TAU * u) + 0.16 * toss - 0.1 * dip))
    P.rel("neck2", rx(0.02 * math.sin(TAU * u + 0.6) + 0.12 * toss - 0.08 * dip))
    P.rel("neck3", rx(0.06 * toss))
    P.rel("head", rz(0.1 * math.sin(TAU * u)) @ rx(-0.05 * math.sin(TAU * u + 1) - 0.28 * bump(u, 0.6, 0.8) + 0.1 * dip))
    paw_up = 0.2 * bump(u, 0.08, 0.24) + 0.17 * bump(u, 0.22, 0.38)
    paw_y = 0.22 * bump(u, 0.06, 0.2) - 0.06 * bump(u, 0.16, 0.3) + 0.2 * bump(u, 0.2, 0.34) - 0.05 * bump(u, 0.3, 0.42)
    for side, _ in SIDES:
        fy, fz, fpa = 0.0, 0.0, ANG[f"f_pastern.{side}"]
        hy, hz, hpa = 0.0, 0.0, ANG[f"h_pastern.{side}"]
        if side == "R":
            fy, fz = paw_y, paw_up
            fpa -= 3.5 * paw_up
        else:
            hy, hz, hpa = 0.06, 0.035, hpa - 0.55  # left hind resting on its toe
        leg(P, F_NAMES(side), (F_HOOF[0] + fy, F_HOOF[1] + fz), fpa, 0.45, True)
        leg(P, H_NAMES(side), (H_HOOF[0] + hy, H_HOOF[1] + hz), hpa, 0.5, False)
    flick = bump(u, 0.78, 0.97)
    for i in range(4):
        P.rel(f"tail{i + 1}", rz((0.05 + 0.35 * flick) * math.sin(TAU * (u * 2 + flick * 1.5) - i * 0.8)) @ rx(0.02 * math.sin(TAU * u - i)))
    for i in range(3):
        P.rel(f"mane{i + 1}", ry(0.05 * math.sin(TAU * 2 * u - i) - 0.25 * toss))
    # Him: breathing, looking about.
    P.rel("m_spine", rx(0.01 * breath))
    P.rel("m_chest", rx(0.01 * breath))
    P.rel("m_head", rz(0.25 * math.sin(TAU * u)) @ rx(0.04 * math.sin(TAU * 2 * u)))
    for side, s in SIDES:
        P.rel(f"m_upperarm.{side}", rx(0.03 * toss + 0.02 * math.sin(TAU * u + s)))
    # Her: breathing, nestling her cheek against his back.
    nestle = bump(u, 0.15, 0.55)
    P.rel("w_spine", rx(0.01 * math.sin(TAU * 2 * u + 0.5)))
    P.rel("w_chest", rx(0.01 * math.sin(TAU * 2 * u + 0.5)))
    P.rel("w_head", rz(0.12 * nestle) @ rx(0.05 * nestle))
    P.rel("w_hair1", rx(0.03 * math.sin(TAU * u)) @ rz(0.04 * math.sin(TAU * u + 1)))
    P.rel("w_hair2", rx(0.04 * math.sin(TAU * u - 0.7)))
    return P


REST_Q = {b.name: b.matrix_local.to_quaternion() for b in arm.bones}
LAST = {}
for pb in rig.pose.bones:
    pb.rotation_mode = "QUATERNION"


def apply(P):
    for name in ORDER:
        parent = REST[name][2]
        Rb = REST_Q[name]
        q = Rb.inverted() @ (P.get(parent).inverted() if parent else Quaternion()) @ P.get(name) @ Rb
        if name in LAST and LAST[name].dot(q) < 0:
            q.negate()
        LAST[name] = q.copy()
        rig.pose.bones[name].rotation_quaternion = q
    rig.pose.bones["body"].location = REST_Q["body"].inverted() @ P.shift


def check(P, label):
    """The script's own maths must agree with where Blender actually puts the bones."""
    apply(P)
    bpy.context.view_layer.update()
    worst = max((rig.pose.bones[n].head - P.head(n)).length for n in ORDER)
    assert worst < 1e-4, f"{label}: pose maths disagrees with Blender by {worst:.5f} m"
    return worst


def hoof_ground(P, side_names):
    apply(P)
    bpy.context.view_layer.update()
    return rig.pose.bones[side_names[3]].tail.z


for label, fn in (("idle", idle), ("gallop", gallop)):
    for k in range(8):
        check(fn(k / 8), f"{label} {k}/8")
for kind, side, at in GALLOP_LEGS:
    names = F_NAMES(side) if kind == "f" else H_NAMES(side)
    for u in (0.1, 0.5, 0.9):
        z = hoof_ground(gallop((at + STANCE * u) % 1), names)
        print(f"STANCE {kind}.{side} u={u}: hoof z={z:.3f}")

# ======================================================================== preview pictures

if PREVIEW:
    os.makedirs(PREVIEW, exist_ok=True)
    cam_data = bpy.data.cameras.new("Cam")
    cam_data.type = "ORTHO"
    cam = bpy.data.objects.new("Cam", cam_data)
    scene.collection.objects.link(cam)
    scene.camera = cam
    sun = bpy.data.objects.new("Sun", bpy.data.lights.new("Sun", "SUN"))
    sun.data.energy = 4
    sun.rotation_euler = (math.radians(55), 0, math.radians(-60))
    scene.collection.objects.link(sun)
    world = bpy.data.worlds.new("World")
    world.use_nodes = True
    world.node_tree.nodes["Background"].inputs[0].default_value = (0.75, 0.8, 0.9, 1)
    world.node_tree.nodes["Background"].inputs[1].default_value = 1.0
    scene.world = world
    bpy.ops.mesh.primitive_plane_add(size=30)
    floor = bpy.context.object
    floor.data.materials.append(kit.material("floor", (0.45, 0.55, 0.4)))
    scene.render.engine = "CYCLES"
    scene.cycles.samples = 12
    scene.cycles.device = "CPU"
    scene.render.resolution_x, scene.render.resolution_y = 560, 460

    VIEWS = {
        "side": ((-12, 0.3, 1.8), (90, 0, -90), 4.4),
        "front": ((5.5, 9, 3.2), (78, 0, 148), 4.4),
        "rear": ((-7, -8, 4.2), (72, 0, -41), 4.6),
        "riders": ((-6, 3.2, 3.8), (72, 0, -118), 1.6),
        "riders-rear": ((5.0, -5.5, 4.2), (68, 0, 42), 1.6),
        "faces-right": ((4.0, 0.9, 2.75), (0, 0, 0), 0.75),
        "faces-front": ((1.6, 4.0, 2.9), (0, 0, 0), 0.75),
        "faces-rear-right": ((3.0, -3.6, 3.6), (0, 0, 0), 0.9),
    }
    AIM = {"riders": V((0, 0.05, 2.25)), "faces": V((0.07, 0.12, 2.56))}

    def shot(name, P, view="side"):
        apply(P)
        loc, rot, scale = VIEWS[view]
        cam.location, cam.rotation_euler, cam_data.ortho_scale = loc, tuple(math.radians(a) for a in rot), scale
        target = next((v for k, v in AIM.items() if view.startswith(k)), None)
        if target:  # aim at the couple, or their faces
            d = (target - V(loc)).normalized()
            cam.rotation_euler = d.to_track_quat("-Z", "Y").to_euler()
        scene.render.filepath = os.path.join(PREVIEW, name + ".png")
        bpy.ops.render.render(write_still=True)

    for v in ("faces-right", "faces-front", "faces-rear-right"):
        shot(v, Pose(), v)
    if "--faces" in argv:  # just the faces, to work on them
        sys.exit(0)
    shot("rest", Pose())
    shot("rest-front", Pose(), "front")
    shot("rest-rear", Pose(), "rear")
    shot("riders", Pose(), "riders")
    shot("riders-rear", Pose(), "riders-rear")
    for k in range(0, 12, 3):
        shot(f"gallop-{k:02d}", gallop(k / 12))
    shot("gallop-riders", gallop(0.4), "riders-rear")
    shot("idle-04", idle(0.4))
    bpy.data.objects.remove(floor)
    bpy.data.objects.remove(cam)
    bpy.data.objects.remove(sun)

# ======================================================================== clips and export

FPS = 24
scene.render.fps = FPS
rig.animation_data_create()


def bake(name, fn, frames):
    act = bpy.data.actions.new(name)
    rig.animation_data.action = act
    LAST.clear()
    for f in range(frames + 1):
        apply(fn(f / frames))
        for pb in rig.pose.bones:
            pb.keyframe_insert("rotation_quaternion", frame=f)
        rig.pose.bones["body"].keyframe_insert("location", frame=f)
    track = rig.animation_data.nla_tracks.new()
    track.name = name
    track.strips.new(name, 0, act)
    rig.animation_data.action = None


bake("Idle", idle, 4 * FPS)
bake("Gallop", gallop, FPS)
apply(Pose())

os.makedirs(os.path.dirname(os.path.abspath(OUT)), exist_ok=True)
bpy.ops.export_scene.gltf(
    filepath=OUT,
    export_format="GLB",
    export_image_format="JPEG" if RIDERS == "mpfb" else "AUTO",  # the riders' 2048px skins
    export_vertex_color="ACTIVE" if HEAD == "draft" else "MATERIAL",  # the draft head's paint
    export_yup=True,
    export_skins=True,
    export_animations=True,
    export_animation_mode="NLA_TRACKS",
    export_force_sampling=True,
    export_optimize_animation_size=False,
    export_all_influences=False,
    export_def_bones=False,
    export_cameras=False,
    export_lights=False,
    export_tangents=False,
)
tris = {m.name: sum(len(p.vertices) - 2 for p in m.data.polygons) for m in MESHES}
print(f"RESULT meshes={len(MESHES)} tris={sum(tris.values())} bones={len(ORDER)} size={os.path.getsize(OUT) // 1024}KB")
print("TRIS", tris)
