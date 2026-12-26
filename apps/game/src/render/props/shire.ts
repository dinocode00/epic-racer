import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import type { Frame } from '@epic/sim';
import { MAT, foldedLathe } from '../modelKit.ts';
import * as tex from '../textures.ts';
import { off, tv } from '../trackMesh.ts';

/**
 * Shire pieces for Hobbiton (Middle-earth): hobbit holes, the Party Tree, tents, bunting, the
 * watermill and the start arch; and the sheep and hay bales that stand in the way.
 */

const V = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z);

// ---------- shared materials (created lazily so textures exist after boot) ----------
let M: ReturnType<typeof makeMats> | null = null;
function makeMats() {
  const stone = new THREE.MeshStandardMaterial({ map: tex.stoneBlocks(), roughness: 0.9 });
  const wall = new THREE.MeshStandardMaterial({ map: tex.stoneWall(), roughness: 0.9 });
  const wood = new THREE.MeshStandardMaterial({ map: tex.planks(), roughness: 0.8 });
  const thatch = new THREE.MeshStandardMaterial({ map: tex.thatch(), roughness: 1 });
  const turf = new THREE.MeshStandardMaterial({ map: tex.meadow(), roughness: 1 });
  const brass = new THREE.MeshStandardMaterial({ color: 0xd4a23a, metalness: 1, roughness: 0.3 });
  const glass = new THREE.MeshStandardMaterial({
    color: 0x2b3a44,
    metalness: 0.6,
    roughness: 0.15,
    emissive: 0x3a2a10,
    emissiveIntensity: 0.4,
  });
  const white = new THREE.MeshStandardMaterial({
    color: 0xf2efe6,
    roughness: 0.8,
    side: THREE.DoubleSide,
  });
  return { stone, wall, wood, thatch, turf, brass, glass, white };
}
const mats = () => (M ??= makeMats());

// ---------------------------------------------------------------- hobbit hole

const DOOR_COLORS = [0x2f6b3a, 0xd9a83a, 0x2f5f9a, 0xa83a2f, 0x6a3a8a];

export function hobbitHole(i: number): THREE.Group {
  const g = new THREE.Group();
  const m = mats();
  // Gently curved stone facade set into the hill (local +z faces the road).
  const face = new THREE.Mesh(
    new THREE.CylinderGeometry(8, 8, 2.8, 20, 1, true, -0.38, 0.76),
    m.stone,
  );
  face.position.set(0, 1.4, -7);
  (face.material as THREE.Material).side = THREE.DoubleSide;
  g.add(face);
  // The hillside the hole is dug into: its front meets the facade, turf rolls over the top.
  const cap = new THREE.Mesh(
    new THREE.SphereGeometry(1, 28, 14, 0, Math.PI * 2, 0, Math.PI / 2),
    m.turf,
  );
  cap.scale.set(7, 5.6, 3.8);
  cap.position.set(0, -0.3, -3.0);
  g.add(cap);
  const brow = new THREE.Mesh(new THREE.SphereGeometry(1, 20, 12), m.turf);
  brow.scale.set(3.7, 0.9, 1.2);
  brow.position.set(0, 2.85, -0.05);
  g.add(brow);
  // Round door with a brass knob, in a timber frame.
  const ring = new THREE.Mesh(new THREE.TorusGeometry(1.05, 0.14, 10, 32), m.wood);
  ring.position.set(0, 1.12, 1.0);
  g.add(ring);
  const door = new THREE.Mesh(
    new THREE.CylinderGeometry(1.0, 1.0, 0.12, 32),
    MAT.paint(DOOR_COLORS[i % DOOR_COLORS.length]!, 0.6, 0.05),
  );
  door.rotation.x = Math.PI / 2;
  door.position.set(0, 1.12, 0.95);
  g.add(door);
  for (let k = -3; k <= 3; k++) {
    const plank = new THREE.Mesh(
      new THREE.BoxGeometry(0.02, 1.9 - Math.abs(k) * 0.12, 0.02),
      MAT.paint(0x111111, 0.9, 0),
    );
    plank.position.set(k * 0.27, 1.12, 1.02);
    g.add(plank);
  }
  const knob = new THREE.Mesh(new THREE.SphereGeometry(0.1, 12, 10), m.brass);
  knob.position.set(0, 1.12, 1.08);
  g.add(knob);
  // Round windows either side.
  for (const s of [-1, 1]) {
    const wf = new THREE.Mesh(new THREE.TorusGeometry(0.45, 0.08, 8, 24), m.wood);
    wf.position.set(s * 2.3, 1.5, 0.74);
    wf.rotation.y = -s * 0.29;
    const pane = new THREE.Mesh(new THREE.CircleGeometry(0.42, 24), m.glass);
    pane.position.copy(wf.position);
    pane.rotation.y = -s * 0.29;
    g.add(wf, pane);
    for (const r of [0, Math.PI / 2]) {
      const bar = new THREE.Mesh(new THREE.BoxGeometry(0.84, 0.04, 0.04), m.wood);
      bar.position.copy(wf.position);
      bar.rotation.set(0, -s * 0.29, r);
      g.add(bar);
    }
    // Flower box.
    const box = new THREE.Mesh(new THREE.BoxGeometry(0.9, 0.2, 0.25), m.wood);
    box.position.set(s * 2.3, 0.95, 0.86);
    box.rotation.y = -s * 0.29;
    g.add(box);
    for (let k = 0; k < 6; k++) {
      const fl = new THREE.Mesh(
        new THREE.SphereGeometry(0.08, 6, 5),
        MAT.paint([0xe8433a, 0xf5c518, 0xf070b0, 0xffffff][(k + i) % 4]!, 0.8, 0),
      );
      fl.position.set(s * 2.3 + (k - 2.5) * 0.14, 1.1, 0.86);
      g.add(fl);
    }
  }
  // Chimney poking out of the turf.
  const chim = new THREE.Mesh(new THREE.CylinderGeometry(0.28, 0.32, 1.6, 12), m.stone);
  chim.position.set(1.8, 5.0, -3.4);
  g.add(chim);
  // Garden gate posts and a path.
  const path = new THREE.Mesh(new THREE.CircleGeometry(1.4, 16), MAT.paint(0x9c8a6a, 1, 0));
  path.rotation.x = -Math.PI / 2;
  path.scale.set(0.8, 2.2, 1);
  path.position.set(0, 0.04, 2.6);
  g.add(path);
  g.traverse((o) => {
    o.castShadow = true;
    o.receiveShadow = true;
  });
  return g;
}

