"""How Kirk and Pam look, for the MakeHuman riders (mh_riders.py): their skin texture (painted on
MakeHuman's own UV layout: brows, lips, cheeks, freckles, lash lines, a soft hairline), hair with
strands in it (a texture that follows the way the hair is combed), and Pam's long hair as a
bundle of locks.

Faces follow a photo of the two of them: Kirk round-faced and ruddy, with a broad nose, a big
toothy smile and smiling eyes; Pam with a longer oval face, high cheekbones, a narrow chin, a
slim nose, thin lips in a closed smile, light freckles, and hair parted on one side, swept back
over her ears. Kept young, with his hair brown and hers blonde, as asked.

Positions here are on the person standing in MakeHuman's pose before posing ("rest"): x is the
person's left, -y is forward, z is up, metres; measured from the eyes.
"""

import math
import random

import bmesh
import bpy
import numpy as np
from mathutils import Vector as V

LOOK = {
    "kirk": dict(
        skin=(0.88, 0.61, 0.49),
        blush=(0.85, 0.47, 0.42),
        blush_amount=0.5,
        lips=(0.72, 0.4, 0.36),
        brow=(0.31, 0.2, 0.12),
        brow_width=0.0042,
        liner=0.35,
        hair=((0.25, 0.15, 0.08), (0.42, 0.27, 0.15), (0.55, 0.38, 0.22)),  # roots, middle, lights
        freckles=0.0,
        nose_red=0.3,
    ),
    "pam": dict(
        skin=(0.9, 0.7, 0.56),  # lightly tanned
        blush=(0.88, 0.55, 0.47),
        blush_amount=0.35,
        lips=(0.76, 0.5, 0.44),
        brow=(0.58, 0.43, 0.27),
        brow_width=0.0031,
        liner=0.55,
        hair=((0.66, 0.5, 0.29), (0.86, 0.71, 0.45), (0.97, 0.89, 0.67)),
        freckles=0.55,
        nose_red=0.0,
    ),
    # Grandpa: 70, weathered and ruddy from working outdoors, short grey hair, bushy grey brows
    "grandpa": dict(
        skin=(0.8, 0.56, 0.45),
        blush=(0.78, 0.42, 0.37),
        blush_amount=0.45,
        lips=(0.66, 0.42, 0.38),
        brow=(0.6, 0.58, 0.55),
        brow_width=0.0048,
        liner=0.25,
        hair=((0.5, 0.49, 0.47), (0.66, 0.65, 0.63), (0.8, 0.79, 0.77)),
        freckles=0.0,
        nose_red=0.35,
        wrinkles=1.0,
    ),
}


def smooth(x):
    x = np.clip(x, 0.0, 1.0)
    return x * x * (3 - 2 * x)


# ---------------------------------------------------------------- the hairline


def hair_margin(p, who, eye_z, eye_y, part_x):
    """How far above the hairline points p (n, 3) are, in metres (negative: below it, on bare
    skin): high over the forehead, lower over the temples and above the ears, down to the nape."""
    p = np.atleast_2d(p)
    x, y, z = p[:, 0], p[:, 1], p[:, 2]
    back = y - eye_y  # 0 at the eyes, about 0.19 at the back of the head
    if who == "grandpa":  # receding at the temples; short at the sides and back
        front, side, nape = eye_z + 0.08, eye_z - 0.004, eye_z - 0.085
        front = front + 0.012 * smooth((np.abs(x) - 0.02) / 0.03)
    elif who == "kirk":
        front, side, nape = eye_z + 0.071, eye_z - 0.008, eye_z - 0.075
        front = front - 0.006 * np.exp(-((x / 0.03) ** 2))  # a little widow's peak
    else:
        front, side, nape = eye_z + 0.07, eye_z - 0.015, eye_z - 0.1
        # hair swept across from the parting comes a little lower on the far side of the forehead
        front = front - 0.008 * smooth((x - part_x) / 0.08)
    line = np.where(
        back < 0.0,
        front,
        np.where(back < 0.07, front + (side - front) * smooth(back / 0.07), np.where(back < 0.11, side, side + (nape - side) * smooth((back - 0.11) / 0.05))),
    )
    return z - line


def part_groove(p, who, eye_z, eye_y, part_x):
    """1 away from Pam's parting, down to 0 on it (it runs from her hairline back to the crown)."""
    p = np.atleast_2d(p)
    if who != "pam":
        return np.ones(len(p))
    x, y, z = p[:, 0], p[:, 1], p[:, 2]
    back = y - eye_y
    on = (back < 0.1) * smooth((z - eye_z - 0.082) / 0.015)  # starts behind the hairline
    return 1 - 0.75 * on * (1 - smooth(np.abs(x - part_x) / 0.004))


