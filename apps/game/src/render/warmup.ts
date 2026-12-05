import type * as THREE from 'three';

/**
 * Light graphics only (render/lite.ts, a Fire TV): a new scene's things appear a batch per frame
 * instead of all in its first frame. Drawing everything at once makes the GPU build every shader
 * and take every shape and texture in one go, which on a Fire TV freezes the whole app (its GPU
 * work runs inside the app) for long enough that Android closes it. In batches, each frame only
 * has a little of that to do. The lobby does this behind the TV app's loading screen.
 */
export class Warmup {
  private readonly hidden: THREE.Object3D[] = [];
  /** How many appear next frame: grows while frames stay quick, shrinks when one is slow. */
  private batch = 8;
  /** The quickest frame so far: "slow" is judged against what this device does anyway. */
  private quickest = Infinity;
  private readonly started = performance.now();

  constructor(readonly scene: THREE.Scene) {
    scene.traverse((o) => {
      const r = o as THREE.Object3D & {
        isMesh?: boolean;
        isPoints?: boolean;
        isLine?: boolean;
        isSprite?: boolean;
      };
      if ((r.isMesh || r.isPoints || r.isLine || r.isSprite) && o.visible) {
        o.visible = false;
        this.hidden.push(o);
      }
    });
  }

  get done(): boolean {
    return this.hidden.length === 0;
  }

  /** Show the next batch (once per frame, before drawing); `lastFrame` is the last frame's seconds. */
  step(lastFrame: number): void {
    if (lastFrame > 0) this.quickest = Math.min(this.quickest, lastFrame);
    // A spike (new shaders being built) halves the batch; otherwise it keeps growing.
    if (lastFrame > Math.max(0.25, this.quickest * 3)) this.batch = Math.max(4, this.batch >> 1);
    else this.batch = Math.min(400, this.batch * 2);
    // Never more than 30 s: whatever is left then appears at once.
    const n = performance.now() - this.started > 30_000 ? this.hidden.length : this.batch;
    for (const o of this.hidden.splice(0, n)) o.visible = true;
  }
}
