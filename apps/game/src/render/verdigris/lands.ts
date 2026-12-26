import * as THREE from 'three';
import type { Frame } from '@epic/sim';
import { MAT } from '../modelKit.ts';
import { roadKeeper } from '../middleEarth/keepClear.ts';
import { modelGeometry } from '../rigged.ts';
import type { DressContext } from '../themes.ts';
import * as tex from '../textures.ts';
import { neg, off, sweep, tv } from '../trackMesh.ts';
import { type Hook, Parts, V, along, beside, dice, many, metres, put } from './kit.ts';
import { surface } from './materials.ts';
import { mix, noise, shapeOf, smooth } from './shape.ts';
import { skysail } from './skysail.ts';

/** What stands in each land of Verdigris Run: the harbour town, the shell, the wrecks... */

export function dressLands(ctx: DressContext): Hook {
  const hooks = [windwharf(ctx), mirrorPan(ctx)];
  nautilus(ctx);
  glassField(ctx);
  aqueduct(ctx);
  hooks.push(sunmirrors(ctx));
  hullgrave(ctx);
  return (t, dt) => hooks.forEach((h) => h(t, dt));
}

const SAILS = [0xd8573a, 0xe8b04a, 0x8a3f5c, 0xe9dfc8, 0x3d4f86, 0xb8452f];
const cloth = (c: number) =>
  new THREE.MeshStandardMaterial({ color: c, roughness: 0.9, side: THREE.DoubleSide });
const copper = () =>
  new THREE.MeshStandardMaterial({ color: 0x8a5a38, roughness: 0.7, metalness: 0.3 });

/** A triangle of sail between three points, bellied by the wind. */
function sail(
  a: THREE.Vector3,
  b: THREE.Vector3,
  c: THREE.Vector3,
  belly: number,
): THREE.BufferGeometry {
  const N = 6;
  const n = b.clone().sub(a).cross(c.clone().sub(a)).normalize();
  const pos: number[] = [],
    uv: number[] = [],
    idx: number[] = [];
  const at = (i: number, j: number) => {
    const u = i / N,
      v = j / N;
    const p = a
      .clone()
      .multiplyScalar(1 - u - v)
      .addScaledVector(b, u)
      .addScaledVector(c, v);
    return p.addScaledVector(n, belly * 27 * u * v * (1 - u - v) * 0.6 + belly * 0.5 * u * v);
  };
  const id = (i: number, j: number) => (i * (2 * N + 3 - i)) / 2 + j;
  for (let i = 0; i <= N; i++)
    for (let j = 0; j <= N - i; j++) {
      const p = at(i, j);
      pos.push(p.x, p.y, p.z);
      uv.push(i / N, j / N);
      if (i + j < N) {
        idx.push(id(i, j), id(i + 1, j), id(i, j + 1));
        if (i + j < N - 1) idx.push(id(i + 1, j), id(i + 1, j + 1), id(i, j + 1));
      }
    }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.setIndex(idx);
  g.computeVertexNormals();
  return g;
}

/** A pole between two points. */
function pole(
  a: THREE.Vector3,
  b: THREE.Vector3,
  r0: number,
  r1 = r0,
  sides = 7,
): THREE.BufferGeometry {
  const d = b.clone().sub(a);
  const g = new THREE.CylinderGeometry(r1, r0, d.length(), sides).translate(0, d.length() / 2, 0);
  return g.applyMatrix4(
    new THREE.Matrix4().compose(
      a,
      new THREE.Quaternion().setFromUnitVectors(V(0, 1, 0), d.normalize()),
      V(1, 1, 1),
    ),
  );
}

// ---------------------------------------------------------------- the start gate

