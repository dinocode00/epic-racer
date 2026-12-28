import * as THREE from 'three';
import type { KartView } from '../render/kartView.ts';

/** Chase camera that follows the kart's own "up", so loops and the fold read naturally. */
export class ChaseCam {
  readonly camera = new THREE.PerspectiveCamera(64, 16 / 9, 0.3, 6000);
  private pos = new THREE.Vector3();
  private want = new THREE.Vector3();
  private up = new THREE.Vector3(0, 1, 0);
  private look = new THREE.Vector3();
  private fov = 64;
  private init = false;
  /** Ground height under a point (or -Infinity to skip), so the camera never sinks into a hill. */
  groundAt?: (x: number, z: number) => number;
  /** Is there a low roof over the kart (a mine, a barn)? */
  roofed?: () => boolean;

  update(v: KartView, speed: number, boosting: boolean, lookBack: boolean, dt: number): void {
    const dir = lookBack ? -1 : 1;
    // High and a little back, aimed well down the road so you can see what's coming
    // over the top of your own vehicle.
    // Behind a giant (the Drift Bug's special) it backs off and climbs, to see over the roof.
    const big = v.size - 1;
    let dist = 6.4 + Math.min(1.6, Math.max(0, speed) / 25) + big * 3.1;
    let high = Math.max(3.4, (v.model.userData.camHeight ?? 0) + 1.2) + big * 2.5;
    if (big > 0 && this.roofed?.()) high = Math.min(high, 5);
    const want = this.want;
    const place = () =>
      want
        .copy(v.pos)
        .addScaledVector(v.fwd, -dist * dir)
        .addScaledVector(v.up, high);
    place();
    // That far back can be inside a canyon wall: come in close enough to be clear of it.
    if (big > 0.05 && this.groundAt)
      for (let i = 0; i < 5 && want.y < this.groundAt(want.x, want.z) + 1.2; i++) {
        dist *= 0.85;
        place();
      }
    const lookAt = v.pos
      .clone()
      .addScaledVector(v.fwd, (12 + big * 4) * dir)
      .addScaledVector(v.up, 0.4 + big * 0.4);
    if (!this.init) {
      this.pos.copy(want);
      this.look.copy(lookAt);
      this.up.copy(v.up);
      this.init = true;
    }
    const k = 1 - Math.exp(-dt * (lookBack ? 30 : 10));
    this.pos.lerp(want, k);
    this.look.lerp(lookAt, 1 - Math.exp(-dt * 18));
    this.up.lerp(v.up, 1 - Math.exp(-dt * 6)).normalize();
    // Never let the camera fall too far behind at high speed.
    const off = this.pos.clone().sub(v.pos);
    if (off.length() > dist * 1.6) this.pos.copy(v.pos).add(off.setLength(dist * 1.6));
    const g = this.groundAt?.(this.pos.x, this.pos.z) ?? -Infinity;
    if (this.pos.y < g + 1.2) this.pos.y = g + 1.2;

    this.camera.position.copy(this.pos);
    this.camera.up.copy(this.up);
    this.camera.lookAt(this.look);
    const targetFov = 64 + (boosting ? 12 : 0) + Math.min(6, Math.max(0, speed - 20) * 0.4);
    this.fov += (targetFov - this.fov) * Math.min(1, dt * 4);
    this.camera.fov = this.fov;
  }
}
