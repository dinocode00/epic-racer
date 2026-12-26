import * as THREE from 'three';
import type { Frame } from '@epic/sim';
import { LITE } from '../lite.ts';
import { MAT } from '../modelKit.ts';
import type { DressContext } from '../themes.ts';
import * as tex from '../textures.ts';
import { neg, off, tv } from '../trackMesh.ts';
import { AMBER, CITRINE, Crystals, ROSE, VIOLET } from './crystals.ts';
import { type Hook, Parts, V, along, dice, metres, pole, put } from './kit.ts';
import { surface } from './materials.ts';
import { BigScreen } from './screen.ts';

/** The start of Verdigris Run: the gate, the racing stands and their crowd, the big screen. */

const steel = () => MAT.paint(0x4a3b38, 0.55, 0.55);
const checks = (nx: number, ny: number): THREE.CanvasTexture =>
  tex.decal(
    (x, w, h) => {
      for (let i = 0; i < nx; i++)
        for (let j = 0; j < ny; j++) {
          x.fillStyle = (i + j) % 2 ? '#1d1416' : '#f6ead8';
          x.fillRect((i * w) / nx, (j * h) / ny, w / nx + 1, h / ny + 1);
        }
    },
    512,
    Math.round((512 * ny) / nx),
  );

/** A square lattice girder between two points. */
function girder(parts: Parts, mat: THREE.Material, a: THREE.Vector3, b: THREE.Vector3, w = 1.2) {
  const d = b.clone().sub(a);
  const len = d.length();
  d.normalize();
  const side = V(-d.z, 0, d.x);
  if (side.lengthSq() < 0.01) side.set(1, 0, 0);
  side.normalize();
  const up = side.clone().cross(d);
  const corner = (p: THREE.Vector3, i: number) =>
    p
      .clone()
      .addScaledVector(side, (i & 1 ? 1 : -1) * w * 0.5)
      .addScaledVector(up, (i & 2 ? 1 : -1) * w * 0.5);
  for (let i = 0; i < 4; i++) parts.add(mat, pole(corner(a, i), corner(b, i), 0.1, 0.1, 5));
  const n = Math.max(1, Math.round(len / (w * 1.6)));
  for (let k = 0; k < n; k++) {
    const p = a.clone().addScaledVector(d, (k / n) * len),
      q = a.clone().addScaledVector(d, ((k + 1) / n) * len);
    for (const [i, j] of [
      [0, 1],
      [2, 3],
      [0, 2],
      [1, 3],
    ] as const)
      parts.add(mat, pole(corner(p, k % 2 ? i : j), corner(q, k % 2 ? j : i), 0.06, 0.06, 4));
  }
}