/** Two crossed ship's masts, a copper beam and the map's name. */
export function gate(f: Frame): THREE.Object3D {
  const g = new THREE.Group();
  const parts = new Parts();
  const wood = surface('deck');
  const bronze = copper();
  const w = f.width / 2 + 2.6;
  const local = (x: number, y: number, z = 0) => V(x, y, z);
  for (const s of [-1, 1]) {
    parts.add(
      wood,
      metres(pole(local(s * (w + 1.5), -3), local(s * (w - 0.6), 17), 0.75, 0.4, 10), 3),
    );
    parts.add(
      wood,
      metres(pole(local(s * (w + 5), -3, 1), local(s * (w - 1), 11), 0.4, 0.3, 8), 3),
    );
    parts.add(
      bronze,
      new THREE.TorusGeometry(0.85, 0.16, 8, 18).rotateX(Math.PI / 2),
      put(local(s * (w + 0.7), 4)),
    );
    parts.add(bronze, new THREE.SphereGeometry(0.7, 14, 10), put(local(s * (w - 0.6), 17.3)));
    parts.add(
      cloth(SAILS[s > 0 ? 0 : 2]!),
      sail(
        local(s * (w - 0.4), 16, 0.3),
        local(s * (w + 9), 5, 1.5),
        local(s * (w + 1), 5.4, 0.3),
        1.2,
      ),
    );
  }
  parts.add(bronze, new THREE.BoxGeometry(w * 2 + 1.6, 0.4, 0.8), put(local(0, 11.6)));
  parts.add(bronze, new THREE.BoxGeometry(w * 2 + 1.6, 0.4, 0.8), put(local(0, 8.2)));
  parts.into(g);
  const name = tex.decal(
    (x, W, H) => {
      const bg = x.createLinearGradient(0, 0, 0, H);
      bg.addColorStop(0, '#6b2f1e');
      bg.addColorStop(1, '#43190f');
      x.fillStyle = bg;
      x.fillRect(0, 0, W, H);
      x.strokeStyle = '#e7b867';
      x.lineWidth = 7;
      x.strokeRect(12, 12, W - 24, H - 24);
      x.fillStyle = '#f6e3bb';
      x.font = 'bold 96px Georgia, serif';
      x.textAlign = 'center';
      x.textBaseline = 'middle';
      x.fillText('VERDIGRIS  RUN', W / 2, H / 2 + 6);
    },
    1024,
    160,
  );
  const board = new THREE.MeshStandardMaterial({ map: name, roughness: 0.6 });
  const sign = new THREE.Mesh(new THREE.BoxGeometry(w * 2 - 1.6, 3.1, 0.3), [
    bronze,
    bronze,
    bronze,
    bronze,
    board,
    board,
  ]);
  sign.position.set(0, 9.9, 0);
  g.add(sign);
  g.position.copy(tv(f.pos));
  g.quaternion.setFromRotationMatrix(
    new THREE.Matrix4().makeBasis(tv(f.right), tv(f.up), tv(neg(f.tan))),
  );
  return g;
}

// ---------------------------------------------------------------- Windwharf

