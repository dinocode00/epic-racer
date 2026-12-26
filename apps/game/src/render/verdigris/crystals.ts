import * as THREE from 'three';
import type { Track } from '@epic/sim';
import { V, put } from './kit.ts';

/**
 * Verdigris Run's crystals: one six-sided shape and one material for all of them, tinted a
 * shard at a time (warm colours and violet only: blue and green ones would pass for water and
 * plants from a moving kart). They glow a little by themselves, most at the tip and the edges,
 * so they need no lights of their own.
 */

export const AMBER = 0xff8426,
  CITRINE = 0xffb454,
  ROSE = 0xff5f86,
  MAGENTA = 0xd64fc4,
  VIOLET = 0xb866e8;

let mat: THREE.MeshStandardMaterial | null = null;
export function crystalMaterial(): THREE.MeshStandardMaterial {
  if (mat) return mat;
  mat = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    roughness: 0.1,
    metalness: 0.1,
    emissive: 0xffffff,
    emissiveIntensity: 0.8,
    envMapIntensity: 1.15,
    flatShading: true,
  });
  mat.onBeforeCompile = (sh) => {
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vIn;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvIn = position;');
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vIn;')
      .replace(
        '#include <emissivemap_fragment>',
        `#include <emissivemap_fragment>
        vec3 eye = normalize(vViewPosition);
        float facing = abs(dot(eye, normal));
        float tip = clamp(vIn.y, 0.0, 1.0);
        // Flaws and veils inside, shifting as you go by: it reads as clear, though it's solid.
        vec3 q = vIn + 0.22 * eye;
        float veil = sin(q.x * 9.0 + 3.0 * sin(q.y * 11.0)) * sin(q.z * 10.0 + 2.5 * sin(q.y * 8.0 + 1.0));
        float clear = smoothstep(-0.2, 0.9, veil);
        vec3 hue = diffuseColor.rgb;
        vec3 deep = hue * hue * 0.5;
        vec3 pale = mix(hue, vec3(1.0), 0.42);
        vec3 inside = mix(deep, hue, 0.45 + 0.55 * clear);
        inside = mix(inside, pale, 0.65 * pow(1.0 - facing, 1.6) + 0.35 * tip * clear);
        totalEmissiveRadiance *= inside * (0.3 + 0.55 * tip * tip);
        diffuseColor.rgb = inside * (0.35 + 0.5 * tip);`,
      );
  };
  mat.customProgramCacheKey = () => 'crystal';
  return mat;
}

/** A crystal 1 tall and about 1 across, growing up from the origin to an off-centre point. */
export function crystalGeometry(): THREE.BufferGeometry {
  const rings: [number, number][] = [
    [0, 0.44],
    [0.42, 0.5],
    [0.8, 0.43],
  ];
  const pos: number[] = [];
  const at = (k: number, i: number) => {
    const a = (i / 6) * Math.PI * 2;
    // No two sides the same width, and the shoulder cut on the slant.
    const r = rings[k]![1] * (1 + 0.14 * Math.sin(i * 2.6 + 1));
    const y = rings[k]![0] + (k === 2 ? 0.07 * Math.sin(a + 0.7) : 0);
    return [Math.cos(a) * r, y, Math.sin(a) * r];
  };
  const tip = [0.1, 1, -0.06];
  for (let i = 0; i < 6; i++) {
    for (let k = 0; k < 2; k++) {
      const a = at(k, i),
        b = at(k, (i + 1) % 6),
        c = at(k + 1, i),
        d = at(k + 1, (i + 1) % 6);
      pos.push(...a, ...c, ...b, ...b, ...c, ...d);
    }
    pos.push(...at(2, i), ...tip, ...at(2, (i + 1) % 6));
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(new Float32Array((pos.length / 3) * 2), 2));
  g.computeVertexNormals();
  return g;
}

/** Collects crystals all over the map and draws them a stretch at a time. */
export class Crystals {
  private spots = new Map<number, { m: THREE.Matrix4; c: THREE.Color }[]>();
  private tint = new THREE.Color();