/** The start gate: two pillars of rock with crystals breaking out of them, and the map's name. */
export function gate(f: Frame): THREE.Object3D {
  const g = new THREE.Group();
  const parts = new Parts();
  const rock = surface('salt', { color: 0xd89a6e });
  const w = f.width / 2 + 3.4;
  const crystals = new Crystals();
  const roll = dice(8);
  for (const s of [-1, 1]) {
    // A stack of slabs, each turned a little.
    let y = -3;
    for (let k = 0; k < 8; k++) {
      const h = 2.2 + roll() * 0.9,
        r = 2.05 - k * 0.09 + roll() * 0.25;
      parts.add(
        rock,
        metres(new THREE.CylinderGeometry(r * 0.94, r, h, 7).translate(0, h / 2, 0), 5),
        put(V(s * (w + 0.4), y, 0), roll() * 6),
      );
      y += h - 0.05;
    }
    for (let k = 0; k < 7; k++) {
      const a = roll() * 6.3;
      crystals.point(
        0,
        V(s * (w + 0.8), -0.4 + roll() * 1.4, 0),
        V(s * (0.35 + roll() * 0.7), 0.9, Math.sin(a) * 0.9),
        2.5 + roll() * 3.4,
        0.8 + roll() * 0.6,
        [AMBER, CITRINE, ROSE][k % 3]!,
      );
    }
    crystals.point(0, V(s * (w + 0.4), y - 1, 0), V(-s * 0.1, 1, 0), 5.5, 1.7, AMBER);
    crystals.point(0, V(s * (w + 0.9), y - 1, 0.4), V(s * 0.6, 1, 0.3), 3.4, 1.1, ROSE);
    crystals.point(0, V(s * (w + 0.4), y - 1, -0.4), V(s * 0.2, 1, -0.6), 3, 1, CITRINE);
  }
  girder(parts, steel(), V(-w, 12.6, 0), V(w, 12.6, 0));
  girder(parts, steel(), V(-w, 16.6, 0), V(w, 16.6, 0));
  parts.into(g);
  crystals.into(g);
  const name = tex.decal(
    (x, W, H) => {
      const bg = x.createLinearGradient(0, 0, 0, H);
      bg.addColorStop(0, '#5a1f3a');
      bg.addColorStop(1, '#2c0d20');
      x.fillStyle = bg;
      x.fillRect(0, 0, W, H);
      for (let i = 0; i < 8; i++)
        for (let j = 0; j < 8; j++) {
          x.fillStyle = (i + j) % 2 ? '#1d1416' : '#f6ead8';
          x.fillRect(i * 20, j * 20, 20, 20);
          x.fillRect(W - 160 + i * 20, j * 20, 20, 20);
        }
      x.fillStyle = '#ffd58a';
      x.font = 'bold 92px "Arial Black", Arial, sans-serif';
      x.textAlign = 'center';
      x.textBaseline = 'middle';
      x.fillText('VERDIGRIS RUN', W / 2, H / 2 + 5, W - 370);
    },
    1024,
    160,
  );
  const iron = steel();
  const board = new THREE.MeshStandardMaterial({
    map: name,
    roughness: 0.6,
    emissive: 0xffffff,
    emissiveMap: name,
    emissiveIntensity: 0.25,
  });
  const sign = new THREE.Mesh(new THREE.BoxGeometry(w * 2 - 2.2, 3.1, 0.3), [
    iron,
    iron,
    iron,
    iron,
    board,
    board,
  ]);
  sign.position.set(0, 14.6, 0);
  g.add(sign);
  g.position.copy(tv(f.pos));
  g.quaternion.setFromRotationMatrix(
    new THREE.Matrix4().makeBasis(tv(f.right), tv(f.up), tv(neg(f.tan))),
  );
  return g;
}

/** Somebody in the crowd, standing at the origin with their arms down (54 triangles). */
function fan(): THREE.BufferGeometry {
  const pos: number[] = [],
    nor: number[] = [],
    part: number[] = [],
    arm: number[] = [];
  const add = (geo: THREE.BufferGeometry, isSkin: number, side: number) => {
    const g = geo.index ? geo.toNonIndexed() : geo;
    pos.push(...(g.attributes.position!.array as Float32Array));
    nor.push(...(g.attributes.normal!.array as Float32Array));
    for (let i = 0; i < g.attributes.position!.count; i++) {
      part.push(isSkin);
      arm.push(side);
    }
  };
  add(
    new THREE.CylinderGeometry(0.25, 0.17, 0.85, 5, 1, true)
      .scale(1, 1, 0.62)
      .translate(0, 0.62, 0),
    0,
    0,
  );
  add(new THREE.IcosahedronGeometry(0.17, 0).translate(0, 1.24, 0), 1, 0);
  for (const s of [-1, 1])
    add(new THREE.BoxGeometry(0.1, 0.56, 0.1).translate(s * 0.3, 0.74, 0), 1, s);
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
  g.setAttribute('part', new THREE.Float32BufferAttribute(part, 1));
  g.setAttribute('arm', new THREE.Float32BufferAttribute(arm, 1));
  return g;
}