function windwharf(ctx: DressContext): Hook {
  const { scene, track, terrain } = ctx;
  const roll = dice(5);
  const keeper = roadKeeper(track);
  const L = track.length;
  const wood = surface('deck');
  const pale = surface('deck', { color: 0xd8c6a4 });
  const bronze = copper();
  const sails = SAILS.map(cloth);
  const windows = MAT.glow(0xffc46a, 0.9);

  // Wharves both sides of the road, on piles, with the town crowded on them.
  for (const side of [-1, 1]) {
    const town = new Parts();
    for (let s = -52; s < 250; s += 13) {
      const at = (s + L) % L;
      const f = track.frameAtS(at);
      const turn = along(ctx, at);
      const crowd = s > -10 && s < 60;
      const lat = side * (f.width / 2 + (crowd ? 17 : 11 + 4 * noise(s, side)));
      const p = off(f, lat, 0);
      if (!keeper.clear(p.x, p.z, 8, 1.5)) continue;
      const y = f.pos.y + 0.5;
      town.box(wood, 13, 0.5, 13.4, put(V(p.x, y - 0.5, p.z), turn), 3);
      const ground = terrain.height(p.x, p.z) - 2;
      for (const [a, b] of [
        [-5, -5],
        [5, -5],
        [5, 5],
        [-5, 5],
      ] as const) {
        const q = V(a, 0, b).applyAxisAngle(V(0, 1, 0), turn);
        const tall = roll() < 0.35 ? 2.4 : 0;
        town.add(
          wood,
          metres(
            pole(V(p.x + q.x, ground, p.z + q.z), V(p.x + q.x, y + tall, p.z + q.z), 0.38, 0.34),
            2,
          ),
        );
      }
      if (crowd) continue;
      // A house: timber box, sail-cloth awning, weathered copper roof.
      const w = 5.5 + roll() * 3,
        d = 5.5 + roll() * 3,
        h = 4 + roll() * 6;
      const hp = V(p.x, y, p.z);
      town.box(roll() < 0.5 ? wood : pale, w, h, d, put(hp, turn), 3);
      const roofGeo = new THREE.CylinderGeometry(0.1, 0.74, 1, 4, 1).rotateY(Math.PI / 4);
      town.add(
        roll() < 0.6 ? bronze : sails[Math.floor(roll() * 6)]!,
        roofGeo,
        put(V(hp.x, y + h + 1.3, hp.z), turn, V(w + 1.2, 2.6, d + 1.2)),
      );
      const out = V(-side, 0, 0).applyAxisAngle(V(0, 1, 0), turn);
      const fw = V(0, 0, 1).applyAxisAngle(V(0, 1, 0), turn);
      for (let k = 0; k < 4; k++) {
        if (roll() < 0.35) continue;
        const q = hp
          .clone()
          .addScaledVector(out, w / 2 + 0.03)
          .addScaledVector(fw, (k % 2 ? 1 : -1) * d * 0.24);
        q.y = y + 1.6 + (k > 1 ? 2.8 : 0);
        if (q.y > y + h - 1) continue;
        town.add(
          windows,
          new THREE.PlaneGeometry(0.9, 1.2).rotateY((-side * Math.PI) / 2),
          put(q, turn),
        );
      }
      const a0 = hp
        .clone()
        .addScaledVector(out, w / 2)
        .addScaledVector(fw, -d / 2)
        .setY(y + 3.4);
      const a1 = hp
        .clone()
        .addScaledVector(out, w / 2)
        .addScaledVector(fw, d / 2)
        .setY(y + 3.4);
      const a2 = hp
        .clone()
        .addScaledVector(out, w / 2 + 2.6)
        .setY(y + 2.5);
      town.add(sails[Math.floor(roll() * 6)]!, sail(a0, a1, a2, 0.25));
      // Here and there a mast with a pennant.
      if (roll() < 0.6) {
        const m = hp.clone().addScaledVector(fw, d / 2 + 1);
        const top = y + 13 + roll() * 9;
        town.add(wood, pole(m, m.clone().setY(top), 0.22, 0.12));
        town.add(
          sails[Math.floor(roll() * 6)]!,
          sail(
            m.clone().setY(top),
            m.clone().setY(top - 2),
            m
              .clone()
              .addScaledVector(fw, 5)
              .setY(top - 1.2),
            0.5,
          ),
        );
      }
    }
    town.into(scene);

    // Stands full of people on the start straight, under striped awnings.
    const stand = new Parts();
    const people = new THREE.MeshStandardMaterial({ map: tex.crowd(), roughness: 0.9 });
    for (let k = 0; k < 4; k++) {
      const s = 2 + k * 15;
      const f = track.frameAtS(s);
      const turn = along(ctx, s) + (side > 0 ? -Math.PI / 2 : Math.PI / 2);
      for (let r = 0; r < 6; r++) {
        const p = tv(off(f, side * (f.width / 2 + 7.5 + r * 1.7), 0.5 + r * 1.05));
        if (!keeper.clear(p.x, p.z, 2, 1)) continue;
        stand.box(wood, 14, 1.05, 1.7, put(p.clone().add(V(0, -1.05, 0)), turn), 3);
        stand.add(
          people,
          new THREE.PlaneGeometry(14, 1.5),
          put(p.clone().add(V(0, 0.75, 0)), turn),
        );
      }
      const a = tv(off(track.frameAtS(s - 7), side * (f.width / 2 + 5.5), 9));
      const b = tv(off(track.frameAtS(s + 7), side * (f.width / 2 + 5.5), 9));
      const c = tv(off(track.frameAtS(s + 7), side * (f.width / 2 + 18), 12));
      const e = tv(off(track.frameAtS(s - 7), side * (f.width / 2 + 18), 12));
      stand
        .add(sails[(k * 2) % 6]!, sail(a, b, c, 0.4))
        .add(sails[(k * 2 + 3) % 6]!, sail(a, c, e, 0.4));
      for (const q of [a, c]) stand.add(wood, pole(q.clone().add(V(0, -11, 0)), q, 0.2));
    }
    stand.into(scene);
  }

  // Bunting across the road between the houses.
  const flags = new Parts();
  for (const s of [38, 74, 128, 160, 205]) {
    const f = track.frameAtS(s);
    const a = tv(off(f, -f.width / 2 - 5, 11)),
      b = tv(off(f, f.width / 2 + 5, 11));
    const line = new THREE.CatmullRomCurve3([
      a,
      a
        .clone()
        .lerp(b, 0.5)
        .add(V(0, -2, 0)),
      b,
    ]);
    flags.add(wood, new THREE.TubeGeometry(line, 12, 0.05, 4));
    for (const p of [a, b]) flags.add(wood, pole(p.clone().add(V(0, -14, 0)), p, 0.2));
    for (let k = 1; k < 16; k++) {
      const p = line.getPoint(k / 16);
      const q = line.getPoint(k / 16 + 0.035);
      flags.add(
        sails[k % 6]!,
        sail(
          p,
          q,
          p
            .clone()
            .lerp(q, 0.5)
            .add(V(0, -1.3, 0)),
          0,
        ),
      );
    }
  }
  flags.into(scene, { cast: false });

  // The skysail crew, circling over the harbour until someone needs catching.
  const crew = Array.from({ length: 5 }, (_, i) => {
    const s = skysail();
    s.group.scale.setScalar(2.2);
    scene.add(s.group);
    return { ...s, i };
  });
  const mid = track.frameAtS(110).pos;
  return (t) => {
    for (const c of crew) {
      const a = t * (0.1 + c.i * 0.012) + c.i * 1.7,
        r = 60 + c.i * 17;
      c.group.position.set(
        mid.x + Math.cos(a) * r,
        mid.y + 30 + c.i * 5 + Math.sin(t * 0.4 + c.i) * 3,
        mid.z + Math.sin(a) * r,
      );
      c.group.rotation.set(0, -a + Math.PI, 0.25, 'YXZ');
      c.flap(t + c.i);
    }
  };
}

