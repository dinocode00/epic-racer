"""Verdigris Run's rocks and wrecks, sculpted in Blender with their shadows baked in.

    python tools/blender/verdigris.py -- apps/game/src/render/models/verdigris.glb [--preview DIR]

  butt_0..2     canyon buttresses, about 26 m wide and 46 m tall, flat side at the back (+y):
                stood along the canyon walls, scaled and turned by the game
  boulder_0..2  boulders of about unit radius
  spire_0..1    lone wind-carved rock towers, about 30 m tall
  wreck         a half-buried cargo hull, plating torn open so its ribs show, 52 m long

Each is cut from a dense mesh pushed about by layered noise (ledges where the harder beds stick
out), thinned to a couple of thousand triangles, then its ambient occlusion is baked into vertex
colour, so the game gets deep creases for the price of a coloured vertex. UVs are box-projected,
one texture repeat every TILE metres, for the photoscanned rock the game puts on them.

Coordinates: Blender z-up here; the exporter writes the game's y-up.
"""

import math
import os
import random
import sys

import bpy  # isort: skip (must come first: it provides bmesh and mathutils)
import bmesh
from mathutils import Vector, noise

argv = sys.argv[sys.argv.index("--") + 1 :] if "--" in sys.argv else []
OUT = argv[0] if argv else "verdigris.glb"
PREVIEW = argv[argv.index("--preview") + 1] if "--preview" in argv else None
TILE = 14.0
bpy.ops.wm.read_factory_settings(use_empty=True)
scene = bpy.context.scene
made = []


def fbm(p, octaves=5):
    return noise.fractal(p, 1.0, 2.0, octaves)


def beds(z, seed, total):
    """How far each bed of rock sticks out at height z: hard ledges, soft hollows."""
    rnd = random.Random(seed)
    at, out = -2.0, 0.0
    while at < total + 8:
        h = rnd.uniform(2.2, 6.5)
        nxt = rnd.uniform(-1.0, 1.3)
        if z < at + h:
            k = min(1.0, max(0.0, (z - at) / 0.7))
            return out + (nxt - out) * k * k * (3 - 2 * k)
        at, out = at + h, nxt
    return out


def finish(name, bm, tris, scale_uv=TILE, smooth_angle=38):
    me = bpy.data.meshes.new(name)
    bm.to_mesh(me)
    bm.free()
    o = bpy.data.objects.new(name, me)
    scene.collection.objects.link(o)
    bpy.context.view_layer.objects.active = o
    o.select_set(True)
    now = sum(len(p.vertices) - 2 for p in me.polygons)
    if now > tris:
        m = o.modifiers.new("thin", "DECIMATE")
        m.ratio = tris / now
        bpy.ops.object.modifier_apply(modifier="thin")
    bpy.ops.object.shade_smooth_by_angle(angle=math.radians(smooth_angle))
    bpy.ops.object.mode_set(mode="EDIT")
    bpy.ops.mesh.select_all(action="SELECT")
    bpy.ops.uv.cube_project(cube_size=scale_uv, correct_aspect=False, scale_to_bounds=False)
    bpy.ops.object.mode_set(mode="OBJECT")
    o.select_set(False)
    made.append(o)
    return o


def rock(name, size, seed, tris, cuts, shape):
    """A subdivided box whose every vertex goes through `shape(p, n)`."""
    bm = bmesh.new()
    bmesh.ops.create_cube(bm, size=1.0)
    bmesh.ops.subdivide_edges(bm, edges=bm.edges[:], cuts=cuts, use_grid_fill=True)
    bm.normal_update()
    w, d, h = size
    for v in bm.verts:
        v.co = shape(Vector((v.co.x * w, v.co.y * d, (v.co.z + 0.5) * h)), v.normal.copy())
    bm.normal_update()
    return finish(name, bm, tris)


# ---------------------------------------------------------------- buttresses
for i in range(3):
    seed = 11 + i * 7
    W, D, H = 26, 13, 46

    def buttress(p, n, seed=seed, W=W, D=D, H=H, i=i):
        t = p.z / H
        # Rounded in plan, narrowing upward, its back left flat against the canyon.
        a = p.x / (W / 2)
        front = max(0.0, 0.5 - p.y / D)
        round_ = math.sqrt(max(0.0, 1 - min(1.0, abs(a)) ** 2.4))
        y = D / 2 - (D / 2 - p.y) * (0.22 + 0.78 * round_) * (1 - 0.34 * t)
        x = p.x * (1 - 0.2 * t * (1 + 0.6 * fbm(Vector((seed, t * 3, 0)), 2)))
        q = Vector((x * 0.09, y * 0.09, p.z * 0.045 + seed))
        out = beds(p.z + 1.6 * noise.noise(Vector((x * 0.06, y * 0.06, seed))), seed, H)
        cleft = -3.4 * max(0.0, noise.noise(Vector((x * 0.17 + seed, y * 0.05, p.z * 0.012)))) ** 1.2
        push = (out + cleft + 1.9 * fbm(q * 1.6) + 0.55 * fbm(q * 7, 4)) * min(1.0, front * 2.2)
        side = Vector((a * 0.7, -1.0, 0)).normalized()
        top = 3.2 * fbm(Vector((x * 0.13, y * 0.13, seed * 2.0))) if n.z > 0.5 else 0
        return Vector((x, y, p.z)) + side * push + Vector((0, 0, top))

    rock(f"butt_{i}", (W, D, H), seed, 1900, 46, buttress)

