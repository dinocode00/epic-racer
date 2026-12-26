import * as THREE from 'three';
import type { HazardState, Track } from '@epic/sim';
import type { Effects } from './effects.ts';
import { off } from './trackMesh.ts';

/** What every hazard's model shares: placing it on the road, warning rings, simple movers. */

export const V = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z);

export interface Ctx {
  track: Track;
  fx: Effects;
  t: number;
  dt: number;
}

export interface HazardView {
  root: THREE.Object3D;
  update(h: HazardState, c: Ctx): void;
}

// Scratch values for the per-frame updates (no garbage for the collector to clear up).
const sA = new THREE.Vector3();
const sB = new THREE.Vector3();
const sC = new THREE.Vector3();
const sM = new THREE.Matrix4();
export const WORLD_UP = V(0, 1, 0);

type RoadFrame = {
  pos: THREE.Vector3;
  tan: THREE.Vector3;
  up: THREE.Vector3;
  right: THREE.Vector3;
};
// A small ring of reusable frames: an update uses at most three at once, and none is kept
// past the frame it was made in.
const frames: RoadFrame[] = Array.from({ length: 16 }, () => ({
  pos: new THREE.Vector3(),
  tan: new THREE.Vector3(),
  up: new THREE.Vector3(),
  right: new THREE.Vector3(),
}));
let nextFrame = 0;

/** Road frame at a hazard: position on the surface plus basis vectors (valid this frame). */
export function frameAt(track: Track, s: number, lat: number): RoadFrame {
  const f = track.frameAtS(s);
  const p = off(f, lat, 0);
  const r = frames[nextFrame]!;
  nextFrame = (nextFrame + 1) % frames.length;
  r.pos.set(p.x, p.y, p.z);
  r.tan.set(f.tan.x, f.tan.y, f.tan.z);
  r.up.set(f.up.x, f.up.y, f.up.z);
  r.right.set(f.right.x, f.right.y, f.right.z);
  return r;
}

/** Orient an object: local -Z along `dir`, local +Y along `up`. */
export function face(o: THREE.Object3D, dir: THREE.Vector3, up: THREE.Vector3): void {
  const back = sA.copy(dir).negate().normalize();
  const right = sB.crossVectors(up, back).normalize();
  const u = sC.crossVectors(back, right);
  o.quaternion.setFromRotationMatrix(sM.makeBasis(right, u, back));
}

/**
 * A tapering tube through three moving points, rewritten in place each frame (building a
 * new geometry every frame churns memory and re-uploads buffers to the GPU).
 */
export class LiveTube {
  readonly geometry = new THREE.BufferGeometry();
  readonly points = [new THREE.Vector3(), new THREE.Vector3(), new THREE.Vector3()];
  private curve = new THREE.CatmullRomCurve3(this.points);
  private pos: Float32Array;
  private nrm: Float32Array;
  private p = new THREE.Vector3();
  private t = new THREE.Vector3();
  private side = new THREE.Vector3();
  private nup = new THREE.Vector3();
  constructor(
    private segs: number,
    private around: number,
    private r0: number,
    private r1: number,
  ) {
    const n = (segs + 1) * (around + 1);
    this.pos = new Float32Array(n * 3);
    this.nrm = new Float32Array(n * 3);
    const idx: number[] = [];
    const uv = new Float32Array(n * 2);
    for (let i = 0; i <= segs; i++)
      for (let j = 0; j <= around; j++) {
        uv[(i * (around + 1) + j) * 2] = j / around;
        uv[(i * (around + 1) + j) * 2 + 1] = i / segs;
      }
    for (let i = 0; i < segs; i++)
      for (let j = 0; j < around; j++) {
        const a = i * (around + 1) + j,
          b = a + around + 1;
        idx.push(a, b, a + 1, b, b + 1, a + 1);
      }
    this.geometry.setIndex(idx);
    this.geometry.setAttribute('position', new THREE.BufferAttribute(this.pos, 3));
    this.geometry.setAttribute('normal', new THREE.BufferAttribute(this.nrm, 3));
    this.geometry.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
    (this.geometry.attributes.position as THREE.BufferAttribute).setUsage(THREE.DynamicDrawUsage);
    (this.geometry.attributes.normal as THREE.BufferAttribute).setUsage(THREE.DynamicDrawUsage);
  }
  /** Rebuild from the current `points`. */
  update(): void {
    const { segs, around } = this;
    for (let i = 0; i <= segs; i++) {
      const u = i / segs;
      this.curve.getPoint(u, this.p);
      this.curve.getTangent(u, this.t);
      this.side.crossVectors(this.t, WORLD_UP);
      if (this.side.lengthSq() < 1e-6) this.side.set(1, 0, 0);
      this.side.normalize();
      this.nup.crossVectors(this.side, this.t).normalize();
      const r = this.r0 + (this.r1 - this.r0) * u;
      for (let j = 0; j <= around; j++) {
        const th = (j / around) * Math.PI * 2;
        const cs = Math.cos(th),
          sn = Math.sin(th);
        const o = (i * (around + 1) + j) * 3;
        const nx = this.side.x * cs + this.nup.x * sn,
          ny = this.side.y * cs + this.nup.y * sn,
          nz = this.side.z * cs + this.nup.z * sn;
        this.nrm[o] = nx;
        this.nrm[o + 1] = ny;
        this.nrm[o + 2] = nz;
        this.pos[o] = this.p.x + nx * r;
        this.pos[o + 1] = this.p.y + ny * r;
        this.pos[o + 2] = this.p.z + nz * r;
      }
    }
    this.geometry.attributes.position!.needsUpdate = true;
    this.geometry.attributes.normal!.needsUpdate = true;
    this.geometry.computeBoundingSphere();
  }
}

