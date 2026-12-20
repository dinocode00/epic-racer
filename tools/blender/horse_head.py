"""A more lifelike face for the white horse (whitehorse.py; --head plain leaves it out).

The horse's skin is one voxel-fused mesh, too coarse for a face. Here the head is subdivided and
sculpted: eye sockets with lids round big almond eyes and a brow ridge over them, the hollow
above the eye, the facial crest down the cheek, flared, comma-shaped nostrils, the lips, the
chin. The skin under a grey horse's white coat shows on the muzzle and round the eyes, so the
head is painted too (vertex colours, which the game multiplies into the coat): a mottled,
pinkish-grey muzzle, darker skin on the lids, dark nostrils and mouth, a little shade in the
hollows, the insides of the ears. The eyes are glossy dark brown with pale lashes.

Positions on the head are given as (s, x, u): s the distance along the neck-and-head curve
(whitehorse.py's neck_pos), x sideways (the horse's right is +x), u up from that curve, towards
the forehead.
"""

import math

import bmesh
import bpy
import numpy as np
from mathutils import Matrix, Vector as V
from mathutils.bvhtree import BVHTree


def smooth(x):
    x = np.clip(x, 0.0, 1.0)
    return x * x * (3 - 2 * x)


class Frame:
    """The curve's samples from the top of the neck to the muzzle, and (s, x, u) for points."""

    def __init__(self, pos, tan, neck_up, first=45):
        self.P = np.array([tuple(p) for p in pos])
        self.T = np.array([tuple(t) for t in tan])
        side = np.cross(self.T, np.array(tuple(neck_up)))
        side /= np.linalg.norm(side, axis=1)[:, None]
        self.U = np.cross(side, self.T)
        self.U /= np.linalg.norm(self.U, axis=1)[:, None]
        seg = np.linalg.norm(np.diff(self.P, axis=0), axis=1)
        self.cum = np.concatenate([[0.0], np.cumsum(seg)])
        self.first = first

    def local(self, pts):
        pts = np.atleast_2d(pts)
        S = self.P[self.first :]
        d2 = ((pts[:, None, :] - S[None, :, :]) ** 2).sum(-1)
        i = d2.argmin(1) + self.first
        rel = pts - self.P[i]
        s = self.cum[i] + (rel * self.T[i]).sum(1)
        u = (rel * self.U[i]).sum(1)
        return s, pts[:, 0], u, i, np.sqrt(d2.min(1))

    def world(self, s, x, u):
        i = int(np.clip(np.searchsorted(self.cum, s), 1, len(self.cum) - 1))
        k = (s - self.cum[i - 1]) / max(1e-9, self.cum[i] - self.cum[i - 1])
        p = self.P[i - 1] + (self.P[i] - self.P[i - 1]) * k
        return V(p + self.U[i] * u + np.array((x, 0.0, 0.0))), V(self.T[i]), V(self.U[i])


# where things are, in (s, x, u); the eye and nostril sit where the old ones did
EYE = dict(s=1.188, u=0.035, a=0.034, b=0.023)  # a: half length along the head, b: half height
NOSTRIL = dict(s=1.875, x=0.058, u=0.04, a=0.032, b=0.014, tilt=0.55)
MOUTH = dict(corner=(1.775, -0.062), tip=(1.952, -0.022))


def _surface(bvh, F, s, side, u):
    """The skin point at (s, u) on one side, and its normal: a ray in from outside."""
    p, _t, _u = F.world(s, side * 0.5, u)
    hit, nrm, _i, _d = bvh.ray_cast(p, V((-side, 0, 0)))
    return hit, nrm


def _subdivide(obj, sel, times):
    bpy.ops.object.select_all(action="DESELECT")
    bpy.context.view_layer.objects.active = obj
    obj.select_set(True)
    for _ in range(times):
        bpy.ops.object.mode_set(mode="EDIT")
        bm = bmesh.from_edit_mesh(obj.data)
        for f in bm.faces:
            f.select_set(False)
        bm.select_flush(False)
        P = np.array([tuple(f.calc_center_median()) for f in bm.faces])
        for f, ok in zip(bm.faces, sel(P)):
            f.select_set(bool(ok))
        bm.select_flush(True)
        bmesh.update_edit_mesh(obj.data)
        bpy.ops.mesh.subdivide(number_cuts=1, smoothness=1.0)
        bpy.ops.object.mode_set(mode="OBJECT")
    # even out the decimated mesh's long, thin triangles before anything is sculpted on it
    bpy.ops.object.mode_set(mode="EDIT")
    bpy.ops.mesh.vertices_smooth(factor=0.5, repeat=6)
    bpy.ops.object.mode_set(mode="OBJECT")


