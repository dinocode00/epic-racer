"""A 1960s Volkswagen Beetle built for drifting, in gloss black, modelled in Blender.

    python tools/blender/bug.py -- apps/game/src/render/models/bug.glb [--preview DIR]

The round-shouldered shell is hollow: tinted windows in rubber seals with a chrome bead look
into a cabin with bucket seats, a roll cage and a driver in a white open-face helmet. Four
separate wings, widened and bolted on, sit over deep five-petal alloys on fat tyres. On the
doors, a white racing roundel with a bold black H. Upright headlamps in chrome rims, teardrop
indicators, horn grilles, a chrome blade bumper with overriders, belt and bonnet mouldings,
ribbed running boards with a line in the player's colour, a canvas sunroof and a small roof
spoiler. The engine lid is off: a flat-four with a chrome fan shroud, twin carburettors with
open trumpets, belt and pulleys, plug leads, and a four-into-one exhaust ending in a stinger
(the boost flame comes out of it) inside a chrome nerf bar.

Lowered, so 1.45 m tall; 3.9 m long, 1.74 m wide over the wings, 2.4 m between the axles.
"""

import math
import os
import sys

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import bpy  # noqa: E402  isort: skip
import bmesh  # noqa: E402
from mathutils import Matrix, Vector  # noqa: E402

import kit  # noqa: E402
import vehicle as vh  # noqa: E402
from vehicle import TAU, V, keys  # noqa: E402

argv = sys.argv[sys.argv.index("--") + 1 :] if "--" in sys.argv else []
OUT = argv[0] if argv else "bug.glb"
PREVIEW = argv[argv.index("--preview") + 1] if "--preview" in argv else None
VIEWS = argv[argv.index("--views") + 1].split(",") if "--views" in argv else None
QUICK = "--quick" in argv

vh.reset()

M = {
    "paint": vh.material("paint", 0x0b0b0d, 0.16, 0.3),  # gloss black
    "under": vh.material("under", 0x222325, 0.85, 0.0),
    "well": vh.material("well", 0x0d0d0e, 0.95, 0.0),
    "cabin": vh.material("cabin", 0x3a3734, 0.9, 0.0),
    "trim": vh.material("trim", 0x151517, 0.7, 0.0),  # rubber seals and mats
    "canvas": vh.material("canvas", 0x1d1c1c, 0.95, 0.0),
    "gap": vh.material("gap", 0x000000, 0.9, 0.0),
    "window": vh.material("window", 0x0d1626, 0.06, 0.6),
    "white": vh.material("white", 0xf5f3ec, 0.35, 0.0),
    "ink": vh.material("ink", 0x0c0c0e, 0.45, 0.0),
    "lamp": vh.material("lamp", 0xfff4d6, 0.2, 0.0, emit=(0xfff4d6, 1.4)),
    "amber": vh.material("amber", 0xff8a1a, 0.2, 0.0, emit=(0xff8a1a, 1.0)),
    "tail": vh.material("tail", 0xd01818, 0.2, 0.0, emit=(0xd01818, 1.6)),
    "chrome": vh.material("chrome", 0xdedfe3, 0.18, 1.0),
    "alloy": vh.material("alloy", 0xc4c7cc, 0.3, 0.85),
    "castiron": vh.material("castiron", 0x5b5e63, 0.55, 0.6),
    "red": vh.material("red", 0xb8141c, 0.4, 0.05),
    "rim": vh.material("rim", 0x17181a, 0.5, 0.4),
    "rubber": vh.material("rubber", 0x1b1b1d, 0.88, 0.0),
    "seat": vh.material("seat", 0x26262a, 0.75, 0.0),
    "suit": vh.material("suit", 0xcfd6dc, 0.85, 0.0),
    "glove": vh.material("glove", 0x4a2f1c, 0.8, 0.0),
    "visor": vh.material("visor", 0x0a0c10, 0.12, 0.6),
    "plate": vh.material("plate", 0xf6f3e8, 0.5, 0.0),
    "accent": vh.material("accent", 0xffffff, 0.5, 0.0, emit=(0xffffff, 1.0)),
}

FRONT_Y, REAR_Y = 1.2, -1.2  # axles
FR, RR = 0.315, 0.335  # wheel radii
FX, RX = 0.70, 0.725  # wheel centres, out from the middle
FW, RW = 0.2, 0.27  # tyre widths

# ======================================================================== the shell

# Down the middle: bonnet, windscreen, the high round roof, and the long slope to the tail.
ZT = lambda y: keys([(1.80, 0.5), (1.792, 0.575), (1.765, 0.655), (1.70, 0.735), (1.6, 0.805), (1.45, 0.872), (1.25, 0.93), (1.0, 0.975), (0.8, 0.998), (0.66, 1.01), (0.61, 1.03), (0.5, 1.135), (0.4, 1.232), (0.3, 1.322), (0.22, 1.372), (0.1, 1.405), (-0.12, 1.43), (-0.35, 1.432), (-0.6, 1.4), (-0.85, 1.325), (-1.05, 1.232), (-1.25, 1.112), (-1.45, 0.962), (-1.6, 0.825), (-1.72, 0.69), (-1.80, 0.57), (-1.845, 0.47), (-1.86, 0.4)], y)  # noqa: E731
# The belt line, where the flank ends and the bonnet, glass or tail curves in.
ZB = lambda y: keys([(1.80, 0.46), (1.76, 0.5), (1.6, 0.575), (1.4, 0.655), (1.2, 0.73), (1.0, 0.8), (0.8, 0.858), (0.62, 0.895), (0.0, 0.915), (-0.6, 0.915), (-1.0, 0.885), (-1.25, 0.8), (-1.45, 0.69), (-1.6, 0.585), (-1.75, 0.475), (-1.86, 0.38)], y)  # noqa: E731
W = lambda y: keys([(1.80, 0.13), (1.792, 0.21), (1.765, 0.29), (1.70, 0.355), (1.6, 0.412), (1.4, 0.474), (1.2, 0.515), (1.0, 0.551), (0.8, 0.586), (0.62, 0.614), (0.3, 0.645), (0.0, 0.66), (-0.4, 0.665), (-0.8, 0.648), (-1.0, 0.624), (-1.2, 0.585), (-1.4, 0.526), (-1.6, 0.44), (-1.72, 0.365), (-1.80, 0.29), (-1.845, 0.21), (-1.86, 0.14)], y)  # noqa: E731
ZBOT = lambda y: keys([(1.80, 0.42), (1.76, 0.36), (1.7, 0.3), (1.58, 0.25), (1.4, 0.21), (-1.5, 0.21), (-1.7, 0.25), (-1.8, 0.31), (-1.86, 0.36)], y)  # noqa: E731
# How square the upper half is: 1 = an ellipse (the bonnet), smaller = fuller (the cabin).
EX = lambda y: keys([(1.8, 0.95), (1.0, 0.8), (0.62, 0.7), (0.3, 0.63), (-0.6, 0.63), (-1.0, 0.74), (-1.5, 0.88), (-1.86, 0.95)], y)  # noqa: E731
# The flank tucks in between the wheels and the engine room.
TUCK = lambda y: keys([(1.8, 0.02), (1.45, 0.05), (1.2, 0.08), (0.8, 0.05), (0.55, 0.012), (-0.5, 0.012), (-0.8, 0.05), (-1.2, 0.1), (-1.5, 0.06), (-1.86, 0.02)], y)  # noqa: E731


def ring(y, inset=0.0, floor=None, up=20):
    w, zb, zt, e = W(y) - inset, ZB(y), ZT(y) - inset, EX(y)
    z0 = ZBOT(y) if floor is None else floor
    low = w - TUCK(y)
    r = min(0.05, (zb - z0) * 0.4)
    a = vh.seg((0, z0), (low - r, z0), 2)
    b = vh.arc(low - r, z0 + r, r, -math.pi / 2, 0, 3)
    c = vh.seg((low, z0 + r), (w, zb), 5, lambda t: (0.006 * math.sin(math.pi * t) if inset == 0 else 0, 0))
    d = []
    for i in range(up + 1):
        p = i / up * math.pi / 2
        d.append((w * max(0.0, math.cos(p)) ** e, zb + (zt - zb) * math.sin(p) ** e))
    d[-1] = (0, zt)
    return vh.chain(a, b, c, d)


ys = [1.80, 1.797, 1.79, 1.778, 1.76, 1.735, 1.70, 1.66, 1.61]
y = 1.55
while y > -1.6:
    ys.append(round(y, 4))
    y -= 0.045 if (0.7 > y > 0.05) else 0.06