/** The crowd jumps, claps its arms over its head and sends waves along the stands (in the shader). */
function fanMaterial(time: { value: number }): THREE.MeshLambertMaterial {
  const m = new THREE.MeshLambertMaterial();
  m.onBeforeCompile = (sh) => {
    sh.uniforms.uT = time;
    sh.vertexShader = sh.vertexShader
      .replace(
        '#include <common>',
        `#include <common>
        attribute float part;
        attribute float arm;
        attribute vec3 skin;
        attribute vec2 mood;
        uniform float uT;`,
      )
      .replace(
        '#include <color_vertex>',
        `#include <color_vertex>
        vColor.rgb = mix(vColor.rgb, skin, part);`,
      )
      .replace(
        '#include <begin_vertex>',
        `#include <begin_vertex>
        float beat = uT * (6.0 + 3.0 * mood.x) + mood.x * 40.0;
        float wave = pow(max(0.0, sin(mood.y * 0.045 - uT * 1.7)), 6.0);
        float cheer = max(wave, smoothstep(0.1, 0.5, sin(uT * 0.55 + mood.x * 50.0)));
        if (arm != 0.0) {
          vec2 q = transformed.xy - vec2(arm * 0.27, 0.98);
          float a = arm * mix(0.25, 2.65 + 0.3 * sin(beat * 1.3), cheer);
          transformed.xy = vec2(arm * 0.27, 0.98) + vec2(cos(a) * q.x - sin(a) * q.y, sin(a) * q.x + cos(a) * q.y);
        }
        transformed.x += 0.06 * sin(beat * 0.5) * transformed.y;
        transformed.y += cheer * 0.3 * abs(sin(beat * 0.5));`,
      );
  };
  m.customProgramCacheKey = () => 'fans';
  return m;
}

const SHIRTS = [
  0xe8433a, 0xf5a318, 0xf6ead8, 0x8a4be0, 0xe0508c, 0xff7a2e, 0xffd45a, 0x5a2a4a, 0xc23a5a,
  0xf0f0f0,
];
const SKINS = [0xf2c9a0, 0xd9a273, 0xb47a50, 0x8d5a3c, 0x5e3a28];

/** How far the stands run, before and after the line, and where the screen hangs. */
const FROM = -62,
  TO = 92,
  SCREEN = 101;
const ROWS = 11,
  RISE = 0.72,
  DEEP = 1.25;