def sculpt(horse, F, ear_base, ear_tip):
    """Subdivide, sculpt and paint the head of `horse` (the fused skin). ear_base, ear_tip: the
    right ear's axis (the left one is its mirror). Returns the eye frames: [(centre, along, up,
    out)] for the right eye then the left."""
    on_head = lambda P: (F.local(P)[3] >= 56) & (F.local(P)[4] < 0.35)  # noqa: E731
    _subdivide(horse, on_head, 2)
    # the eyes' frames, on the skin as it was before the sockets were cut
    bvh = BVHTree.FromObject(horse, bpy.context.evaluated_depsgraph_get())
    eyes = []
    for sgn in (1, -1):
        hit, nrm = _surface(bvh, F, EYE["s"], sgn, EYE["u"])
        _p, tan, up = F.world(EYE["s"], 0.0, EYE["u"])
        out = V((sgn, 0.0, 0.0)) * 0.85 + tan * 0.35  # looking out to the side and a little ahead
        out.normalize()
        along = (tan - out * tan.dot(out)).normalized()
        upv = out.cross(along)
        if upv.dot(up) < 0:
            upv = -upv
        eyes.append((hit - out * 0.004, along, upv, out))
    me = horse.data
    n = len(me.vertices)
    co = np.zeros(n * 3)
    me.vertices.foreach_get("co", co)
    co = co.reshape(-1, 3)
    nor = np.zeros(n * 3)
    me.vertices.foreach_get("normal", nor)
    nor = nor.reshape(-1, 3)
    s, x, u, idx, dist = F.local(co)
    head = (idx >= 56) & (dist < 0.35)
    ax, side = np.abs(x), np.sign(x)
    disp = np.zeros(n)
    col = np.ones((n, 3))
    shade = np.zeros(n)  # 0..1: how much of a hollow it is (painted a touch darker)

    def g(d, w):
        return np.exp(-((d / w) ** 2))

    def paint(c, amount):
        nonlocal col
        a = np.clip(amount, 0, 1)[:, None]
        col = col * (1 - a) + np.array(c) * a

    # ---- the muzzle: mottled pinkish grey skin showing through, more of it towards the tip
    mz = smooth((s - 1.74) / 0.12) * head
    rng = np.random.default_rng(4)
    blobs = np.zeros(n)
    for _ in range(60):  # soft mottles
        c = np.array((rng.uniform(-0.1, 0.1), rng.uniform(1.7, 2.0), rng.uniform(1.98, 2.25)))
        rad = rng.uniform(0.008, 0.02)
        blobs += np.exp(-(((co - c) ** 2).sum(1)) / rad**2)
    mott = np.clip(blobs, 0, 1)
    paint((0.3, 0.27, 0.29), mz * (0.6 + 0.35 * (1 - mott)))
    paint((0.66, 0.52, 0.52), mz * 0.55 * mott)

    # ---- eyes: an almond opening in the lids, the lids rolled round it, the brow over it
    es, eu = EYE["s"], EYE["u"]
    de, du = (s - es) / EYE["a"], (u - eu) / EYE["b"]
    lateral = smooth((ax - 0.07) / 0.03) * head
    r = np.sqrt(de**2 + du**2)
    upper = du > 0
    disp += lateral * (-0.026 * smooth((1.0 - r) / 0.25))  # the opening: back, behind the eyeball
    lid = g(r - 1.12, 0.16 + 0.06 * upper) * (1.0 + 0.6 * upper)
    disp += lateral * 0.0065 * lid
    brow = g(np.sqrt(((s - es + 0.005) / 0.05) ** 2 + ((u - eu - 0.04) / 0.012) ** 2), 1.0)
    disp += lateral * 0.011 * brow
    hollow = g(np.sqrt(((s - es + 0.085) / 0.035) ** 2 + ((u - eu - 0.055) / 0.03) ** 2), 1.0)
    disp -= lateral * 0.014 * hollow
    shade += lateral * (0.7 * hollow + 0.4 * g(r - 1.5, 0.4))
    paint((0.24, 0.22, 0.23), lateral * smooth((1.45 - r) / 0.22))  # dark skin on the lids
    paint((0.6, 0.57, 0.58), lateral * 0.45 * smooth((2.0 - r) / 0.5) * (r >= 1.4))

    # ---- the facial crest: a ridge from under the eye back along the cheek
    t = np.clip((s - (es + 0.03)) / 0.26, 0, 1)
    crest_u = eu - 0.04 - 0.06 * t
    crest = g(u - crest_u, 0.012) * smooth((s - es - 0.02) / 0.03) * smooth((es + 0.3 - s) / 0.06)
    disp += lateral * 0.007 * crest
    # the face slims below the eyes, and the lower edge of the jaw shows as a soft ridge
    disp -= lateral * 0.012 * smooth((s - 1.38) / 0.1) * smooth((1.8 - s) / 0.08) * smooth((u + 0.01) / 0.05)
    jaw_u = -0.12 + 0.07 * np.clip((s - 1.3) / 0.5, 0, 1)
    disp += 0.006 * g(u - jaw_u, 0.012) * smooth((ax - 0.04) / 0.03) * smooth((s - 1.3) / 0.05) * smooth((1.8 - s) / 0.05) * head
    # veins over the lower cheek and the side of the face
    for k, (s0, u0, a0) in enumerate(((1.42, -0.03, 0.5), (1.5, -0.01, 0.35), (1.56, -0.05, 0.7))):
        along = s - s0
        wig = u0 + along * a0 + 0.006 * np.sin(along * 60 + k)
        disp += lateral * 0.0018 * g(u - wig, 0.0035) * g(along, 0.07)

    # ---- nostrils: big commas on the front of the muzzle, flaring out, dark inside
    ns, nx, nu = NOSTRIL["s"], NOSTRIL["x"], NOSTRIL["u"]
    ct, st = math.cos(NOSTRIL["tilt"]), math.sin(NOSTRIL["tilt"])
    ds, dxu = s - ns, u - nu
    p = (ds * ct + dxu * st) / NOSTRIL["a"]  # along the slit, tilted back and up
    q = (-ds * st + dxu * ct) / NOSTRIL["b"]
    q = q + 0.6 * np.clip(p, 0, None) ** 2  # curled into a comma at the top
    near_x = g(ax - nx, 0.04) * head * smooth((s - 1.74) / 0.04)
    rn = np.sqrt(p**2 + q**2)
    disp += near_x * (-0.018 * smooth((1.05 - rn) / 0.45))
    disp += near_x * 0.007 * g(rn - 1.25, 0.3) * (1 + 0.5 * (q < 0))  # the flared rim
    paint((0.1, 0.08, 0.08), near_x * smooth((1.05 - rn) / 0.25))
    shade += near_x * 0.5 * g(rn - 1.6, 0.5)

    # ---- the mouth: the line of the lips back to the corner, the lower lip and the chin
    (cs, cu), (ts, tu) = MOUTH["corner"], MOUTH["tip"]
    k = np.clip((s - cs) / (ts - cs), 0, 1)
    lip_u = cu + (tu - cu) * (k**0.7)
    on_lip = smooth((s - cs + 0.01) / 0.015) * head * (ax > 0.0) * smooth((ax + 0.02) / 0.04)
    groove = g(u - lip_u, 0.0045) * on_lip
    disp -= 0.007 * groove
    paint((0.16, 0.12, 0.12), 0.9 * groove)
    disp += 0.006 * g(u - lip_u + 0.016, 0.009) * on_lip * smooth((s - cs) / 0.03)  # lower lip
    chin = g(np.sqrt(((s - 1.86) / 0.04) ** 2 + ((u + 0.09) / 0.022) ** 2), 1.0) * head
    disp += 0.012 * chin
    shade += 0.4 * g(u - lip_u + 0.035, 0.008) * on_lip

    # ---- ears: cupped, darker and greyer inside
    for sgn in (-1, 1):
        flip = np.array((sgn, 1.0, 1.0))
        b, e = np.array(tuple(ear_base)) * flip, np.array(tuple(ear_tip)) * flip
        axis = (e - b) / np.linalg.norm(e - b)
        rel = co - b
        along = rel @ axis
        tt = along / np.linalg.norm(e - b)
        radial = np.linalg.norm(rel - along[:, None] * axis[None, :], axis=1)
        on = (tt > 0.05) & (tt < 1.02) & (radial < 0.06) & (np.sign(x) == sgn)
        front = nor @ np.array((sgn * 0.5, 0.86, 0.0))
        cup = on * smooth((front - 0.1) / 0.3) * np.sin(np.pi * np.clip(tt, 0, 1))
        disp -= 0.012 * cup
        paint((0.5, 0.47, 0.48), 0.8 * cup)

    disp *= head
    paint((0.6, 0.58, 0.6), 0.35 * np.clip(shade, 0, 1) * head)
    co += nor * disp[:, None]
    me.vertices.foreach_set("co", co.ravel())
    me.update()
    # thin the head back out where it's plain (the decimator keeps the sculpted detail)
    grp = horse.vertex_groups.new(name="head_detail")
    grp.add([int(i) for i in np.nonzero(head)[0]], 1.0, "REPLACE")
    attr = me.color_attributes.new("Col", "FLOAT_COLOR", "POINT")
    rgba = np.ones((n, 4), np.float32)
    rgba[:, :3] = np.clip(col, 0, 1) ** 2.2  # the colours above are as seen; stored linear
    attr.data.foreach_set("color", rgba.ravel())
    me.color_attributes.active_color = attr
    me.color_attributes.render_color_index = me.color_attributes.find("Col")
    bpy.ops.object.select_all(action="DESELECT")
    bpy.context.view_layer.objects.active = horse
    horse.select_set(True)
    d = horse.modifiers.new("ThinHead", "DECIMATE")
    d.ratio, d.vertex_group, d.vertex_group_factor = 0.55, "head_detail", 1000.0
    bpy.ops.object.modifier_apply(modifier="ThinHead")
    horse.vertex_groups.remove(horse.vertex_groups["head_detail"])  # (grp went stale)
    print("HEAD TRIS", sum(len(p.vertices) - 2 for p in horse.data.polygons))

    return eyes