// ---------------------------------------------------------------- Mirror Pan

function mirrorPan(ctx: DressContext): Hook {
  const { scene, track, terrain } = ctx;
  const roll = dice(31);
  const keeper = roadKeeper(track);
  const m = track.def.marks!;
  // Heaps of raked salt either side.
  const heaps: THREE.Matrix4[] = [];
  for (let k = 0; k < 60; k++) {
    const s = mix(m.mirrorPan! + 20, m.ribbonSlot! - 90, roll());
    const lat = (roll() < 0.5 ? -1 : 1) * (18 + roll() * 120);
    const p = beside(ctx, s, lat);
    const r = 2 + roll() * 3;
    if (!keeper.clear(p.x, p.z, r, 3)) continue;
    heaps.push(put(p.add(V(0, -0.3, 0)), 0, V(r, r * 0.75, r)));
  }
  many(
    scene,
    new THREE.ConeGeometry(1, 1, 14, 3).translate(0, 0.5, 0),
    surface('salt', { color: 0xe6c49a }),
    heaps,
  );
  // Tall marker flags down the straight: something for the speed to rush past.
  const posts: THREE.Matrix4[] = [];
  const flags: THREE.Matrix4[] = [];
  for (let s = m.mirrorPan! + 30; s < m.ribbonSlot! - 20; s += 22)
    for (const side of [-1, 1]) {
      const p = beside(ctx, s, side * (track.frameAtS(s).width / 2 + 2.4));
      if (!keeper.clear(p.x, p.z, 0.3, 1)) continue;
      posts.push(put(p));
      flags.push(put(p.clone().add(V(0, 5.1, 0)), along(ctx, s)));
    }
  many(
    scene,
    new THREE.CylinderGeometry(0.07, 0.11, 6.4, 6).translate(0, 3, 0),
    surface('deck'),
    posts,
  );
  const tint = new THREE.Color();
  many(scene, sail(V(0, 1, 0), V(0, -0.9, 0), V(0.3, 0.1, 3), 0.3), cloth(0xffffff), flags, {
    cast: false,
    tint: (i) => tint.setHex(SAILS[(i >> 1) % 6]!),
  });
  // Land-yachts out for a sail on the salt.
  const yachts = Array.from({ length: 4 }, (_, i) => {
    const y = landYacht(SAILS[i]!);
    y.scale.setScalar(1.7);
    scene.add(y);
    return y;
  });
  const c = track.frameAtS(m.panKicker!);
  return (t) => {
    yachts.forEach((y, i) => {
      const a = t * 0.13 + i * 1.57;
      const side = i % 2 ? 1 : -1;
      const p = off(c, side * (105 + Math.cos(a) * 42), 0);
      const q = V(p.x + c.tan.x * Math.sin(a) * 150, 0, p.z + c.tan.z * Math.sin(a) * 150);
      const dx = q.x - y.position.x,
        dz = q.z - y.position.z;
      if (Math.hypot(dx, dz) > 1e-4) y.rotation.y = Math.atan2(-dx, -dz);
      y.position.set(q.x, terrain.height(q.x, q.z), q.z);
    });
  };
}

/** A three-wheeled land-yacht, about 5 m long, facing -Z. */
export function landYacht(colour: number): THREE.Group {
  const g = new THREE.Group();
  const parts = new Parts();
  const wood = surface('deck');
  const iron = MAT.paint(0x3a3634, 0.6, 0.5);
  parts.add(
    wood,
    metres(
      new THREE.CylinderGeometry(0.75, 0.32, 4.6, 8, 1).rotateX(Math.PI / 2).scale(1, 0.55, 1),
      2,
    ),
    put(V(0, 1, 0)),
  );
  parts.box(wood, 4.6, 0.14, 0.4, put(V(0, 0.85, 1.2)), 2);
  parts.add(wood, pole(V(0, 1, -0.4), V(0, 7.4, 0.1), 0.12, 0.07));
  parts.add(wood, pole(V(0, 1.9, -0.3), V(0, 2.1, 3.4), 0.07));
  parts.add(cloth(colour), sail(V(0, 7.2, 0.05), V(0, 2, -0.2), V(0, 2.2, 3.3), 0.7));
  parts.add(cloth(0xe9dfc8), sail(V(0, 6.6, 0), V(0, 1.6, -2.6), V(0, 1.8, -0.6), 0.4));
  for (const [x, z] of [
    [-2.2, 1.2],
    [2.2, 1.2],
    [0, -2.1],
  ] as const) {
    parts.add(
      iron,
      new THREE.TorusGeometry(0.62, 0.09, 8, 20).rotateY(Math.PI / 2),
      put(V(x, 0.7, z)),
    );
    for (let k = 0; k < 3; k++)
      parts.add(
        iron,
        new THREE.BoxGeometry(0.05, 1.2, 0.06).rotateX((k * Math.PI) / 3),
        put(V(x, 0.7, z)),
      );
  }
  parts.into(g);
  return g;
}

