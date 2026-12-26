import * as THREE from 'three';
import type { HazardState } from '@epic/sim';
import {
  type Ctx,
  type HazardView,
  V,
  WORLD_UP,
  face,
  frameAt,
  rider,
  simple,
  telegraph,
  updateRing,
} from '../hazardKit.ts';
import { MAT } from '../modelKit.ts';
import * as tex from '../textures.ts';
import { beamPicture, onlyNear } from './air.ts';
import { Parts, metres, put } from './kit.ts';
import { glassMaterial, landYacht, shardGeometry } from './lands.ts';
import { surface } from './materials.ts';

/** The things to dodge on Verdigris Run (see render/hazardViews.ts). */

type Make = (h: HazardState) => HazardView;
const DUST = new THREE.Color(0.6, 0.38, 0.2);
const SAND = new THREE.Color(0.86, 0.64, 0.4);
const SPARK = new THREE.Color(1.5, 1.1, 0.5);
const ARC = new THREE.Color(0.7, 1.3, 1.6);
const p = new THREE.Vector3();
const v = new THREE.Vector3();
const wild = () => Math.random() - 0.5;

/** An iron tub with ore in it, about 2.4 m across, hanging or on wheels; its foot at y = 0. */
function tub(parts: Parts): void {
  const iron = surface('rust', { metalness: 0.35, side: THREE.DoubleSide });
  parts.add(
    iron,
    metres(new THREE.CylinderGeometry(1.45, 1, 1.5, 6, 1, true).translate(0, 1.15, 0), 2),
  );
  parts.add(iron, metres(new THREE.CylinderGeometry(1, 1, 0.12, 6).translate(0, 0.42, 0), 2));
  parts.add(
    iron,
    new THREE.TorusGeometry(1.45, 0.1, 6, 6).rotateX(Math.PI / 2).rotateY(Math.PI / 6),
    put(V(0, 1.9, 0)),
  );
  const ore = MAT.glow(0x9a6cff, 0.55);
  for (let i = 0; i < 9; i++)
    parts.add(
      ore,
      new THREE.IcosahedronGeometry(0.42, 0),
      put(
        V(Math.cos(i * 2.4) * 0.09 * i, 1.75 + (i % 3) * 0.15, Math.sin(i * 2.4) * 0.09 * i),
        i,
        0.8 + (i % 4) * 0.2,
      ),
    );
}

const oreCart = () => {
  const g = new THREE.Group();
  const parts = new Parts();
  tub(parts);
  const iron = MAT.paint(0x2a2624, 0.6, 0.6);
  for (const x of [-0.95, 0.95])
    for (const z of [-0.7, 0.7])
      parts.add(
        iron,
        new THREE.CylinderGeometry(0.36, 0.36, 0.16, 14).rotateZ(Math.PI / 2),
        put(V(x, 0.36, z)),
      );
  parts.into(g);
  // A lantern front and back: in the mine it's the first you see of one.
  const lamps = new THREE.Group();
  for (const z of [-1.55, 1.55]) {
    const l = new THREE.Mesh(new THREE.SphereGeometry(0.17, 10, 8), MAT.glow(0xffb050, 3));
    l.position.set(0, 1.5, z);
    const halo = new THREE.Sprite(
      new THREE.SpriteMaterial({
        map: tex.softDot(),
        color: 0xff9a40,
        transparent: true,
        opacity: 0.5,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      }),
    );
    halo.scale.setScalar(3.4);
    halo.position.copy(l.position);
    lamps.add(l, halo);
  }
  g.add(lamps);
  return { group: g, animate: (t: number) => void (lamps.position.x = Math.sin(t * 9) * 0.04) };
};

