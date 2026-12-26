import * as THREE from 'three';
import type { Track } from '@epic/sim';

/**
 * The shape of Verdigris Run's land, shared by the ground (ground.ts), the canyon walls standing
 * on it (canyon.ts) and the mine under it (mine.ts), so they always agree.
 */

export const smooth = (x: number, a: number, b: number): number => {
  const t = Math.min(1, Math.max(0, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
};
export const mix = (a: number, b: number, t: number): number => a + (b - a) * t;

function hash(x: number, y: number, z: number): number {
  const s = Math.sin(x * 127.1 + y * 269.5 + z * 311.7) * 43758.5453;
  return s - Math.floor(s);
}
/** Smooth noise, 0..1. */
export function noise(x: number, y = 0, z = 0): number {
  const xi = Math.floor(x),
    yi = Math.floor(y),
    zi = Math.floor(z);
  const f = (t: number) => t * t * (3 - 2 * t);
  const u = f(x - xi),
    v = f(y - yi),
    w = f(z - zi);
  const at = (i: number, j: number, k: number) => hash(xi + i, yi + j, zi + k);
  const row = (j: number, k: number) => mix(at(0, j, k), at(1, j, k), u);
  return mix(mix(row(0, 0), row(1, 0), v), mix(row(0, 1), row(1, 1), v), w);
}
/** Layered noise, -1..1. */
export function rough(x: number, y = 0, z = 0, octaves = 4): number {
  let sum = 0,
    amp = 1,
    total = 0;
  for (let o = 0; o < octaves; o++) {
    sum += (noise(x, y, z) * 2 - 1) * amp;
    total += amp;
    amp *= 0.5;
    x = x * 2.03 + 11.3;
    y = y * 2.03 + 5.1;
    z = z * 2.03 + 7.7;
  }
  return sum / total;
}

/** How far each bed of rock juts out at a height: hard ledges and soft hollows, map-wide. */
export function beds(y: number): number {
  const bed = y / 5.2 + 40;
  const i = Math.floor(bed),
    t = bed - i;
  const a = hash(i, 3, 1) * 2 - 1,
    b = hash(i + 1, 3, 1) * 2 - 1;
  return mix(a, b, smooth(t, 0.82, 1));
}

export interface Canyon {
  s0: number;
  s1: number;
  /** Metres over which the walls rise out of the ground at each end. */
  ease: [number, number];
  /** Distance from the road's edge to the foot of the wall, and the wall's height. */
  gap: (s: number, side: number) => number;
  height: (s: number, side: number) => number;
  /** How far below the road the wall goes on down (under a leap, where the road is in the air). */
  foot?: (s: number) => number;
}

/** A clean drop across the road: under a leap off a ledge. */
export interface Drop {
  x: number;
  z: number;
  /** Forward along the road (level). */
  tx: number;
  tz: number;
  /** Height of the ground below. */
  low: number;
  /** How far each way the cliff runs, and how far out the low ground reaches. */
  half: number;
  reach: number;
}

export class Shape {
  readonly canyons: Canyon[];
  readonly drops: Drop[];
  readonly mine: [number, number];
  readonly bridge: [number, number];
  private minePts: { x: number; z: number; y: number; s: number }[] = [];
  private roadPts: { x: number; z: number; s: number }[] = [];
  private rooms = new Map<number, number>();

  constructor(readonly track: Track) {
    const m = track.def.marks!;
    for (let s = 0; s < track.length; s += 3) {
      const p = track.frameAtS(s).pos;
      this.roadPts.push({ x: p.x, z: p.z, s });
    }
    this.mine = track.def.tunnels![0]!;
    const open = track.def.open ?? [];
    this.bridge = [open[0]![0], open[open.length - 1]![1]];
    const gaps = track.def.gaps!;
    const [, mineGap, , fallsGap] = gaps as [number, number][];
    const top = track.frameAtS(fallsGap![0]).pos.y;
    const bottom = track.frameAtS(m.fallsRunout!).pos.y - 1;

    this.canyons = [
      {
        // The Ribbon Slot: close and very tall, one side always looming over the other.
        s0: m.ribbonSlot! + 14,
        s1: this.mine[0],
        ease: [46, 1],
        gap: (s, side) => 3.6 + 4.5 * noise(s / 38, side * 9),
        height: (s, side) =>
          34 + 30 * noise(s / 95, side * 5 + 2) + 8 * noise(s / 21, side * 3) + (side < 0 ? 5 : 0),
      },
      {
        // Below the Dry Falls: a wide plunge basin closing in to the gorge of the Narrows.
        s0: fallsGap![0] + 7,
        s1: m.rockLeap! + 4,
        ease: [1, 60],
        gap: (s, side) =>
          mix(30, 3.8, smooth(s, m.fallsRunout! + 20, m.narrows! + 10)) +
          (4 + 14 * (1 - smooth(s, m.fallsRunout!, m.narrows!))) * noise(s / 41, side * 7 + 1),
        height: (s, side) => {
          const basin = top - 4 - track.frameAtS(s).pos.y;
          const gorge = 40 + 30 * noise(s / 90, side * 4 + 3) + 8 * noise(s / 19, side * 6);
          return mix(
            s < m.fallsRunout! ? basin : Math.max(basin, 40),
            gorge,
            smooth(s, m.fallsRunout! + 40, m.narrows! + 40),
          );
        },
        foot: (s) =>
          Math.max(0, track.frameAtS(s).pos.y - bottom) *
          (1 - smooth(s, m.fallsRunout! - 20, m.fallsRunout! + 20)),
      },
      {
        // The Crystal Canyon: tight and tall, twisting all the way home.
        s0: m.crystalWalls! - 8,
        s1: m.canyonMouth! - 6,
        ease: [50, 60],
        gap: (s, side) => 3.9 + 4.2 * noise(s / 33, side * 8 + 4),
        height: (s, side) =>
          33 + 26 * noise(s / 80, side * 6 + 5) + 8 * noise(s / 20, side * 4 + 1),
      },
    ];

    const drop = (gap: [number, number], half: number): Drop => {
      const a = track.frameAtS(gap[0]),
        b = track.frameAtS(gap[1] + 40);
      const l = Math.hypot(a.tan.x, a.tan.z);
      return {
        x: a.pos.x,
        z: a.pos.z,
        tx: a.tan.x / l,
        tz: a.tan.z / l,
        low: b.pos.y - 5,
        half,
        reach: gap[1] - gap[0] + 6,
      };
    };
    this.drops = [drop(mineGap!, 120), drop(fallsGap!, 130)];

    for (let s = this.mine[0]; s <= this.mine[1]; s += 3) {
      const p = track.frameAtS(s).pos;
      this.minePts.push({ x: p.x, z: p.z, y: p.y, s });
    }
  }

  /** The canyon at an arc length, if any, and its walls there (0 = no wall). */
  canyonAt(s: number, side: number): { gap: number; height: number; foot: number } | null {
    for (const c of this.canyons) {
      if (s < c.s0 || s > c.s1) continue;
      const k = Math.min(smooth(s - c.s0, 0, c.ease[0]), smooth(c.s1 - s, 0, c.ease[1]));
      const half = this.track.frameAtS(s).width / 2;
      return {
        gap: Math.min(c.gap(s, side), Math.max(1.8, this.room(s, side) - half - 0.6)),
        height: c.height(s, side) * k,
        foot: c.foot?.(s) ?? 0,
      };
    }
    return null;
  }

  /**
   * How far out from the road's centre line at `s` a point can go before some other stretch of
   * the road is nearer: on the inside of a hairpin, half way to the other leg of it. Walls stop
   * there, or they would fold over or stand in the road.
   */
  room(s: number, side: number): number {
    const i = Math.round(s);
    const key = i * 2 + (side > 0 ? 1 : 0);
    const known = this.rooms.get(key);
    if (known !== undefined) return known;
    const f = this.track.frameAtS(i);
    const l = Math.hypot(f.right.x, f.right.z) || 1;
    const rx = (f.right.x / l) * side,
      rz = (f.right.z / l) * side;
    const FAR = 64;
    const near = this.roadPts.filter(
      (p) => Math.abs(p.x - f.pos.x) < FAR * 2 && Math.abs(p.z - f.pos.z) < FAR * 2,
    );
    let r = f.width / 2 + 1;
    for (; r < FAR; r += 0.75) {
      const x = f.pos.x + rx * r,
        z = f.pos.z + rz * r;
      if (near.some((p) => (p.x - x) ** 2 + (p.z - z) ** 2 < (r - 0.45) ** 2)) break;
    }
    this.rooms.set(key, r);
    return r;
  }

  /** Which side of the road at `s` a point is on, and how far from its centre line. */
  side(s: number, x: number, z: number): number {
    const f = this.track.frameAtS(s);
    return Math.sign((x - f.pos.x) * f.right.x + (z - f.pos.z) * f.right.z) || 1;
  }

  /** The nearest point of the mine to a place: how far, how high its floor is, and where. */
  mineNear(x: number, z: number): { d: number; y: number; s: number } {
    let best = { x: 0, z: 0, y: 0, s: 0 },
      bd = Infinity;
    for (const p of this.minePts) {
      const d = (p.x - x) ** 2 + (p.z - z) ** 2;
      if (d < bd) {
        bd = d;
        best = p;
      }
    }
    return { d: Math.sqrt(bd), y: best.y, s: best.s };
  }

  /** Is a place in front of either mouth of the mine (so not under the mountain)? */
  outsideMouths(x: number, z: number, s: number): number {
    // Only the ends of the mine have a front.
    const [a, b] = this.mine;
    const f = this.track.frameAtS(s < a + 4 ? a : b);
    const dir = s < a + 4 ? -1 : s > b - 4 ? 1 : 0;
    return dir ? ((x - f.pos.x) * f.tan.x + (z - f.pos.z) * f.tan.z) * dir : -Infinity;
  }

  /** The mountain's height above the mine's floor. */
  massif(x: number, z: number, y: number): number {
    return y + 34 + 16 * noise(x / 60, 1, z / 60) + 7 * noise(x / 19, 4, z / 19);
  }

  /** Along and across a cliff from its lip. */
  onDrop(d: Drop, x: number, z: number): { u: number; v: number } {
    const dx = x - d.x,
      dz = z - d.z;
    return { u: dx * d.tx + dz * d.tz, v: dx * -d.tz + dz * d.tx };
  }
}

const shapes = new WeakMap<Track, Shape>();
export function shapeOf(track: Track): Shape {
  let s = shapes.get(track);
  if (!s) shapes.set(track, (s = new Shape(track)));
  return s;
}
/** Half the width of the trench the mine runs in, under the mountain. */
export const TRENCH = 21;
/** Where the sun stands: high enough to reach the canyon floors here and there. */
export const SUN = new THREE.Vector3(0.5, 0.72, -0.32).normalize();
