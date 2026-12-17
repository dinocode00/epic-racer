import * as THREE from 'three';
import type { KartView } from '../render/kartView.ts';

/** Another player's name starts to show over their vehicle within this distance (m)... */
const NEAR = 45;
/** ...and is as clear as it gets within this one. */
const CLEAR = 16;
/** Never more than this opaque: a hint, not a label. */
const MOST = 0.72;

export interface TagTarget {
  /** The kart's index in the race (to tell the names apart). */
  id: number;
  view: KartView;
  name: string;
  color: string;
}

const at = new THREE.Vector3();
const fract = (x: number) => x - Math.floor(x);

/**
 * Faint names over the other players' vehicles near one player, drawn over their viewport:
 * coming up behind someone, their name flickers into view above them, so you can tell who's
 * driving it. AI racers have none.
 */
export class NameTags {
  private els = new Map<number, HTMLDivElement>();

  constructor(private parent: HTMLElement) {}

  private el(t: TagTarget): HTMLDivElement {
    let el = this.els.get(t.id);
    if (!el) {
      el = document.createElement('div');
      el.className = 'ntag';
      this.parent.appendChild(el);
      this.els.set(t.id, el);
    }
    if (el.textContent !== t.name) el.textContent = t.name;
    el.style.setProperty('--c', t.color);
    return el;
  }

  /**
   * Place the names for this frame, as seen through `camera` (just drawn) by the player
   * driving `me`. `time` in seconds.
   */
  update(camera: THREE.PerspectiveCamera, me: KartView, others: TagTarget[], time: number): void {
    camera.updateMatrixWorld();
    for (const t of others) {
      const el = this.el(t);
      const d = t.view.pos.distanceTo(me.pos);
      // Too far, or a kart this camera hides because it sits right on top of it.
      let show = d < NEAR && !t.view.crowds(camera.position);
      if (show) {
        t.view.namePoint(at).project(camera);
        show = at.z > -1 && at.z < 1 && Math.abs(at.x) < 1.1 && Math.abs(at.y) < 1.1;
      }
      if (!show) {
        if (el.style.display !== 'none') el.style.display = 'none';
        continue;
      }
      el.style.display = '';
      const near = d <= CLEAR ? 1 : 1 - (d - CLEAR) / (NEAR - CLEAR);
      // A soft shimmer, with now and then a brief drop (like a weak signal).
      let flicker = 0.8 + 0.2 * Math.sin(time * 37 + t.id * 2.1) * Math.sin(time * 11.3 + t.id);
      if (fract(Math.sin(Math.floor(time * 14) * 12.9898 + t.id * 78.233) * 43758.5453) < 0.12)
        flicker *= 0.35;
      const size = Math.min(1.15, Math.max(0.55, 14 / Math.max(d, 1)));
      el.style.opacity = (MOST * near * near * flicker).toFixed(3);
      el.style.left = `${((at.x + 1) * 50).toFixed(2)}%`;
      el.style.top = `${((1 - at.y) * 50).toFixed(2)}%`;
      el.style.transform = `translate(-50%, -100%) scale(${size.toFixed(3)})`;
    }
  }
}