// ---------------------------------------------------------------- Party Tree, tents, bunting

export function partyTree(): THREE.Group {
  const g = new THREE.Group();
  const bark = new THREE.MeshStandardMaterial({
    color: 0x5a4330,
    roughness: 1,
    bumpMap: tex.coatBump(),
    bumpScale: 3,
  });
  const trunk = new THREE.Mesh(
    foldedLathe(
      [
        [2.2, 0],
        [1.5, 1.5],
        [1.3, 6],
        [1.5, 9],
      ],
      9,
      0.18,
      24,
    ),
    bark,
  );
  g.add(trunk);
  // Big limbs.
  const limbs: THREE.BufferGeometry[] = [];
  for (let i = 0; i < 7; i++) {
    const a = (i / 7) * Math.PI * 2;
    const c = new THREE.CatmullRomCurve3([
      V(0, 7.5, 0),
      V(Math.cos(a) * 4, 10, Math.sin(a) * 4),
      V(Math.cos(a) * 9, 12 + (i % 3), Math.sin(a) * 9),
    ]);
    limbs.push(new THREE.TubeGeometry(c, 10, 0.6 - (i % 2) * 0.15, 8));
  }
  g.add(new THREE.Mesh(mergeGeometries(limbs)!, bark));
  // Canopy: many leafy clumps.
  const leaves = new THREE.MeshStandardMaterial({
    color: 0x4f8f3a,
    roughness: 0.9,
    flatShading: true,
  });
  const clumps: THREE.BufferGeometry[] = [];
  for (let i = 0; i < 26; i++) {
    const a = tex.rnd() * Math.PI * 2,
      r = tex.rnd() * 11;
    clumps.push(
      new THREE.IcosahedronGeometry(3 + tex.rnd() * 2.5, 1).translate(
        Math.cos(a) * r,
        13 + tex.rnd() * 5 - r * 0.25,
        Math.sin(a) * r,
      ),
    );
  }
  g.add(new THREE.Mesh(mergeGeometries(clumps)!, leaves));
  // Paper lanterns hanging under the canopy.
  for (let i = 0; i < 18; i++) {
    const a = (i / 18) * Math.PI * 2,
      r = 6 + (i % 3) * 2;
    const lantern = new THREE.Mesh(
      new THREE.SphereGeometry(0.35, 10, 8),
      MAT.glow([0xffb347, 0xff6a4a, 0xfff27a][i % 3]!, 1.4),
    );
    lantern.position.set(Math.cos(a) * r, 9.5 + (i % 2), Math.sin(a) * r);
    g.add(lantern);
  }
  g.traverse((o) => {
    o.castShadow = true;
    o.receiveShadow = true;
  });
  return g;
}

