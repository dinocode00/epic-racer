import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import type { DressContext } from '../themes.ts';
import { off } from '../trackMesh.ts';

export const V = (x: number, y: number, z: number): THREE.Vector3 => new THREE.Vector3(x, y, z);
export type Hook = (t: number, dt: number) => void;

/** A placement: position, turn about the vertical, scale. */
export function put(
  p: THREE.Vector3,
  turn = 0,
  scale: number | THREE.Vector3 = 1,
  tilt: [number, number] = [0, 0],
): THREE.Matrix4 {
  return new THREE.Matrix4().compose(
    p,
    new THREE.Quaternion().setFromEuler(new THREE.Euler(tilt[0], turn, tilt[1], 'YXZ')),
    typeof scale === 'number' ? V(scale, scale, scale) : scale,
  );
}

/**
 * Collects the still parts of a landmark and joins those sharing a material into one mesh, so
 * a whole town is a handful of things to draw.
 */
export class Parts {
  private by = new Map<THREE.Material, THREE.BufferGeometry[]>();

  add(mat: THREE.Material, geo: THREE.BufferGeometry, m?: THREE.Matrix4): this {
    const g = geo.index ? geo.toNonIndexed() : geo.clone();
    for (const name of Object.keys(g.attributes))
      if (!['position', 'normal', 'uv', 'color'].includes(name)) g.deleteAttribute(name);
    if (m) g.applyMatrix4(m);
    (this.by.get(mat) ?? this.by.set(mat, []).get(mat)!).push(g);
    return this;
  }

  /** Box with its foot at y = 0 and its UVs in metres / `tile`. */
  box(mat: THREE.Material, w: number, h: number, d: number, m: THREE.Matrix4, tile = 4): this {
    return this.add(mat, metres(new THREE.BoxGeometry(w, h, d).translate(0, h / 2, 0), tile), m);
  }

  into(scene: THREE.Object3D, o: { cast?: boolean; receive?: boolean } = {}): void {
    for (const [mat, list] of this.by) {
      const colours = list.some((g) => g.attributes.color);
      if (colours)
        for (const g of list)
          if (!g.attributes.color)
            g.setAttribute(
              'color',
              new THREE.BufferAttribute(
                new Float32Array(g.attributes.position!.count * 3).fill(1),
                3,
              ),
            );
      const mesh = new THREE.Mesh(mergeGeometries(list)!, mat);
      mesh.castShadow = o.cast ?? true;
      mesh.receiveShadow = o.receive ?? true;
      scene.add(mesh);
    }
    this.by.clear();
  }
}

/** A pole between two points. */
export function pole(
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

/** Replace UVs by metres on whichever side each face points (so textures never stretch). */
export function metres(geo: THREE.BufferGeometry, tile: number): THREE.BufferGeometry {
  const g = geo.index ? geo.toNonIndexed() : geo;
  const p = g.attributes.position!,
    n = g.attributes.normal!;
  const uv = new Float32Array(p.count * 2);
  for (let i = 0; i < p.count; i += 3) {
    // One projection per triangle.
    const ax = Math.abs(n.getX(i)),
      ay = Math.abs(n.getY(i)),
      az = Math.abs(n.getZ(i));
    for (let k = i; k < i + 3; k++) {
      const x = p.getX(k),
        y = p.getY(k),
        z = p.getZ(k);
      uv[k * 2] = (ax > ay && ax > az ? z : x) / tile;
      uv[k * 2 + 1] = (ay >= ax && ay >= az ? z : y) / tile;
    }
  }
  g.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
  return g;
}

/** The same thing in many places, drawn at once. */
export function many(
  scene: THREE.Object3D,
  geo: THREE.BufferGeometry | null,
  mat: THREE.Material,
  spots: THREE.Matrix4[],
  o: { cast?: boolean; tint?: (i: number) => THREE.Color } = {},
): THREE.InstancedMesh | null {
  if (!geo || !spots.length) return null;
  const im = new THREE.InstancedMesh(geo, mat, spots.length);
  spots.forEach((m, i) => {
    im.setMatrixAt(i, m);
    if (o.tint) im.setColorAt(i, o.tint(i));
  });
  im.castShadow = o.cast ?? true;
  im.receiveShadow = true;
  im.computeBoundingSphere();
  scene.add(im);
  return im;
}

/** On the ground beside the road: `lat` metres right of the centre line at `s`. */
export function beside(ctx: DressContext, s: number, lat: number, lift = 0): THREE.Vector3 {
  const p = off(ctx.track.frameAtS(s), lat, 0);
  return V(p.x, ctx.terrain.height(p.x, p.z) + lift, p.z);
}
/** The turn that points local -Z the way the road goes at `s`. */
export function along(ctx: DressContext, s: number): number {
  const t = ctx.track.frameAtS(s).tan;
  return Math.atan2(-t.x, -t.z);
}

/** Repeatable random numbers, so the map is the same every time. */
export function dice(seed: number): () => number {
  let a = seed;
  return () => {
    a = (a * 16807 + 11) % 2147483647;
    return a / 2147483647;
  };
}