ys += [-1.61, -1.66, -1.7, -1.74, -1.775, -1.805, -1.828, -1.845, -1.855, -1.86]
bm = bmesh.new()
vh.shell(bm, ys, ring)
body = vh.part("shell", bm, [M["paint"], M["under"]], smooth_angle=60)
surf = vh.Surface(body)  # the whole skin, before any holes are cut in it


def side(s):
    """Rays onto the right (s = 1) or left (s = -1) flank: (u, v) = (y, z)."""
    return (lambda u, v: V((s * 2.0, u, v))), V((-s, 0, 0))


TOP = (lambda u, v: V((u, v, 3.0))), V((0, 0, -1))  # (u, v) = (x, y)
NOSE = (lambda u, v: V((u, 3.5, v))), V((0, -1, 0))  # (u, v) = (x, z)
TAIL = (lambda u, v: V((u, -3.5, v))), V((0, 1, 0))


def P(*pts):
    return [V(p) for p in pts]


def lay(name, poly, aim, mat, lift, thick=None, group="body", rings=None, on=None, smooth=60):
    bm = vh.panel(on or surf, poly, aim[0], aim[1], lift, lift if thick is None else thick, rings=rings)
    return vh.part(name, bm, mat, smooth_angle=smooth, group=group, weld=False)


def dense(pts2, step=0.03, closed=False):
    pts2 = [V(p) for p in pts2]
    out = []
    for a, b in zip(pts2, pts2[1:] + (pts2[:1] if closed else [])):
        n = max(1, int((b - a).length / step))
        out += [a.lerp(b, k / n) for k in range(n)]
    return out if closed else out + [pts2[-1]]


def line(name, pts2, aim, width=0.0035, lift=0.0012, mat=None, on=None):
    """A panel gap: a thin dark ribbon along a 2D polyline."""
    bm = bmesh.new()
    d = dense(pts2)
    rows = []
    for i, p in enumerate(d):
        t = (d[min(i + 1, len(d) - 1)] - d[max(i - 1, 0)]).normalized()
        nrm = V((-t.y, t.x))
        row = []
        for k in (-1, 1):
            loc, nor = (on or surf).hit(aim[0](*(p + nrm * width * k)), aim[1])
            if loc is None:
                break
            row.append(bm.verts.new(loc + nor * lift))
        if len(row) == 2:
            rows.append(row)
    for a, b in zip(rows, rows[1:]):
        bm.faces.new((a[0], a[1], b[1], b[0]))
    return vh.part(name, bm, mat or M["gap"], smooth_angle=80, weld=False)


def bead(name, pts, nors, half_w, half_h, mat, closed=False, around=8, lift=0.0):
    """A rounded bar along 3D points lying on a surface with the given normals: half_w along
    the surface, half_h off it."""
    bm = bmesh.new()
    n = len(pts)
    rows = []
    for i, (p, nr) in enumerate(zip(pts, nors)):
        a = pts[(i - 1) % n if closed else max(0, i - 1)]
        b = pts[(i + 1) % n if closed else min(n - 1, i + 1)]
        t = (b - a).normalized()
        u = (nr - t * nr.dot(t)).normalized()
        s = t.cross(u)
        c = p + u * lift
        rows.append([bm.verts.new(c + s * half_w * math.cos(q) + u * half_h * math.sin(q)) for q in (k / around * TAU for k in range(around))])
    for i in range(n if closed else n - 1):
        a, b = rows[i], rows[(i + 1) % n]
        for k in range(around):
            bm.faces.new((a[k], a[(k + 1) % around], b[(k + 1) % around], b[k]))
    if not closed:
        bm.faces.new(rows[0])
        bm.faces.new(list(reversed(rows[-1])))
    return vh.part(name, bm, mat, smooth_angle=60, weld=False)


def cast(poly, aim, on=None):
    pts, nors = [], []
    for p in poly:
        loc, nor = (on or surf).hit(aim[0](p.x, p.y), aim[1])
        if loc is not None:
            pts.append(loc)
            nors.append(nor)
    return pts, nors


def pipe(name, pts, r, mat, around=10, segs=None, group="body"):
    bm = bmesh.new()
    vh.sweep(bm, [V(p) for p in pts], r, around, segs)
    return vh.part(name, bm, mat, smooth_angle=60, group=group, weld=False)


def solid(name, mat, make, bevel=0.0, segments=2, smooth=40, group="body"):
    bm = bmesh.new()
    make(bm)
    return vh.part(name, bm, mat, bevel=bevel, segments=segments, smooth_angle=smooth, group=group)


# ======================================================================== windows and cabin

WINDOWS = {}
for s in (-1, 1):
    WINDOWS[f"door{s}"] = (vh.outline(P((0.475, 0.952), (0.215, 1.262), (-0.375, 1.275), (-0.375, 0.952)), 4, 1), side(s))
    WINDOWS[f"rear{s}"] = (vh.outline(P((-0.505, 0.952), (-0.505, 1.268), (-0.72, 1.232), (-0.985, 1.05), (-0.97, 0.952)), 4, 1), side(s))
WINDOWS["screen"] = (vh.outline(P((-0.5, 1.058), (0.5, 1.058), (0.44, 1.318), (-0.44, 1.318)), 5, 1), NOSE)
WINDOWS["back"] = (vh.outline(P((-0.35, 1.07), (0.35, 1.07), (0.32, 1.275), (-0.32, 1.275)), 5, 1), TAIL)

# Hollow out the cabin, then open the windows into it.
bm = bmesh.new()
inner = [0.5, 0.42, 0.34, 0.26, 0.18, 0.05, -0.12, -0.35, -0.55, -0.7, -0.85, -0.98, -1.08]
vh.shell(bm, inner, lambda y: ring(y, 0.035, 0.3, 9))
bmesh.ops.recalc_face_normals(bm, faces=bm.faces[:])
vh.cut(body, vh.solid_bm_object("cavity", bm), M["cabin"])
bpy.data.objects.remove(bpy.data.objects["cavity"])


def prism(poly, place, a, b):
    bm = bmesh.new()
    lo = [bm.verts.new(place(p, a)) for p in poly]
    hi = [bm.verts.new(place(p, b)) for p in poly]
    n = len(poly)
    bm.faces.new(lo)
    bm.faces.new(list(reversed(hi)))
    for i in range(n):
        bm.faces.new((lo[i], hi[i], hi[(i + 1) % n], lo[(i + 1) % n]))
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces[:])
    return vh.solid_bm_object("hole", bm)


def hole(poly, place, a, b, mat):
    o = prism(poly, place, a, b)
    vh.cut(body, o, mat)
    bpy.data.objects.remove(o)


for name, (poly, aim) in WINDOWS.items():
    if aim is NOSE:
        hole(poly, lambda p, d: V((p.x, d, p.y)), 1.0, 0.12, M["trim"])
    elif aim is TAIL:
        hole(poly, lambda p, d: V((p.x, d, p.y)), -1.5, -0.78, M["trim"])
    else:
        s = -1 if name.endswith("-1") else 1
        hole(poly, lambda p, d, s=s: V((s * d, p.x, p.y)), 0.42, 1.0, M["trim"])
    pts, nors = cast(poly, aim)
    lay(f"glass_{name}", vh.grow(poly, 0.004), aim, M["window"], -0.006, 0, rings=2)
    bead(f"seal_{name}", pts, nors, 0.014, 0.009, M["trim"], closed=True, around=6)
    pts, nors = cast(vh.grow(poly, 0.004), aim)
    bead(f"bright_{name}", pts, nors, 0.0035, 0.004, M["chrome"], closed=True, around=4, lift=0.008)

# The engine room, open at the back and underneath.
BAY = vh.outline(P((-0.31, 0.12), (0.31, 0.12), (0.335, 0.6), (0.27, 0.855), (-0.27, 0.855), (-0.335, 0.6)), 6, 2)
hole(BAY, lambda p, d: V((p.x, d, p.y)), -2.3, -1.3, M["well"])

keep = {body.data.materials.find(n) for n in ("well", "cabin", "trim")}
vh.face_materials(body, lambda c, n: 1 if n.z < -0.6 and c.z < 0.35 else None, keep=keep)
vh._only(body)
bpy.ops.object.shade_smooth_by_angle(angle=math.radians(60), keep_sharp_edges=True)

# A bright edge round the engine room, where the lid used to shut.
edge = [p for p in dense(BAY, 0.06, True)]
pts, nors = cast([p for p in edge if p.y > 0.4], TAIL)
order = sorted(range(len(pts)), key=lambda i: math.atan2(pts[i].z - 0.5, pts[i].x))
bead("bayedge", [pts[i] for i in order], [nors[i] for i in order], 0.01, 0.007, M["trim"], around=5)