/** Something heavy swinging across the road on a chain from a beam overhead. */
function swinging(make: () => THREE.Object3D, height: number): Make {
  return () => {
    const root = new THREE.Group();
    const load = make();
    const chain = new THREE.Mesh(
      new THREE.CylinderGeometry(0.09, 0.09, 1, 6).translate(0, -0.5, 0),
      MAT.paint(0x4a3f38, 0.6, 0.6),
    );
    const beam = new THREE.Mesh(metres(new THREE.BoxGeometry(1, 0.9, 0.9), 0.5), surface('deck'));
    const posts = [-1, 1].map(
      () => new THREE.Mesh(new THREE.CylinderGeometry(0.45, 0.6, height + 6, 8), surface('deck')),
    );
    for (const o of [load, chain, beam, ...posts]) o.traverse((q) => (q.castShadow = true));
    root.add(load, chain, beam, ...posts);
    let placed = false;
    return {
      root,
      update(h, c) {
        root.visible = h.present;
        if (!placed) {
          placed = true;
          const b = frameAt(c.track, h.s, 0);
          const w = c.track.frameAtS(h.s).width / 2 + 1.7;
          beam.position.copy(b.pos).addScaledVector(WORLD_UP, height);
          beam.scale.x = w * 2 + 1.5;
          face(beam, b.tan, WORLD_UP);
          posts.forEach((q, i) => {
            q.position.copy(b.pos).addScaledVector(b.right, (i ? 1 : -1) * w);
            q.position.y = b.pos.y + height / 2 - 2.6;
          });
        }
        const b = frameAt(c.track, h.s, h.lat);
        const mid = frameAt(c.track, h.s, 0);
        p.copy(mid.pos).addScaledVector(WORLD_UP, height);
        load.position.copy(b.pos).addScaledVector(WORLD_UP, 0.25 + h.lat * h.lat * 0.025);
        v.copy(load.position).addScaledVector(WORLD_UP, 2).sub(p);
        chain.position.copy(p);
        chain.scale.y = v.length();
        chain.quaternion.setFromUnitVectors(DOWNWARD, v.normalize());
        face(load, b.tan, v.negate());
      },
    };
  };
}
const DOWNWARD = V(0, -1, 0);

const oreBucket = () => {
  const g = new THREE.Group();
  const parts = new Parts();
  tub(parts);
  const iron = MAT.paint(0x4a3f38, 0.6, 0.6);
  for (let i = 0; i < 3; i++) {
    const a = (i / 3) * Math.PI * 2;
    parts.add(
      iron,
      new THREE.CylinderGeometry(0.05, 0.05, 1.75, 5).rotateX(-0.95).rotateY(-a + Math.PI / 2),
      put(V(Math.cos(a) * 0.7, 2.4, Math.sin(a) * 0.7)),
    );
  }
  parts.into(g);
  return g;
};

const anchor = () => {
  const g = new THREE.Group();
  const parts = new Parts();
  const iron = surface('rust', { metalness: 0.35 });
  parts.add(iron, metres(new THREE.CylinderGeometry(0.22, 0.3, 3.6, 10).translate(0, 2.1, 0), 2));
  parts.add(
    iron,
    metres(new THREE.TorusGeometry(1.7, 0.27, 8, 20, Math.PI).rotateZ(Math.PI), 2),
    put(V(0, 2, 0)),
  );
  parts.add(
    iron,
    metres(new THREE.CylinderGeometry(0.17, 0.17, 2.6, 8).rotateX(Math.PI / 2), 2),
    put(V(0, 3.4, 0)),
  );
  parts.add(iron, new THREE.TorusGeometry(0.38, 0.1, 8, 16), put(V(0, 4.15, 0)));
  for (const s of [-1, 1])
    parts.add(iron, metres(new THREE.ConeGeometry(0.55, 1, 4), 2), put(V(s * 1.7, 2.25, 0)));
  parts.into(g);
  return g;
};

/** Hot air from under the crust: a mutter first, then a blast of sand that throws you. */
const geyser: Make = () => {
  const root = new THREE.Group();
  const ring = telegraph(2.4);
  const mound = new THREE.Mesh(
    new THREE.TorusGeometry(1, 0.32, 8, 20).rotateX(Math.PI / 2).scale(1, 0.5, 1),
    surface('sand', { color: 0xd8a878 }),
  );
  const jet = new THREE.Mesh(
    new THREE.CylinderGeometry(1.7, 0.6, 1, 16, 1, true).translate(0, 0.5, 0),
    new THREE.MeshBasicMaterial({
      color: 0xd9a066,
      transparent: true,
      opacity: 0.42,
      depthWrite: false,
      side: THREE.DoubleSide,
    }),
  );
  root.add(ring, mound, jet);
  let up = 0;
  return {
    root,
    update(h, c) {
      const b = frameAt(c.track, h.s, h.lat);
      updateRing(ring, h, c, b);
      mound.position.copy(b.pos);
      up += ((h.active ? 1 : 0) - up) * Math.min(1, c.dt * (h.active ? 14 : 5));
      jet.visible = up > 0.02;
      jet.position.copy(b.pos);
      jet.scale.set(0.6 + up * 0.7, 15 * up, 0.6 + up * 0.7);
      const n = h.active ? 3 : h.warning && Math.random() < 0.5 ? 1 : 0;
      for (let i = 0; i < n; i++)
        c.fx.smoke.emit(
          p.copy(b.pos).addScaledVector(b.up, 0.4),
          v.set(wild() * 4, h.active ? 13 + Math.random() * 7 : 2, wild() * 4),
          SAND,
          0.55,
          1.5,
          1.4,
          2.5,
        );
    },
  };
};