# ---------------------------------------------------------------- spires
for i in range(2):
    seed = 71 + i * 5
    H = 31

    def spire(p, n, seed=seed, H=H, i=i):
        t = p.z / H
        r = Vector((p.x, p.y, 0))
        k = r.length / 5.0
        # Square to round, waisted under a hard cap of rock.
        flat = max(abs(p.x), abs(p.y)) / 5.0
        r = r * (flat / k if k > 1e-6 else 1)
        neck = 1.05 - 0.75 * t + 0.42 * math.exp(-(((t - 0.93) / 0.07) ** 2)) - 0.12 * math.exp(-(((t - 0.8) / 0.06) ** 2))
        foot = 0.7 * math.exp(-t * 9)
        out = 0.42 * beds(p.z, seed, H) + 1.0 * fbm(Vector((p.x * 0.2, p.y * 0.2, p.z * 0.08 + seed)))
        r = r * (neck + foot) + (r.normalized() * out if r.length > 1e-6 else Vector())
        lean = 1.6 * t * t
        return Vector((r.x + lean, r.y - lean * 0.4, p.z + (0.8 * fbm(r * 0.3) if n.z > 0.5 else 0)))

    rock(f"spire_{i}", (10, 10, H), seed, 1100, 34, spire)

# ---------------------------------------------------------------- boulders
for i in range(3):
    bm = bmesh.new()
    bmesh.ops.create_icosphere(bm, subdivisions=5, radius=1.0)
    s = 3.1 + i * 4.7
    for v in bm.verts:
        p = v.co.normalized()
        cell = noise.voronoi(p * 1.3 + Vector((s, s, s)))[0]
        k = 0.72 + 0.42 * (cell[1] - cell[0]) + 0.17 * fbm(p * 1.8 + Vector((s, 0, 0))) + 0.05 * fbm(p * 7)
        v.co = Vector((p.x * k * 1.15, p.y * k, max(-0.5, p.z * k * 0.8)))
    bm.normal_update()
    finish(f"boulder_{i}", bm, 420, scale_uv=1.6, smooth_angle=30)

# ---------------------------------------------------------------- the wreck
L, BEAM, DEEP = 52.0, 13.0, 11.0


def hull_ring(u, a):
    """Hull surface: u 0 at the stern to 1 at the bow, a 0 at one rail round to 1 at the other."""
    full = min(1.0, (u / 0.16) ** 0.6 if u > 0 else 0.0)
    fine = max(0.0, 1 - max(0.0, (u - 0.62) / 0.38) ** 2.1)
    w = BEAM / 2 * (0.35 + 0.65 * full) * fine + 0.12
    th = math.pi * a
    x = math.copysign(abs(math.cos(th)) ** 0.62, math.cos(th)) * w
    sheer = 2.3 * (u - 0.45) ** 2 * 4
    z = sheer - DEEP * math.sin(th) ** 0.62 * (1 - 0.25 * max(0.0, u - 0.7) / 0.3)
    return Vector((x, (u - 0.5) * L + (2.6 * max(0, u - 0.8) / 0.2 * (1 - math.sin(th))), z))


bm = bmesh.new()
NU, NA = 64, 22
grid = [[bm.verts.new(hull_ring(i / NU, j / NA)) for j in range(NA + 1)] for i in range(NU + 1)]
rnd = random.Random(5)
for i in range(NU):
    for j in range(NA):
        c = hull_ring((i + 0.5) / NU, (j + 0.5) / NA)
        # Plating rusted through in ragged patches, worst amidships and along the rails.
        rot = noise.noise(Vector((c.y * 0.13, c.z * 0.22, 3.0 + (1 if c.x > 0 else 0)))) + 0.25 * noise.noise(c * 0.6)
        if rot > 0.16 + 0.35 * abs((i + 0.5) / NU - 0.45):
            continue
        bm.faces.new((grid[i][j], grid[i + 1][j], grid[i + 1][j + 1], grid[i][j + 1]))
bmesh.ops.delete(bm, geom=[v for v in bm.verts if not v.link_faces], context="VERTS")
bmesh.ops.solidify(bm, geom=bm.faces[:], thickness=0.22)
bm.normal_update()


