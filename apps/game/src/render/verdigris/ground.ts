import type { Track } from '@epic/sim';
import type { TerrainLook, TerrainOpts } from '../scenery.ts';
import { colourMap, normalMap } from './materials.ts';
import { TRENCH, mix, noise, rough, shapeOf, smooth } from './shape.ts';

/** The land of Verdigris Run: mesas and dunes round a dried-up sea, cut by two canyons. */

const regionAt = (track: Track, s: number): string => {
  let id = '';
  for (const [r, a] of track.def.regions ?? []) if (s >= a) id = r;
  return id;
};

export function terrainOpts(track: Track): TerrainOpts {
  const S = shapeOf(track);
  const gaps = track.def.gaps ?? [];
  const loop = track.def.marks!.loop!;
  const near = (s: number, [a, b]: [number, number], m: number) => s > a - m && s < b + m;
  /** How hilly the land is where a stretch of road runs. */
  const FLAT: Record<string, number> = { mirrorPan: 0.04, windwharf: 0.35, hullgrave: 0.3 };
  return {
    hillAmp: 34,
    hillScale: 170,
    mountainStart: 900,
    mountainAmp: 260,
    // The ground keeps right up under the long steep landing below the Dry Falls.
    steepest: 0.5,
    exclude: (s) =>
      (near(s, [loop, loop + 175], 0) && track.frameAtS(s).up.y < 0.8) ||
      near(s, S.mine, 0) ||
      near(s, S.bridge, -2) ||
      gaps.some((g) => near(s, g as [number, number], 1)),
    wild: (x, z, s, d, base) => {
      // Mesas: the hills cut into flat-topped steps with steep sides.
      const step = 24;
      const lift =
        base + 40 * Math.max(0, noise(x / 210 + 9, 2, z / 210) - 0.5) * smooth(d, 40, 140);
      const k = lift / step,
        i = Math.floor(k);
      const mesa = (i + smooth(k - i, 0.62, 0.94)) * step + (k - i) * 3;
      const flat = FLAT[regionAt(track, s)] ?? 1;
      const near = 1 - smooth(d, 90, 260);
      return mesa * mix(1, flat, near) + 1.6 * rough(x / 34, 0, z / 34, 3);
    },
    post: (x, z, h, s, d) => {
      // Through the mountain runs a trench, which the mine's own rock lines and roofs.
      const m = S.mineNear(x, z);
      const inside = m.d < 210 && S.outsideMouths(x, z, m.s) < 1;
      if (inside && m.d < TRENCH) return m.y - 3.5;
      const road = s >= 0 ? track.frameAtS(s).pos.y - 0.3 : 0;
      // Canyon floors stay level with the road; past the foot of the walls the land is up top.
      if (s >= 0 && d < 170) {
        const w = S.canyonAt(s, S.side(s, x, z));
        if (w && w.height > 0.5) {
          // (Beside the long landing under the falls it drops away to the basin's floor.)
          if (d < w.gap + 6) return Math.min(h, road + 0.25) - w.foot * smooth(d, 0.5, 11) * 0.97;
          const top = road + w.height - 1.5 + 2.5 * rough(x / 23, 3, z / 23, 3);
          const up = mix(road, top, smooth(d, w.gap + 6, w.gap + 10));
          h = mix(up, Math.max(h, road), smooth(d, 62, 170));
        }
      }
      // Under the two cliff leaps the ground falls away in one drop.
      for (const c of S.drops) {
        const { u, v } = S.onDrop(c, x, z);
        const side = Math.abs(v);
        if (u < 3 || side > c.half + 60 || u > c.reach + 90) continue;
        const k = (1 - smooth(side, c.half, c.half + 60)) * (1 - smooth(u, c.reach, c.reach + 90));
        h = mix(h, Math.min(h, c.low + 1.5 * rough(x / 17, 1, z / 17, 3)), k);
      }
      // The Blackvein's mountain (the roads outside it stay clear).
      if (inside) {
        const [t0, t1] = S.mine;
        const mouth = Math.abs(s - t0) < 40 || Math.abs(s - t1) < 40;
        const k = (1 - smooth(m.d, 90, 210)) * (mouth ? 1 : smooth(d, 5, 34));
        h = mix(h, Math.max(h, S.massif(x, z, m.y)), k);
      }
      // The gully the aqueduct strides over.
      if (s >= 0) {
        const mid = (S.bridge[0] + S.bridge[1]) / 2;
        const c = track.frameAtS(mid).pos;
        const r = Math.hypot(x - c.x, z - c.z);
        if (r < 190) h -= 30 * smooth(d, 3, 34) * (1 - smooth(r, 70, 190));
      }
      // Pits under the other two leaps.
      for (const i of [0, 4]) {
        const g = gaps[i]!;
        const c = track.frameAtS((g[0] + g[1]) / 2).pos;
        const r = Math.hypot(x - c.x, z - c.z);
        const half = (g[1] - g[0]) / 2;
        if (r < half * 2.4) h -= 13 * (1 - smooth(r, half * 0.75, half * 2.4)) * smooth(d, 0, 9);
      }
      return h;
    },
  };
}