/** A side wind pouring through a crack in the canyon: streaks of dust across the road. */
const gust: Make = () => {
  const root = new THREE.Group();
  return {
    root,
    update(h, c) {
      if (Math.random() > c.dt * 30) return;
      const b = frameAt(c.track, h.s + wild() * h.def.r * 2, h.lat + 6);
      c.fx.smoke.emit(
        p.copy(b.pos).addScaledVector(b.up, 0.3 + Math.random() * 2.2),
        v.copy(b.right).multiplyScalar(-13 - Math.random() * 5),
        DUST,
        0.4,
        0.9,
        1.5,
        1.5,
      );
    },
  };
};

/** The mine's stamping press: hauled up, then dropped. */
const stampPress: Make = () => {
  const root = new THREE.Group();
  const ring = telegraph(2.4);
  const press = new THREE.Group();
  const parts = new Parts();
  const iron = surface('rust', { metalness: 0.4 });
  parts.add(iron, metres(new THREE.CylinderGeometry(1.9, 2.1, 1.5, 8), 2), put(V(0, 0.75, 0)));
  parts.add(iron, metres(new THREE.CylinderGeometry(0.55, 0.55, 7, 10), 2), put(V(0, 5, 0)));
  parts.add(
    MAT.glow(0xff8a30, 1.6),
    new THREE.TorusGeometry(2.05, 0.09, 6, 8).rotateX(Math.PI / 2),
    put(V(0, 0.35, 0)),
  );
  parts.into(press);
  root.add(ring, press);
  let y = 5.2,
    hit = false;
  return {
    root,
    update(h, c) {
      const b = frameAt(c.track, h.s, h.lat);
      updateRing(ring, h, c, b);
      const want = h.active ? 0.05 : h.warning ? 5.6 + Math.sin(c.t * 40) * 0.05 : 5.2;
      y += (want - y) * Math.min(1, c.dt * (h.active ? 26 : 2.2));
      press.position.copy(b.pos).addScaledVector(b.up, y);
      face(press, b.tan, b.up);
      if (h.active && !hit) {
        hit = true;
        for (let i = 0; i < 22; i++)
          c.fx.sparks.emit(
            p.copy(b.pos).addScaledVector(b.up, 0.3),
            v.set(wild() * 14, 2 + Math.random() * 5, wild() * 14),
            SPARK,
            1,
            0.22,
            0.6,
          );
      }
      if (!h.active) hit = false;
    },
  };
};

const glassSpire = () => {
  const g = new THREE.Group();
  const parts = new Parts();
  const shard = shardGeometry();
  parts.add(glassMaterial(), shard, put(V(0, -0.4, 0), 0.4, V(2.3, 9.5, 2.3)));
  for (let i = 0; i < 5; i++) {
    const a = i * 1.26;
    parts.add(
      glassMaterial(),
      shard,
      put(V(Math.cos(a) * 0.8, -0.4, Math.sin(a) * 0.8), i * 2, V(1.1, 3 + (i % 3) * 1.2, 1.1), [
        Math.sin(a) * 0.4,
        -Math.cos(a) * 0.4,
      ]),
    );
  }
  parts.into(g);
  return g;
};

/** Lightning out of a clear sky: the sand sings, then it strikes. */
const lightning: Make = () => {
  const root = new THREE.Group();
  const ring = telegraph(2.6);
  const bolts = Array.from({ length: 3 }, (_, k) => {
    const pts: THREE.Vector3[] = [];
    let x = 0,
      z = 0;
    for (let i = 0; i <= 14; i++) {
      pts.push(V(x, i * 5, z));
      x += Math.sin(i * 12.9 + k * 7) * 2.4;
      z += Math.cos(i * 7.3 + k * 4) * 2.4;
    }
    const m = new THREE.Mesh(
      new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts, false, 'catmullrom', 0), 56, 0.17, 5),
      MAT.glow(0xcff4ff, 5),
    );
    m.visible = false;
    return m;
  });
  root.add(ring, ...bolts);
  let struck = false;
  return {
    root,
    update(h, c) {
      const b = frameAt(c.track, h.s, h.lat);
      updateRing(ring, h, c, b);
      const pick = Math.floor(c.t * 22) % 4;
      bolts.forEach((m, i) => {
        m.visible = h.active && i === pick;
        m.position.copy(b.pos);
      });
      if (h.warning && Math.random() < 0.5)
        c.fx.sparks.emit(
          p
            .copy(b.pos)
            .addScaledVector(b.up, 0.2)
            .addScaledVector(b.right, wild() * 4),
          v.set(wild(), 3, wild()),
          ARC,
          1,
          0.14,
          0.5,
        );
      if (h.active && !struck) {
        struck = true;
        for (let i = 0; i < 40; i++)
          c.fx.sparks.emit(
            p.copy(b.pos).addScaledVector(b.up, 0.3),
            v.set(wild() * 18, 3 + Math.random() * 9, wild() * 18),
            ARC,
            1,
            0.25,
            0.7,
          );
      }
      if (!h.active) struck = false;
    },
  };
};