# ---------------------------------------------------------------- noise


class Noise:
    def __init__(self, seed, n=64):
        self.g = np.random.default_rng(seed).random((n, n, n))
        self.n = n

    def __call__(self, P, scale):
        Q = P * scale
        i = np.floor(Q).astype(np.int64)
        f = Q - i
        f = f * f * (3 - 2 * f)
        n, g = self.n, self.g
        out = 0.0
        for dx in (0, 1):
            for dy in (0, 1):
                for dz in (0, 1):
                    w = (f[:, 0] if dx else 1 - f[:, 0]) * (f[:, 1] if dy else 1 - f[:, 1]) * (f[:, 2] if dz else 1 - f[:, 2])
                    out = out + w * g[(i[:, 0] + dx) % n, (i[:, 1] + dy) % n, (i[:, 2] + dz) % n]
        return out


# ---------------------------------------------------------------- the skin texture


def _raster(me, rest, keep_poly, N):
    """Every texel the kept faces cover, with the rest position there: (texel index, position)."""
    me.calc_loop_triangles()
    nt = len(me.loop_triangles)
    loops = np.zeros(nt * 3, np.int64)
    me.loop_triangles.foreach_get("loops", loops)
    verts = np.zeros(nt * 3, np.int64)
    me.loop_triangles.foreach_get("vertices", verts)
    polys = np.zeros(nt, np.int64)
    me.loop_triangles.foreach_get("polygon_index", polys)
    uv = np.zeros(len(me.loops) * 2)
    me.uv_layers[0].data.foreach_get("uv", uv)
    uv = uv.reshape(-1, 2) * N
    loops, verts = loops.reshape(-1, 3), verts.reshape(-1, 3)
    idx_out, pos_out = [], []
    for t in np.nonzero(keep_poly[polys])[0]:
        a, b, c = uv[loops[t]]
        x0, y0 = np.floor(np.minimum(np.minimum(a, b), c)).astype(int) - 1
        x1, y1 = np.ceil(np.maximum(np.maximum(a, b), c)).astype(int) + 1
        x0, y0, x1, y1 = max(x0, 0), max(y0, 0), min(x1, N - 1), min(y1, N - 1)
        if x1 < x0 or y1 < y0:
            continue
        xs, ys = np.meshgrid(np.arange(x0, x1 + 1), np.arange(y0, y1 + 1))
        px, py = xs.ravel() + 0.5, ys.ravel() + 0.5
        v0, v1 = b - a, c - a
        den = v0[0] * v1[1] - v1[0] * v0[1]
        if abs(den) < 1e-9:
            continue
        l1 = ((px - a[0]) * v1[1] - v1[0] * (py - a[1])) / den
        l2 = (v0[0] * (py - a[1]) - (px - a[0]) * v0[1]) / den
        l0 = 1 - l1 - l2
        e = -0.08  # a little over the edge, so no seams show between faces
        inside = (l0 >= e) & (l1 >= e) & (l2 >= e)
        if not inside.any():
            continue
        r = rest[verts[t]]
        P = l0[inside, None] * r[0] + l1[inside, None] * r[1] + l2[inside, None] * r[2]
        idx_out.append(ys.ravel()[inside] * N + xs.ravel()[inside])
        pos_out.append(P)
    return np.concatenate(idx_out), np.concatenate(pos_out)


def _mask_image(path, N):
    img = bpy.data.images.load(path, check_existing=True)
    w, h = img.size
    px = np.array(img.pixels[:]).reshape(h, w, 4)[..., 0]
    ys = (np.arange(N) + 0.5) / N * h
    xs = (np.arange(N) + 0.5) / N * w
    return px[np.clip(ys.astype(int), 0, h - 1)][:, np.clip(xs.astype(int), 0, w - 1)]


