import * as THREE from 'three';
import type { DressContext } from '../themes.ts';
import { off } from '../trackMesh.ts';
import { roadKeeper } from '../middleEarth/keepClear.ts';
import { modelGeometry } from '../rigged.ts';
import { Parts, V, dice, many, metres, put } from './kit.ts';
import { surface } from './materials.ts';
import { type Canyon, beds, mix, noise, rough, shapeOf, smooth } from './shape.ts';

/**
 * The great rock walls. Each is a sheet of rock pushed in and out by the same beds (hard ledges,
 * soft hollows) all over the map, with its shading painted into it: darker toward the foot and
 * in the hollows, striped rust, ochre, cream and plum. Buttresses sculpted in Blender
 * (tools/blender/verdigris.py) stand against them, one model repeated many times.
 */

let rockMat: THREE.MeshStandardMaterial | null = null;
/** Photoscanned cliff, tinted by the shading painted into each piece. */
export const cliffRock = (): THREE.MeshStandardMaterial =>
  (rockMat ??= surface('cliff', { vertexColors: true, bumps: 1.4 }));

const STRIPES = ['#d6b08c', '#c4967a', '#e2c8a6', '#ad8270', '#d8b490', '#8a5a52', '#c9a184'].map(
  (c) => new THREE.Color(c).multiplyScalar(2),
);
/** The rock's stripe colour at a height (the same all over the map). */
export function stripe(y: number, x: number, z: number, out = new THREE.Color()): THREE.Color {
  const k = (y + 2.5 * rough(x / 60, 0, z / 60, 2)) / 6.4 + 60;
  const i = Math.floor(k);
  const pick = (n: number) => STRIPES[Math.floor(noise(n * 7.13, 3) * 997) % STRIPES.length]!;
  return out.copy(pick(i)).lerp(pick(i + 1), smooth(k - i, 0.75, 1));
}

/** A point of a sheet: where it is, which way it faces, and its texture's sideways metres. */
interface SheetPoint {
  p: THREE.Vector3;
  out: THREE.Vector3;
  u: number;
  /** 0 at the foot to 1 at the top (how much sky it sees). */
  t: number;
  /** How much the noise moves it (0 = not at all). */
  jut: number;
  /** Furthest it may come out, metres. */
  max?: number;
  burnt?: number;
}

/** A sheet of rock, cols × rows points; `skip` leaves out squares (a doorway). */
export function rockSheet(
  cols: number,
  rows: number,
  at: (i: number, j: number) => SheetPoint,
  skip?: (i: number, j: number) => boolean,
): THREE.BufferGeometry {
  const n = cols * rows;
  const pos = new Float32Array(n * 3),
    uv = new Float32Array(n * 2),
    col = new Float32Array(n * 3);
  const c = new THREE.Color();
  let facing: { a: number; out: THREE.Vector3 } | null = null;
  for (let i = 0; i < cols; i++) {
    let climb = 0; // metres up the sheet, over ledges and lips, so the texture never smears
    for (let j = 0; j < rows; j++) {
      const k = i * rows + j;
      const { p, out, u, t, jut, max, burnt } = at(i, j);
      const x = p.x,
        y = p.y,
        z = p.z;
      const ledge = beds(y + 1.5 * rough(x / 40, 1, z / 40, 2));
      const lumps = rough(x / 13, y / 22, z / 13, 4);
      const cleft = smooth(noise(x / 8.5 + 3, y / 70, z / 8.5), 0.62, 0.85);
      let push = jut * (1.25 * ledge + 3.4 * lumps - 3.2 * cleft);
      if (max !== undefined) push = Math.min(push, max);
      pos.set([x + out.x * push, y, z + out.z * push], k * 3);
      climb = j
        ? climb +
          Math.hypot(
            pos[k * 3]! - pos[k * 3 - 3]!,
            y - pos[k * 3 - 2]!,
            pos[k * 3 + 2]! - pos[k * 3 - 1]!,
          )
        : y;
      uv.set([u / 13, climb / 13], k * 2);
      stripe(y, x, z, c);
      // Baked shade: less sky low down and back in the clefts, bright along the ledges' edges.
      const shade =
        mix(0.66, 1, smooth(t, -0.05, 0.75)) *
        (1 - 0.42 * cleft * Math.min(1, jut)) *
        (1 + 0.16 * Math.max(-1, Math.min(1, lumps * 1.6 + ledge * 0.4)));
      if (burnt) c.lerp(new THREE.Color(0.95, 0.62, 0.48), burnt);
      col.set([c.r * shade, c.g * shade, c.b * shade], k * 3);
      if (i === cols >> 1 && j === rows >> 1) facing = { a: k, out: out.clone() };
    }
  }
  const idx: number[] = [];
  const P = (k: number) => V(pos[k * 3]!, pos[k * 3 + 1]!, pos[k * 3 + 2]!);
  const { a, out } = facing!;
  const flip =
    P(a + rows - (a + rows >= n ? 2 * rows : 0))
      .sub(P(a))
      .multiplyScalar(a + rows >= n ? -1 : 1)
      .cross(P(a + 1).sub(P(a)))
      .dot(out) < 0;
  for (let i = 0; i < cols - 1; i++)
    for (let j = 0; j < rows - 1; j++) {
      if (skip?.(i, j)) continue;
      const q = i * rows + j,
        r = q + rows;
      if (flip) idx.push(q, q + 1, r, r, q + 1, r + 1);
      else idx.push(q, r, q + 1, r, r + 1, q + 1);
    }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  g.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
  g.setAttribute('color', new THREE.BufferAttribute(col, 3));
  g.setIndex(idx);
  g.computeVertexNormals();
  return g;
}

