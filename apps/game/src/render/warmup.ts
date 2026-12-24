import type * as THREE from 'three';

/*
 * The GPU builds a shader the first time it
 * draws something with a new kind of material, and takes a shape or texture the first time it
 * draws it. Drawing a whole new scene at once does all of that in one frame, which on a Fire TV
 * freezes the whole app (its GPU work runs inside the app) for long enough that Android closes
 * it. Here a scene's things are drawn a batch per frame instead, so each frame only has a
 * little of that to do. Every race does this: a laptop's browser can also give up on its
 * graphics when too much comes at once. Lobbies and tours only do it with light graphics
 * (render/lite.ts, a Fire TV).
 */

type Drawn = THREE.Object3D & {
  isMesh?: boolean;
  isPoints?: boolean;
  isLine?: boolean;
  isSprite?: boolean;
  isSkinnedMesh?: boolean;
  isInstancedMesh?: boolean;
  material?: THREE.Material | THREE.Material[];
};

function drawn(o: THREE.Object3D): boolean {
  const d = o as Drawn;
  return !!(d.isMesh || d.isPoints || d.isLine || d.isSprite);
}

/** Roughly one per shader it needs: each material, per kind of thing drawn with it. */
function shaders(o: THREE.Object3D): string[] {
  const d = o as Drawn;
  const kind = d.isSkinnedMesh
    ? 's'
    : d.isInstancedMesh
      ? 'i'
      : d.isPoints
        ? 'p'
        : d.isLine
          ? 'l'
          : d.isSprite
            ? 'x'
            : 'm';
  const m = d.material;
  return (Array.isArray(m) ? m : m ? [m] : []).map((x) => x.uuid + kind);
}

/**
 * Picks each frame's batch: only a few things needing a new shader (the slow part) per frame,
 * fewer after a slow frame, more while frames stay quick. "Slow" is judged against the
 * quickest frame so far, so it works on whatever the device does anyway.
 */
class Pace {
  private fresh = 2;
  private quickest = Infinity;
  private readonly seen = new Set<string>();

  take(queue: THREE.Object3D[], lastFrame: number): THREE.Object3D[] {
    if (lastFrame > 0) this.quickest = Math.min(this.quickest, lastFrame);
    if (lastFrame > Math.max(0.25, this.quickest * 3)) this.fresh = Math.max(1, this.fresh >> 1);
    else this.fresh = Math.min(8, this.fresh * 2);
    let fresh = 0;
    let n = 0;
    for (; n < queue.length && n < 400; n++) {
      const brandNew = shaders(queue[n]!).filter((k) => !this.seen.has(k));
      if (brandNew.length > 0 && n > 0 && fresh + brandNew.length > this.fresh) break;
      fresh += brandNew.length;
      for (const k of brandNew) this.seen.add(k);
    }
    return queue.splice(0, n);
  }
}

/**
 * A lobby or map tour: what shows hides, then comes back a batch per frame and stays. Its
 * scenery appears over the first moments (the lobby does this behind the TV app's loading
 * screen).
 *
 * Each batch is drawn once even if it's off screen (frustum culling off for that one frame):
 * the GPU only prepares what it draws, so otherwise whatever the camera turns to later (the
 * lobby's orbit) would be prepared all at once then, freezing the app.
 */
export class Warmup {
  private readonly hidden: THREE.Object3D[] = [];
  /** Last frame's batch, drawn with culling off; culling goes back on for them next frame. */
  private shown: { o: THREE.Object3D; culled: boolean }[] = [];
  private readonly pace = new Pace();

  constructor(readonly scene: THREE.Scene) {
    scene.traverse((o) => {
      if (drawn(o) && o.visible) {
        o.visible = false;
        this.hidden.push(o);
      }
    });
  }

  get done(): boolean {
    return this.hidden.length === 0 && this.shown.length === 0;
  }

  /** Show the next batch (once per frame, before drawing); `lastFrame` is the last frame's seconds. */
  step(lastFrame: number): void {
    for (const { o, culled } of this.shown) o.frustumCulled = culled;
    this.shown = this.pace
      .take(this.hidden, lastFrame)
      .map((o) => ({ o, culled: o.frustumCulled }));
    for (const { o } of this.shown) {
      o.visible = true;
      o.frustumCulled = false;
    }
  }
}

/** Only the warm-up camera sees this layer (nothing else in the game uses layers). */
const LAYER = 31;

/**
 * A race, before its countdown (RaceSession, which covers the screen meanwhile): everything the
 * race can show, including what stays hidden until it happens (`extras` brings out shields,
 * flames, eagles and one of every item, and returns how to put them back), is drawn a batch per
 * frame, then everything goes back as it was.
 *
 * Everything is made visible for it, and `camera` only sees the batch: its layer is switched on
 * for the batch's things alone (unlike hiding, a layer doesn't hide what's inside a thing).
 */
export class RaceWarmup {
  readonly camera: THREE.PerspectiveCamera;
  private readonly queue: THREE.Object3D[] = [];
  private readonly total: number;
  private readonly saved: [THREE.Object3D, boolean, boolean][] = [];
  private readonly lights: THREE.Object3D[] = [];
  private readonly undo: (() => void)[];
  private batch: THREE.Object3D[] = [];
  private readonly pace = new Pace();
  private last = 0;

  constructor(scene: THREE.Scene, camera: THREE.PerspectiveCamera, extras: () => (() => void)[]) {
    this.undo = extras();
    scene.traverse((o) => {
      // Lights stay as they are (one more light would build shaders the race never uses), and
      // the camera sees them all along: how many there are is part of every shader.
      if ((o as THREE.Light).isLight) {
        if (!o.layers.isEnabled(LAYER)) {
          o.layers.enable(LAYER);
          this.lights.push(o);
        }
        return;
      }
      this.saved.push([o, o.visible, o.frustumCulled]);
      o.visible = true;
      if (drawn(o)) this.queue.push(o);
    });
    this.total = this.queue.length;
    this.camera = camera.clone();
    this.camera.layers.set(LAYER);
  }

  /** How much has been drawn, 0 to 1. */
  get progress(): number {
    return this.total ? 1 - this.queue.length / this.total : 1;
  }

  /**
   * Line up the next batch for this frame's drawing (with `camera`), or, when everything has
   * been drawn, put it all back as it was and return false.
   */
  step(): boolean {
    const now = performance.now();
    const lastFrame = this.last ? (now - this.last) / 1000 : 0;
    this.last = now;
    for (const o of this.batch) o.layers.disable(LAYER);
    this.batch = this.pace.take(this.queue, lastFrame);
    if (this.batch.length > 0) {
      for (const o of this.batch) {
        o.layers.enable(LAYER);
        o.frustumCulled = false;
      }
      return true;
    }
    for (const [o, visible, culled] of this.saved) {
      o.visible = visible;
      o.frustumCulled = culled;
    }
    for (const o of this.lights) o.layers.disable(LAYER);
    this.undo.forEach((u) => u());
    return false;
  }
}