/** A blaze of sunlight thrown by the mirrors, sweeping over the road. */
const sunBeam: Make = (h0) => {
  const root = new THREE.Group();
  const glow = (color: number, opacity: number) =>
    new THREE.MeshBasicMaterial({
      color,
      transparent: true,
      opacity,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      side: THREE.DoubleSide,
      map: tex.softDot(),
    });
  const spot = new THREE.Mesh(
    new THREE.CircleGeometry(h0.def.r * 1.5, 32).rotateX(-Math.PI / 2),
    glow(0xffd070, 0.95),
  );
  const light = onlyNear(
    new THREE.MeshBasicMaterial({
      map: beamPicture(),
      color: 0xffdc90,
      transparent: true,
      opacity: 0.42,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      side: THREE.DoubleSide,
      fog: false,
    }),
  );
  const cone = new THREE.Group();
  for (let i = 0; i < 3; i++)
    cone.add(
      new THREE.Mesh(
        new THREE.PlaneGeometry(h0.def.r * 2.6, 64).translate(0, 24, 0).rotateY((i * Math.PI) / 3),
        light,
      ),
    );
  cone.rotation.set(0.5, 0, 0.35);
  const holder = new THREE.Group().add(cone);
  root.add(spot, holder);
  return {
    root,
    update(h, c) {
      const b = frameAt(c.track, h.s, h.lat);
      root.visible = h.present;
      spot.position.copy(b.pos).addScaledVector(b.up, 0.12);
      face(spot, b.tan, b.up);
      holder.position.copy(b.pos);
      spot.scale.setScalar(1 + Math.sin(c.t * 5) * 0.05);
    },
  };
};

/** A spinning column of grit. */
const dustDevil: Make = () => {
  const root = new THREE.Group();
  const spin = new THREE.Group();
  const cloth = tex.decal(
    (x, w, h) => {
      for (let i = 0; i < 46; i++) {
        const y = Math.random() * h;
        const g = x.createLinearGradient(0, 0, w, 0);
        const a = 0.25 + Math.random() * 0.5;
        g.addColorStop(0, 'rgba(255,235,205,0)');
        g.addColorStop(0.5, `rgba(255,235,205,${a})`);
        g.addColorStop(1, 'rgba(255,235,205,0)');
        x.fillStyle = g;
        x.fillRect(
          Math.random() * w * 0.6,
          y,
          w * (0.3 + Math.random() * 0.5),
          2 + Math.random() * 7,
        );
      }
    },
    256,
    128,
  );
  const layers = [1, 0.7].map((k, i) => {
    const g = new THREE.CylinderGeometry(3.3 * k, 0.7 * k, 12, 18, 6, true).translate(0, 6, 0);
    const q = g.attributes.position!;
    for (let n = 0; n < q.count; n++) {
      const y = q.getY(n) / 12;
      q.setX(n, q.getX(n) + Math.sin(y * 5 + i) * 0.7 * y);
      q.setZ(n, q.getZ(n) + Math.cos(y * 4) * 0.6 * y);
    }
    const m = new THREE.Mesh(
      g,
      new THREE.MeshBasicMaterial({
        map: cloth,
        color: 0xc89468,
        transparent: true,
        opacity: 0.75,
        depthWrite: false,
        side: THREE.DoubleSide,
      }),
    );
    spin.add(m);
    return m;
  });
  root.add(spin);
  return {
    root,
    update(h, c: Ctx) {
      const b = frameAt(c.track, h.s, h.lat);
      root.visible = h.present;
      spin.position.copy(b.pos);
      layers[0]!.rotation.y = c.t * 7;
      layers[1]!.rotation.y = c.t * 11;
      if (Math.random() < c.dt * 22)
        c.fx.smoke.emit(
          p.copy(b.pos).addScaledVector(b.up, 0.3),
          v.set(wild() * 9, 1.5, wild() * 9),
          DUST,
          0.45,
          1,
          1,
          2,
        );
    },
  };
};

export const VERDIGRIS_HAZARDS: Record<string, Make> = {
  landYacht: rider(() => {
    const y = landYacht(0xd8573a);
    y.rotation.order = 'YXZ';
    return { group: y, animate: (t) => void (y.rotation.z = Math.sin(t * 1.4) * 0.06) };
  }, 'lat'),
  geyser,
  oreBucket: swinging(oreBucket, 13),
  gust,
  oreCart: rider(oreCart, 's'),
  stampPress,
  glassSpire: simple(glassSpire),
  lightning,
  sunBeam,
  dustDevil,
  anchor: swinging(anchor, 14),
};
