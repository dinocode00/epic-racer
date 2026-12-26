import * as THREE from 'three';
import * as tex from '../textures.ts';
import { AMBER, CITRINE, ROSE, VIOLET, crystalGeometry, crystalMaterial } from './crystals.ts';
import { V, dice } from './kit.ts';

/** Streaks of sand round a spinning column. */
function streaks(): THREE.CanvasTexture {
  const roll = dice(9);
  return tex.decal(
    (x, w, h) => {
      for (let i = 0; i < 60; i++) {
        const y = roll() * h,
          from = roll() * w,
          len = w * (0.25 + roll() * 0.5);
        const a = 0.3 + roll() * 0.6;
        // Drawn twice, so the picture joins up with itself round the column.
        for (const o of [0, -w]) {
          const g = x.createLinearGradient(from + o, 0, from + o + len, 0);
          g.addColorStop(0, 'rgba(255,238,212,0)');
          g.addColorStop(0.5, `rgba(255,238,212,${a})`);
          g.addColorStop(1, 'rgba(255,238,212,0)');
          x.fillStyle = g;
          x.fillRect(from + o, y, len, 2 + roll() * 8);
        }
      }
    },
    256,
    128,
  );
}

/**
 * Verdigris Run's rescuer: a whirlwind of sand and crystal that scoops a kart up and sets it
 * down again. The kart sits in the middle of it (the origin is a little above the kart, where
 * the Great Eagle would be), the column reaching from below the wheels to over the roof.
 * `golden`: the power-up that carries you forward, so it's never mistaken for a rescue.
 */
export function whirlwind(golden = false): { group: THREE.Group; flap: (t: number) => void } {
  const g = new THREE.Group();
  const map = streaks();
  const layers = (
    [
      [1.9, 3.1, 0.85, golden ? 0xffc040 : 0xd29a68],
      [1.45, 2.5, 0.7, golden ? 0xffe29a : 0xecc79c],
    ] as const
  ).map(([low, high, opacity, color], i) => {
    const geo = new THREE.CylinderGeometry(high, low, 6.4, 22, 8, true).translate(0, -0.4, 0);
    const p = geo.attributes.position!;
    for (let n = 0; n < p.count; n++) {
      const y = (p.getY(n) + 3.6) / 6.4;
      p.setX(n, p.getX(n) + Math.sin(y * 5 + i * 2) * 0.28 * y);
      p.setZ(n, p.getZ(n) + Math.cos(y * 4 + i) * 0.28 * y);
    }
    const m = new THREE.Mesh(
      geo,
      new THREE.MeshBasicMaterial({
        map,
        color,
        transparent: true,
        opacity,
        depthWrite: false,
        side: THREE.DoubleSide,
      }),
    );
    g.add(m);
    return m;
  });
  // Rings of dust where it stands and where it opens out.
  const puffs = Array.from({ length: 9 }, (_, i) => {
    const sp = new THREE.Sprite(
      new THREE.SpriteMaterial({
        map: tex.softDot(),
        color: golden ? 0xffd070 : 0xd8a878,
        transparent: true,
        opacity: 0.45,
        depthWrite: false,
      }),
    );
    sp.scale.setScalar(i < 5 ? 2.1 : 1.7);
    g.add(sp);
    return sp;
  });
  // Crystals caught up in it, going round.
  const roll = dice(golden ? 4 : 3);
  const geo = crystalGeometry().translate(0, -0.5, 0);
  const tints = golden ? [CITRINE, AMBER] : [AMBER, ROSE, VIOLET, CITRINE];
  const N = 20;
  const shards = new THREE.InstancedMesh(geo, crystalMaterial(), N);
  const c = new THREE.Color();
  const orbit = Array.from({ length: N }, (_, i) => {
    shards.setColorAt(i, c.setHex(tints[i % tints.length]!));
    const y = -3.2 + (i / N) * 5.8;
    return {
      y,
      r: 2 + ((y + 3.4) / 6) * 1.2 + roll() * 0.4,
      a: roll() * 6.3,
      v: 4.2 - i * 0.07,
      size: 0.2 + roll() * 0.32,
      spin: roll() * 6,
    };
  });
  shards.frustumCulled = false;
  g.add(shards);

  const q = new THREE.Quaternion(),
    e = new THREE.Euler(),
    m4 = new THREE.Matrix4();
  const flap = (t: number) => {
    layers[0]!.rotation.y = -t * 6;
    layers[1]!.rotation.y = -t * 9;
    puffs.forEach((p, i) => {
      const low = i < 5;
      const a = -t * (low ? 3 : 2.4) + (i * Math.PI * 2) / (low ? 5 : 4);
      const r = low ? 1.9 : 2.9;
      p.position.set(Math.cos(a) * r, low ? -3.5 : 2.5, Math.sin(a) * r);
    });
    orbit.forEach((o, i) => {
      const a = o.a - t * o.v;
      e.set(t * 2 + o.spin, a, t * 1.4 + o.spin);
      m4.compose(
        V(Math.cos(a) * o.r, o.y + Math.sin(t * 2 + o.spin) * 0.25, Math.sin(a) * o.r),
        q.setFromEuler(e),
        V(o.size * 0.42, o.size * 1.5, o.size * 0.42),
      );
      shards.setMatrixAt(i, m4);
    });
    shards.instanceMatrix.needsUpdate = true;
  };
  flap(0);
  return { group: g, flap };
}