export function terrainPaint(track: Track): TerrainLook {
  type Mix = [number, number, number, number];
  // Weights: ochre sand, cliff rock, white salt, dark slate; and a tint.
  const LANDS: Record<string, { mix: Mix; tint: [number, number, number] }> = {
    windwharf: { mix: [1, 0, 0.25, 0], tint: [1.12, 1.02, 0.86] },
    mirrorPan: { mix: [0.45, 0, 0.8, 0], tint: [1.0, 0.82, 0.6] },
    ribbonSlot: { mix: [1, 0.1, 0, 0], tint: [1.15, 0.88, 0.7] },
    blackvein: { mix: [0.45, 0.3, 0, 0.5], tint: [0.95, 0.85, 0.78] },
    nautilus: { mix: [0.8, 0, 0.5, 0], tint: [1.12, 1.03, 0.92] },
    glassField: { mix: [0.45, 0.1, 0, 0.75], tint: [0.98, 0.76, 0.6] },
    aqueduct: { mix: [1, 0, 0.05, 0.1], tint: [1.05, 0.98, 0.8] },
    sunmirrors: { mix: [1, 0, 0.2, 0], tint: [1.25, 1.1, 0.82] },
    dryFalls: { mix: [0.9, 0.2, 0.2, 0], tint: [1.1, 0.92, 0.76] },
    narrows: { mix: [1, 0.1, 0, 0.1], tint: [1.05, 0.84, 0.7] },
    hullgrave: { mix: [1, 0, 0.3, 0], tint: [0.98, 0.9, 0.74] },
  };
  return {
    layers: [
      () => colourMap('sand'),
      () => colourMap('cliff'),
      () => colourMap('salt'),
      () => colourMap('cave'),
    ],
    sink: 150,
    normals: () => {
      const a = normalMap('sand'),
        b = normalMap('cliff');
      return a && b ? [a, b] : null;
    },
    paint: (x, z, y, slope, s, d0) => {
      const land = LANDS[regionAt(track, s)] ?? LANDS.dryFalls!;
      const rock = smooth(slope, 0.14, 0.34);
      const [a, b, c, d] = land.mix;
      const patch = noise(x / 46, 2, z / 46);
      const shade = 0.82 + 0.34 * noise(x / 90, 5, z / 90);
      // Dark desert varnish: bands in the bare rock, and burnt patches out on the sand.
      const burnt = Math.max(
        rock * smooth(noise(y / 7.5, 8), 0.62, 0.8) * 0.75,
        (1 - rock) * smooth(noise(x / 70 + 4, 9, z / 70), 0.7, 0.84) * 0.5,
      );
      // Salt lies only where the last water stood: low down, near the old shore.
      const old = (1 - smooth(y, 4, 18)) * (1 - smooth(d0, 150, 260));
      const t = land.tint.map((v) => mix(v, 1.05, rock * 0.4) * shade) as [number, number, number];
      return {
        tint: [t[0] * mix(1, 0.86, burnt), t[1] * mix(1, 0.68, burnt), t[2] * mix(1, 0.58, burnt)],
        splat: [
          (a * (0.7 + 0.6 * patch) + c * (1 - old)) * (1 - rock),
          mix(b, 1, rock),
          c * old * (1 - rock) * (1.3 - 0.6 * patch),
          d * (1 - rock),
        ],
      };
    },
  };
}