// ---------------------------------------------------------------- The Nautilus

/** A fossil shell the size of a cathedral, its last turn the loop the road runs round inside. */
function nautilus(ctx: DressContext): void {
  const { scene, track } = ctx;
  const m = track.def.marks!;
  const s0 = m.loop! - 6,
    s1 = m.glassField! - 48;
  const pearl = new THREE.MeshStandardMaterial({
    vertexColors: true,
    roughness: 0.32,
    metalness: 0.12,
    side: THREE.DoubleSide,
    envMapIntensity: 1.3,
  });
  const grow = (s: number) => {
    const u = (s - s0) / (s1 - s0);
    return smooth(u, 0, 0.12) * (1 - 0.55 * smooth(u, 0.8, 1)) * (0.75 + 0.5 * u);
  };
  // The shell cups the road from outside: thickest under it, curling up past both edges.
  const N = 30;
  const shell = sweep(track, s0, s1, 1.5, 8, (f, s) => {
    const k = grow(s);
    const rib = 1 + 0.05 * Math.sin(s * 1.55);
    const out = [];
    for (let i = 0; i <= N; i++) {
      const a = (i / N) * 2 - 1; // -1 left lip, 0 underneath, 1 right lip
      const lat =
        Math.sign(a) *
        Math.sin(Math.min(1, Math.abs(a) * 1.25) * Math.PI * 0.5) *
        (f.width / 2 + 1.7 + 4.2 * k) *
        rib;
      const h =
        -1.7 -
        5 * k * rib * Math.cos(Math.min(1, Math.abs(a) * 1.15) * Math.PI * 0.5) +
        Math.max(0, Math.abs(a) - 0.72) * 26 * k;
      const p = off(f, lat, h);
      const n = V(f.right.x * a, f.right.y * a, f.right.z * a)
        .add(V(-f.up.x, -f.up.y, -f.up.z).multiplyScalar(1 - Math.abs(a) * 0.8))
        .normalize();
      out.push({ p, n: { x: n.x, y: n.y, z: n.z }, u: i / N });
    }
    return out;
  });
  const uv = shell.attributes.uv!;
  const col = new Float32Array(uv.count * 3);
  const c = new THREE.Color();
  const cream = new THREE.Color(0xf1e2c8),
    flame = new THREE.Color(0xb5562f),
    pearly = new THREE.Color(0xf0c9b4);
  for (let i = 0; i < uv.count; i++) {
    const u = uv.getX(i),
      s = uv.getY(i) * 8;
    // Flame stripes reaching in from the back of the shell, mother-of-pearl at the lips.
    const back = 1 - Math.abs(u * 2 - 1);
    const flameAt = smooth(
      Math.sin(s * 0.39 + 1.4 * Math.sin(u * 9)) * 0.5 + back * 0.9,
      0.62,
      0.86,
    );
    c.copy(cream)
      .lerp(flame, flameAt * 0.9)
      .lerp(pearly, smooth(1 - back, 0.72, 1) * 0.7);
    c.multiplyScalar(0.78 + 0.22 * Math.sin(s * 1.55 + 1.5));
    col.set([c.r, c.g, c.b], i * 3);
  }
  shell.setAttribute('color', new THREE.BufferAttribute(col, 3));
  shell.computeVertexNormals();
  const mesh = new THREE.Mesh(shell, pearl);
  mesh.castShadow = mesh.receiveShadow = true;
  scene.add(mesh);

  // The older turns of the shell, spiralling in at the hub (between the two sides of the loop).
  const a = track.frameAtS(m.loop!),
    turns: { p: THREE.Vector3; r: number }[] = [];
  const f = track.frameAtS(m.loop! + 2);
  const centre = V(0, 0, 0);
  let count = 0;
  for (let s = m.loop!; s < m.loop! + Math.PI * 2 * 26; s += 4) {
    centre.add(tv(track.frameAtS(s).pos));
    count++;
  }
  centre.multiplyScalar(1 / count);
  const T = tv(a.tan),
    R = tv(f.right);
  // Its mouth stands in the sand between the way in and the way out.
  for (const [back, below, r] of [
    [9, 29, 4.2],
    [7.5, 22, 3.7],
    [4.6, 15.5, 3.6],
  ] as const)
    turns.push({
      p: centre
        .clone()
        .addScaledVector(T, -back)
        .add(V(0, -below, 0)),
      r,
    });
  for (let k = 0; k <= 90; k++) {
    const th = (k / 90) * Math.PI * 4.4;
    const r = 13.5 * Math.exp(-0.17 * th);
    turns.push({
      p: centre
        .clone()
        .addScaledVector(T, Math.sin(th) * r * 0.86)
        .addScaledVector(V(0, 1, 0), -Math.cos(th) * r * 0.86)
        .addScaledVector(R, 0),
      r: r * 0.3,
    });
  }
  const curve = new THREE.CatmullRomCurve3(turns.map((t) => t.p));
  const hub = new THREE.TubeGeometry(curve, 150, 1, 14);
  const hp = hub.attributes.position!,
    hn = hub.attributes.normal!;
  const hc = new Float32Array(hp.count * 3);
  for (let i = 0; i < hp.count; i++) {
    const at = Math.floor(i / 15) / 150;
    const r = turns[Math.min(93, Math.round(at * 93))]!.r * (1 + 0.05 * Math.sin(at * 190)) - 1;
    hp.setXYZ(
      i,
      hp.getX(i) + hn.getX(i) * r,
      hp.getY(i) + hn.getY(i) * r,
      hp.getZ(i) + hn.getZ(i) * r,
    );
    c.copy(cream).lerp(flame, smooth(Math.sin(at * 95), 0.1, 0.6) * 0.75);
    hc.set([c.r, c.g, c.b], i * 3);
  }
  hub.setAttribute('color', new THREE.BufferAttribute(hc, 3));
  hub.computeVertexNormals();
  const inner = new THREE.Mesh(hub, pearl);
  inner.castShadow = true;
  scene.add(inner);
}

