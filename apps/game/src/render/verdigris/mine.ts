import * as THREE from 'three';
import { LITE } from '../lite.ts';
import { MAT } from '../modelKit.ts';
import type { DressContext } from '../themes.ts';
import { off } from '../trackMesh.ts';
import * as tex from '../textures.ts';
import { cliffRock, rockSheet } from './canyon.ts';
import { type Hook, Parts, V, along, many, metres, put } from './kit.ts';
import { colourMap, surface } from './materials.ts';
import { mix, noise, rough, shapeOf, smooth } from './shape.ts';

/**
 * The Blackvein: an old crystal mine, nearly dark. The only light is a lamp hung every so often
 * and the crystals glowing violet in the seams, and all of it is painted into the rock when the map
 * is built (no real lights: each would slow down everything else drawn).
 */

interface Lamp {
  p: THREE.Vector3;
  c: THREE.Color;
  power: number;
}

export function dressMine(ctx: DressContext): Hook {
  const { scene, track, terrain } = ctx;
  const S = shapeOf(track);
  const [t0, t1] = S.mine;
  const mouth = (s: number) => Math.min(smooth(s, t0 - 2, t0 + 26), 1 - smooth(s, t1 - 26, t1 + 2));
  const half = (s: number, side: number) =>
    Math.min(mix(9.2, 9.6 + 4.2 * noise(s / 23, side * 5 + 8), mouth(s)), S.room(s, side) - 1.6);
  const roof = (s: number) => mix(9.5, 8.2 + 7 * noise(s / 41, 3) ** 2, mouth(s));

  // ---- Props every so often, a lamp on every third.
  const lamps: Lamp[] = [];
  const frames: number[] = [];
  const amber = new THREE.Color(1.0, 0.5, 0.16),
    violet = new THREE.Color(0.55, 0.3, 1.0);
  let k = 0;
  for (let s = t0 + 9; s < t1 - 4; s += 15.5, k++) {
    frames.push(s);
    if (k % 3 !== 1) continue;
    const side = k % 2 ? 1 : -1;
    const f = track.frameAtS(s);
    const p = off(f, side * (f.width / 2 + 1.1), 4.6);
    lamps.push({ p: V(p.x, p.y, p.z), c: amber, power: 1 });
  }
  const seams: { p: THREE.Vector3; s: number; side: number }[] = [];
  for (let s = t0 + 38; s < t1 - 20; s += 31) {
    const side = noise(s, 1) > 0.5 ? 1 : -1;
    const f = track.frameAtS(s);
    const p = off(f, side * (half(s, side) - 0.7), 0.6 + 2.4 * noise(s, 2));
    seams.push({ p: V(p.x, p.y, p.z), s, side });
    lamps.push({ p: V(p.x, p.y, p.z), c: violet, power: 0.38 });
  }
  const lightAt = (p: THREE.Vector3, n: THREE.Vector3, out: THREE.Color): THREE.Color => {
    out.setRGB(0.028, 0.03, 0.034);
    const to = V(0, 0, 0);
    for (const l of lamps) {
      const d2 = to.copy(l.p).sub(p).lengthSq();
      if (d2 > 900) continue;
      const facing = Math.max(0.12, to.normalize().dot(n));
      const a = (l.power * facing * 1.9) / (1 + d2 / 14);
      out.r += l.c.r * a;
      out.g += l.c.g * a;
      out.b += l.c.b * a;
    }
    return out;
  };

  // ---- The rock itself, in stretches so what's out of sight isn't drawn.
  const caveMat = new THREE.MeshBasicMaterial({
    map: colourMap('cave'),
    vertexColors: true,
    side: THREE.DoubleSide,
  });
  const ARC = 15;
  const ring = (s: number, j: number): THREE.Vector3 => {
    const f = track.frameAtS(s);
    const side = j < ARC / 2 ? -1 : 1;
    const l = Math.hypot(f.right.x, f.right.z);
    let lat: number, h: number;
    if (j === 0 || j === ARC) {
      lat = side * (f.width / 2 + 0.9);
      h = -0.45;
    } else {
      const a = ((j - 1) / (ARC - 2)) * Math.PI;
      lat = -Math.sign(Math.cos(a)) * Math.abs(Math.cos(a)) ** 0.7 * half(s, side);
      h = -0.7 + Math.sin(a) ** 0.8 * roof(s);
    }
    const p = V(
      f.pos.x + (f.right.x / l) * lat,
      f.pos.y + h + (j === 0 || j === ARC ? (f.right.y / l) * lat : 0),
      f.pos.z + (f.right.z / l) * lat,
    );
    if (j > 1 && j < ARC - 1) {
      // Lumpy, but never into the road's space.
      const out = V((f.right.x / l) * lat, h * 0.8, (f.right.z / l) * lat).normalize();
      const bump = 1.5 * rough(p.x / 5.5, p.y / 5.5, p.z / 5.5, 4) + 0.5;
      p.addScaledVector(out, Math.max(-0.7, bump));
    }
    return p;
  };
  const STEP = 1.9;
  const count = Math.ceil((t1 - t0 + 6) / STEP);
  for (let from = 0; from < count; from += 40) {
    const to = Math.min(count, from + 40);
    const g = new THREE.BufferGeometry();
    const pos: number[] = [],
      uv: number[] = [],
      idx: number[] = [];
    for (let i = from; i <= to; i++) {
      const s = t0 - 3 + i * STEP;
      for (let j = 0; j <= ARC; j++) {
        const p = ring(s, j);
        pos.push(p.x, p.y, p.z);
        uv.push(j / 3.1, s / 8);
        if (i < to && j < ARC) {
          const q = (i - from) * (ARC + 1) + j;
          idx.push(q, q + 1, q + ARC + 1, q + ARC + 1, q + 1, q + ARC + 2);
        }
      }
    }
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
    g.setIndex(idx);
    g.computeVertexNormals();
    const col = new Float32Array(pos.length);
    const nor = g.attributes.normal!;
    const p = V(0, 0, 0),
      n = V(0, 0, 0),
      c = new THREE.Color();
    for (let i = 0; i < nor.count; i++) {
      p.fromArray(pos, i * 3);
      const s = t0 - 3 + (from + Math.floor(i / (ARC + 1))) * STEP;
      const f = track.frameAtS(s);
      n.fromBufferAttribute(nor as THREE.BufferAttribute, i);
      if (n.dot(V(f.pos.x - p.x, f.pos.y + 3 - p.y, f.pos.z - p.z)) < 0) n.negate();
      lightAt(p, n, c);
      // Daylight reaching in at both ends.
      const day = Math.max(1 - (s - t0) / 34, 1 - (t1 - s) / 34, 0) ** 2 * 0.8;
      const seam = smooth(noise(p.x / 7, p.y / 2.2, p.z / 7), 0.78, 0.86) * 0.16;
      col.set(
        [c.r + day + seam * 0.55, c.g + day * 0.88 + seam * 0.3, c.b + day * 0.74 + seam],
        i * 3,
      );
    }
    g.setAttribute('color', new THREE.BufferAttribute(col, 3));
    scene.add(new THREE.Mesh(g, caveMat));
  }

  // ---- Timber props across the tunnel, lit by the same lamps.
  const timber = new THREE.MeshBasicMaterial({ map: colourMap('deck') });
  const beams: THREE.Matrix4[] = [];
  const tints: THREE.Color[] = [];
  for (const s of frames) {
    const f = track.frameAtS(s);
    const w = f.width / 2 + 0.75;
    const turn = along(ctx, s);
    const H = 6.6;
    const beam = (lat: number, h: number, size: THREE.Vector3, lean = 0) => {
      const o = off(f, lat, h);
      const p = V(o.x, o.y, o.z);
      beams.push(put(p, turn, size, [0, lean]));
      const c = lightAt(p, V(0, 0, 1), new THREE.Color());
      const day = Math.max(1 - (s - t0) / 34, 1 - (t1 - s) / 34, 0) ** 2 * 0.6;
      tints.push(c.multiplyScalar(2.2).addScalar(day));
    };
    for (const side of [-1, 1]) {
      beam(side * w, H / 2 - 0.4, V(0.45, H + 0.8, 0.45), side * 0.05);
      beam(side * (w - 1.3), H - 0.9, V(0.3, 3.4, 0.3), -side * 0.85);
    }
    beam(0, H + 0.1, V(w * 2 + 1.4, 0.55, 0.5));
  }
  many(scene, metres(new THREE.BoxGeometry(1, 1, 1), 1.4), timber, beams, {
    cast: false,
    tint: (i) => tints[i]!,
  });

  // ---- Lamps, their glow, and the pools of light they throw on the road.
  const hung = lamps.filter((l) => l.c === amber);
  const cage = MAT.glow(0xffa040, 2.6);
  many(
    scene,
    new THREE.CylinderGeometry(0.16, 0.2, 0.5, 8),
    cage,
    hung.map((l) => put(l.p)),
    { cast: false },
  );
  const halo = (color: number, size: number, opacity: number, at: THREE.Vector3[]) => {
    const g = new THREE.BufferGeometry().setFromPoints(at);
    const pts = new THREE.Points(
      g,
      new THREE.PointsMaterial({
        map: tex.softDot(),
        color,
        size,
        transparent: true,
        opacity,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
      }),
    );
    scene.add(pts);
  };
  halo(
    0xff9040,
    7,
    0.4,
    hung.map((l) => l.p),
  );
  halo(
    0x9a6cff,
    5,
    0.22,
    seams.map((l) => l.p),
  );
  const pool = new THREE.MeshBasicMaterial({
    map: tex.softDot(),
    color: 0xffb27a,
    transparent: true,
    opacity: 0.2,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    polygonOffset: true,
    polygonOffsetFactor: -2,
  });
  const pools = new Parts();
  for (let i = 0, s = 0; i < frames.length; i++) {
    if (i % 3 !== 1) continue;
    s = frames[i]!;
    const side = i % 2 ? 1 : -1;
    // Follows the road's own surface, so it neither floats nor sinks.
    const N = 8;
    const pos: number[] = [],
      uv: number[] = [],
      idx: number[] = [];
    for (let a = 0; a <= N; a++)
      for (let b = 0; b <= 4; b++) {
        const f = track.frameAtS(s - 11 + (22 * a) / N);
        const lat = mix(-f.width / 2 + 0.1, f.width / 2 - 0.1, b / 4);
        const p = off(f, lat, 0.05);
        pos.push(p.x, p.y, p.z);
        uv.push(0.5 + (lat - side * 4) / 22, a / N);
        if (a < N && b < 4) {
          const q = a * 5 + b;
          idx.push(q, q + 5, q + 1, q + 1, q + 5, q + 6);
        }
      }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
    g.setIndex(idx);
    g.computeVertexNormals();
    pools.add(pool, g);
  }
  pool.side = THREE.DoubleSide;
  pools.into(scene, { cast: false, receive: false });

  // ---- Chips of ore set along the edges: all you have to read the next bend by.
  const studs: THREE.Matrix4[] = [];
  for (let s = t0 + 4; s < t1 - 2; s += 6.5) {
    const f = track.frameAtS(s);
    for (const side of [-1, 1]) {
      const p = off(f, side * (f.width / 2 + 0.05), 0.82);
      studs.push(put(V(p.x, p.y, p.z), along(ctx, s), V(0.09, 0.09, 0.34)));
    }
  }
  many(scene, new THREE.OctahedronGeometry(1, 0), MAT.glow(0x9a6cff, 0.85), studs, {
    cast: false,
  });

  // ---- Crystals in the seams.
  const crystals: THREE.Matrix4[] = [];
  for (const c of seams)
    for (let i = 0; i < 6; i++) {
      const j = (n: number) => noise(c.s + i * 3.1, n) - 0.5;
      crystals.push(
        put(
          V(c.p.x + j(4) * 2, c.p.y + j(5) * 1.6, c.p.z + j(6) * 2),
          i * 1.3,
          V(0.16, 0.5 + 0.7 * noise(i, c.s), 0.16),
          [j(7) * 2, j(8) * 2],
        ),
      );
    }
  many(scene, new THREE.OctahedronGeometry(1, 0), MAT.glow(0x9a6cff, 0.9), crystals, {
    cast: false,
  });

  // ---- The mountain over it: a roof across the trench, and a cliff at each mouth.
  const cols = Math.ceil((t1 - t0) / 5) + 1;
  const LATS = [-32, -20, -9, 0, 9, 20, 32];
  const top = rockSheet(cols, LATS.length, (i, j) => {
    const f = track.frameAtS(mix(t0 + 1, t1 - 1, i / (cols - 1)));
    const l = Math.hypot(f.right.x, f.right.z);
    const p = V(f.pos.x + (f.right.x / l) * LATS[j]!, 0, f.pos.z + (f.right.z / l) * LATS[j]!);
    p.y = S.massif(p.x, p.z, f.pos.y) - (Math.abs(LATS[j]!) > 30 ? 3 : 0);
    return { p, out: V(0, 1, 0), u: i * 5, t: 1, jut: 0 };
  });
  const lid = new THREE.Mesh(top, cliffRock());
  lid.receiveShadow = true;
  scene.add(lid);
  for (const [s, dir] of [
    [t0, 1],
    [t1, -1],
  ] as const) {
    const f = track.frameAtS(s);
    const l = Math.hypot(f.tan.x, f.tan.z);
    const tx = f.tan.x / l,
      tz = f.tan.z / l;
    const place = (u: number, v: number) =>
      V(f.pos.x + tx * u * dir - tz * v, 0, f.pos.z + tz * u * dir + tx * v);
    const vs: number[] = [];
    for (let v = -118; v < -18; v += 5) vs.push(v);
    for (let v = -18; v <= 18; v += 1.5) vs.push(v);
    for (let v = 23; v <= 118; v += 5) vs.push(v);
    const hs: number[] = [];
    for (let h = 0; h <= 13.5; h += 1.35) hs.push(h);
    const LOW = hs.length,
      ROWS = LOW + 14;
    const open = (v: number, h: number) =>
      Math.abs(v) < 9.3 && h < 9.6 - Math.max(0, Math.abs(v) - 5) * 0.8;
    const height = (j: number, tall: number) =>
      j < LOW ? hs[j]! : mix(13.5, tall, (j - LOW + 1) / (ROWS - LOW));
    const sheet = rockSheet(
      vs.length,
      ROWS,
      (i, j) => {
        const v = vs[i]!;
        const behind = place(15, v);
        const ground =
          Math.abs(v) < 26
            ? S.massif(behind.x, behind.z, f.pos.y)
            : terrain.height(behind.x, behind.z);
        const front = place(-4, v);
        const drop =
          Math.abs(v) < 12 ? 0 : Math.min(0, terrain.height(front.x, front.z) - f.pos.y - 2);
        const tall = Math.max(ground - f.pos.y + 1.5, 14);
        const h = height(j, tall);
        const p = place(-1.2 + 0.05 * h, v);
        p.y = f.pos.y + (j === 0 ? drop - 1 : h);
        const nearDoor = smooth(Math.hypot(v, Math.max(0, h - 5)), 10, 20);
        return {
          p,
          out: V(-tx * dir, 0, -tz * dir),
          u: v,
          t: 0.15 + h / 45,
          jut: nearDoor * 1.3,
          max: 6,
        };
      },
      (i, j) => j < LOW - 1 && open((vs[i]! + vs[i + 1]!) / 2, (hs[j]! + (hs[j + 1] ?? 13.5)) / 2),
    );
    const face = new THREE.Mesh(sheet, cliffRock());
    face.receiveShadow = true;
    scene.add(face);

    // The pithead: a heavy timber doorway with the mine's name on it.
    const parts = new Parts();
    const wood = surface('deck');
    const iron = surface('rust', { metalness: 0.3 });
    const turn = along(ctx, s);
    const at = (lat: number, h: number) => {
      const p = place(-2.6, lat);
      p.y = f.pos.y + h;
      return p;
    };
    for (const side of [-1, 1]) {
      parts.box(wood, 1.3, 11.5, 1.3, put(at(side * 9.2, -1.5), turn), 2.4);
      parts.box(iron, 1.5, 0.5, 1.5, put(at(side * 9.2, 3), turn), 2);
      parts.box(iron, 1.5, 0.5, 1.5, put(at(side * 9.2, 7.5), turn), 2);
      parts.box(
        wood,
        0.7,
        6.4,
        0.7,
        put(at(side * 6.4, 9.2), turn, 1, [0, side * 0.95 * dir]),
        2.4,
      );
    }
    parts.box(wood, 22, 1.5, 1.5, put(at(0, 9.8), turn), 2.4);
    parts.box(wood, 19, 0.9, 1.1, put(at(0, 12.2), turn), 2.4);
    parts.into(scene);
    if (dir > 0) {
      const sign = new THREE.Mesh(
        new THREE.PlaneGeometry(11, 2.2),
        new THREE.MeshStandardMaterial({
          map: tex.decal(
            (x, w, h) => {
              x.fillStyle = '#2b2119';
              x.fillRect(0, 0, w, h);
              x.strokeStyle = '#b5793f';
              x.lineWidth = 6;
              x.strokeRect(10, 10, w - 20, h - 20);
              x.fillStyle = '#ffcf8a';
              x.font = 'bold 66px Georgia, serif';
              x.textAlign = 'center';
              x.textBaseline = 'middle';
              x.fillText('BLACKVEIN  ·  Nº 1', w / 2, h / 2 + 4);
            },
            640,
            128,
          ),
          roughness: 0.8,
          emissive: 0x33244f,
          emissiveIntensity: 0.6,
        }),
      );
      const p = place(-3.5, 0);
      p.y = f.pos.y + 11.6;
      sign.position.copy(p);
      sign.rotation.y = turn;
      scene.add(sign);
    }
  }

  // ---- Drips of light: dust hanging round the lamps.
  if (LITE) return () => {};
  const motes: THREE.Vector3[] = [];
  for (const l of hung)
    for (let i = 0; i < 26; i++)
      motes.push(
        V(
          l.p.x + (noise(i, l.p.x) - 0.5) * 11,
          l.p.y + (noise(i, l.p.z, 4) - 0.6) * 6,
          l.p.z + (noise(i, l.p.x, 9) - 0.5) * 11,
        ),
      );
  const dust = new THREE.Points(
    new THREE.BufferGeometry().setFromPoints(motes),
    new THREE.PointsMaterial({
      map: tex.softDot(),
      color: 0xffb070,
      size: 0.13,
      transparent: true,
      opacity: 0.7,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    }),
  );
  scene.add(dust);
  return (t) => {
    dust.position.set(Math.sin(t * 0.23) * 0.7, Math.sin(t * 0.31) * 0.4, Math.cos(t * 0.19) * 0.7);
  };
}