def skin_material(name, me, rest, keep_poly, who, F, lips_path, N=2048):
    """Kirk's or Pam's skin: one texture over MakeHuman's UV layout. The whole body gets the skin
    colour; the head and neck get the face painted on: rosy cheeks, lips, brows, a lash line on
    the upper lids, a touch of shade in the eye sockets, freckles (Pam), a ruddy nose (Kirk), and
    hair colour fading in under the hairline so the hair's edge is soft.
    F: the face's landmarks on the rest pose (eye_z, eye_y, eye_x, part_x)."""
    L = LOOK[who]
    img = np.zeros((N * N, 3))
    img[:] = L["skin"]
    idx, P = _raster(me, rest, keep_poly, N)
    ex, eye_z, eye_y, part_x = F["eye_x"], F["eye_z"], F["eye_y"], F["part_x"]
    X, Fw, Z = P[:, 0], eye_y - P[:, 1], P[:, 2] - eye_z
    ax = np.abs(X)
    noise = Noise({"kirk": 11, "pam": 12}.get(who, 13))
    col = np.tile(np.array(L["skin"]), (len(P), 1))
    col *= (1 + 0.05 * (noise(P, 180) - 0.5) + 0.03 * (noise(P, 700) - 0.5))[:, None]
    front = smooth((Fw + 0.05) / 0.03)

    def mix(c, amount):
        nonlocal col
        a = np.clip(amount, 0, 1)[:, None]
        col = col * (1 - a) + np.array(c) * a

    # cheeks
    mix(L["blush"], L["blush_amount"] * front * np.exp(-(((ax - 0.04) / 0.019) ** 2 + ((Z + 0.036) / 0.017) ** 2)))
    if L["nose_red"]:
        mix(L["blush"], L["nose_red"] * front * np.exp(-((ax / 0.013) ** 2 + ((Z + 0.044) / 0.013) ** 2)))
    # eye sockets: a little shade between the lid and the brow
    sock = np.exp(-(((ax - ex) / 0.017) ** 2 + ((Z - 0.008) / 0.009) ** 2)) * front
    col *= (1 - 0.1 * sock)[:, None]
    if who == "pam":
        mix((0.72, 0.52, 0.46), 0.18 * sock)  # a soft warm eyeshadow
    # the upper lash line: an arc along the top of the eye opening
    dx, dz = ax - ex, Z
    r = np.sqrt((dx / 0.0148) ** 2 + (np.maximum(dz, 0) / 0.0058) ** 2)
    liner = np.exp(-(((r - 1.0) / 0.16) ** 2)) * (dz > -0.0015) * smooth((0.017 - np.abs(dx)) / 0.006) * front
    liner *= 0.7 + 0.3 * smooth((dx + 0.004) / 0.01)  # heavier towards the outer corner
    mix((0.16, 0.1, 0.08), L["liner"] * liner)
    # lips, from MakeHuman's own lips mask
    lips_mask = _mask_image(lips_path, N).ravel()[idx]
    mix(L["lips"], 0.9 * smooth((lips_mask - 0.15) / 0.6) * (0.92 + 0.08 * noise(P, 900)))
    # brows: thick at the inner end, tapering and arching outwards, drawn in short hairs
    t = (ax - (ex - 0.02)) / 0.051
    zc = 0.021 + 0.008 * np.sin(np.pi * np.clip(t * 1.25, 0, 1)) - 0.005 * t
    half = L["brow_width"] * (1 - 0.55 * t) + 0.001
    shape = smooth((half - np.abs(Z - zc)) / 0.0013) * smooth(t / 0.1) * smooth((1 - t) / 0.12) * front
    ang = np.where(t < 0.25, 1.3, 0.5)  # hairs at the inner end stand up; the rest lie outwards
    stroke = np.sin((ax * np.sin(ang) - Z * np.cos(ang)) * 2400 + 6 * noise(P, 400))
    mix(L["brow"], shape * (0.7 + 0.3 * stroke) * (0.85 + 0.15 * noise(P, 1500)))
    # freckles: over the nose and the tops of the cheeks
    if L["freckles"]:
        region = front * np.exp(-((ax / 0.055) ** 2 + ((Z + 0.03) / 0.022) ** 2))
        dots = smooth((noise(P, 1100) - 0.66) / 0.08) * (0.5 + 0.5 * noise(P, 300))
        mix((0.74, 0.5, 0.36), L["freckles"] * region * dots)
    # an old man's lines: across the forehead, crow's feet, nose-to-mouth folds, age spots
    if L.get("wrinkles"):
        k = L["wrinkles"]
        line = lambda d, w: np.exp(-((d / w) ** 2))  # noqa: E731
        fore = sum(line(Z - (0.045 + 0.011 * i + 0.004 * (ax / 0.05) ** 2), 0.0012) for i in range(3))
        fore *= smooth((0.055 - ax) / 0.02) * (0.6 + 0.4 * noise(P, 250)) * front
        crow = 0.0
        for a in (-0.45, 0.0, 0.45):  # three short lines fanning out from each outer corner
            dx_, dz_ = ax - (ex + 0.021), Z + 0.002
            crow = crow + line(dz_ - np.tan(a) * dx_, 0.0011) * smooth(dx_ / 0.002) * smooth((0.014 - dx_) / 0.004)
        zz = Z + 0.045  # the folds from beside the nose down round the mouth corners
        xc = 0.021 + 0.012 * smooth(-zz / 0.035)
        fold = line(ax - xc, 0.0022) * smooth((zz + 0.04) / 0.006) * smooth((0.004 - zz) / 0.006)
        mix((0.55, 0.33, 0.27), k * 0.45 * (fore + crow * front + 0.8 * fold * front))
        spots = smooth((noise(P, 160) - 0.72) / 0.06) * smooth((Z - 0.03) / 0.03)
        mix((0.68, 0.46, 0.35), k * 0.2 * spots)
    # under the hair: a soft shade of its colour, so the very edge of the hair blends in
    m = hair_margin(P, who, eye_z, eye_y, part_x)
    grow = smooth((m + 0.002) / 0.007) * (Z > -0.25) * part_groove(P, who, eye_z, eye_y, part_x)
    mix(L["hair"][0], 0.65 * grow)
    img[idx] = np.clip(col, 0, 1)

    pixels = np.ones((N * N, 4), np.float32)
    pixels[:, :3] = img
    im = bpy.data.images.new(name, N, N)
    im.pixels.foreach_set(pixels.ravel())
    im.pack()
    return _textured(name, im, roughness=0.55)


