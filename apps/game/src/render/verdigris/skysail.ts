import * as THREE from 'three';
import { DETAIL, MAT } from '../modelKit.ts';
import { surface } from './materials.ts';

/**
 * A skysail: the kite-gliders the harbour crew of Windwharf fly, and Verdigris Run's rescuer.
 * A wide patchwork wing on copper spars, a pilot in goggles slung under it and two winch lines
 * hanging down to the kart. Faces -Z, like the Great Eagle whose place it takes.
 */
export function skysail(): { group: THREE.Group; flap: (t: number) => void } {
  const g = new THREE.Group();
  const V = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z);
  const spar = new THREE.MeshStandardMaterial({ color: 0xa8703c, roughness: 0.4, metalness: 0.6 });
  const wood = surface('deck');
  const rope = MAT.paint(0x8a7350, 0.9, 0);
  const stick = (a: THREE.Vector3, b: THREE.Vector3, r: number, mat: THREE.Material) => {
    const d = b.clone().sub(a);
    const m = new THREE.Mesh(new THREE.CylinderGeometry(r, r, d.length(), 7), mat);
    m.position.copy(a).addScaledVector(d, 0.5);
    m.quaternion.setFromUnitVectors(V(0, 1, 0), d.normalize());
    return m;
  };

  // Each half of the wing: six panels between ribs, swept back and arched, hinged at the keel.
  const PANELS = ['#d8573a', '#e9dfc8', '#e8b04a', '#e9dfc8', '#8a3f5c', '#3d4f86'];
  const wing = (side: number) => {
    const w = new THREE.Group();
    const N = 6,
      M = 5;
    const at = (i: number, j: number) => {
      const u = i / N,
        v = j / M;
      const chord = 1.9 * (1 - 0.62 * u * u) + (i % 2 ? 0 : 0.12) * v;
      return V(
        side * (0.1 + u * 4.3),
        0.55 * Math.sin(u * 2.3) + 0.24 * Math.sin(v * Math.PI) * (1 - u * 0.5),
        -1.05 + u * 1.25 + v * chord,
      );
    };
    const pos: number[] = [],
      col: number[] = [];
    const c = new THREE.Color();
    for (let i = 0; i < N; i++) {
      c.set(PANELS[i]!);
      for (let j = 0; j < M; j++)
        for (const [a, b] of [
          [0, 0],
          [1, 0],
          [0, 1],
          [1, 0],
          [1, 1],
          [0, 1],
        ] as const) {
          const p = at(i + a, j + b);
          pos.push(p.x, p.y, p.z);
          col.push(c.r, c.g, c.b);
        }
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    geo.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
    geo.computeVertexNormals();
    const cloth = new THREE.Mesh(
      geo,
      new THREE.MeshStandardMaterial({
        vertexColors: true,
        roughness: 0.85,
        side: THREE.DoubleSide,
      }),
    );
    w.add(cloth);
    for (let i = 0; i < N; i++) w.add(stick(at(i, 0), at(i + 1, 0), 0.045, spar));
    for (let i = 1; i <= N; i++) w.add(stick(at(i, 0), at(i, M), 0.022, spar));
    w.position.y = 0.75;
    return w;
  };
  const left = wing(-1),
    right = wing(1);
  g.add(left, right);

  // Keel, tail and king post.
  g.add(stick(V(0, 0.75, -1.5), V(0, 0.85, 2.3), 0.06, wood));
  g.add(stick(V(0, 0.75, -0.2), V(0, 1.7, -0.1), 0.04, spar));
  const tail = new THREE.Mesh(
    new THREE.BufferGeometry().setFromPoints([
      V(0, 0.85, 1.5),
      V(-0.9, 1, 2.7),
      V(0, 0.9, 2.4),
      V(0, 0.85, 1.5),
      V(0, 0.9, 2.4),
      V(0.9, 1, 2.7),
    ]),
    new THREE.MeshStandardMaterial({ color: 0xd8573a, roughness: 0.85, side: THREE.DoubleSide }),
  );
  tail.geometry.computeVertexNormals();
  g.add(tail);

  // The pilot, lying along the keel with both hands on the bar.
  const coat = DETAIL.fabric(0x5a3a26);
  const skin = MAT.paint(0xc98f68, 0.7, 0);
  const body = new THREE.Mesh(
    new THREE.CapsuleGeometry(0.2, 0.62, 6, 12).rotateX(Math.PI / 2),
    coat,
  );
  body.position.set(0, 0.28, 0.15);
  const head = new THREE.Mesh(new THREE.SphereGeometry(0.16, 16, 12), skin);
  head.position.set(0, 0.38, -0.52);
  const cap = new THREE.Mesh(
    new THREE.SphereGeometry(0.175, 16, 10, 0, Math.PI * 2, 0, 1.7),
    MAT.paint(0x4a2f1f, 0.7, 0),
  );
  cap.position.copy(head.position).add(V(0, 0.02, 0.02));
  const scarf = new THREE.Mesh(new THREE.BoxGeometry(0.1, 0.03, 0.9), DETAIL.fabric(0xd8573a));
  scarf.position.set(0.05, 0.5, 0.0);
  g.add(body, head, cap, scarf);
  for (const s of [-1, 1]) {
    const lens = new THREE.Mesh(
      new THREE.CylinderGeometry(0.055, 0.055, 0.05, 12).rotateX(Math.PI / 2),
      MAT.chrome(),
    );
    lens.position.set(s * 0.065, 0.41, -0.67);
    g.add(lens);
    g.add(stick(V(s * 0.18, 0.3, -0.25), V(s * 0.34, 0.02, -0.62), 0.05, coat));
    const leg = stick(V(s * 0.1, 0.26, 0.5), V(s * 0.13, 0.34, 1.35), 0.075, coat);
    g.add(leg);
    g.add(stick(V(s * 0.45, 0, -0.62), V(s * 0.35, 0.78, -0.3), 0.025, spar));
  }
  g.add(stick(V(-0.5, 0, -0.62), V(0.5, 0, -0.62), 0.03, spar));

  // Winch lines down to the kart, with a hook on each.
  for (const s of [-1, 1]) {
    g.add(stick(V(s * 0.1, 0.7, 0.2), V(s * 0.62, -1.45, 0.2), 0.02, rope));
    const hook = new THREE.Mesh(new THREE.TorusGeometry(0.1, 0.025, 6, 12, Math.PI * 1.5), spar);
    hook.position.set(s * 0.62, -1.52, 0.2);
    g.add(hook);
  }
  g.traverse((o) => (o.castShadow = true));
  return {
    group: g,
    flap: (t) => {
      // Cloth on spars: it flexes and rocks on the wind rather than beating.
      const f = Math.sin(t * 5.5) * 0.09 + Math.sin(t * 2.1) * 0.05;
      right.rotation.z = 0.1 + f;
      left.rotation.z = -0.1 - f;
      scarf.rotation.y = Math.sin(t * 9) * 0.25;
      tail.rotation.x = Math.sin(t * 7) * 0.05;
      g.rotation.z = Math.sin(t * 1.3) * 0.07;
    },
  };
}