# ======================================================================== wings

# Side view of each wing as radius from the axle by angle (0 = forward, 90 = up, 180 = back):
# its crest, and how far out it reaches there.
WINGS = {
    "front": {
        "axle": (FRONT_Y, FR), "lip": 0.372, "in": [(-14, 0.27), (20, 0.29), (60, 0.4)], "ex": [(-14, 0.95), (30, 0.85), (70, 0.72)], "a": (-14, 184),
        "crest": [(-14, 0.462), (0, 0.475), (25, 0.487), (50, 0.483), (75, 0.468), (100, 0.462), (125, 0.472), (150, 0.51), (170, 0.562), (184, 0.6)],
        "out": [(-14, 0.68), (0, 0.735), (20, 0.78), (45, 0.806), (90, 0.815), (140, 0.812), (184, 0.795)],
    },
    "rear": {
        "axle": (REAR_Y, RR), "lip": 0.394, "in": [(130, 0.4), (175, 0.35), (196, 0.345)], "ex": [(120, 0.72), (196, 0.85)], "a": (-5, 196),
        "crest": [(-5, 0.61), (12, 0.578), (35, 0.532), (60, 0.508), (90, 0.502), (120, 0.505), (150, 0.507), (175, 0.5), (196, 0.482)],
        "out": [(-5, 0.8), (30, 0.845), (60, 0.868), (100, 0.875), (140, 0.865), (170, 0.825), (196, 0.76)],
    },
}
wing_surf = {}
for tag, g in WINGS.items():
    for s in (-1, 1):
        ay, az = g["axle"]
        a0, a1 = g["a"]
        bm = bmesh.new()
        N, K = 36, 10
        rows = []
        for i in range(N + 1):
            a = a0 + (a1 - a0) * i / N
            R, xo, lip, xi = keys(g["crest"], a), keys(g["out"], a), g["lip"], keys(g["in"], a)
            ex = keys(g["ex"], a)
            c, sn = math.cos(math.radians(a)), math.sin(math.radians(a))
            prof = []
            for k in range(K + 1):
                t = k / K * math.pi / 2
                prof.append((xi + (xo - xi) * math.sin(t) ** ex, lip + 0.018 + (R - lip - 0.018) * math.cos(t) ** ex))
            prof[-1] = (xo, lip + 0.018)
            # The flared lip, rolled under, and the inside.
            prof += [(xo + 0.008, lip + 0.008), (xo + 0.006, lip), (xo - 0.012, lip), (xo - 0.03, lip + 0.02), (xo - 0.05, lip + (R - lip) * 0.55), (xi, R - 0.03)]
            rows.append([bm.verts.new((s * x, ay + r * c, az + r * sn)) for x, r in prof])
        n = len(rows[0])
        for a, b in zip(rows, rows[1:]):
            for k in range(n):
                bm.faces.new((a[k], a[(k + 1) % n], b[(k + 1) % n], b[k]))
        bm.faces.new(rows[0])
        bm.faces.new(list(reversed(rows[-1])))
        obj = vh.part(f"wing_{tag}{s}", bm, [M["paint"], M["well"]], smooth_angle=50)
        # Dark inside: whatever faces the wheel.
        for p in obj.data.polygons:
            c = p.center
            out = V((0, c.y - ay, c.z - az)).normalized()
            if p.normal.dot(out) < -0.35 or p.normal.x * s < -0.5:
                p.material_index = 1
        wing_surf[(tag, s)] = vh.Surface(obj)
        # Rubber beading where the wing meets the body.
        pts, nors = [], []
        for i in range(37):
            a = a0 + (a1 - a0) * i / 36
            R = keys(g["crest"], a) - 0.001
            yy, zz = ay + R * math.cos(math.radians(a)), az + R * math.sin(math.radians(a))
            loc, nor = surf.hit((s * 1.5, yy, zz), (-s, 0, 0))
            if loc is not None and abs(loc.x) > keys(g["in"], a) + 0.002:
                pts.append(loc)
                nors.append((nor + V((0, math.cos(math.radians(a)), math.sin(math.radians(a))))).normalized())
        bead(f"piping_{tag}{s}", pts, nors, 0.008, 0.008, M["trim"], around=5)
        # The bolts holding the flare on.
        bm = bmesh.new()
        b0, b1 = (14, 166) if tag == "front" else (18, 172)
        for i in range(11):
            a = math.radians(b0 + (b1 - b0) * i / 10)
            r = g["lip"] + 0.036
            loc, nor = wing_surf[(tag, s)].hit((s * 1.6, ay + r * math.cos(a), az + r * math.sin(a)), (-s, 0, 0))
            if loc is None:
                continue
            vh.cyl(bm, loc - nor * 0.003, loc + nor * 0.003, 0.0125, 0.0125, 8)
            vh.cyl(bm, loc + nor * 0.002, loc + nor * 0.009, 0.0075, 0.006, 6)
        vh.part(f"bolts_{tag}{s}", bm, M["chrome"], smooth_angle=30)

# ======================================================================== lamps

for s in (-1, 1):
    # Upright headlamps: a body-coloured bucket growing out of the wing, a chrome rim, a lens.
    hx, hy, hz = s * 0.635, 1.6, 0.69
    m = Matrix.Translation((hx, 0, hz))
    solid(f"bucket{s}", M["paint"], lambda bm: vh.lathe(bm, [(1.28, 0.045), (1.36, 0.085), (1.46, 0.104), (hy - 0.02, 0.11)], 36, m, cap0=True, cap1=True))
    solid(f"hlrim{s}", M["chrome"], lambda bm: vh.lathe(bm, [(hy - 0.03, 0.108), (hy - 0.024, 0.117), (hy - 0.004, 0.118), (hy + 0.012, 0.11), (hy + 0.014, 0.1), (hy + 0.004, 0.095)], 40, m), smooth=60)
    solid(f"headlamp{s}", M["lamp"], lambda bm: vh.lathe(bm, [(hy + 0.004, 0.097), (hy + 0.014, 0.088), (hy + 0.026, 0.062), (hy + 0.033, 0.03), (hy + 0.035, 0.0)], 32, m), smooth=80)
    # Horn grilles beneath them.
    ws = wing_surf[("front", s)]
    horn = [V((s * 0.52 + 0.05 * math.cos(t), 0.505 + 0.026 * math.sin(t))) for t in (k / 28 * TAU for k in range(28))]
    lay(f"horn{s}", horn, NOSE, M["gap"], 0.002, on=ws)
    pts, nors = cast(horn, NOSE, ws)
    bead(f"hornrim{s}", pts, nors, 0.006, 0.006, M["chrome"], closed=True, around=6)
    for k in (-1, 0, 1):
        pts, nors = cast(dense([(s * 0.52 - 0.044, 0.505 + k * 0.012), (s * 0.52 + 0.044, 0.505 + k * 0.012)], 0.02), NOSE, ws)
        bead(f"hornbar{s}{k}", pts, nors, 0.0025, 0.003, M["chrome"], around=4, lift=0.003)
    # Teardrop indicators on top of the wings.
    loc, nor = ws.hit((s * 0.665, 1.31, 2), (0, 0, -1))
    rot = V((0, 0, 1)).rotation_difference(nor).to_matrix().to_4x4()
    solid(f"indbase{s}", M["chrome"], lambda bm: vh.ball(bm, loc + nor * 0.006, (0.036, 0.085, 0.024), 20, rot), smooth=80)
    solid(f"indicator{s}", M["amber"], lambda bm: vh.ball(bm, loc + nor * 0.018 + V((0, 0.022, 0)), (0.026, 0.05, 0.022), 16, rot), smooth=80)

    # Tail lamps: tall ovals on the rear wings, amber over red, in a chrome housing.
    ws = wing_surf[("rear", s)]
    tz = 0.575
    loc, _ = ws.hit((s * 0.66, -3, tz), (0, 1, 0))
    yb = loc.y - 0.03
    tm = Matrix.Translation((s * 0.66, 0, tz)) @ Matrix.Rotation(math.pi, 4, "Z")
    # (Turned to face backwards, y runs out of the tail.)
    solid(f"tlhouse{s}", M["paint"], lambda bm: vh.lathe(bm, [(-yb - 0.12, 0.052), (-yb - 0.02, 0.06), (-yb, 0.06)], 28, tm, cap0=True, cap1=True, squash=1.7), smooth=60)
    solid(f"tlrim{s}", M["chrome"], lambda bm: vh.lathe(bm, [(-yb - 0.012, 0.0605), (-yb - 0.008, 0.066), (-yb + 0.006, 0.064), (-yb + 0.008, 0.057)], 28, tm, squash=1.65), smooth=60)
    bm = bmesh.new()
    vh.lathe(bm, [(-yb + 0.004, 0.058), (-yb + 0.018, 0.053), (-yb + 0.03, 0.036), (-yb + 0.036, 0.0)], 28, tm, squash=1.65)
    bmesh.ops.bisect_plane(bm, geom=bm.verts[:] + bm.edges[:] + bm.faces[:], plane_co=(0, 0, tz + 0.036), plane_no=(0, 0, 1))
    o = vh.part(f"taillamp{s}", bm, [M["tail"], M["amber"]], smooth_angle=80)
    vh.face_materials(o, lambda c, n: 1 if c.z > tz + 0.036 else 0)