def _textured(name, im, roughness):
    m = bpy.data.materials.new(name)
    m.use_nodes = True
    tex = m.node_tree.nodes.new("ShaderNodeTexImage")
    tex.image = im
    bsdf = m.node_tree.nodes["Principled BSDF"]
    m.node_tree.links.new(tex.outputs[0], bsdf.inputs["Base Color"])
    bsdf.inputs["Roughness"].default_value = roughness
    return m


# ---------------------------------------------------------------- hair


def hair_material(name, who, n=512):
    """Strands: a texture of fine streaks running along v (it repeats round u), from the roots'
    colour through the middle to the lighter strands."""
    roots, mid, light = (np.array(c) for c in LOOK[who]["hair"])
    rng = np.random.default_rng({"kirk": 5, "pam": 6}.get(who, 7))
    u = np.arange(n) / n
    s = np.zeros(n)
    for k in range(1, 160):  # a periodic sum of waves: streaks of every width
        s += rng.normal() / k**0.55 * np.sin(2 * np.pi * (k * u + rng.random()))
    s = (s - s.min()) / (s.max() - s.min())
    v = np.arange(n) / n
    shift = (0.01 * np.sin(2 * np.pi * (2 * v + 0.3)) * n).astype(int)
    streak = np.stack([np.roll(s, sh) for sh in shift])  # rows: v, cols: u
    fine = rng.random(n)
    streak = 0.75 * streak + 0.25 * fine[None, :]
    c = np.where(streak[..., None] < 0.5, roots + (mid - roots) * (streak[..., None] / 0.5), mid + (light - mid) * ((streak[..., None] - 0.5) / 0.5))
    pixels = np.ones((n, n, 4), np.float32)
    pixels[..., :3] = c
    im = bpy.data.images.new(name, n, n)
    im.pixels.foreach_set(pixels.ravel())
    im.pack()
    return _textured(name, im, roughness=0.45 if who == "pam" else 0.6)


def flow_uvs(mesh, rest_layer, front, back, reps=8, v_scale=4.0):
    """Hair UVs that run with the combing: round an axis from a point in front of the face to
    one behind the head (where the hair goes), u is the angle (the texture repeats reps times),
    v the distance along. The streaks then run front to back, as the hair is combed."""
    A = (V(back) - V(front)).normalized()
    B1 = A.cross(V((1, 0, 0)) if abs(A.x) < 0.9 else V((0, 0, 1))).normalized()
    B2 = A.cross(B1)
    O = (V(front) + V(back)) / 2
    uvl = mesh.uv_layers.new(name="UVMap") if not mesh.uv_layers else mesh.uv_layers[0]
    rest = [V(a.vector) for a in mesh.attributes[rest_layer].data]
    for poly in mesh.polygons:
        us = []
        for li in poly.loop_indices:
            d = rest[mesh.loops[li].vertex_index] - O
            us.append((math.atan2(d.dot(B2), d.dot(B1)) / (2 * math.pi) % 1.0, d.dot(A)))
        # a face across the seam: keep its u's together (the texture repeats)
        if max(u for u, _ in us) - min(u for u, _ in us) > 0.5:
            us = [(u + 1 if u < 0.5 else u, a) for u, a in us]
        for li, (u, a) in zip(poly.loop_indices, us):
            uvl.data[li].uv = (u * reps, a * v_scale)