export function grandstand(ctx: DressContext): Hook {
  const { scene, track } = ctx;
  const roll = dice(5);
  const L = track.length;
  const at = (s: number) => track.frameAtS((s + L) % L);
  const time = { value: 0 };
  const fans = fan();
  const fanMat = fanMaterial(time);
  const concrete = surface('salt', { color: 0xd8b698 });
  const iron = steel();
  const seats = [
    MAT.paint(0xc8472f, 0.8, 0),
    MAT.paint(0xe0913a, 0.8, 0),
    MAT.paint(0x7c3b7a, 0.8, 0),
  ];
  const roofs = [0xc8472f, 0xf0dcc0].map((c) => MAT.paint(c, 0.75, 0.1));
  const lamp = MAT.glow(0xffe0a0, 2.2);
  const banner = new THREE.MeshStandardMaterial({
    map: tex.decal(
      (x, w, h) => {
        x.fillStyle = '#4a1a34';
        x.fillRect(0, 0, w, h);
        for (let i = 0; i < 6; i++)
          for (let j = 0; j < 4; j++) {
            x.fillStyle = (i + j) % 2 ? '#1d1416' : '#f6ead8';
            x.fillRect((i * h) / 4, (j * h) / 4, h / 4, h / 4);
          }
        x.fillStyle = '#ffc46a';
        x.font = 'bold 62px "Arial Black", Arial, sans-serif';
        x.textBaseline = 'middle';
        x.textAlign = 'center';
        x.fillText('VERDIGRIS RUN', w / 2 + h * 0.75, h / 2 + 4, w - h * 1.9);
      },
      1024,
      110,
    ),
    roughness: 0.8,
  });
  const top = 0.9 + ROWS * RISE;

  for (const side of [-1, 1]) {
    // In blocks of 22 m, with a gangway between them.
    const BLOCK = 22;
    for (let b = 0; b * BLOCK + FROM < TO - 1; b++) {
      const parts = new Parts();
      const s0 = FROM + b * BLOCK,
        s1 = Math.min(TO, s0 + BLOCK),
        mid = (s0 + s1) / 2,
        len = s1 - s0 - 1.6;
      const f = at(mid);
      const turn = along(ctx, (mid + L) % L);
      const front = f.width / 2 + 5;
      const spot = (lat: number, h: number, ds = 0) => tv(off(at(mid + ds), side * lat, h));
      // The steps, on a solid base going well into the ground.
      for (let r = 0; r < ROWS; r++) {
        const h = 0.9 + r * RISE;
        parts.box(concrete, DEEP, h + 5, len, put(spot(front + (r + 0.5) * DEEP, -5), turn), 5);
        parts.box(
          seats[(b + (r >> 2)) % 3]!,
          0.4,
          0.42,
          len,
          put(spot(front + (r + 0.86) * DEEP, h), turn),
        );
      }
      parts.box(
        concrete,
        0.4,
        top + 6.2,
        len + 1.6,
        put(spot(front + ROWS * DEEP + 0.2, -5), turn),
        5,
      );
      // A wall along the front with the map's name on it.
      parts.box(concrete, 0.35, 6.5, len + 1.6, put(spot(front - 0.2, -5), turn), 5);
      for (const ds of [-len / 4, len / 4])
        parts.add(
          banner,
          new THREE.PlaneGeometry(len / 2 - 0.4, 1.1),
          put(spot(front - 0.4, 0.85, ds), turn - (side * Math.PI) / 2),
        );
      // The roof, held out over the seats from behind.
      const back = front + ROWS * DEEP,
        lip = front + 1.5;
      const hBack = top + 5.4,
        hLip = top + 7.4;
      const span = Math.hypot(back - lip, hLip - hBack);
      for (let k = 0; k < 4; k++) {
        const ds = ((k + 0.5) / 4 - 0.5) * (s1 - s0);
        const slab = metres(new THREE.BoxGeometry(span + 2.4, 0.22, (s1 - s0) / 4), 4);
        parts.add(
          roofs[k % 2]!,
          slab,
          put(spot((back + lip) / 2, (hBack + hLip) / 2, ds), turn, 1, [
            0,
            -side * Math.atan2(hLip - hBack, back - lip),
          ]),
        );
      }
      for (const ds of [-(s1 - s0) / 2 + 0.5, 0]) {
        parts.add(
          iron,
          pole(spot(back + 0.4, -3, ds), spot(back + 0.4, hBack + 0.4, ds), 0.28, 0.24),
        );
        parts.add(
          iron,
          pole(spot(back + 0.4, hBack - 3, ds), spot(lip, hLip - 0.35, ds), 0.16, 0.12),
        );
      }
      for (const ds of [-len / 3, 0, len / 3])
        parts.add(
          lamp,
          new THREE.BoxGeometry(0.5, 0.3, 2.6),
          put(spot(lip - 0.7, hLip - 0.35, ds), turn),
        );
      parts.into(scene);

      // The people.
      const spots: THREE.Matrix4[] = [];
      const mood: number[] = [],
        skin: number[] = [];
      const c = new THREE.Color();
      const gap = LITE ? 1.7 : 0.86;
      for (let r = 0; r < ROWS; r += LITE ? 2 : 1)
        for (let u = -len / 2 + 0.5; u < len / 2 - 0.3; u += gap) {
          if (roll() < 0.1) continue;
          const p = spot(front + (r + 0.42) * DEEP, 0.9 + r * RISE, u + (roll() - 0.5) * 0.3);
          const k = 0.92 + roll() * 0.28;
          spots.push(put(p, turn + (side * Math.PI) / 2 + (roll() - 0.5) * 0.5, k));
          mood.push(roll(), mid + u + side * 40);
          c.setHex(SKINS[Math.floor(roll() * SKINS.length)]!);
          skin.push(c.r, c.g, c.b);
        }
      const g = fans.clone();
      g.setAttribute('mood', new THREE.InstancedBufferAttribute(new Float32Array(mood), 2));
      g.setAttribute('skin', new THREE.InstancedBufferAttribute(new Float32Array(skin), 3));
      const crowd = new THREE.InstancedMesh(g, fanMat, spots.length);
      spots.forEach((m, i) => {
        crowd.setMatrixAt(i, m);
        crowd.setColorAt(i, c.setHex(SHIRTS[Math.floor(roll() * SHIRTS.length)]!));
      });
      crowd.receiveShadow = true;
      crowd.computeBoundingSphere();
      scene.add(crowd);
    }
  }

  // The big screen, hung over the road between the ends of the two stands.
  const f = at(SCREEN);
  const W = 36,
    H = (W * 420) / 1024,
    LOW = 9.4;
  const big = new Parts();
  const turn = along(ctx, SCREEN);
  const spot = (lat: number, h: number, ahead = 0) => tv(off(at(SCREEN + ahead), lat, h));
  const reach = f.width / 2 + 5 + 4;
  for (const side of [-1, 1]) {
    for (const z of [0.6, 3.4])
      girder(big, iron, spot(side * reach, -4, z), spot(side * reach, LOW + H + 1.2, z), 1.5);
    // Joined to the stand: a girder from its roof to the screen's leg, and one along the seats.
    girder(
      big,
      iron,
      spot(side * reach, top + 6.4, 0.6),
      spot(side * reach, top + 6.4, TO - SCREEN - 6),
      1,
    );
    girder(
      big,
      iron,
      spot(side * reach, top - 1.4, 0.6),
      spot(side * reach, top - 1.4, TO - SCREEN - 0.5),
      1,
    );
    big.box(concrete, 5, 6.2, 6.5, put(spot(side * reach, -5, 2), turn), 5);
  }
  girder(big, iron, spot(-reach, LOW - 0.9, 2), spot(reach, LOW - 0.9, 2), 1.4);
  girder(big, iron, spot(-reach, LOW + H + 1, 2), spot(reach, LOW + H + 1, 2), 1.4);
  big.box(iron, W + 1.4, H + 1.4, 1.2, put(spot(0, LOW - 0.7, 1.5), turn), 4);
  const checker = new THREE.MeshStandardMaterial({ map: checks(40, 1), roughness: 0.7 });
  big.add(checker, new THREE.PlaneGeometry(W + 1.4, 0.9), put(spot(0, LOW - 1.2, 0.8), turn));
  for (let k = 0; k < 9; k++)
    big.add(
      lamp,
      new THREE.BoxGeometry(1.6, 0.35, 0.5),
      put(spot((k - 4) * 4.2, LOW + H + 2, 1.4), turn),
    );
  big.into(scene);
  const picture = new BigScreen(track);
  const screen = new THREE.Mesh(
    new THREE.PlaneGeometry(W, H),
    new THREE.MeshBasicMaterial({ map: picture.texture, color: 0xffffff, fog: false }),
  );
  screen.material.color.setScalar(1.25);
  screen.position.copy(spot(0, LOW + H / 2, 0.85));
  screen.rotation.y = turn;
  screen.onBeforeRender = () => void (picture.seen = true);
  scene.add(screen);

  // Crystals and boulders round the ends of the stands.
  const crystals = new Crystals();
  for (const [s, lat, h] of [
    [FROM - 9, 20, 9],
    [FROM - 12, 30, 14],
    [TO + 20, 24, 11],
    [TO + 24, 34, 17],
  ] as const)
    for (const side of [-1, 1]) {
      const p = tv(off(at(s), side * lat, -1.5));
      crystals.cluster((s + L) % L, p, h, roll, [AMBER, ROSE, CITRINE, VIOLET], { count: 6 });
    }
  crystals.into(scene);

  return (t) => {
    time.value = t % 1000;
    picture.update(t);
  };
}