# ======================================================================== chrome and panel lines

for s in (-1, 1):
    aim = side(s)
    # The belt moulding, bonnet to tail.
    pts, nors = cast([V((yy / 100, ZB(yy / 100) + 0.004)) for yy in range(134, -132, -7)], aim)
    bead(f"belt{s}", pts, nors, 0.0085, 0.006, M["chrome"], around=6)
    # The rain gutter over the doors.
    g = kit.spline([V((0.56, 1.0, 0)), V((0.4, 1.17, 0)), V((0.2, 1.31, 0)), V((-0.2, 1.334, 0)), V((-0.55, 1.315, 0)), V((-0.82, 1.215, 0)), V((-1.03, 1.06, 0)), V((-1.1, 0.96, 0))], 30)[0]
    pts, nors = cast([V((p.x, p.y)) for p in g], aim)
    bead(f"gutter{s}", pts, nors, 0.006, 0.009, M["chrome"], around=6)
    # Door shut lines, with the hinges showing on the front edge.
    line(f"gap_door{s}", [(0.535, 0.93), (0.535, 0.4), (0.5, 0.345), (-0.36, 0.345), (-0.425, 0.42), (-0.44, 0.6), (-0.44, 1.295), (0.2, 1.292), (0.44, 1.03), (0.535, 0.93)], aim)
    bm = bmesh.new()
    for z in (0.47, 0.8):
        loc, nor = surf.hit((s * 2, 0.555, z), (-s, 0, 0))
        vh.cyl(bm, loc + V((s * 0.004, 0, -0.032)), loc + V((s * 0.004, 0, 0.032)), 0.011, 0.011, 10)
    vh.part(f"hinges{s}", bm, M["paint"])
    # The quarterlight's bright post, the handle, and a round mirror on a stalk.
    pts, nors = cast(dense([(0.272, 0.958), (0.272, 1.19)], 0.04), aim)
    bead(f"quarter{s}", pts, nors, 0.007, 0.006, M["chrome"], around=6)
    loc, nor = surf.hit((s * 2, -0.31, 0.815), (-s, 0, 0))
    solid(f"handle{s}", M["chrome"], lambda bm: (vh.box(bm, loc + nor * 0.02, (0.012, 0.13, 0.018)), vh.box(bm, loc + nor * 0.008 + V((0, 0.05, 0)), (0.02, 0.022, 0.016)), vh.box(bm, loc + nor * 0.008 + V((0, -0.05, 0)), (0.02, 0.022, 0.016))), bevel=0.005, segments=2)
    loc, nor = surf.hit((s * 2, 0.5, 0.93), (-s, 0, 0))
    tip = loc + V((s * 0.13, 0.0, 0.09))
    pipe(f"stalk{s}", [loc, loc + V((s * 0.07, 0.0, 0.025)), tip], 0.006, M["chrome"], 8, 8)
    solid(f"mirror{s}", M["chrome"], lambda bm: vh.lathe(bm, [(-0.012, 0.056), (0.0, 0.058), (0.014, 0.05), (0.024, 0.028), (0.027, 0.0)], 24, Matrix.Translation(tip)), smooth=60)
    solid(f"mirrorface{s}", M["visor"], lambda bm: vh.lathe(bm, [(-0.011, 0.0555), (-0.0125, 0.0)], 24, Matrix.Translation(tip)))

# Bonnet: shut line, centre moulding, badge, handle.
half = [(0.5, 0.685), (0.478, 1.0), (0.425, 1.3), (0.352, 1.52), (0.235, 1.678), (0.12, 1.728), (0.0, 1.74)]
line("gap_bonnet", half + [(-x, y) for x, y in reversed(half[:-1])], TOP)
line("gap_cowl", [(-0.5, 0.685), (0.5, 0.685)], TOP)
pts, nors = cast(dense([(0, 0.74), (0, 1.56)], 0.05), TOP)
bead("bonnetstrip", pts, nors, 0.008, 0.006, M["chrome"], around=6)
loc, nor = surf.hit((0, 1.645, 3), (0, 0, -1))
q = V((0, 0, 1)).rotation_difference(nor).to_matrix().to_4x4()
badge = Matrix.Translation(loc + nor * 0.004) @ q
solid("badge", M["ink"], lambda bm: vh.lathe(bm, [(-0.004, 0.048), (0.004, 0.048), (0.005, 0.0)], 32, badge @ Matrix.Rotation(math.pi / 2, 4, "X")))
bm = bmesh.new()
vh.torus(bm, (0, 0, 0.004), 0.047, 0.005, segs=36, around=8, rot=badge)
bmesh.ops.transform(bm, matrix=Matrix.Identity(4), verts=bm.verts[:])
vh.part("badgering", bm, M["chrome"], smooth_angle=60)
bm = bmesh.new()
for a, b in (((-0.024, 0.036), (0.0, 0.005)), ((0.024, 0.036), (0.0, 0.005)), ((-0.038, 0.016), (-0.018, -0.036)), ((0.038, 0.016), (0.018, -0.036)), ((-0.018, -0.036), (0.0, -0.004)), ((0.018, -0.036), (0.0, -0.004))):
    # (Seen from in front, up the bonnet is away from the nose.)
    pa, pb = badge @ V((a[0], -a[1], 0.006)), badge @ V((b[0], -b[1], 0.006))
    vh.cyl(bm, pa, pb, 0.0042, 0.0042, 6)
vh.part("badgeletters", bm, M["chrome"], smooth_angle=60)
loc, nor = surf.hit((0, 3, 0.62), (0, -1, 0))
pipe("bonnethandle", [loc + V((-0.055, 0, 0)), loc + V((-0.045, 0.03, 0.004)), loc + V((0, 0.036, 0.006)), loc + V((0.045, 0.03, 0.004)), loc + V((0.055, 0, 0))], 0.0075, M["chrome"], 8, 16)

# Wipers.
for x0, x1 in ((-0.1, -0.36), (0.26, 0.0)):
    b, _ = surf.hit((x0, 3, 1.03), (0, -1, 0))
    pts, nors = cast(dense([(x0, 1.03), (x1, 1.13)], 0.04), NOSE)
    bead(f"wiperarm{x0}", pts, nors, 0.004, 0.004, M["chrome"], around=6, lift=0.016)
    pts, nors = cast(dense([(x1 + 0.16, 1.075), (x1 - 0.06, 1.15)], 0.04), NOSE)
    bead(f"wiperblade{x0}", pts, nors, 0.004, 0.007, M["trim"], around=6, lift=0.012)

# The canvas sunroof, folded edges showing, and the aerial.
roof = vh.outline(P((-0.33, 0.075), (0.33, 0.075), (0.35, -0.47), (-0.35, -0.47)), 6, 2)
lay("sunroof", roof, TOP, M["canvas"], 0.008, 0.012, rings=4)
for k in range(4):
    yy = -0.06 - k * 0.125
    pts, nors = cast(dense([(-0.325, yy), (0.325, yy)], 0.05), TOP)
    bead(f"sunrib{k}", pts, nors, 0.012, 0.006, M["canvas"], around=6, lift=0.006)
pts, nors = cast(dense([(p.x, p.y) for p in roof], 0.12, True), TOP)
bead("sunroofedge", pts, nors, 0.006, 0.006, M["chrome"], closed=True, around=6)
loc, _ = surf.hit((-2, 0.62, 0.86), (1, 0, 0))
pipe("aerial", [loc, loc + V((-0.02, -0.03, 0.05)), loc + V((-0.03, -0.32, 0.72))], 0.0035, M["chrome"], 6, 10)