// ---------------------------------------------------------------- Glass Field

/** Sand fused by a thousand years of lightning. */
export const glassMaterial = (): THREE.MeshStandardMaterial =>
  (fused ??= new THREE.MeshStandardMaterial({
    color: 0xa8642e,
    roughness: 0.12,
    metalness: 0.7,
    emissive: 0x3a1806,
    emissiveIntensity: 0.5,
    envMapIntensity: 1.8,
    flatShading: true,
  }));
let fused: THREE.MeshStandardMaterial | null = null;
export function shardGeometry(): THREE.BufferGeometry {
  const g = new THREE.CylinderGeometry(0.16, 0.5, 1, 6, 4).translate(0, 0.5, 0);
  const p = g.attributes.position!;
  for (let i = 0; i < p.count; i++) {
    const y = p.getY(i);
    const k =
      1 + 0.35 * (noise(Math.round(y * 4), Math.atan2(p.getZ(i), p.getX(i)) * 1.2 + 9) - 0.5);
    p.setXYZ(
      i,
      p.getX(i) * k + y * y * 0.12,
      y + (y > 0.99 ? 0.12 * p.getX(i) * 4 : 0),
      p.getZ(i) * k,
    );
  }
  g.computeVertexNormals();
  return g;
}

function glassField(ctx: DressContext): void {
  const { scene, track } = ctx;
  const roll = dice(91);
  const keeper = roadKeeper(track);
  const m = track.def.marks!;
  const spots: THREE.Matrix4[] = [];
  for (let k = 0; k < 170; k++) {
    const s = mix(m.glassField! + 6, m.aqueduct! - 110, roll());
    const lat = (roll() < 0.5 ? -1 : 1) * (14 + roll() * roll() * 95);
    const p = beside(ctx, s, lat, -0.6);
    const h = 3 + roll() * roll() * 19;
    if (!keeper.clear(p.x, p.z, h * 0.2 + 2, 2.5)) continue;
    // Each a cluster: one tall shard and a few leaning off it.
    for (let j = 0; j < 4; j++) {
      const hh = h * (j ? 0.3 + roll() * 0.4 : 1),
        w = hh * (0.2 + roll() * 0.1) + 0.5;
      spots.push(
        put(
          p.clone().add(V((roll() - 0.5) * 2.4, 0, (roll() - 0.5) * 2.4)),
          roll() * 6.3,
          V(w, hh, w),
          j ? [(roll() - 0.5) * 1.1, (roll() - 0.5) * 1.1] : [0, 0],
        ),
      );
    }
  }
  many(scene, shardGeometry(), glassMaterial(), spots);
}

// ---------------------------------------------------------------- The Aqueduct

