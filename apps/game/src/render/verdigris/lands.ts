import * as THREE from 'three';
import { LITE } from '../lite.ts';
import { roadKeeper } from '../middleEarth/keepClear.ts';
import type { DressContext } from '../themes.ts';
import * as tex from '../textures.ts';
import { off, sweep, tv } from '../trackMesh.ts';
import { cliffRock, rockSheet, stripe } from './canyon.ts';
import {
  AMBER,
  CITRINE,
  Crystals,
  HAIRPINS,
  MAGENTA,
  ROSE,
  VIOLET,
  hairpinCentre,
} from './crystals.ts';
import { type Hook, Parts, V, beside, dice, many, metres, pole, put } from './kit.ts';
import { surface } from './materials.ts';
import { mix, noise, rough, shapeOf, smooth } from './shape.ts';
import { grandstand } from './stands.ts';

/** What stands in each land of Verdigris Run: the stands, the geode, crystals big and small. */

export function dressLands(ctx: DressContext): Hook {
  const crystals = new Crystals();
  const hooks = [grandstand(ctx)];
  flats(ctx, crystals);
  geode(ctx, crystals);
  shardField(ctx, crystals);
  brokenArch(ctx);
  hooks.push(prismSteps(ctx, crystals));
  crystalCanyon(ctx, crystals);
  spires(ctx, crystals);
  turnSigns(ctx);
  crystals.into(ctx.scene);
  return (t, dt) => hooks.forEach((h) => h(t, dt));
}

// ---------------------------------------------------------------- The Flats

function flats(ctx: DressContext, crystals: Crystals): void {
  const { scene, track } = ctx;
  const roll = dice(31);
  const keeper = roadKeeper(track);
  const m = track.def.marks!;
  // Low mounds of sand either side.
  const heaps: THREE.Matrix4[] = [];
  for (let k = 0; k < 60; k++) {
    const s = mix(m.flats! + 20, m.ribbonSlot! - 90, roll());
    const lat = (roll() < 0.5 ? -1 : 1) * (18 + roll() * 120);
    const p = beside(ctx, s, lat);
    const r = 2 + roll() * 3;
    if (!keeper.clear(p.x, p.z, r, 3)) continue;
    heaps.push(put(p.add(V(0, -0.3, 0)), 0, V(r, r * 0.6, r)));
  }
  many(
    scene,
    new THREE.ConeGeometry(1, 1, 14, 3).translate(0, 0.5, 0),
    surface('salt', { color: 0xe6c49a }),
    heaps,
  );
  // Crystals standing along both edges: something for the speed to rush past.
  let k = 0;
  for (let s = m.flats! + 30; s < m.ribbonSlot! - 20; s += 22, k++)
    for (const side of [-1, 1]) {
      const p = beside(ctx, s, side * (track.frameAtS(s).width / 2 + 3), -0.4);
      if (!keeper.clear(p.x, p.z, 0.8, 1)) continue;
      crystals.cluster(s, p, 3.4 + roll() * 1.2, roll, [k % 2 ? CITRINE : AMBER], {
        count: 2,
        wide: 1,
        reach: 1.5,
      });
    }
  // And great ones far out on the open ground.
  for (let i = 0; i < 26; i++) {
    const s = mix(m.flats!, m.ribbonSlot! - 60, roll());
    const p = beside(ctx, s, (roll() < 0.5 ? -1 : 1) * (45 + roll() * 110), -1);
    const h = 7 + roll() * 15;
    if (!keeper.clear(p.x, p.z, h * 0.6, 4)) continue;
    crystals.cluster(s, p, h, roll, [AMBER, CITRINE, ROSE], { count: 5 });
  }
}

// ---------------------------------------------------------------- The Geode