def long_hair(body, joints, rnd_seed=3):
    """Pam's long hair, gathered loosely at the nape and falling down her back: a soft core and
    a bundle of locks of different thicknesses spreading a little as they fall. Returns (bmesh
    with UVs along the locks, the curve the hair bones follow)."""
    import kit
    from mathutils.bvhtree import BVHTree

    rnd = random.Random(rnd_seed)
    fwd, up = joints["face_fwd"], joints["head_up"]
    hh, ht = joints["head"]
    c = hh.lerp(ht, 0.55)  # middle of the skull
    back = -fwd
    side = up.cross(fwd).normalized()
    bvh = BVHTree.FromObject(body, bpy.context.evaluated_depsgraph_get())

    def off_body(p, gap):
        for _ in range(3):
            loc, nrm, _i, _d = bvh.find_nearest(p)
            if loc is not None and (p - loc).dot(nrm) < gap:
                p = loc + nrm * gap
        return p

    s3, s2 = joints["spine_03"][0], joints["spine_02"][0]
    gather = c + back * 0.085 - up * 0.075  # at the nape, behind the top of the neck
    path = [
        c + back * 0.045 + up * 0.02,
        gather,
        off_body(joints["neck_01"][0] + V((0, -0.1, -0.03)), 0.03),
        off_body(s3 + V((0, -0.13, 0.0)), 0.03),
        off_body(s3.lerp(s2, 0.75) + V((0, -0.13, -0.03)), 0.03),
    ]
    along_up = V((0, -1, 0.7)).normalized()
    bm = bmesh.new()
    kit.tube(
        bm,
        path,
        [dict(t=0, w=0.05, h=0.04), dict(t=0.25, w=0.045, h=0.03), dict(t=0.6, w=0.06, h=0.022), dict(t=1, w=0.035, h=0.01)],
        segs=24,
        around=12,
        up=along_up,
        uv=(3, 2),
    )
    for k in range(30):
        spread = rnd.uniform(-1, 1)
        start = c + back * 0.06 + side * (spread * 0.055) + up * rnd.uniform(-0.04, 0.035)
        lean = V((spread * 0.07, 0, 0)) + along_up * rnd.uniform(0.0, 0.02)
        pts = [start, gather + side * (spread * 0.018)]
        for i, p in enumerate(path[2:]):
            pts.append(p + lean * (0.45 + 0.35 * i))
        pts[-1] = pts[-1] + V((rnd.uniform(-0.03, 0.03), rnd.uniform(-0.02, 0.0), rnd.uniform(-0.07, 0.01)))
        w = rnd.uniform(0.01, 0.019)
        kit.tube(
            bm,
            pts,
            [dict(t=0, w=w * 0.8, h=w * 0.5), dict(t=0.3, w=w * 0.7, h=w * 0.45), dict(t=0.8, w=w, h=w * 0.45), dict(t=1, w=0.002, h=0.002)],
            segs=22,
            around=7,
            up=along_up,
            uv=(1, 2),
        )
    # loose locks left out of the ponytail, framing her face: rooted under the hair at the
    # temples, down past the cheeks in front of the ears to the jaw, lying just off the skin
    def hug(p, gap):
        loc, nrm, _i, _d = bvh.find_nearest(p)
        return p if loc is None else loc + nrm * gap

    bm.verts.ensure_lookup_table()
    face_from = len(bm.verts)
    for s in (-1, 1):
        for k in range(4):
            a = k / 3.0
            out = side * s
            f0 = 0.055 - 0.025 * a  # the front lock nearest the face, the others further back
            pts = [
                hug(c + fwd * f0 + out * 0.06 + up * 0.06, -0.004),  # root, under the hair
                hug(c + fwd * f0 + out * 0.07 + up * 0.025, 0.007),
                hug(c + fwd * (f0 + 0.004) + out * 0.07 + up * -0.015, 0.008),
                hug(c + fwd * (f0 + 0.006) + out * 0.068 + up * -0.06, 0.008),
                hug(c + fwd * (f0 + 0.004) + out * 0.064 + up * (-0.095 - 0.01 * a), 0.01),
                hug(c + fwd * f0 + out * 0.06 + up * (-0.12 - 0.012 * a + rnd.uniform(-0.006, 0.006)), 0.012),
            ]
            w = rnd.uniform(0.009, 0.012)
            kit.tube(
                bm,
                pts,
                [dict(t=0, w=w * 0.6, h=w * 0.5), dict(t=0.25, w=w, h=w * 0.7), dict(t=0.7, w=w * 0.9, h=w * 0.6), dict(t=1, w=0.0015, h=0.0015)],
                segs=18,
                around=7,
                up=out,
                uv=(1, 1),
            )
    for f in bm.faces:
        f.smooth = True
    return bm, path, face_from