def eyes_and_lashes(eyes):
    """Big almond eyeballs set behind the lids, and a fringe of pale lashes along each top lid.
    Returns (eye bmesh, lash bmesh)."""
    import kit

    be, bl = bmesh.new(), bmesh.new()
    for c, along, up, out in eyes:
        rot = Matrix((along, up, out)).transposed().to_4x4()
        m = Matrix.Translation(c - out * 0.014) @ rot @ Matrix.Diagonal((EYE["a"] * 0.98, EYE["b"] * 1.05, 0.024, 1))
        bmesh.ops.create_uvsphere(be, u_segments=24, v_segments=14, radius=1, matrix=m)
        for k in range(11):
            a = math.radians(25 + 130 * k / 10)
            root = c + along * (math.cos(a) * EYE["a"] * 1.02) + up * (math.sin(a) * EYE["b"] * 1.15) + out * 0.004
            lean = (out * 0.75 + up * 0.05 + along * 0.25 * math.cos(a)).normalized()
            L = 0.011 + 0.008 * math.sin(a)
            mid = root + lean * L * 0.5 + up * 0.003
            tip = root + lean * L - up * 0.005
            kit.tube(bl, [root, mid, tip], [dict(t=0, w=0.0014, h=0.0014), dict(t=1, w=0.0003, h=0.0003)], segs=4, around=4)
    return be, bl