export function tent(color: number): THREE.Group {
  const g = new THREE.Group();
  const stripe = tex.decal(
    (x, w, h) => {
      for (let i = 0; i < 8; i++) {
        x.fillStyle = i % 2 ? '#f2efe6' : `#${color.toString(16).padStart(6, '0')}`;
        x.fillRect((i * w) / 8, 0, w / 8, h);
      }
    },
    128,
    32,
  );
  const cloth = new THREE.MeshStandardMaterial({
    map: stripe,
    roughness: 0.9,
    side: THREE.DoubleSide,
  });
  const wall = new THREE.Mesh(new THREE.CylinderGeometry(4, 4, 2.4, 24, 1, true), cloth);
  wall.position.y = 1.2;
  const roof = new THREE.Mesh(new THREE.ConeGeometry(4.6, 2.6, 24, 1, true), cloth);
  roof.position.y = 3.7;
  const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.08, 0.08, 6, 6), mats().wood);
  pole.position.y = 3;
  const flag = new THREE.Mesh(new THREE.PlaneGeometry(0.8, 0.5), MAT.paint(color, 0.8, 0));
  flag.position.set(0.4, 5.8, 0);
  (flag.material as THREE.MeshStandardMaterial).side = THREE.DoubleSide;
  g.add(wall, roof, pole, flag);
  g.traverse((o) => {
    o.castShadow = true;
    o.receiveShadow = true;
  });
  return g;
}

/** A sagging line of triangular flags between two points. */
export function bunting(a: THREE.Vector3, b: THREE.Vector3, sag = 1.2): THREE.Group {
  const g = new THREE.Group();
  const curve = new THREE.QuadraticBezierCurve3(
    a,
    a
      .clone()
      .lerp(b, 0.5)
      .add(V(0, -sag * 2, 0)),
    b,
  );
  g.add(new THREE.Mesh(new THREE.TubeGeometry(curve, 16, 0.02, 4), MAT.paint(0xeeeeee, 0.9, 0)));
  const n = Math.max(4, Math.round(a.distanceTo(b) / 1.1));
  const tri = new THREE.BufferGeometry().setFromPoints([
    V(-0.3, 0, 0),
    V(0.3, 0, 0),
    V(0, -0.6, 0),
  ]);
  tri.computeVertexNormals();
  for (let i = 1; i < n; i++) {
    const p = curve.getPoint(i / n);
    const t = curve.getTangent(i / n);
    const flag = new THREE.Mesh(
      tri,
      new THREE.MeshStandardMaterial({
        color: [0xe8433a, 0xf5c518, 0x2f7de1, 0x3fbf5f, 0xffffff][i % 5],
        side: THREE.DoubleSide,
        roughness: 0.9,
      }),
    );
    flag.position.copy(p);
    flag.rotation.y = Math.atan2(t.x, t.z) + Math.PI / 2;
    g.add(flag);
  }
  return g;
}

// ---------------------------------------------------------------- start arch

export function shireGantry(f: Frame, title: string): THREE.Group {
  const g = new THREE.Group();
  const m = mats();
  const hw = f.width / 2 + 1.4;
  const H = 7;
  for (const s of [-1, 1]) {
    const post = new THREE.Mesh(new THREE.CylinderGeometry(0.35, 0.45, H, 10), m.wood);
    post.position.copy(tv(off(f, hw * s, H / 2)));
    post.castShadow = true;
    g.add(post);
  }
  // Curved timber arch.
  const arch = new THREE.CatmullRomCurve3([
    tv(off(f, -hw, H - 0.3)),
    tv(off(f, 0, H + 1.8)),
    tv(off(f, hw, H - 0.3)),
  ]);
  g.add(new THREE.Mesh(new THREE.TubeGeometry(arch, 24, 0.3, 8), m.wood));
  // Hanging sign.
  const signTex = tex.decal(
    (x, w, h) => {
      x.fillStyle = '#6b4a2e';
      x.fillRect(0, 0, w, h);
      x.strokeStyle = '#3a2614';
      x.lineWidth = 8;
      x.strokeRect(4, 4, w - 8, h - 8);
      x.fillStyle = '#f5e2b0';
      x.font = 'bold 58px Georgia, serif';
      x.textAlign = 'center';
      x.textBaseline = 'middle';
      x.fillText(title, w / 2, h / 2 + 2);
    },
    512,
    96,
  );
  const sign = new THREE.Mesh(new THREE.BoxGeometry(9, 1.7, 0.2), [
    m.wood,
    m.wood,
    m.wood,
    m.wood,
    new THREE.MeshStandardMaterial({ map: signTex }),
    new THREE.MeshStandardMaterial({ map: signTex }),
  ]);
  sign.position.copy(tv(off(f, 0, H - 1.3)));
  sign.rotation.y = Math.atan2(-f.tan.x, -f.tan.z);
  sign.castShadow = true;
  g.add(sign);
  g.add(bunting(tv(off(f, -hw, H - 0.6)), tv(off(f, hw, H - 0.6)), 0.6));
  return g;
}