/** A split geode the size of a cathedral: rough rock outside, the road looping round inside it. */
function geode(ctx: DressContext, crystals: Crystals): void {
  const { scene, track } = ctx;
  const roll = dice(61);
  const m = track.def.marks!;
  const s0 = m.loop! - 6,
    s1 = m.shardField! - 48;
  const grow = (s: number) => {
    const u = (s - s0) / (s1 - s0);
    return smooth(u, 0, 0.12) * (1 - 0.55 * smooth(u, 0.8, 1)) * (0.8 + 0.4 * noise(u * 9, 2));
  };
  // The rind cups the road from outside: thickest under it, broken off jagged past both edges.
  const N = 22;
  const rind = sweep(track, s0, s1, 1.6, 8, (f, s) => {
    const k = grow(s);
    const out = [];
    for (let i = 0; i <= N; i++) {
      const a = (i / N) * 2 - 1; // -1 left edge, 0 underneath, 1 right edge
      const lump = 1.6 * k * rough(s / 5, a * 2.6, 3, 4);
      const lat =
        Math.sign(a) *
        (Math.sin(Math.min(1, Math.abs(a) * 1.25) * Math.PI * 0.5) * (f.width / 2 + 1.7 + 4.2 * k) +
          Math.max(0, lump));
      const h =
        -1.7 -
        (5 * k + Math.max(0, lump)) * Math.cos(Math.min(1, Math.abs(a) * 1.15) * Math.PI * 0.5) +
        Math.max(0, Math.abs(a) - 0.72) * (17 + 9 * noise(s / 3.1, a > 0 ? 4 : 9)) * k;
      const n = V(f.right.x * a, f.right.y * a, f.right.z * a)
        .add(V(-f.up.x, -f.up.y, -f.up.z).multiplyScalar(1 - Math.abs(a) * 0.8))
        .normalize();
      out.push({ p: off(f, lat, h), n: { x: n.x, y: n.y, z: n.z }, u: (i / N) * 3.4 });
    }
    return out;
  });
  const p = rind.attributes.position!;
  const col = new Float32Array(p.count * 3);
  const c = new THREE.Color();
  for (let i = 0; i < p.count; i++) {
    const [x, y, z] = [p.getX(i), p.getY(i), p.getZ(i)];
    stripe(y, x, z, c).multiplyScalar(0.72 + 0.4 * noise(x / 4, y / 4, z / 4));
    col.set([c.r, c.g, c.b], i * 3);
  }
  rind.setAttribute('color', new THREE.BufferAttribute(col, 3));
  rind.computeVertexNormals();
  const rock = surface('cliff', { vertexColors: true, side: THREE.DoubleSide });
  const mesh = new THREE.Mesh(rind, rock);
  mesh.castShadow = mesh.receiveShadow = true;
  scene.add(mesh);

  // Crystals crowd both rims, leaning away from the road.
  for (let s = s0 + 5; s < s1 - 5; s += LITE ? 3 : 1.5)
    for (const side of [-1, 1]) {
      const f = track.frameAtS(s);
      const k = grow(s);
      if (k < 0.25) continue;
      const foot = tv(off(f, side * (f.width / 2 + 2 + 1.8 * k * roll()), -1.4));
      const lean = 0.25 + roll() * 0.9;
      const dir = V(f.up.x, f.up.y, f.up.z)
        .addScaledVector(V(f.right.x, f.right.y, f.right.z), side * lean)
        .addScaledVector(V(f.tan.x, f.tan.y, f.tan.z), (roll() - 0.5) * 0.8);
      const u = (s - s0) / (s1 - s0);
      const long = (2 + roll() * roll() * 5.5) * (0.5 + 0.5 * k);
      crystals.point(
        s,
        foot,
        dir,
        long,
        0.5 + long * 0.17,
        [AMBER, ROSE, MAGENTA, VIOLET][Math.min(3, Math.floor(u * 3 + roll() * 1.6))]!,
      );
    }

  // The heart of it: a burst of great crystals on a stem of rock, in the middle of the loop.
  const a = track.frameAtS(m.loop!),
    f = track.frameAtS(m.loop! + 2);
  const centre = V(0, 0, 0);
  let count = 0;
  for (let s = m.loop!; s < m.loop! + Math.PI * 2 * 26; s += 4) {
    centre.add(tv(track.frameAtS(s).pos));
    count++;
  }
  centre.multiplyScalar(1 / count);
  const T = tv(a.tan),
    R = tv(f.right),
    UP = V(0, 1, 0);
  const stem = rockSheet(15, 16, (i, j) => {
    const th = (i / 14) * Math.PI * 2,
      t = j / 15;
    const r =
      mix(3.6, 2.5, smooth(t, 0, 0.6)) + 2.4 * smooth(t, 0.72, 0.9) - 4.8 * smooth(t, 0.94, 1);
    const out = T.clone()
      .multiplyScalar(Math.sin(th))
      .addScaledVector(R, Math.cos(th) * 0.8);
    return {
      p: centre
        .clone()
        .addScaledVector(out, Math.max(0.05, r))
        .addScaledVector(UP, mix(-31, 3, t)),
      out,
      u: th * 3,
      t: 0.3 + 0.7 * t,
      jut: 0.22 * (i % 14 ? 1 : 0),
      max: 0.7,
    };
  });
  const hub = new THREE.Mesh(stem, rock);
  hub.castShadow = true;
  scene.add(hub);
  const RAYS = 19;
  for (let k = 0; k < RAYS; k++) {
    const th = (k / RAYS) * Math.PI * 2 + roll() * 0.2;
    if (Math.cos(th) < -0.82) continue; // the stem
    const dir = T.clone()
      .multiplyScalar(Math.sin(th))
      .addScaledVector(UP, Math.cos(th))
      .addScaledVector(R, (roll() - 0.5) * 0.34);
    const long = 7 + roll() * 7.5;
    crystals.point(
      m.loop! + 40,
      centre.clone().addScaledVector(dir, 1.5),
      dir,
      long,
      1.4 + long * 0.11,
      [ROSE, VIOLET, MAGENTA, AMBER][k % 4]!,
      1.1,
    );
  }
}