// ---------------------------------------------------------------- telegraph ring

const ringMat = () =>
  new THREE.MeshBasicMaterial({
    color: 0xff8a20,
    transparent: true,
    opacity: 0.8,
    depthWrite: false,
    side: THREE.DoubleSide,
    blending: THREE.AdditiveBlending,
  });
export function telegraph(r: number): THREE.Mesh {
  const m = new THREE.Mesh(new THREE.RingGeometry(r * 0.75, r, 40), ringMat());
  m.rotation.x = -Math.PI / 2;
  m.renderOrder = 2;
  return m;
}
export function updateRing(
  ring: THREE.Mesh,
  h: HazardState,
  c: Ctx,
  base: ReturnType<typeof frameAt>,
): void {
  ring.visible = h.warning || h.active;
  if (!ring.visible) return;
  ring.position.copy(base.pos).addScaledVector(base.up, 0.08);
  face(ring, base.right, base.up);
  ring.rotateX(-Math.PI / 2);
  const m = ring.material as THREE.MeshBasicMaterial;
  m.color.setHex(h.active ? 0xff2a10 : 0xff9a20);
  m.opacity = h.active ? 0.9 : 0.4 + 0.4 * Math.abs(Math.sin(c.t * 12));
  const sc = h.active ? 1.15 : 1 + 0.1 * Math.sin(c.t * 12);
  ring.scale.setScalar(sc);
}

export function simple(
  make: () => THREE.Object3D,
  opts: { lift?: number; spinAcross?: boolean } = {},
): (h: HazardState) => HazardView {
  return () => {
    const root = new THREE.Group();
    const model = make();
    root.add(model);
    let lastLat = 0;
    return {
      root,
      update(h, c) {
        const b = frameAt(c.track, h.s, h.lat);
        root.position.copy(b.pos).addScaledVector(b.up, opts.lift ?? 0);
        root.visible = h.present;
        const vel = (h.lat - lastLat) / Math.max(1e-3, c.dt);
        lastLat = h.lat;
        face(
          root,
          opts.spinAcross && Math.abs(vel) > 0.01 ? b.right.multiplyScalar(Math.sign(vel)) : b.tan,
          b.up,
        );
        if (opts.spinAcross && h.def.kind === 'barrel') model.rotation.x += vel * c.dt * 1.2;
      },
    };
  };
}

/** Things that move along the road (cart, Nazgûl): face their direction of travel. */
export function rider(
  make: () => { group: THREE.Object3D; animate: (t: number, sp: number, dt: number) => void },
  axis: 's' | 'lat',
): (h: HazardState) => HazardView {
  return () => {
    const root = new THREE.Group();
    const m = make();
    root.add(m.group);
    let last = NaN;
    return {
      root,
      update(h, c) {
        const b = frameAt(c.track, h.s, h.lat);
        root.position.copy(b.pos);
        root.visible = h.present;
        const cur = axis === 's' ? h.s : h.lat;
        const vel = Number.isNaN(last) ? 0 : (cur - last) / Math.max(1e-3, c.dt);
        last = cur;
        const dir =
          axis === 's'
            ? b.tan.multiplyScalar(vel >= 0 ? 1 : -1)
            : b.right.multiplyScalar(vel >= 0 ? 1 : -1);
        face(root, dir, b.up);
        m.animate(c.t, Math.abs(vel) * 2.5, c.dt);
      },
    };
  };
}