const rock = (scene: THREE.Object3D, g: THREE.BufferGeometry, cast = false): THREE.Mesh => {
  const m = new THREE.Mesh(g, cliffRock());
  m.castShadow = cast;
  m.receiveShadow = true;
  scene.add(m);
  return m;
};

export function dressCanyons(ctx: DressContext): void {
  const { scene, track, terrain } = ctx;
  const S = shapeOf(track);
  const roll = dice(77);
  const keeper = roadKeeper(track);

  /** The furthest a wall may stand from the centre line (see Shape.room). */
  const inner = (s: number, side: number): number => {
    const r = Math.min(...[-3, 0, 3].map((d) => S.room(s + d, side)));
    return r > 60 ? Infinity : r;
  };

  const wall = (c: Canyon, side: number, from: number, to: number) => {
    const STEP = 3.2,
      ROWS = 20,
      LIP = 3;
    const cols = Math.max(2, Math.round((to - from) / STEP) + 1);
    return rockSheet(cols, ROWS + LIP, (i, j) => {
      const s = from + ((to - from) * i) / (cols - 1);
      const f = track.frameAtS(s);
      const w = S.canyonAt(Math.min(c.s1 - 0.01, Math.max(c.s0, s)), side)!;
      const l = Math.hypot(f.right.x, f.right.z);
      const rx = f.right.x / l,
        rz = f.right.z / l;
      const row = Math.min(j, ROWS - 1),
        t = row / (ROWS - 1);
      const crest = 3.5 * rough(s / 17, side * 11, 0, 3) * smooth(w.height + w.foot, 4, 20);
      const lean = w.height * 0.07 * t;
      const back = [0, 5, 16][Math.max(0, j - ROWS + 1)] ?? 16;
      const lat = Math.min(f.width / 2 + w.gap + lean + back, inner(s, side));
      const down = 2.5 + w.foot;
      const h = -down + t * (w.height + crest + down) - (back ? back * 0.12 : 0);
      return {
        p: V(f.pos.x + rx * side * lat, f.pos.y + h, f.pos.z + rz * side * lat),
        out: V(-rx * side, 0, -rz * side),
        u: s,
        t: Math.max(t, (h + w.foot) / 60),
        jut: (back > 5 ? 0 : 1) * smooth(w.height + w.foot, 3, 16),
        max: Math.max(0, Math.min(w.gap + lean, lat - f.width / 2) - 1.7),
      };
    });
  };

  const butts: THREE.Matrix4[][] = [[], [], []];
  const boulders: THREE.Matrix4[][] = [[], [], []];
  for (const c of S.canyons) {
    for (const side of [-1, 1]) {
      const n = Math.ceil((c.s1 - c.s0) / 130);
      for (let k = 0; k < n; k++)
        rock(scene, wall(c, side, mix(c.s0, c.s1, k / n), mix(c.s0, c.s1, (k + 1) / n)));
      // Sculpted buttresses standing out of the wall, and what has fallen off it.
      for (let s = c.s0 + 40; s < c.s1 - 25; s += 26 + roll() * 34) {
        const w = S.canyonAt(s, side)!;
        const f = track.frameAtS(s);
        if (w.height < 20 || w.foot > 3 || inner(s, side) < 45) continue;
        const size = (w.height / 46) * (0.6 + roll() * 0.34);
        const wide = Math.min(1.25, 0.55 + w.gap / 14) * (0.85 + roll() * 0.3);
        const front = 6.5 * wide;
        const lat = f.width / 2 + Math.max(w.gap, 1.6 + front);
        const p = off(f, side * lat, 0);
        if (!keeper.clear(p.x, p.z, 3, 1)) continue;
        // The models' faces point to local +Z in the game.
        const turn = Math.atan2(-f.right.x * side, -f.right.z * side) + (roll() - 0.5) * 0.3;
        butts[Math.floor(roll() * 3)]!.push(
          put(V(p.x, f.pos.y - 3, p.z), turn, V(wide, size, wide)),
        );
      }
      for (let s = c.s0 + 12; s < c.s1 - 8; s += 7 + roll() * 16) {
        const w = S.canyonAt(s, side)!;
        if (w.foot > 3) continue;
        const f = track.frameAtS(s);
        const r = 0.5 + roll() * roll() * 2.2;
        const lat = f.width / 2 + 1.5 + r + roll() * Math.max(0, w.gap - 2 * r);
        const p = off(f, side * lat, 0);
        if (!keeper.clear(p.x, p.z, r, 0.8)) continue;
        boulders[Math.floor(roll() * 3)]!.push(
          put(V(p.x, terrain.height(p.x, p.z) + r * 0.15, p.z), roll() * 6.3, r),
        );
      }
    }
  }

  // Boulders and lone towers of rock out on the open land.
  const spires: THREE.Matrix4[][] = [[], []];
  const regions = track.def.regions!;
  const regionAt = (s: number) => [...regions].reverse().find((r) => s >= r[1])?.[0] ?? '';
  for (let k = 0; k < 520; k++) {
    const x = mix(terrain.min.x - 220, terrain.max.x + 220, roll()),
      z = mix(terrain.min.z - 220, terrain.max.z + 220, roll());
    const { d, s } = terrain.nearest(x, z);
    const tall = k % 5 === 0;
    const r = tall ? 7 : 0.8 + roll() * roll() * 5;
    if (d < r + (tall ? 26 : 5) || S.mineNear(x, z).d < 60 || !keeper.clear(x, z, r, 5)) continue;
    const id = regionAt(s);
    if ((id === 'flats' || id === 'grandstand') && d < 130 && (tall || roll() < 0.7)) continue;
    if (tall) {
      const size = 0.7 + roll() * 1.1;
      spires[k % 2]!.push(
        put(
          V(x, terrain.height(x, z) - 2, z),
          roll() * 6.3,
          V(size, size * (0.8 + roll() * 0.5), size),
        ),
      );
    } else boulders[k % 3]!.push(put(V(x, terrain.height(x, z) + r * 0.1, z), roll() * 6.3, r));
  }
  const tint = (dark: number) => {
    const c = new THREE.Color();
    return (i: number) => {
      const k = dark * (0.85 + 0.35 * noise(i * 3.7, 2));
      return c.setRGB(k * 1.75, k * (1.38 + 0.12 * noise(i, 5)), k * 1.14);
    };
  };
  butts.forEach((l, i) =>
    many(scene, modelGeometry('verdigris', `butt_${i}`), cliffRock(), l, {
      cast: false,
      tint: tint(0.78),
    }),
  );
  boulders.forEach((l, i) =>
    many(scene, modelGeometry('verdigris', `boulder_${i}`), cliffRock(), l, { tint: tint(0.95) }),
  );
  spires.forEach((l, i) =>
    many(scene, modelGeometry('verdigris', `spire_${i}`), cliffRock(), l, { tint: tint(1) }),
  );

  // Natural bridges overhead, where the canyons are deepest.
  const m = track.def.marks!;
  const arches = new Parts();
  for (const [s, h, r] of [
    [m.ribbonSlot! + 95, 24, 4],
    [m.ribbonSlot! + 262, 22, 3.6],
    [m.hairpin2! + 92, 25, 3.4],
    [m.narrows! + 60, 27, 4.4],
    [m.narrows! + 220, 22, 3.6],
    [m.crystalWalls! + 62, 25, 4],
    [m.crystalHairpin! + 160, 23, 3.8],
    [m.crystalHairpin! + 300, 27, 4.4],
  ] as [number, number, number][]) {
    // (Not where it would come down on another stretch of the road.)
    if (Math.min(S.room(s, -1), S.room(s, 1)) < 26) continue;
    const f = track.frameAtS(s);
    const end = (side: number) => {
      const w = S.canyonAt(s, side)!;
      return V(f.pos.x, f.pos.y + Math.min(h, w.height * 0.72), f.pos.z).add(
        V(f.right.x, 0, f.right.z).multiplyScalar(side * (f.width / 2 + w.gap + 8)),
      );
    };
    const a = end(-1),
      b = end(1);
    const mid = a
      .clone()
      .lerp(b, 0.45)
      .add(V(0, 5, 0));
    const curve = new THREE.CatmullRomCurve3([
      a,
      a
        .clone()
        .lerp(mid, 0.55)
        .add(V(0, 1.6, 0)),
      mid,
      b,
    ]);
    const g = new THREE.TubeGeometry(curve, 22, r, 12);
    const p = g.attributes.position!,
      nor = g.attributes.normal!;
    const col = new Float32Array(p.count * 3);
    const c = new THREE.Color();
    for (let i = 0; i < p.count; i++) {
      const u = Math.abs((i / p.count) * 2 - 1);
      const [x, y, z] = [p.getX(i), p.getY(i), p.getZ(i)];
      const k = r * (0.35 * rough(x / 5, y / 5, z / 5, 4) + 0.7 * u * u * u);
      p.setXYZ(i, x + nor.getX(i) * k, y + nor.getY(i) * k * 0.8, z + nor.getZ(i) * k);
      stripe(y, x, z, c).multiplyScalar(0.62 + 0.38 * nor.getY(i));
      col.set([c.r, c.g, c.b], i * 3);
    }
    g.setAttribute('color', new THREE.BufferAttribute(col, 3));
    g.computeVertexNormals();
    arches.add(cliffRock(), metres(g, 13));
  }
  arches.into(scene, { cast: false });

  // The cliffs under the two great leaps.
  S.drops.forEach((d, which) => {
    const span = d.half + 55;
    const cols = Math.round((span * 2) / 4) + 1,
      ROWS = 18;
    const lip = track.frameAtS(track.def.gaps![which ? 3 : 1]![0]);
    const place = (u: number, v: number) =>
      V(d.x + d.tx * u - d.tz * v, 0, d.z + d.tz * u + d.tx * v);
    rock(
      scene,
      rockSheet(cols, ROWS + 1, (i, j) => {
        const v = mix(-span, span, i / (cols - 1));
        const back = place(-7, v),
          foot = place(16, v);
        const under = Math.abs(v) < lip.width / 2 + 5;
        const top = under ? lip.pos.y - 1.4 : terrain.height(back.x, back.z) + 0.6;
        const low = Math.min(terrain.height(foot.x, foot.z), top) - 3;
        const t = Math.min(1, j / (ROWS - 1));
        const p = place(j === ROWS ? -4 : 9.5 - 2 * t + 5 * rough(v / 50, 4 + which, 0, 3), v);
        p.y = mix(low, top, t) - (j === ROWS ? (under ? 4 : 1.6) : 0);
        // Long mineral stains where the Dry Falls once ran.
        const fell = which
          ? smooth(noise(v / 3.2, t * 0.7, 6), 0.45, 0.8) * (1 - smooth(Math.abs(v), 26, 60))
          : 0;
        return {
          p,
          out: V(d.tx, 0, d.tz),
          u: v,
          t: t * 0.8 + 0.12,
          jut: under ? 0.35 * (1 - t) : 1.25 * (1 - smooth(t, 0.93, 1) * 0.6),
          burnt: fell * (0.35 + 0.5 * t),
        };
      }),
      true,
    );
  });
}