  /** `s`: roughly where along the lap it stands. */
  add(s: number, m: THREE.Matrix4, colour: number, light = 1): void {
    const key = Math.floor(s / 260);
    (this.spots.get(key) ?? this.spots.set(key, []).get(key)!).push({
      m,
      c: this.tint.setHex(colour).multiplyScalar(light).clone(),
    });
  }

  /** From `foot`, `long` metres along `dir`, `wide` across. */
  point(
    s: number,
    foot: THREE.Vector3,
    dir: THREE.Vector3,
    long: number,
    wide: number,
    colour: number,
    light = 1,
  ): void {
    const q = new THREE.Quaternion().setFromUnitVectors(V(0, 1, 0), dir.clone().normalize());
    this.add(s, new THREE.Matrix4().compose(foot, q, V(wide, long, wide)), colour, light);
  }

  /** One tall crystal with smaller ones leaning out round its foot, all within `reach`. */
  cluster(
    s: number,
    foot: THREE.Vector3,
    tall: number,
    roll: () => number,
    colours: number[],
    o: { count?: number; wide?: number; reach?: number } = {},
  ): void {
    const wide = o.wide ?? tall * 0.24 + 0.4;
    const reach = o.reach ?? tall * 0.5 + 1;
    const pick = () => colours[Math.floor(roll() * colours.length)]!;
    this.add(s, put(foot, roll() * 6.3, V(wide, tall, wide)), pick(), 0.85 + roll() * 0.3);
    const n = o.count ?? 4;
    for (let i = 0; i < n; i++) {
      const a = (i / n) * Math.PI * 2 + roll();
      const h = tall * (0.28 + roll() * 0.38);
      const lean = Math.min(0.75, (reach - wide * 0.3) / h) * (0.35 + roll() * 0.65);
      const w = Math.min(wide * 0.75, h * 0.26 + 0.2);
      this.point(
        s,
        foot.clone().add(V(Math.cos(a) * wide * 0.3, 0, Math.sin(a) * wide * 0.3)),
        V(Math.cos(a) * lean, 1, Math.sin(a) * lean),
        h,
        w,
        pick(),
        0.8 + roll() * 0.4,
      );
    }
  }

  into(scene: THREE.Object3D): void {
    const g = crystalGeometry();
    for (const list of this.spots.values()) {
      const im = new THREE.InstancedMesh(g, crystalMaterial(), list.length);
      list.forEach(({ m, c }, i) => {
        im.setMatrixAt(i, m);
        im.setColorAt(i, c);
      });
      im.castShadow = im.receiveShadow = true;
      im.computeBoundingSphere();
      scene.add(im);
    }
    this.spots.clear();
  }
}

/** The hairpins: [mark, which way it turns (+1 right), radius, degrees]. */
export const HAIRPINS: readonly [string, number, number, number][] = [
  ['hairpin1', 1, 14, 160],
  ['hairpin2', -1, 14, 165],
  ['deepVein', 1, 15, 150],
  ['shardHairpin', -1, 14, 170],
  ['step1', 1, 14, 165],
  ['step2', -1, 14, 165],
  ['crystalHairpin', -1, 14, 165],
];

/** The point a hairpin turns round (at the height of the road there). */
export function hairpinCentre(track: Track, name: string): { s: number; p: THREE.Vector3 } {
  const [mark, dir, r, deg] = HAIRPINS.find((h) => h[0] === name)!;
  const s = track.def.marks![mark]!;
  const f = track.frameAtS(s);
  const l = Math.hypot(f.right.x, f.right.z);
  const mid = s + (deg / 360) * Math.PI * r;
  return {
    s: mid,
    p: V(
      f.pos.x + (f.right.x / l) * dir * r,
      track.frameAtS(mid).pos.y,
      f.pos.z + (f.right.z / l) * dir * r,
    ),
  };
}