# Cooling slots under the back window: two banks.
for s in (-1, 1):
    for k in range(9):
        x = s * (0.055 + k * 0.03)
        pts, nors = cast(dense([(x, 0.915), (x * 0.985, 1.015)], 0.03), TAIL)
        bead(f"slot{s}{k}", pts, nors, 0.0085, 0.002, M["gap"], around=6)
        pts, nors = cast(dense([(x + 0.011, 0.918), (x * 0.985 + 0.011, 1.012)], 0.03), TAIL)
        bead(f"slotlip{s}{k}", pts, nors, 0.004, 0.006, M["paint"], around=6)

# A little spoiler over the back window, with the player's colour along its edge.
bm = bmesh.new()
bl = []
NX = 24
for i in range(NX + 1):
    x = -0.47 + 0.94 * i / NX
    f, nf = surf.hit((x, -0.63, 3), (0, 0, -1))
    r, nr = surf.hit((x, -0.8, 3), (0, 0, -1))
    fade = 1 - abs(i / NX * 2 - 1) ** 4
    t = r + V((0, -0.075, 0.045 + 0.05 * fade))
    row = [f - nf * 0.004, f + nf * 0.006, (f + r) / 2 + nr * (0.018 + 0.02 * fade), t + V((0, 0.02, 0.008)), t + V((0, -0.004, 0.002)), t + V((0, 0.02, -0.016)), r + nr * 0.004, r - nr * 0.006]
    bl.append([bm.verts.new(p) for p in row])
    if i in (0, NX):
        bm.faces.new(bl[-1])
for a, b in zip(bl, bl[1:]):
    for k in range(8):
        bm.faces.new((a[k], a[(k + 1) % 8], b[(k + 1) % 8], b[k]))
edge = [r[4].co.copy() for r in bl]
vh.part("spoiler", bm, M["paint"], smooth_angle=45)
bead("accent_spoiler", edge[1:-1], [V((0, -1, 0.2)).normalized()] * (NX - 1), 0.006, 0.004, M["accent"], around=6, lift=0.001)

# ======================================================================== the H

CY, CZ, CR = 0.045, 0.632, 0.225
for s in (-1, 1):
    aim = side(s)
    disc = lambda r: [V((CY + r * math.cos(t), CZ + r * math.sin(t))) for t in (k / 48 * TAU for k in range(48))]  # noqa: E731
    lay(f"roundel{s}", disc(CR), aim, M["white"], 0.0022, 0.0022, rings=3)
    pts, nors = cast(disc(CR - 0.017), aim)
    bead(f"roundelline{s}", pts, nors, 0.0045, 0.0012, M["ink"], closed=True, around=4, lift=0.0024)
    # A bold H with square-cut serifs, the way racing numbers were painted.
    hw, hh, st, sf = 0.118, 0.135, 0.036, 0.014
    bars = []
    for q in (-1, 1):
        c = CY + q * (hw - st)
        bars.append([(c - st, CZ - hh), (c + st, CZ - hh), (c + st, CZ + hh), (c - st, CZ + hh)])
        for e in (-1, 1):  # serifs
            bars.append([(c - st - sf, CZ + e * hh), (c + st + sf, CZ + e * hh), (c + st + sf, CZ + e * (hh - 0.032)), (c - st - sf, CZ + e * (hh - 0.032))])
    bars.append([(CY - hw + st, CZ - 0.032), (CY + hw - st, CZ - 0.032), (CY + hw - st, CZ + 0.032), (CY - hw + st, CZ + 0.032)])
    for i, b in enumerate(bars):
        lay(f"H{s}{i}", dense(b, 0.035, True), aim, M["ink"], 0.0042 + 0.0002 * (i % 3), 0.002, rings=2)

# ======================================================================== running boards and bumper

for s in (-1, 1):
    solid(f"board{s}", M["trim"], lambda bm: vh.box(bm, (s * 0.715, 0.0, 0.292), (0.17, 1.24, 0.035)), bevel=0.012, segments=3)
    bm = bmesh.new()
    for k in range(6):
        vh.box(bm, (s * (0.665 + k * 0.022), 0.0, 0.3115), (0.009, 1.18, 0.008))
    vh.part(f"boardribs{s}", bm, M["rubber"])
    solid(f"boardedge{s}", M["chrome"], lambda bm: vh.box(bm, (s * 0.8, 0.0, 0.302), (0.012, 1.2, 0.02)), bevel=0.004)
    solid(f"accent{s}", M["accent"], lambda bm: vh.box(bm, (s * 0.8, 0.0, 0.281), (0.012, 1.18, 0.013)), bevel=0.003)
    solid(f"sill{s}", M["under"], lambda bm: vh.box(bm, (s * 0.6, 0.0, 0.25), (0.12, 1.3, 0.08)), bevel=0.01)


def blade(x):
    """The front bumper bows forward in the middle and wraps round the wings at the ends."""
    a = abs(x) / 0.76
    return 1.925 - 0.035 * a * a - 0.17 * max(0.0, a - 0.72) ** 1.6 / 0.28**1.6


xs = [-0.76 + 1.52 * i / 44 for i in range(45)]
pts = [V((x, blade(x), 0.42)) for x in xs]
nors = []
for i in range(45):
    t = (pts[min(44, i + 1)] - pts[max(0, i - 1)]).normalized()
    nors.append(V((t.y, -t.x, 0)) * (1 if t.x < 0 else -1))
bead("bumper", pts, nors, 0.05, 0.02, M["chrome"], around=14)
bead("bumperrib", pts[2:-2], nors[2:-2], 0.007, 0.006, M["trim"], around=6, lift=0.02)
for s in (-1, 1):
    x = s * 0.3
    solid(f"overrider{s}", M["chrome"], lambda bm: vh.ball(bm, (x, blade(x) + 0.012, 0.425), (0.03, 0.035, 0.088), 18), smooth=80)
    pipe(f"bumperiron{s}", [(x, blade(x) - 0.01, 0.42), (x, 1.7, 0.4), (s * 0.28, 1.5, 0.38)], 0.016, M["under"], 8, 8)
    # Spotlights, 60s rally style, on the bumper.
    loc = V((s * 0.2, blade(0.2) - 0.015, 0.535))
    lm = Matrix.Translation(loc)
    solid(f"spot{s}", M["ink"], lambda bm: vh.lathe(bm, [(-0.05, 0.0), (-0.045, 0.028), (-0.02, 0.05), (0.004, 0.056)], 24, lm), smooth=60)
    solid(f"spotrim{s}", M["chrome"], lambda bm: vh.lathe(bm, [(0.0, 0.056), (0.004, 0.06), (0.014, 0.058), (0.015, 0.051)], 28, lm), smooth=60)
    solid(f"spotlens{s}", M["lamp"], lambda bm: vh.lathe(bm, [(0.01, 0.053), (0.02, 0.036), (0.023, 0.0)], 24, lm), smooth=80)
    pipe(f"spotpost{s}", [loc + V((0, 0, -0.05)), loc + V((0, 0.005, -0.1))], 0.008, M["chrome"], 8, 2)
# A chin spoiler and a red tow strap.
bm = bmesh.new()
rows = []
for i in range(25):
    x = -0.5 + i / 24
    yy = 1.80 - 0.16 * (2 * x) ** 2
    rows.append([bm.verts.new((x, yy - 0.12, 0.3)), bm.verts.new((x, yy + 0.02, 0.2)), bm.verts.new((x, yy + 0.05, 0.185)), bm.verts.new((x, yy + 0.05, 0.172)), bm.verts.new((x, yy - 0.12, 0.175))])
for a, b in zip(rows, rows[1:]):
    for k in range(5):
        bm.faces.new((a[k], a[(k + 1) % 5], b[(k + 1) % 5], b[k]))
bm.faces.new(rows[0])
bm.faces.new(rows[-1])
vh.part("chin", bm, M["trim"], smooth_angle=40)
solid("towstrap", M["red"], lambda bm: vh.torus(bm, (0.42, 1.76, 0.27), 0.035, 0.007, rx=0.6, ry=1.3, segs=20, around=6, rot=Matrix.Rotation(math.pi / 2, 4, "Y")), smooth=80)

# ======================================================================== the engine

EY = -1.6
solid("crankcase", M["castiron"], lambda bm: (vh.box(bm, (0, EY + 0.05, 0.36), (0.24, 0.4, 0.22)), vh.box(bm, (0, EY + 0.04, 0.245), (0.2, 0.3, 0.05))), bevel=0.018, segments=2)
bm = bmesh.new()
for k in range(6):  # sump fins
    vh.box(bm, (-0.08 + k * 0.032, EY + 0.04, 0.215), (0.008, 0.28, 0.03))