def preview(out, F):
    """Close-ups of the head (Cycles), from the side, three-quarters and the front."""
    import os

    os.makedirs(out, exist_ok=True)
    scene = bpy.context.scene
    for ob in scene.objects:  # only the horse and what's on its head
        ob.hide_render = ob.name not in ("Horse", "Eyes", "Lashes", "Nostrils", "Bit", "Bridle", "HeadArmour")
    coat = bpy.data.objects["Horse"].material_slots[0].material
    nt = coat.node_tree
    if "Col" in bpy.data.objects["Horse"].data.color_attributes:
        attr = nt.nodes.new("ShaderNodeVertexColor")
        attr.layer_name = "Col"
        mul = nt.nodes.new("ShaderNodeMix")
        mul.data_type, mul.blend_type = "RGBA", "MULTIPLY"
        mul.inputs[0].default_value = 1.0
        mul.inputs[6].default_value = (0.95, 0.94, 0.92, 1)
        nt.links.new(attr.outputs["Color"], mul.inputs[7])
        nt.links.new(mul.outputs[2], nt.nodes["Principled BSDF"].inputs["Base Color"])
    cam = bpy.data.objects.new("HeadCam", bpy.data.cameras.new("HeadCam"))
    scene.collection.objects.link(cam)
    scene.camera = cam
    cam.data.type = "ORTHO"
    sun = bpy.data.objects.new("HeadSun", bpy.data.lights.new("HeadSun", "SUN"))
    sun.data.energy = 2.2
    sun.rotation_euler = (math.radians(50), 0, math.radians(120))
    scene.collection.objects.link(sun)
    w = bpy.data.worlds.new("HeadWorld")
    w.use_nodes = True
    w.node_tree.nodes["Background"].inputs[0].default_value = (0.75, 0.8, 0.9, 1)
    w.node_tree.nodes["Background"].inputs[1].default_value = 0.45
    scene.world = w
    scene.render.engine = "CYCLES"
    scene.cycles.samples = 16
    scene.render.resolution_x = scene.render.resolution_y = 600
    scene.view_settings.view_transform = "Standard"
    for name, s, d, scale in (
        ("side", 1.55, V((1, 0, 0)), 0.95),
        ("eye", EYE["s"], V((1, 0.25, 0.05)), 0.26),
        ("34", 1.6, V((0.75, 0.6, 0.15)), 0.95),
        ("front", 1.75, V((0.15, 1, -0.25)), 0.8),
        ("muzzle", 1.86, V((0.7, 0.55, -0.25)), 0.36),
    ):
        c, _t, _u = F.world(s, 0.0, 0.0)
        cam.location = c + d.normalized() * 2.0
        cam.rotation_euler = (c - cam.location).to_track_quat("-Z", "Y").to_euler()
        cam.data.ortho_scale = scale
        scene.render.filepath = os.path.join(out, f"head-{name}.png")
        bpy.ops.render.render(write_still=True)