function aqueduct(ctx: DressContext): void {
  const { scene, track, terrain } = ctx;
  const S = shapeOf(track);
  const stone = new THREE.MeshStandardMaterial({
    map: tex.stoneBlocks(),
    color: 0xe2cda6,
    roughness: 0.95,
  });
  const parts = new Parts();
  const [b0, b1] = S.bridge;
  const gap = track.def.gaps![2]!;
  const SPAN = 14;
  const n = Math.round((b1 - b0) / SPAN);
  for (let i = 0; i <= n; i++) {
    const s = mix(b0 + 1, b1 - 1, i / n);
    if (s > gap[0] - 3 && s < gap[1] + 3) continue;
    const f = track.frameAtS(s);
    const turn = along(ctx, s);
    const foot = terrain.height(f.pos.x, f.pos.z) - 4;
    const top = f.pos.y - 0.9;
    // Two tiers of arches between the piers, all in one block with holes.
    parts.box(stone, f.width + 1.2, top - foot, 3.2, put(V(f.pos.x, foot, f.pos.z), turn), 5);
    parts.box(stone, f.width + 2.4, 1, 4.4, put(V(f.pos.x, top - 9, f.pos.z), turn), 5);
    const next = mix(b0 + 1, b1 - 1, (i + 1) / n);
    if (i === n || (next > gap[0] - 3 && next < gap[1] + 3)) continue;
    const g = track.frameAtS(next);
    const a = tv(f.pos),
      b = tv(g.pos);
    const len = Math.hypot(b.x - a.x, b.z - a.z);
    const arch = new THREE.Shape();
    const r = len / 2 - 1.6;
    arch
      .moveTo(-len / 2, 0)
      .lineTo(len / 2, 0)
      .lineTo(len / 2, -r - 1.2)
      .lineTo(r, -r - 1.2);
    arch.absarc(0, -r - 1.2, r, 0, Math.PI, false);
    arch.lineTo(-len / 2, -r - 1.2);
    const geo = new THREE.ExtrudeGeometry(arch, {
      depth: f.width + 0.6,
      bevelEnabled: false,
      curveSegments: 12,
    });
    geo.translate(0, 0, -(f.width + 0.6) / 2);
    const mid = a.clone().lerp(b, 0.5);
    mid.y = Math.min(a.y, b.y) - 0.8;
    parts.add(stone, metres(geo, 5), put(mid, Math.atan2(-(b.z - a.z), b.x - a.x)));
  }
  parts.into(scene);
}

// ---------------------------------------------------------------- Sunmirrors

function sunmirrors(ctx: DressContext): Hook {
  const { scene, track } = ctx;
  const keeper = roadKeeper(track);
  const roll = dice(12);
  const m = track.def.marks!;
  // The tower stands in the crook of the hairpin.
  const h0 = track.frameAtS(m.towerHairpin! + 36);
  const c = off(h0, h0.width / 2 + 23, 0);
  const base = V(c.x, ctx.terrain.height(c.x, c.z) - 2, c.z);
  const parts = new Parts();
  const stone = new THREE.MeshStandardMaterial({
    map: tex.stoneBlocks(),
    color: 0xecd9b0,
    roughness: 0.9,
  });
  const bronze = copper();
  const H = 52;
  const lathe = new THREE.LatheGeometry(
    (
      [
        [7.5, 0],
        [7, 3],
        [5.2, 5],
        [3.9, 20],
        [3.3, 38],
        [3.3, 40],
        [5, 42],
        [5, 43.4],
        [2.6, 43.6],
        [2.4, H],
      ] as const
    ).map(([r, y]) => new THREE.Vector2(r, y)),
    20,
  );
  const luv = lathe.attributes.uv!;
  for (let i = 0; i < luv.count; i++) luv.setXY(i, luv.getX(i) * 6, luv.getY(i) * 11);
  parts.add(stone, lathe, put(base));
  for (const y of [6, 21, 39])
    parts.add(
      bronze,
      new THREE.TorusGeometry(y === 6 ? 5.2 : y === 21 ? 4 : 3.5, 0.32, 8, 28).rotateX(Math.PI / 2),
      put(base.clone().add(V(0, y, 0))),
    );
  for (let k = 0; k < 4; k++)
    parts.add(
      bronze,
      new THREE.TorusGeometry(4.4, 0.22, 8, 40).rotateY((k * Math.PI) / 4),
      put(base.clone().add(V(0, H + 3, 0))),
    );
  parts.into(scene);
  const orb = new THREE.Mesh(new THREE.SphereGeometry(3, 24, 16), MAT.glow(0xffd98a, 2.6));
  orb.position.copy(base).add(V(0, H + 3, 0));
  scene.add(orb);
  const halo = new THREE.Sprite(
    new THREE.SpriteMaterial({
      map: tex.softDot(),
      color: 0xffcf80,
      transparent: true,
      opacity: 0.55,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    }),
  );
  halo.scale.setScalar(34);
  halo.position.copy(orb.position);
  scene.add(halo);

  // Mirrors by the dozen, every one turned to throw the sun at it.
  const dishes: THREE.Matrix4[] = [],
    posts: THREE.Matrix4[] = [];
  for (let k = 0; k < 240; k++) {
    const s = mix(m.sunmirrors!, m.dryFalls! - 20, roll());
    const side = roll() < 0.5 ? -1 : 1;
    const p = beside(ctx, s, side * (15 + roll() * 85));
    if (!keeper.clear(p.x, p.z, 3.2, 2.5) || p.distanceTo(base) < 13) continue;
    const size = 0.8 + roll() * 0.7;
    const head = p.clone().add(V(0, 3.6 * size, 0));
    const to = orb.position
      .clone()
      .sub(head)
      .normalize()
      .add(V(0.5, 0.62, -0.35))
      .normalize();
    const q = new THREE.Quaternion().setFromUnitVectors(V(0, 0, 1), to);
    dishes.push(new THREE.Matrix4().compose(head, q, V(size, size, size)));
    posts.push(put(p, 0, size));
  }
  const dish = new THREE.CylinderGeometry(3, 3, 0.14, 4).rotateX(Math.PI / 2).rotateZ(Math.PI / 4);
  many(
    scene,
    dish,
    new THREE.MeshStandardMaterial({
      // Pale and only half a mirror: a clear one shows blue sky, and looks like a pool.
      color: 0xfff0d4,
      roughness: 0.25,
      metalness: 0.3,
      envMapIntensity: 2.2,
    }),
    dishes,
  );
  many(scene, new THREE.TorusGeometry(3, 0.13, 6, 4).rotateZ(Math.PI / 4), bronze, dishes, {
    cast: false,
  });
  many(scene, new THREE.CylinderGeometry(0.14, 0.3, 4, 6).translate(0, 1.6, 0), bronze, posts);
  return (t) => {
    halo.scale.setScalar(33 + Math.sin(t * 1.7) * 2);
  };
}