vh.part("sumpfins", bm, M["castiron"])
for s in (-1, 1):
    # Finned barrels and heads, and a chrome rocker cover.
    bm = bmesh.new()
    for cy in (EY + 0.13, EY - 0.05):
        vh.cyl(bm, (s * 0.11, cy, 0.36), (s * 0.3, cy, 0.36), 0.052, 0.052, 16)
        for k in range(7):
            vh.cyl(bm, (s * (0.135 + k * 0.02), cy, 0.36), (s * (0.143 + k * 0.02), cy, 0.36), 0.076, 0.076, 18)
    vh.part(f"barrels{s}", bm, M["castiron"], smooth_angle=40)
    solid(f"head{s}", M["castiron"], lambda bm: vh.box(bm, (s * 0.31, EY + 0.04, 0.36), (0.07, 0.34, 0.13)), bevel=0.012)
    solid(f"rocker{s}", M["chrome"], lambda bm: vh.box(bm, (s * 0.355, EY + 0.04, 0.345), (0.04, 0.3, 0.09)), bevel=0.016, segments=3)
    # Black tinware over the barrels.
    solid(f"tin{s}", M["ink"], lambda bm: vh.box(bm, (s * 0.215, EY + 0.03, 0.452), (0.21, 0.36, 0.016), Matrix.Rotation(s * 0.12, 4, "Y")), bevel=0.006)
    # Manifold, carburettor, and two open trumpets.
    cx, cy = s * 0.205, EY - 0.075
    pipe(f"manifold{s}", [(s * 0.26, cy, 0.42), (s * 0.235, cy, 0.5), (cx, cy, 0.575)], 0.026, M["alloy"], 12, 8)
    solid(f"carb{s}", M["alloy"], lambda bm: (vh.box(bm, (cx, cy, 0.622), (0.082, 0.13, 0.075)), vh.box(bm, (cx, cy, 0.585), (0.095, 0.1, 0.014)), vh.box(bm, (cx, cy - 0.07, 0.61), (0.04, 0.03, 0.035)), vh.box(bm, (cx, cy, 0.666), (0.096, 0.145, 0.014))), bevel=0.007)
    for d in (-0.036, 0.036):
        m = Matrix.Translation((cx, cy + d, 0.67)) @ Matrix.Rotation(math.pi / 2, 4, "X") @ Matrix.Rotation(-s * 0.05, 4, "Z")
        solid(f"trumpet{s}{d}", M["chrome"], lambda bm: vh.lathe(bm, [(0.0, 0.025), (0.05, 0.026), (0.085, 0.031), (0.105, 0.041), (0.109, 0.043), (0.107, 0.039), (0.085, 0.027), (0.03, 0.021)], 22, m), smooth=70)
        solid(f"throat{s}{d}", M["gap"], lambda bm: vh.lathe(bm, [(0.034, 0.022), (0.035, 0.0)], 16, m))
    pipe(f"fuel{s}", [(s * 0.05, EY - 0.02, 0.5), (s * 0.1, cy - 0.07, 0.56), (cx, cy - 0.085, 0.61)], 0.006, M["red"], 5, 7)

# The fan shroud: a tall round-shouldered chrome housing with raised ribs.
SY = EY + 0.12
sh = [(-0.27, 0.47)] + [(0.27 * math.cos(math.pi - t) * (1 if t < 9 else 1), 0.62 + 0.215 * math.sin(t)) for t in (k / 20 * math.pi for k in range(21))] + [(0.27, 0.47)]
solid("shroud", M["chrome"], lambda bm: vh.plate(bm, sh, 0.15, Matrix.Translation((0, SY, 0))), bevel=0.022, segments=3, smooth=50)
for r in (0.105, 0.17):
    arcp = [V((r * 1.18 * math.cos(t), SY - 0.076, 0.63 + r * math.sin(t))) for t in (math.pi * k / 24 for k in range(25))]
    bead(f"shroudrib{r}", arcp, [V((0, -1, 0))] * 25, 0.006, 0.006, M["chrome"], around=6)
# The dynamo on its stand, both pulleys and the belt round them.
solid("dynamo", M["ink"], lambda bm: vh.lathe(bm, [(EY - 0.13, 0.05), (EY - 0.125, 0.062), (EY + 0.03, 0.062), (EY + 0.05, 0.05)], 28, Matrix.Translation((0, 0, 0.63)), cap0=True, cap1=True), smooth=50)
solid("dynamoband", M["chrome"], lambda bm: vh.lathe(bm, [(EY - 0.06, 0.063), (EY - 0.058, 0.0665), (EY - 0.036, 0.0665), (EY - 0.034, 0.063)], 28, Matrix.Translation((0, 0, 0.63))), smooth=50)
solid("stand", M["alloy"], lambda bm: vh.box(bm, (0, EY - 0.03, 0.52), (0.07, 0.09, 0.12)), bevel=0.014)
PY = EY - 0.16
for z, r in ((0.63, 0.062), (0.36, 0.085)):
    pm = Matrix.Translation((0, 0, z))
    solid(f"pulley{z}", M["chrome"], lambda bm: vh.lathe(bm, [(PY - 0.022, 0.0), (PY - 0.022, r * 0.3), (PY - 0.012, r * 0.42), (PY - 0.01, r * 0.8), (PY - 0.018, r), (PY - 0.012, r), (PY, r * 0.86), (PY + 0.012, r), (PY + 0.018, r), (PY + 0.018, 0.0)], 32, pm), smooth=40)
    solid(f"pulleynut{z}", M["castiron"], lambda bm: vh.cyl(bm, (0, PY - 0.036, z), (0, PY - 0.018, z), 0.016, 0.016, 6))
belt = []
for k in range(13):
    t = math.pi * k / 12
    belt.append((0.056 * math.cos(t), 0.63 + 0.056 * math.sin(t)))
for k in range(13):
    t = math.pi + math.pi * k / 12
    belt.append((0.077 * math.cos(t), 0.36 + 0.077 * math.sin(t)))
bp = [V((x, PY, z)) for x, z in belt]
mid = V((0, PY, 0.5))
bead("belt_v", bp, [V(((p - V((0, PY, 0.63 if p.z > 0.6 else 0.36))).x, 0, (p - V((0, PY, 0.63 if p.z > 0.6 else 0.36))).z)).normalized() for p in bp], 0.009, 0.006, M["rubber"], closed=True, around=6)
# Distributor with a red cap and four plug leads; the coil on the shroud.
solid("distributor", M["alloy"], lambda bm: vh.cyl(bm, (-0.085, EY - 0.1, 0.43), (-0.085, EY - 0.1, 0.52), 0.024, 0.028, 14), bevel=0.004)
solid("distcap", M["red"], lambda bm: vh.lathe(bm, [(0.0, 0.034), (0.03, 0.033), (0.045, 0.024), (0.047, 0.0)], 18, Matrix.Translation((-0.085, EY - 0.1, 0.52)) @ Matrix.Rotation(math.pi / 2, 4, "X")), smooth=50)
for i, (tx, ty) in enumerate(((-0.29, EY + 0.13), (-0.29, EY - 0.05), (0.29, EY + 0.13), (0.29, EY - 0.05))):
    a = i / 4 * TAU + 0.4
    s0 = V((-0.085 + 0.018 * math.cos(a), EY - 0.1 + 0.018 * math.sin(a), 0.565))
    sgn = 1 if tx > 0 else -1
    pipe(f"lead{i}", [s0, s0 + V((0.02 * sgn, -0.015, 0.03)), V((sgn * (0.13 if sgn < 0 else 0.1), EY - 0.115 - 0.012 * (i % 2), 0.53)), V((tx, ty - 0.02, 0.47)), V((tx, ty, 0.41))], 0.0065, M["red"], 5, 12)
solid("coil", M["alloy"], lambda bm: vh.cyl(bm, (0.13, SY - 0.1, 0.72), (0.13, SY - 0.1, 0.8), 0.022, 0.022, 16), bevel=0.004)

# Four into one, and out through the stinger.
CO = V((0.0, -1.9, 0.2))
for s in (-1, 1):
    pipe(f"header_a{s}", [(s * 0.31, EY - 0.09, 0.31), (s * 0.31, EY - 0.18, 0.22), (s * 0.24, EY - 0.26, 0.17), CO + V((s * 0.07, 0.035, 0.0)), CO], 0.022, M["chrome"], 9, 14)
    pipe(f"header_b{s}", [(s * 0.31, EY + 0.19, 0.31), (s * 0.35, EY + 0.1, 0.16), (s * 0.33, EY - 0.18, 0.145), (s * 0.18, EY - 0.3, 0.15), CO + V((0, 0.0, -0.03))], 0.022, M["chrome"], 9, 16)