// ---------------------------------------------------------------- Shard Field

function shardField(ctx: DressContext, crystals: Crystals): void {
  const { track } = ctx;
  const roll = dice(91);
  const keeper = roadKeeper(track);
  const m = track.def.marks!;
  for (let k = 0; k < 170; k++) {
    const s = mix(m.shardField! + 6, m.brokenArch! - 90, roll());
    const lat = (roll() < 0.5 ? -1 : 1) * (14 + roll() * roll() * 95);
    const p = beside(ctx, s, lat, -0.6);
    const h = 3 + roll() * roll() * 21;
    if (!keeper.clear(p.x, p.z, h * 0.3 + 1.5, 2.5)) continue;
    const near = noise(p.x / 70, 6, p.z / 70);
    crystals.cluster(s, p, h, roll, near > 0.5 ? [ROSE, MAGENTA] : [AMBER, CITRINE, ROSE], {
      count: 3,
      reach: h * 0.3 + 1.5,
    });
  }
}

// ---------------------------------------------------------------- The Broken Arch

/** One long arch of living rock, hollowed out underneath and fallen in at the middle. */
function brokenArch(ctx: DressContext): void {
  const { scene, track, terrain } = ctx;
  const [b0, b1] = shapeOf(track).bridge;
  const gap = track.def.gaps![2]!;
  const SPAN = 33;
  const ROWS = 15;
  for (const [from, to] of [
    [b0 - 8, gap[0] - 0.5],
    [gap[1] + 0.5, b1 + 8],
  ] as const) {
    const cols = Math.round((to - from) / 1.8) + 1;
    const broken = from < gap[0] ? to : from;
    const g = rockSheet(cols, ROWS, (i, j) => {
      const s = mix(from, to, i / (cols - 1));
      const f = track.frameAtS(s);
      const end = i === 0 || i === cols - 1;
      const full = f.pos.y - terrain.height(f.pos.x, f.pos.z) + 5;
      // Piers grow out of the ground every so often, the rock arching from one to the next.
      const wave = Math.abs((((s - b0) / SPAN + 0.5) % 1) * 2 - 1); // 1 at a pier
      const pier = smooth(Math.abs(s - broken), 5, 12) * wave ** 3.2;
      const deep = Math.max(2.6, mix(3.4, full, Math.min(1, pier * 1.25)));
      const a = (j / (ROWS - 1)) * Math.PI;
      const c = Math.cos(a);
      const half = f.width / 2 + 1.5 + 1.8 * pier;
      const lat = end ? -c * 0.5 : -Math.sign(c) * Math.abs(c) ** 0.45 * half;
      const h = -0.75 - (end ? 0.8 : 1) * Math.sin(a) ** 0.6 * (end ? 1.6 : deep);
      const l = Math.hypot(f.right.x, f.right.z);
      return {
        p: V(f.pos.x + (f.right.x / l) * lat, f.pos.y + h, f.pos.z + (f.right.z / l) * lat),
        out: V((f.right.x / l) * -c, -0.7 * Math.sin(a), (f.right.z / l) * -c).normalize(),
        u: s,
        t: 0.35 + 0.65 * Math.abs(c),
        jut: end || j === 0 || j === ROWS - 1 ? 0 : 0.34,
        max: 1.1,
      };
    });
    const mesh = new THREE.Mesh(metres(g, 11), cliffRockBothSides());
    mesh.castShadow = mesh.receiveShadow = true;
    scene.add(mesh);
  }
}
let bothSides: THREE.MeshStandardMaterial | null = null;
const cliffRockBothSides = () => {
  if (!bothSides) {
    bothSides = cliffRock().clone();
    bothSides.side = THREE.DoubleSide;
  }
  return bothSides;
};