def bar(bm, pts, r):
    """A square iron bar through points."""
    rows = []
    for k, p in enumerate(pts):
        t = (pts[min(k + 1, len(pts) - 1)] - pts[max(k - 1, 0)]).normalized()
        s = t.cross(Vector((0, 1, 0.01))).normalized() * r
        o = t.cross(s).normalized() * r
        rows.append([bm.verts.new(p + s * a + o * b) for a, b in ((1, 1), (-1, 1), (-1, -1), (1, -1))])
    for a, b in zip(rows, rows[1:]):
        for k in range(4):
            bm.faces.new((a[k], a[(k + 1) % 4], b[(k + 1) % 4], b[k]))
    bm.faces.new(rows[0][::-1])
    bm.faces.new(rows[-1])


for i in range(3, 60, 4):
    u = i / NU
    bar(bm, [hull_ring(u, a / 16) * 0.965 + Vector((0, (u - 0.5) * L * 0.035, 0)) for a in range(17)], 0.24)
for x in (-1, 1):
    bar(bm, [hull_ring(i / 24, 0.02 if x > 0 else 0.98) + Vector((0, 0, 0.2)) for i in range(25)], 0.26)
for i in (14, 26, 38):
    u = i / NU
    bar(bm, [hull_ring(u, 0.03), hull_ring(u, 0.97)], 0.3)
# A broken mast and the stump of a funnel.
bar(bm, [Vector((0, -4, -9)), Vector((0.4, -4, 6)), Vector((1.6, -3.4, 14))], 0.42)
bmesh.ops.recalc_face_normals(bm, faces=bm.faces[:])
wreck = finish("wreck", bm, 5200, scale_uv=9.0, smooth_angle=30)

# ---------------------------------------------------------------- shadows
scene.render.engine = "CYCLES"
scene.cycles.device = "CPU"
scene.cycles.samples = 48
scene.world = bpy.data.worlds.new("w")
mat = bpy.data.materials.new("rock")
bpy.ops.mesh.primitive_plane_add(size=400, location=(0, 0, 0))
ground = bpy.context.object
for o in made:
    o.data.materials.append(mat)
for o in made:
    for other in made:
        other.hide_render = other is not o
    scene.world.light_settings.distance = 0.9 if o.name.startswith("boulder") else 9.0
    ground.location.z = {"b": -0.35 if o.name.startswith("boulder") else 0.0, "s": 0.0, "w": -6.5}[o.name[0]]
    col = o.data.color_attributes.new("Col", "FLOAT_COLOR", "POINT")
    o.data.color_attributes.active_color = col
    bpy.ops.object.select_all(action="DESELECT")
    o.select_set(True)
    bpy.context.view_layer.objects.active = o
    bpy.ops.object.bake(type="AO", target="VERTEX_COLORS")
    vals = [c.color[0] for c in col.data]
    top = sorted(vals)[int(len(vals) * 0.92)] or 1
    for c, v in zip(col.data, vals):
        k = 0.3 + 0.7 * min(1.0, v / top) ** 0.9
        c.color = (k, k * 0.985, k * 0.97, 1)
    print(o.name, sum(len(p.vertices) - 2 for p in o.data.polygons), "tris")
bpy.data.objects.remove(ground)
for o in made:
    o.hide_render = False

if PREVIEW:
    os.makedirs(PREVIEW, exist_ok=True)
    mat.use_nodes = True
    nt = mat.node_tree
    a = nt.nodes.new("ShaderNodeVertexColor")
    a.layer_name = "Col"
    nt.links.new(a.outputs[0], next(n for n in nt.nodes if n.type == "BSDF_PRINCIPLED").inputs["Base Color"])
    x = -70
    for o in made:
        o.location = (x, 0, 0) if o.name != "wreck" else (20, -60, 7)
        x += 30 if o.name.startswith("butt") else 14 if o.name.startswith("spire") else 6
        if o.name.startswith("boulder"):
            o.scale = (2, 2, 2)
    sun = bpy.data.objects.new("sun", bpy.data.lights.new("sun", "SUN"))
    sun.data.energy = 4
    sun.rotation_euler = (0.8, 0.3, -0.5)
    cam = bpy.data.objects.new("cam", bpy.data.cameras.new("cam"))
    cam.location = (-5, -170, 60)
    cam.rotation_euler = (math.radians(74), 0, 0)
    scene.collection.objects.link(sun)
    scene.collection.objects.link(cam)
    scene.camera = cam
    scene.world.use_nodes = True
    scene.cycles.samples = 16
    scene.render.resolution_x, scene.render.resolution_y = 1100, 620
    scene.render.filepath = os.path.join(PREVIEW, "verdigris.png")
    bpy.ops.render.render(write_still=True)
    for o in made:
        o.location, o.scale = (0, 0, 0), (1, 1, 1)
    for o in (sun, cam):
        bpy.data.objects.remove(o)

bpy.ops.export_scene.gltf(
    filepath=OUT, export_format="GLB", export_yup=True, export_apply=True, export_materials="NONE",
    export_vertex_color="ACTIVE", export_all_vertex_colors=False, export_active_vertex_color_when_no_material=True,
)
print("wrote", OUT, os.path.getsize(OUT))