// ---------------------------------------------------------------- Hullgrave

function hullgrave(ctx: DressContext): void {
  const { scene, track, terrain } = ctx;
  const roll = dice(44);
  const keeper = roadKeeper(track);
  const m = track.def.marks!;
  const hulls: THREE.Matrix4[] = [];
  const spots: { x: number; z: number; r: number }[] = [];
  // Big ones close to the road first, then whatever fits further out.
  for (let k = 0; k < 150 && hulls.length < 17; k++) {
    const s = mix(m.hullgrave! + 40, m.harbourRise! + 40, roll());
    const size = k < 60 ? 0.8 + roll() * 0.5 : 0.45 + roll() * 0.6;
    const lat = (roll() < 0.5 ? -1 : 1) * (15 + 14 * size + roll() * (k < 60 ? 16 : 110));
    const p = beside(ctx, s, lat);
    const turn = along(ctx, s) + (roll() - 0.5) * 1.1;
    // Clear all along the hull, not just its middle.
    const dir = V(0, 0, 1).applyAxisAngle(V(0, 1, 0), turn);
    if (
      ![-24, -12, 0, 12, 24].every((u) =>
        keeper.clear(p.x + dir.x * u * size, p.z + dir.z * u * size, 8 * size, 1.5),
      )
    )
      continue;
    if (spots.some((q) => Math.hypot(q.x - p.x, q.z - p.z) < 30 * (size + q.r))) continue;
    spots.push({ x: p.x, z: p.z, r: size });
    // Set by the lowest ground it covers, so no end hangs in the air over a slope.
    const low = Math.min(
      ...[-20, -10, 0, 10, 20].flatMap((u) =>
        [-4, 0, 4].map((v) =>
          terrain.height(
            p.x + (dir.x * u + dir.z * v) * size,
            p.z + (dir.z * u - dir.x * v) * size,
          ),
        ),
      ),
    );
    hulls.push(
      put(p.setY(low + 3 * size), turn, size, [(roll() - 0.5) * 0.2, (roll() - 0.5) * 0.6]),
    );
  }
  const rusty = surface('rust', {
    vertexColors: true,
    side: THREE.DoubleSide,
    metalness: 0.25,
    color: 0xffffff,
  });
  const tint = new THREE.Color();
  many(scene, modelGeometry('verdigris', 'wreck'), rusty, hulls, {
    tint: (i) => tint.setHex([0xffffff, 0xf0d8c0, 0xffd8bc][i % 3]!).multiplyScalar(1.7),
  });
  // Mooring posts and loose chain between them.
  const bits = new Parts();
  const iron = surface('rust', { metalness: 0.25 });
  for (let s = m.hullgrave! + 20; s < m.harbourRise! + 110; s += 31) {
    const side = Math.round(s / 31) % 2 ? 1 : -1;
    const f = track.frameAtS(s);
    const p = beside(ctx, s, side * (f.width / 2 + 3), -1);
    if (!keeper.clear(p.x, p.z, 0.6, 1)) continue;
    bits.add(iron, metres(pole(p, p.clone().add(V(0, 3.4, 0)), 0.55, 0.45, 10), 3));
    bits.add(
      iron,
      metres(new THREE.CylinderGeometry(0.75, 0.75, 0.4, 10), 3),
      put(p.clone().add(V(0, 3.5, 0))),
    );
  }
  bits.into(scene);
}