// ---------------------------------------------------------------- Prism Steps

function prismSteps(ctx: DressContext, crystals: Crystals): Hook {
  const { scene, track } = ctx;
  const keeper = roadKeeper(track);
  const roll = dice(12);
  const m = track.def.marks!;
  // A hillside of prisms, thickest near the road.
  for (let k = 0; k < 230; k++) {
    const s = mix(m.prismSteps!, m.dryFalls! - 20, roll());
    const side = roll() < 0.5 ? -1 : 1;
    const p = beside(ctx, s, side * (13 + roll() * roll() * 90), -0.7);
    const h = 2.5 + roll() * roll() * 13;
    if (!keeper.clear(p.x, p.z, h * 0.24 + 0.8, 2.2)) continue;
    crystals.cluster(s, p, h, roll, k % 3 ? [CITRINE, AMBER] : [VIOLET, ROSE], {
      count: 2,
      reach: h * 0.24 + 0.8,
    });
  }
  // The light gathered in the two great spires (see spires()).
  const halos = ['step1', 'step2'].map((name) => {
    const { p } = hairpinCentre(track, name);
    const halo = new THREE.Sprite(
      new THREE.SpriteMaterial({
        map: tex.softDot(),
        color: 0xffc070,
        transparent: true,
        opacity: 0.42,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      }),
    );
    halo.position.copy(p).add(V(0, 29, 0));
    scene.add(halo);
    return halo;
  });
  return (t) => halos.forEach((h, i) => h.scale.setScalar(30 + Math.sin(t * 1.7 + i * 2) * 2.5));
}

// ---------------------------------------------------------------- Crystal Canyon

function crystalCanyon(ctx: DressContext, crystals: Crystals): void {
  const { track, terrain } = ctx;
  const S = shapeOf(track);
  const roll = dice(44);
  const keeper = roadKeeper(track);
  const m = track.def.marks!;
  const s0 = m.crystalWalls!,
    s1 = m.canyonMouth!;
  /** The colour turns from amber through rose to violet on the way through. */
  const pick = (s: number) => {
    const u = ((s - s0) / (s1 - s0)) * 3.2 + roll() * 1.2 - 0.3;
    return [AMBER, ROSE, MAGENTA, VIOLET][Math.max(0, Math.min(3, Math.floor(u)))]!;
  };
  for (const side of [-1, 1]) {
    // Out of the foot of the walls, leaning over the road's edge but never over the road.
    for (let s = s0 - 4; s < s1 - 8; s += (LITE ? 14 : 7) + roll() * 5) {
      const w = S.canyonAt(s, side);
      const f = track.frameAtS(s);
      if (!w || w.height < 7 || w.gap < 2.6) continue;
      const lat = f.width / 2 + w.gap + 0.4;
      const p = off(f, side * lat, 0);
      if (!keeper.clear(p.x, p.z, 1, 1.4)) continue;
      const foot = V(p.x, terrain.height(p.x, p.z) - 1, p.z);
      const inward = V(f.right.x, 0, f.right.z).normalize().multiplyScalar(-side);
      const tan = V(f.tan.x, 0, f.tan.z);
      const n = 3 + Math.floor(roll() * 3);
      for (let k = 0; k < n; k++) {
        const long = (k ? 3 + roll() * 6 : 7 + roll() * 15) * Math.min(1, w.height / 26);
        const wide = 0.6 + long * 0.13;
        const lean = roll() * Math.max(0, Math.min(0.34, (w.gap - wide * 0.5 - 0.8) / 9));
        crystals.point(
          s,
          foot.clone().addScaledVector(tan, (roll() - 0.5) * 5),
          V(0, 1, 0)
            .addScaledVector(inward, lean)
            .addScaledVector(tan, (roll() - 0.5) * 0.9),
          long,
          wide,
          pick(s),
        );
      }
    }
    // Breaking out of the rock high overhead.
    for (let s = s0 + 20; s < s1 - 30; s += (LITE ? 18 : 9) + roll() * 8) {
      const w = S.canyonAt(s, side);
      if (!w || w.height < 24 || S.room(s, side) < 18) continue;
      const f = track.frameAtS(s);
      const h = 11 + roll() * (w.height - 16);
      const p = off(f, side * (f.width / 2 + w.gap + 2.2), 0);
      const inward = V(f.right.x, 0, f.right.z).normalize().multiplyScalar(-side);
      const tan = V(f.tan.x, 0, f.tan.z);
      for (let k = 0; k < 3; k++)
        crystals.point(
          s,
          V(p.x, f.pos.y + h + (roll() - 0.5) * 3, p.z).addScaledVector(tan, (roll() - 0.5) * 3),
          inward
            .clone()
            .add(V(0, 0.25 + roll() * 0.9, 0))
            .addScaledVector(tan, (roll() - 0.5) * 1.2),
          4 + roll() * 7,
          0.8 + roll() * 0.9,
          pick(s),
        );
    }
  }
  // A few so long that they reach from wall to wall.
  for (const [ds, h, tilt] of [
    [118, 17, 0.14],
    [205, 20, -0.18],
    [392, 18, 0.2],
    [505, 21, -0.12],
    [598, 17, 0.16],
  ] as const) {
    const s = s0 + ds;
    const f = track.frameAtS(s);
    const l = S.canyonAt(s, -1),
      r = S.canyonAt(s, 1);
    if (!l || !r) continue;
    const from = tv(off(f, -(f.width / 2 + l.gap + 3), 0)).setY(f.pos.y + h);
    const to = tv(off(f, f.width / 2 + r.gap + 3, 0)).setY(f.pos.y + h);
    const d = to.sub(from);
    const long = d.length() * 1.05;
    crystals.point(s, from, d.add(V(0, long * tilt, 0)), long, 2.6, pick(s), 1.1);
  }
}