bm = bmesh.new()
kit.tube(bm, [CO + V((0.0, 0.03, -0.01)), CO + V((0.06, -0.03, 0.02)), V((0.16, -1.98, 0.29)), V((0.25, -2.07, 0.39))], [{"t": 0, "w": 0.036, "h": 0.036}, {"t": 0.35, "w": 0.036, "h": 0.036}, {"t": 1, "w": 0.062, "h": 0.062}], segs=16, around=20, up=(0, 0, 1), caps=False)
vh.part("stinger", bm, M["chrome"], smooth_angle=70)
d = (V((0.25, -2.07, 0.39)) - V((0.16, -1.98, 0.29))).normalized()
tip = V((0.25, -2.07, 0.39))
tm = Matrix.Translation(tip) @ V((0, 1, 0)).rotation_difference(d).to_matrix().to_4x4()
solid("stingerlip", M["chrome"], lambda bm: vh.lathe(bm, [(-0.01, 0.0615), (0.0, 0.066), (0.006, 0.062), (0.0, 0.057), (-0.04, 0.054)], 24, tm), smooth=70)
solid("stingerdark", M["gap"], lambda bm: vh.lathe(bm, [(-0.03, 0.056), (-0.031, 0.0)], 20, tm))
vh.marker("exhaust", tuple(tip + V((0, -0.03, 0.0))))
vh.marker("rear_L", (-RX, REAR_Y - 0.25, 0.06))
vh.marker("rear_R", (RX, REAR_Y - 0.25, 0.06))

# The nerf bar round it all, and the number plate hung on it.
pipe("nerf", [(-0.52, -1.56, 0.36), (-0.55, -1.8, 0.36), (-0.44, -1.965, 0.36), (-0.2, -1.99, 0.36), (0.2, -1.99, 0.36), (0.44, -1.965, 0.36), (0.55, -1.8, 0.36), (0.52, -1.56, 0.36)], 0.021, M["chrome"], 10, 32)
for s in (-1, 1):
    pipe(f"nerfstay{s}", [(s * 0.4, -1.972, 0.36), (s * 0.4, -1.94, 0.27), (s * 0.37, -1.72, 0.25)], 0.015, M["chrome"], 10, 10)
solid("plateback", M["ink"], lambda bm: vh.box(bm, (-0.26, -2.018, 0.355), (0.31, 0.012, 0.115)), bevel=0.004)
solid("plate", M["plate"], lambda bm: vh.box(bm, (-0.26, -2.0265, 0.355), (0.296, 0.006, 0.101)), bevel=0.002)
vh.text("platetext", "DRIFT 67", 0.064, Matrix.Translation((-0.26, -2.031, 0.352)), M["ink"], 0.0012)

# ======================================================================== underneath

pipe("beam_a", [(-0.6, FRONT_Y + 0.02, 0.35), (0.6, FRONT_Y + 0.02, 0.35)], 0.026, M["under"], 10, 2)
pipe("beam_b", [(-0.6, FRONT_Y + 0.02, 0.26), (0.6, FRONT_Y + 0.02, 0.26)], 0.026, M["under"], 10, 2)
pipe("axle", [(-0.62, REAR_Y, RR), (0.62, REAR_Y, RR)], 0.032, M["under"], 10, 2)
solid("gearbox", M["castiron"], lambda bm: vh.lathe(bm, [(-1.36, 0.12), (-1.2, 0.11), (-0.95, 0.07), (-0.8, 0.06)], 16, Matrix.Translation((0, 0, 0.27)), cap0=True, cap1=True), smooth=50)

# ======================================================================== the cabin

solid("dash", M["paint"], lambda bm: vh.box(bm, (0, 0.44, 0.95), (1.08, 0.09, 0.17)), bevel=0.03, segments=3)
for x, r in ((-0.28, 0.06), (-0.14, 0.032), (0.02, 0.032)):
    dm = Matrix.Translation((x, 0.392, 0.965)) @ Matrix.Rotation(math.pi, 4, "Z")
    solid(f"dial{x}", M["ink"], lambda bm: vh.lathe(bm, [(0.0, r), (0.004, r * 0.9), (0.004, 0.0)], 20, dm))
    solid(f"dialrim{x}", M["chrome"], lambda bm: vh.lathe(bm, [(-0.002, r), (0.004, r * 1.12), (0.008, r), (0.004, r * 0.94)], 20, dm), smooth=70)
SX = -0.29  # the driver sits on the left
sw = Matrix.Translation((SX, 0.25, 0.92)) @ Matrix.Rotation(math.radians(62), 4, "X")
solid("steering", M["ink"], lambda bm: vh.torus(bm, (0, 0, 0), 0.165, 0.012, segs=32, around=8, rot=None), smooth=80).data.transform(sw)
bm = bmesh.new()
for k in range(3):
    a = math.radians(-90 + 120 * k)
    vh.box(bm, (0.08 * math.cos(a), 0.08 * math.sin(a), 0), (0.16, 0.022, 0.005), Matrix.Rotation(a, 4, "Z"))
vh.cyl(bm, (0, 0, -0.012), (0, 0, 0.016), 0.03, 0.026, 16)
vh.part("spokes", bm, M["alloy"]).data.transform(sw)
pipe("column", [(SX, 0.25, 0.92), (SX, 0.44, 0.83)], 0.014, M["ink"], 8, 2)
for x in (SX, -SX):
    solid(f"seatbase{x}", M["seat"], lambda bm: vh.box(bm, (x, -0.13, 0.52), (0.44, 0.48, 0.16)), bevel=0.05, segments=3)
    solid(f"seatback{x}", M["seat"], lambda bm: vh.box(bm, (x, -0.42, 0.83), (0.42, 0.11, 0.6), Matrix.Rotation(-0.18, 4, "X")), bevel=0.05, segments=3)
    for q in (-1, 1):
        solid(f"bolster{x}{q}", M["seat"], lambda bm: vh.box(bm, (x + q * 0.2, -0.36, 0.8), (0.06, 0.15, 0.46), Matrix.Rotation(-0.18, 4, "X")), bevel=0.028, segments=2)
solid("rearshelf", M["trim"], lambda bm: vh.box(bm, (0, -0.86, 0.72), (1.06, 0.42, 0.5)), bevel=0.04)
# Roll cage: main hoop, roof rails, back stays, a cross.
hoop = [(-0.52, -0.55, 0.32), (-0.555, -0.55, 0.9), (-0.47, -0.55, 1.28), (-0.3, -0.55, 1.345), (0.3, -0.55, 1.345), (0.47, -0.55, 1.28), (0.555, -0.55, 0.9), (0.52, -0.55, 0.32)]
pipe("hoop", hoop, 0.019, M["alloy"], 8, 24)
for s in (-1, 1):
    pipe(f"rail{s}", [(s * 0.45, -0.55, 1.29), (s * 0.46, -0.1, 1.31), (s * 0.45, 0.16, 1.275), (s * 0.52, 0.42, 1.02), (s * 0.55, 0.47, 0.6)], 0.017, M["alloy"], 8, 16)
    pipe(f"stay{s}", [(s * 0.4, -0.55, 1.31), (s * 0.42, -1.0, 0.95)], 0.017, M["alloy"], 10, 4)
pipe("cross", [(-0.54, -0.55, 0.62), (0.44, -0.55, 1.29)], 0.015, M["alloy"], 10, 4)
pipe("harnessbar", [(-0.55, -0.55, 1.0), (0.55, -0.55, 1.0)], 0.015, M["alloy"], 10, 2)