// ---------------------------------------------------------------- watermill

export function watermill(): { group: THREE.Group; wheel: THREE.Object3D } {
  const g = new THREE.Group();
  const m = mats();
  const base = new THREE.Mesh(new THREE.BoxGeometry(9, 4, 7), m.stone);
  base.position.y = 2;
  const upper = new THREE.Mesh(new THREE.BoxGeometry(9, 3, 7), MAT.paint(0xe8dcc0, 0.95, 0));
  upper.position.y = 5.5;
  for (let k = -2; k <= 2; k++) {
    const beam = new THREE.Mesh(new THREE.BoxGeometry(0.25, 3, 7.1), m.wood);
    beam.position.set(k * 2.2, 5.5, 0);
    g.add(beam);
  }
  const roofGeo = new THREE.CylinderGeometry(0.01, 6, 4.5, 4, 1).rotateY(Math.PI / 4);
  roofGeo.scale(1.15, 1, 0.95);
  const roof = new THREE.Mesh(roofGeo, m.thatch);
  roof.position.y = 9.2;
  g.add(base, upper, roof);
  const door = new THREE.Mesh(new THREE.BoxGeometry(1.4, 2.4, 0.2), MAT.paint(0x5a3a22, 0.8, 0));
  door.position.set(-2, 1.2, 3.55);
  g.add(door);
  // Wheel on the brook side (+x).
  const wheel = new THREE.Group();
  wheel.position.set(5.4, 3.2, 0);
  const rim = new THREE.Mesh(new THREE.TorusGeometry(3.2, 0.18, 8, 32), m.wood);
  rim.rotation.y = Math.PI / 2;
  const rim2 = rim.clone();
  rim.position.x = -0.6;
  rim2.position.x = 0.6;
  wheel.add(rim, rim2);
  for (let k = 0; k < 16; k++) {
    const a = (k / 16) * Math.PI * 2;
    const paddle = new THREE.Mesh(new THREE.BoxGeometry(1.4, 0.1, 0.9), m.wood);
    paddle.position.set(0, Math.cos(a) * 3.2, Math.sin(a) * 3.2);
    paddle.rotation.x = a;
    wheel.add(paddle);
    if (k % 2 === 0) {
      const spoke = new THREE.Mesh(new THREE.BoxGeometry(0.12, 6.4, 0.12), m.wood);
      spoke.rotation.x = a;
      wheel.add(spoke);
    }
  }
  const axle = new THREE.Mesh(new THREE.CylinderGeometry(0.25, 0.25, 1.8, 10), m.wood);
  axle.rotation.z = Math.PI / 2;
  wheel.add(axle);
  g.add(wheel);
  g.traverse((o) => {
    o.castShadow = true;
    o.receiveShadow = true;
  });
  return { group: g, wheel };
}

// ---------------------------------------------------------------- farm life

export function sheep(): THREE.Group {
  const g = new THREE.Group();
  const wool = new THREE.MeshStandardMaterial({ color: 0xf1ede2, roughness: 1, flatShading: true });
  const dark = MAT.paint(0x26221f, 0.9, 0);
  const body = new THREE.Mesh(new THREE.IcosahedronGeometry(0.75, 1), wool);
  body.scale.set(0.85, 0.75, 1.15);
  body.position.y = 0.95;
  const head = new THREE.Mesh(new THREE.SphereGeometry(0.28, 10, 8), dark);
  head.scale.set(0.8, 0.9, 1.2);
  head.position.set(0, 1.15, -0.95);
  g.add(body, head);
  for (const [x, z] of [
    [-0.3, -0.5],
    [0.3, -0.5],
    [-0.3, 0.5],
    [0.3, 0.5],
  ] as const) {
    const leg = new THREE.Mesh(new THREE.CylinderGeometry(0.07, 0.06, 0.6, 6), dark);
    leg.position.set(x, 0.3, z);
    g.add(leg);
  }
  g.traverse((o) => (o.castShadow = true));
  return g;
}

export function hayBale(): THREE.Mesh {
  const m = new THREE.Mesh(new THREE.CylinderGeometry(0.8, 0.8, 1.3, 20), mats().thatch);
  m.rotation.z = Math.PI / 2;
  m.position.y = 0.8;
  m.castShadow = m.receiveShadow = true;
  return m;
}