/** The great crystals that the hairpins out in the open, and the last one, turn round. */
function spires(ctx: DressContext, crystals: Crystals): void {
  const roll = dice(72);
  for (const [name, tall, colours] of [
    ['shardHairpin', 30, [ROSE, MAGENTA]],
    ['step1', 34, [CITRINE, AMBER]],
    ['step2', 31, [VIOLET, ROSE]],
    ['crystalHairpin', 44, [MAGENTA, VIOLET]],
  ] as const) {
    const { s, p } = hairpinCentre(ctx.track, name);
    const foot = V(p.x, Math.min(p.y, ctx.terrain.height(p.x, p.z)) - 2, p.z);
    crystals.cluster(s, foot, tall, roll, [...colours], { count: 9, wide: 4.2, reach: 3.6 });
  }
}

// ---------------------------------------------------------------- Warnings

/** Glowing arrows round the outside of every hairpin: brake, or better, drift. */
function turnSigns(ctx: DressContext): void {
  const { scene, track } = ctx;
  const arrow = tex.decal(
    (x, w, h) => {
      x.fillStyle = '#33101f';
      x.fillRect(0, 0, w, h);
      x.strokeStyle = '#ffb347';
      x.lineWidth = 8;
      x.strokeRect(6, 6, w - 12, h - 12);
      x.lineWidth = 24;
      x.lineJoin = 'miter';
      for (const dx of [-24, 24]) {
        x.beginPath();
        x.moveTo(w / 2 + dx - 18, 28);
        x.lineTo(w / 2 + dx + 18, h / 2);
        x.lineTo(w / 2 + dx - 18, h - 28);
        x.stroke();
      }
    },
    128,
    128,
  );
  const face = new THREE.MeshBasicMaterial({ map: arrow, side: THREE.DoubleSide });
  face.color.setScalar(1.35);
  const boards: THREE.Matrix4[][] = [[], []];
  const legs = new Parts();
  const iron = surface('rust', { metalness: 0.3 });
  for (const [mark, dir, r, deg] of HAIRPINS) {
    const s0 = track.def.marks![mark]!;
    const arc = (deg / 180) * Math.PI * r;
    for (const u of [0.02, 0.2, 0.38, 0.56, 0.74]) {
      const s = s0 + arc * u;
      const f = track.frameAtS(s);
      const p = tv(off(f, -dir * (f.width / 2 + 1.5), 0));
      // Turned to face somebody coming into the bend.
      const from = track.frameAtS(s - 22).pos;
      const turn = Math.atan2(from.x - p.x, from.z - p.z);
      boards[dir > 0 ? 0 : 1]!.push(put(p.clone().add(V(0, 2.5, 0)), turn));
      legs.add(
        iron,
        metres(pole(p.clone().add(V(0, -1.6, 0)), p.clone().add(V(0, 2.6, 0)), 0.09), 2),
      );
    }
  }
  const g = new THREE.PlaneGeometry(2, 2);
  many(scene, g, face, boards[0]!, { cast: false });
  // The other way round: turned over, so the picture still faces out.
  many(scene, g.clone().rotateZ(Math.PI), face, boards[1]!, { cast: false });
  legs.into(scene, { cast: false });
}