# The driver: pale overalls, leather gloves on the wheel, a white helmet with a dark visor.
bm = bmesh.new()
kit.tube(bm, [V((SX, -0.27, 0.58)), V((SX, -0.28, 0.8)), V((SX, -0.27, 0.99)), V((SX, -0.255, 1.06))], [{"t": 0, "w": 0.16, "h": 0.12}, {"t": 0.45, "w": 0.175, "h": 0.12}, {"t": 0.8, "w": 0.19, "h": 0.1}, {"t": 1, "w": 0.06, "h": 0.06}], segs=14, around=18, up=(0, 1, 0))
vh.part("torso", bm, M["suit"], smooth_angle=80)
for q in (-1, 1):
    hand = V((SX + q * 0.15, 0.215, 0.95))
    bm = bmesh.new()
    kit.tube(bm, [V((SX + q * 0.185, -0.27, 0.97)), V((SX + q * 0.245, -0.09, 0.8)), hand + V((q * 0.01, -0.03, -0.01))], [{"t": 0, "w": 0.062, "h": 0.062}, {"t": 0.5, "w": 0.05, "h": 0.05}, {"t": 1, "w": 0.036, "h": 0.036}], segs=14, around=12, up=(0, 0, 1))
    vh.part(f"arm{q}", bm, M["suit"], smooth_angle=80)
    solid(f"glove{q}", M["glove"], lambda bm: vh.ball(bm, hand, (0.036, 0.045, 0.04), 12), smooth=80)
    bm = bmesh.new()
    kit.tube(bm, [V((SX + q * 0.07, -0.25, 1.04)), V((SX + q * 0.075, -0.15, 0.98)), V((SX + q * 0.06, -0.15, 0.75))], [{"t": 0, "w": 0.024, "h": 0.006}, {"t": 1, "w": 0.024, "h": 0.006}], segs=10, around=6, up=(0, 1, 0))
    vh.part(f"harness{q}", bm, M["red"], smooth_angle=60)
HC = V((SX, -0.215, 1.165))
solid("helmet", M["white"], lambda bm: vh.ball(bm, HC, (0.122, 0.143, 0.133), 28), smooth=80)
bm = bmesh.new()  # a dark visor wrapped round the front, and a stripe over the top
rows = []
for i in range(17):
    a = math.radians(-68 + 136 * i / 16)
    rows.append([bm.verts.new(HC + V((0.126 * math.sin(a) * math.cos(e), 0.148 * math.cos(a) * math.cos(e), 0.137 * math.sin(e)))) for e in (math.radians(-24 + 40 * j / 5) for j in range(6))])
for a, b in zip(rows, rows[1:]):
    for k in range(5):
        bm.faces.new((a[k], a[k + 1], b[k + 1], b[k]))
vh.part("visor", bm, M["visor"], smooth_angle=80)
rows = []
bm = bmesh.new()
for i in range(21):
    a = math.radians(20 + 150 * i / 20)
    rows.append([bm.verts.new(HC + V((x, 0.1455 * math.cos(a), 0.1355 * math.sin(a)))) for x in (-0.018, 0.018)])
for a, b in zip(rows, rows[1:]):
    bm.faces.new((a[0], a[1], b[1], b[0]))
vh.part("stripe", bm, M["ink"], smooth_angle=80)

# ======================================================================== wheels


def petals(w, rim_r):
    """Five broad polished petals over a black barrel, a deep polished lip, five nuts and a cap."""

    def face(group, m):
        out = w / 2 * 0.6  # from the face to the tyre's outer wall
        bm = bmesh.new()
        vh.lathe(bm, [(-0.012, rim_r * 0.93), (0.0, rim_r * 0.92), (out * 0.8, rim_r * 0.955), (out * 0.98, rim_r * 1.0), (out * 1.06, rim_r * 1.03), (out * 1.02, rim_r * 1.055), (out * 0.8, rim_r * 1.05)], 40, m)
        vh.part(f"{group}_lip", bm, M["chrome"], smooth_angle=50, group=group)
        bm = bmesh.new()
        for k in range(5):
            a0 = k / 5 * TAU + math.pi / 2
            edge = []
            for r, h in ((0.03, 24), (0.06, 21), (0.1, 23), (0.14, 26.5), (0.168, 28), (rim_r * 0.925, 24)):
                edge.append((r * rim_r / 0.19 if r < 0.17 else r, math.radians(h)))
            ring_ = [(r, a0 - h) for r, h in edge] + [(rim_r * 0.94, a0 + math.radians(d)) for d in (-12, 0, 12)] + [(r, a0 + h) for r, h in reversed(edge)]
            top, low = [], []
            for r, a in ring_:
                # Dished: the petals stand proudest at the hub's edge and dip to the rim.
                yy = 0.02 + 0.014 * math.sin(min(1.0, r / rim_r) * math.pi) - 0.012 * (r / rim_r) ** 2
                top.append(bm.verts.new(m @ V((r * math.cos(a), yy, r * math.sin(a)))))
                low.append(bm.verts.new(m @ V((r * math.cos(a), yy - 0.03, r * math.sin(a)))))
            n = len(top)
            c = bm.verts.new(m @ V((rim_r * 0.6 * math.cos(a0), 0.036, rim_r * 0.6 * math.sin(a0))))
            for i in range(n):
                j = (i + 1) % n
                bm.faces.new((c, top[i], top[j]))
                bm.faces.new((top[i], low[i], low[j], top[j]))
        vh.part(f"{group}_petals", bm, M["alloy"], bevel=0.004, segments=1, smooth_angle=38, group=group)
        bm = bmesh.new()
        for k in range(5):
            a = (k + 0.5) / 5 * TAU + math.pi / 2
            c = V((0.066 * math.cos(a), 0, 0.066 * math.sin(a)))
            vh.cyl(bm, m @ (c + V((0, 0.0, 0))), m @ (c + V((0, 0.034, 0))), 0.0105, 0.009, 6)
        vh.part(f"{group}_nuts", bm, M["chrome"], group=group)
        bm = bmesh.new()
        vh.lathe(bm, [(0.02, 0.044), (0.036, 0.042), (0.045, 0.03), (0.048, 0.0)], 24, m)
        vh.part(f"{group}_cap", bm, M["ink"], smooth_angle=60, group=group)
        bm = bmesh.new()
        vh.lathe(bm, [(0.022, 0.046), (0.03, 0.05), (0.036, 0.046), (0.034, 0.041)], 24, m)
        vh.part(f"{group}_capring", bm, M["chrome"], smooth_angle=60, group=group)
        # A thin line in the player's colour just outside the lip.
        bm = bmesh.new()
        vh.lathe(bm, [(out * 0.93, rim_r * 1.075), (out * 1.0, rim_r * 1.085), (out * 0.99, rim_r * 1.115), (out * 0.9, rim_r * 1.12)], 48, m)
        vh.part(f"{group}_line", bm, M["accent"], smooth_angle=60, group=group)

    return face


for name, wy, s in (("wheel_FL", FRONT_Y, -1), ("wheel_FR", FRONT_Y, 1), ("wheel_RL", REAR_Y, -1), ("wheel_RR", REAR_Y, 1)):
    front = wy > 0
    r, w, x, rim = (FR, FW, FX, 0.2) if front else (RR, RW, RX, 0.205)
    vh.wheel(name, (s * x, wy, r), s, r, w, rim, {"rubber": M["rubber"], "rim": M["rim"]}, cap=petals(w, rim), around=48)

# ======================================================================== bake, join, export


def tint(o, co, n):
    """Road dust low on the flanks."""
    if o["group"] != "body" or o.data.materials[0].name != "paint":
        return (1, 1, 1)
    dust = max(0.0, 1 - (co.z - 0.2) / 0.25) * 0.1
    return (1 - dust, 1 - dust * 1.05, 1 - dust * 1.15)


if not QUICK:
    vh.bake_ao(ground=0.0, samples=96, distance=0.6, floor=0.42, tint=tint, pct=0.8)
else:  # a fast look at the shape, without the baked shading
    bpy.context.scene.world = bpy.data.worlds.new("w")
    bpy.context.scene.render.engine = "CYCLES"
    for o in vh.PARTS:
        col = o.data.color_attributes.new("Col", "FLOAT_COLOR", "POINT")
        for d in col.data:
            d.color = (1, 1, 1, 1)
        o.data.color_attributes.active_color = col
nodes = vh.join_groups()
print("RESULT tris", vh.stats(), "nodes", sorted(nodes))
size = vh.export(OUT)
print(f"RESULT {OUT} {size // 1024} KB")

if PREVIEW:
    glass = bpy.data.materials["window"].node_tree.nodes["Principled BSDF"]
    glass.inputs["Alpha"].default_value = 0.3
    views = [
        ("front", 35, 12, 7.6),
        ("side", 90, 4, 7.6),
        ("rear", 150, 20, 7.6),
        ("chase", 180, 25, 7.0),
        ("nose", 8, 8, 5.4),
        ("engine", 172, 14, 2.6, (0, -1.7, 0.55)),
        ("door", 80, 6, 3.0, (0.7, 0.05, 0.7)),
        ("wheel", 70, 3, 2.0, (0.8, -1.2, 0.4)),
        ("top", 0.01, 80, 8),
        ("lamp", 25, 10, 2.2, (0.45, 1.6, 0.6)),
    ]
    vh.preview(PREVIEW, "bug", [v for v in views if not VIEWS or v[0] in VIEWS], target=(0, 0, 0.65), samples=24 if QUICK else 48)
