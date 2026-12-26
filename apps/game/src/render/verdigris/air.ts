import * as THREE from 'three';
import { LITE, LOW_QUALITY } from '../lite.ts';
import type { DressContext } from '../themes.ts';
import * as tex from '../textures.ts';
import { off } from '../trackMesh.ts';
import { type Hook, Parts, V, beside, dice } from './kit.ts';
import { SUN, mix, shapeOf } from './shape.ts';

/** A shaft of light: soft at both sides, fading out at both ends. */
export function beamPicture(): THREE.Texture {
  return tex.decal(
    (x, w, h) => {
      const across = x.createLinearGradient(0, 0, w, 0);
      across.addColorStop(0, 'rgba(255,255,255,0)');
      across.addColorStop(0.35, 'rgba(255,255,255,0.8)');
      across.addColorStop(0.6, 'rgba(255,255,255,0.5)');
      across.addColorStop(1, 'rgba(255,255,255,0)');
      x.fillStyle = across;
      x.fillRect(0, 0, w, h);
      x.globalCompositeOperation = 'destination-in';
      const down = x.createLinearGradient(0, 0, 0, h);
      down.addColorStop(0, 'rgba(0,0,0,0)');
      down.addColorStop(0.18, 'rgba(0,0,0,1)');
      down.addColorStop(0.55, 'rgba(0,0,0,0.6)');
      down.addColorStop(1, 'rgba(0,0,0,0)');
      x.fillStyle = down;
      x.fillRect(0, 0, w, h);
    },
    64,
    256,
  );
}

/** Fades a light shaft out with distance, or from afar it stands over the hills like a pillar. */
export function onlyNear<T extends THREE.Material>(m: T): T {
  m.onBeforeCompile = (sh) => {
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', '#include <common>\nvarying float vFar;')
      .replace('#include <project_vertex>', '#include <project_vertex>\nvFar = -mvPosition.z;');
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <common>', '#include <common>\nvarying float vFar;')
      .replace(
        '#include <map_fragment>',
        '#include <map_fragment>\ndiffuseColor.a *= 1.0 - smoothstep(90.0, 230.0, vFar);',
      );
  };
  m.customProgramCacheKey = () => 'only-near';
  return m;
}

/**
 * What hangs in the air: grit on the wind, haze lying in the canyons and shafts of sun slanting
 * down into them. All flat pictures with soft edges, and few of them: big see-through things
 * cost the most to draw, so light graphics go without.
 */
export function dressAir(ctx: DressContext): Hook {
  if (LITE || LOW_QUALITY) return () => {};
  const { scene, track } = ctx;
  const S = shapeOf(track);
  const roll = dice(18);
  const m = track.def.marks!;

  // ---- Shafts of sunlight between the canyon walls.
  const beam = beamPicture();
  const light = onlyNear(
    new THREE.MeshBasicMaterial({
      map: beam,
      color: 0xffdca8,
      transparent: true,
      opacity: 0.2,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      side: THREE.DoubleSide,
      fog: false,
    }),
  );
  const shafts = new Parts();
  const down = SUN.clone().negate();
  const turn = new THREE.Quaternion().setFromUnitVectors(V(0, -1, 0), down);
  for (const c of S.canyons)
    for (let s = c.s0 + 45; s < c.s1 - 40; s += 44 + roll() * 40) {
      // (None by the Dry Falls, where they'd pass for falling water.)
      if (S.canyonAt(s, 1)!.foot > 3 || (s > m.dryFalls! && s < m.narrows! + 60)) continue;
      const f = track.frameAtS(s);
      const len = 30;
      const foot = off(f, (roll() - 0.5) * f.width, -3);
      const mid = V(foot.x, foot.y, foot.z).addScaledVector(SUN, len / 2);
      const w = 4 + roll() * 6;
      for (const a of [0, Math.PI / 2])
        shafts.add(
          light,
          new THREE.PlaneGeometry(w, len)
            .rotateY(a + s)
            .applyQuaternion(turn)
            .translate(mid.x, mid.y, mid.z),
        );
    }
  // And one straight down each mouth of the mine.
  shafts.into(scene, { cast: false, receive: false });

  // ---- Haze lying low: in the canyons, and thick where the Dry Falls used to land.
  const veil = (color: number, opacity: number, size: [number, number], at: THREE.Vector3[]) =>
    at.map((p) => {
      const sp = new THREE.Sprite(
        new THREE.SpriteMaterial({
          map: tex.softDot(),
          color,
          transparent: true,
          opacity,
          depthWrite: false,
        }),
      );
      sp.position.copy(p);
      sp.scale.set(size[0], size[1], 1);
      scene.add(sp);
      return { sp, x: p.x, z: p.z };
    });
  const low: THREE.Vector3[] = [];
  for (let s = m.fallsRunout! - 50; s < m.narrows! - 10; s += 42)
    for (const side of [-1, 1]) low.push(beside(ctx, s, side * (24 + roll() * 8), 4));
  const mist = [
    ...veil(0xd9b48c, 0.16, [58, 17], low),
    ...veil(
      0xe0c8a4,
      0.13,
      [70, 15],
      [0.25, 0.6, 0.9].map((k) => {
        const s = mix(m.mirrorPan!, m.ribbonSlot!, k);
        return beside(ctx, s, (k > 0.5 ? 1 : -1) * 75, 4);
      }),
    ),
  ];

  // ---- Grit on the wind, along the open stretches.
  const COUNT = 2600;
  const pos = new Float32Array(COUNT * 3),
    seed = new Float32Array(COUNT);
  const quiet = (s: number) => s > S.mine[0] - 30 && s < S.mine[1] + 10;
  for (let i = 0; i < COUNT; i++) {
    let s = roll() * track.length;
    while (quiet(s)) s = roll() * track.length;
    const p = off(track.frameAtS(s), (roll() - 0.5) * 46, 0.3 + roll() * roll() * 9);
    pos.set([p.x, p.y, p.z], i * 3);
    seed[i] = roll() * 100;
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  g.setAttribute('seed', new THREE.BufferAttribute(seed, 1));
  const time = { value: 0 };
  const grit = new THREE.PointsMaterial({
    map: tex.softDot(),
    color: 0xffe2b4,
    size: 0.22,
    transparent: true,
    opacity: 0.55,
    depthWrite: false,
  });
  // Blown about in the shader, so nothing is recalculated each frame here.
  grit.onBeforeCompile = (sh) => {
    sh.uniforms.uT = time;
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', '#include <common>\nattribute float seed;\nuniform float uT;')
      .replace(
        '#include <begin_vertex>',
        `#include <begin_vertex>
        float ft = fract(uT * 0.11 + seed);
        transformed.x += (ft - 0.5) * 34.0;
        transformed.z += (ft - 0.5) * 14.0 + sin(uT * 0.9 + seed * 7.0) * 1.2;
        transformed.y += sin(uT * 1.3 + seed * 13.0) * 0.6;`,
      );
  };
  grit.customProgramCacheKey = () => 'grit';
  const dust = new THREE.Points(g, grit);
  dust.frustumCulled = false;
  scene.add(dust);

  return (t) => {
    time.value = t;
    mist.forEach(({ sp, x, z }, i) => {
      sp.position.x = x + Math.sin(t * 0.09 + i) * 6;
      sp.position.z = z + Math.cos(t * 0.07 + i * 2) * 6;
    });
  };
}
