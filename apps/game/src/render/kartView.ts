import * as THREE from 'three';
import {
  BURST_RADIUS,
  CARRY_HOLD,
  CARRY_LIFT,
  type KartState,
  RESCUE_TIME,
  SQUASH_TIME,
  driftLevel,
} from '@epic/sim';
import { angelWings } from './angelWings.ts';
import { greatEagle } from './eagle.ts';
import { DRIFT_COLORS, type Effects, flame } from './effects.ts';
import { type VehicleModel, buildVehicle } from './vehicles.ts';
import { whirlwind } from './verdigris/whirlwind.ts';

const tmp = new THREE.Vector3();
// Scratch values reused every frame (no per-frame garbage for the collector to clear up).
const tA = new THREE.Vector3();
const tB = new THREE.Vector3();
const tWp = new THREE.Vector3();
const tRight = new THREE.Vector3();
const tBack = new THREE.Vector3();
const tUp = new THREE.Vector3();
const tQ = new THREE.Quaternion();
const tM = new THREE.Matrix4();
const ZERO = new THREE.Vector3();
const BLADE_SPARK = new THREE.Color(0.6, 0.85, 1.6);
const FLAME_RISE = new THREE.Vector3(0, 2, 0);
const FLAME_SPARK = new THREE.Color(1.6, 0.55, 0.1);
/** Spark Burst: purples, magentas and a few white-hot sparks. */
const BURST_COLORS = [
  new THREE.Color(0.55, 0.05, 1.1),
  new THREE.Color(0.35, 0.03, 0.95),
  new THREE.Color(0.8, 0.06, 0.85),
  new THREE.Color(0.9, 0.55, 1.2),
];
/** How a ride's burst special looks: Rose's purple Spark Burst, Kirk & Pam's Love Burst. */
interface BurstLook {
  sparks: THREE.Color[];
  wave: number;
  inner: number;
  flash: number;
  /** Hearts flung out of the blast when it goes off. */
  hearts: boolean;
}
const SPARK_BURST: BurstLook = {
  sparks: BURST_COLORS,
  wave: 0xb04dff,
  inner: 0xff6af0,
  flash: 0x8a2be2,
  hearts: false,
};
const HEART_BURST: BurstLook = {
  sparks: [
    new THREE.Color(1.2, 0.12, 0.45),
    new THREE.Color(1.1, 0.35, 0.6),
    new THREE.Color(0.95, 0.05, 0.25),
    new THREE.Color(1.3, 0.9, 1.05),
  ],
  wave: 0xff4d8d,
  inner: 0xffa3c8,
  flash: 0xff2a6a,
  hearts: true,
};
const BURST_LOOKS: Record<string, BurstLook> = { whitehorse: HEART_BURST };

let heartGeo: THREE.ShapeGeometry | null = null;
/** A flat heart, 1 m across, centred on the origin. */
function heartShape(): THREE.ShapeGeometry {
  if (heartGeo) return heartGeo;
  const h = new THREE.Shape();
  h.moveTo(0, -0.5);
  h.bezierCurveTo(-0.1, -0.38, -0.5, -0.12, -0.5, 0.14);
  h.bezierCurveTo(-0.5, 0.42, -0.14, 0.5, 0, 0.26);
  h.bezierCurveTo(0.14, 0.5, 0.5, 0.42, 0.5, 0.14);
  h.bezierCurveTo(0.5, -0.12, 0.1, -0.38, 0, -0.5);
  return (heartGeo = new THREE.ShapeGeometry(h, 10));
}
const tV = new THREE.Vector3();
const DRIFT_SMOKE = new THREE.Color(0.85, 0.85, 0.85);
const WRAITH_SMOKE = new THREE.Color(0.06, 0.06, 0.09);
const HOOF_DUST = new THREE.Color(0.78, 0.7, 0.58);
const BUMP_SPARK = new THREE.Color(1.6, 1.2, 0.4);
const REAR_L = new THREE.Vector3(-0.9, 0.05, 1.6);
const REAR_R = new THREE.Vector3(0.9, 0.05, 1.6);
const lerpV = (
  out: THREE.Vector3,
  a: { x: number; y: number; z: number },
  b: { x: number; y: number; z: number },
  t: number,
) => out.set(a.x + (b.x - a.x) * t, a.y + (b.y - a.y) * t, a.z + (b.z - a.z) * t);

/** What carries a kart forward and rescues it, by map (see the constructor). */
export type Lift = 'eagle' | 'angel' | 'whirlwind';

/** Visual twin of a simulated kart: interpolation, animation and effects. */
export class KartView {
  readonly root = new THREE.Group();
  readonly model: VehicleModel;
  private flames: THREE.Group[] = [];
  private lean = 0;
  private yawOff = 0;
  private wheelSpin = 0;
  private t = Math.random() * 10;
  private lastBump = 0;
  /** Smoothed render pose, also used by the camera. */
  readonly pos = new THREE.Vector3();
  readonly fwd = new THREE.Vector3(0, 0, -1);
  readonly up = new THREE.Vector3(0, 1, 0);
  private eagle: { group: THREE.Group; flap: (t: number) => void } | null = null;
  private airPitch = 0;
  /** How many times its normal size it's drawn at (the Drift Bug's special). */
  size = 1;
  private readonly box = new THREE.Box3();

  /** Bounding sphere of the model in kart-local space (long pods reach far ahead). */
  private bounds = new THREE.Sphere();
  /** Height of the top of the vehicle, in the kart's own frame. */
  private top = 1;

  /**
   * `lift`: what carries the kart forward (the lift-ahead item) and rescues it after a fall:
   * the Great Eagles, on the Drefahl Farm Angel Wings, on Verdigris Run a whirlwind.
   */
  constructor(
    vehicleId: string,
    color: string,
    private lift: Lift = 'eagle',
  ) {
    this.model = buildVehicle(vehicleId, color);
    this.burstLook = BURST_LOOKS[vehicleId] ?? SPARK_BURST;
    this.root.add(this.model);
    const box = this.box.setFromObject(this.model);
    box.getBoundingSphere(this.bounds);
    this.top = box.max.y;
    for (const ex of this.model.userData.exhausts) {
      const f = flame();
      f.position.copy(ex);
      f.scale.setScalar(0.001);
      this.model.userData.body.add(f);
      this.flames.push(f);
    }
    // Slipstream: thin wind streaks rushing past while tucked in behind someone.
    const streakMat = new THREE.MeshBasicMaterial({
      color: 0xdff4ff,
      transparent: true,
      opacity: 0,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    const r = Math.max(1.2, this.bounds.radius * 0.8);
    for (let i = 0; i < 8; i++) {
      const a = (i / 8) * Math.PI * 2;
      const m = new THREE.Mesh(new THREE.BoxGeometry(0.04, 0.04, 3.2), streakMat);
      m.position.set(Math.cos(a) * r, 0.9 + Math.sin(a) * r * 0.6, 0);
      m.userData.phase = i * 0.37;
      this.streaks.add(m);
    }
    this.streaks.visible = false;
    this.root.add(this.streaks);
  }
  private streaks = new THREE.Group();

  // ---------------------------------------------------------------- item visuals
  private gold: ReturnType<typeof greatEagle> | null = null;
  private fxParts: {
    shield: THREE.Mesh;
    blade: THREE.Group;
    jet: THREE.Mesh;
    held: THREE.Mesh;
    jacks: THREE.Group;
    burst: THREE.Group;
    hearts: THREE.Group | null;
  } | null = null;
  private burstLook: BurstLook;
  /** Seconds since this kart's Spark Burst went off (-1: not bursting). */
  private burstAge = -1;

  private buildFx() {
    const r = Math.max(1.6, this.bounds.radius * 0.95);
    const shield = new THREE.Mesh(
      new THREE.SphereGeometry(r, 24, 16),
      new THREE.MeshStandardMaterial({
        color: 0xdfe8f2,
        metalness: 1,
        roughness: 0.15,
        transparent: true,
        opacity: 0.28,
        depthWrite: false,
      }),
    );
    shield.position.copy(this.bounds.center);
    // Morgul blade: a long pale sword held out to one side.
    const blade = new THREE.Group();
    const steel = new THREE.MeshStandardMaterial({
      color: 0xcfe4ff,
      emissive: 0x7fb6ff,
      emissiveIntensity: 1.6,
      metalness: 0.9,
      roughness: 0.2,
    });
    const edge = new THREE.Mesh(new THREE.BoxGeometry(3.8, 0.08, 0.22), steel);
    edge.position.x = 2.4;
    const hilt = new THREE.Mesh(
      new THREE.BoxGeometry(0.12, 0.12, 0.7),
      new THREE.MeshStandardMaterial({ color: 0x1a1a1e, metalness: 0.6 }),
    );
    hilt.position.x = 0.45;
    const tip = new THREE.Mesh(new THREE.ConeGeometry(0.11, 0.6, 4), steel);
    tip.rotation.z = -Math.PI / 2;
    tip.position.x = 4.6;
    blade.add(edge, hilt, tip);
    blade.position.y = 2.2;
    // Flame vent: a roaring jet out of the back (+z is behind).
    const jet = new THREE.Mesh(
      new THREE.ConeGeometry(1.4, 12, 16, 1, true).translate(0, -6, 0).rotateX(-Math.PI / 2),
      new THREE.MeshBasicMaterial({
        color: 0xff7a1a,
        transparent: true,
        opacity: 0.6,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
        side: THREE.DoubleSide,
      }),
    );
    jet.position.set(0, 0.9, this.bounds.center.z + this.bounds.radius * 0.6);
    // The held shot or trap, trailed behind.
    const held = new THREE.Mesh(
      new THREE.IcosahedronGeometry(0.4, 0),
      new THREE.MeshStandardMaterial({ color: 0xffd46a, emissive: 0xaa6a10 }),
    );
    held.position.set(0, 0.6, this.bounds.center.z + this.bounds.radius + 0.6);
    // Mach 5 auto-jacks: four struts that punch down under the car.
    const jacks = new THREE.Group();
    for (const [x, z] of [
      [-0.8, -1.2],
      [0.8, -1.2],
      [-0.8, 1.2],
      [0.8, 1.2],
    ] as const) {
      const j = new THREE.Mesh(
        new THREE.CylinderGeometry(0.08, 0.08, 1.2, 6),
        new THREE.MeshStandardMaterial({ color: 0x9aa0a8, metalness: 0.9, roughness: 0.3 }),
      );
      j.position.set(x, -0.3, z);
      jacks.add(j);
    }
    // Spark Burst: a purple shockwave ring racing out to the blast's reach, and a flash.
    const burst = new THREE.Group();
    const glow = (color: number, opacity: number) =>
      new THREE.MeshBasicMaterial({
        color,
        transparent: true,
        opacity,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
        side: THREE.DoubleSide,
      });
    const wave = new THREE.Mesh(
      new THREE.RingGeometry(0.86, 1, 64).rotateX(-Math.PI / 2),
      glow(this.burstLook.wave, 0.9),
    );
    const inner = new THREE.Mesh(
      new THREE.RingGeometry(0.55, 0.62, 64).rotateX(-Math.PI / 2),
      glow(this.burstLook.inner, 0.7),
    );
    const flash = new THREE.Mesh(
      new THREE.SphereGeometry(1, 20, 12),
      glow(this.burstLook.flash, 0.35),
    );
    wave.name = 'wave';
    inner.name = 'inner';
    flash.name = 'flash';
    burst.add(wave, inner, flash);
    burst.position.y = 0.6;
    burst.visible = false;
    this.root.add(shield, blade, jet, held, jacks, burst);
    let hearts: THREE.Group | null = null;
    if (this.burstLook.hearts) {
      hearts = new THREE.Group();
      for (let i = 0; i < 18; i++) {
        const m = new THREE.Mesh(heartShape(), glow([0xff2a5a, 0xff6f9c, 0xffb3cc][i % 3]!, 0.9));
        hearts.add(m);
      }
      hearts.visible = false;
      this.root.add(hearts);
    }
    return { shield, blade, jet, held, jacks, burst, hearts };
  }

  private itemVisuals(k: KartState, dt: number, fx: Effects): void {
    const sp = k.special;
    if (!this.fxParts && !k.shieldTime && !sp && !k.trailing && !k.eagleTime) return;
    this.fxParts ??= this.buildFx();
    const P = this.fxParts;
    P.shield.visible = k.shieldTime > 0;
    if (P.shield.visible) P.shield.rotation.y += dt * 0.8;
    P.held.visible = k.trailing && !!k.item;
    if (P.held.visible) P.held.rotation.set(this.t * 3, this.t * 2, 0);
    P.blade.visible = sp?.kind === 'morgul';
    if (sp?.kind === 'morgul') {
      // +x is the kart's right; swing smoothly to the side with the nearest rival.
      const want = sp.side >= 0 ? 0 : Math.PI;
      P.blade.rotation.y += (want - P.blade.rotation.y) * Math.min(1, dt * 10);
      tmp.set(4.6, 0, 0).applyEuler(P.blade.rotation).add(P.blade.position);
      this.root.localToWorld(tmp);
      fx.sparks.emit(tmp, ZERO, BLADE_SPARK, 0.7, 0.3, 0.35);
    }
    this.flameOn = sp?.kind === 'flame';
    P.jet.visible = this.flameOn;
    if (sp?.kind === 'flame') {
      P.jet.scale.set(
        0.8 + Math.random() * 0.4,
        0.8 + Math.random() * 0.4,
        0.85 + Math.random() * 0.3,
      );
      for (let i = 0; i < 4; i++) {
        tmp.set((Math.random() - 0.5) * 1.5, 0.9, P.jet.position.z + Math.random() * 10);
        this.root.localToWorld(tmp);
        fx.sparks.emit(tmp, FLAME_RISE, FLAME_SPARK, 1, 0.6, 0.35);
      }
    }
    P.jacks.visible = sp?.kind === 'jacks' && sp.time > 1.6;
    this.sparkBurst(sp?.kind === 'burst', P.burst, dt, fx);
    if (P.hearts) {
      this.explodeHearts(sp?.kind === 'burst', P.hearts);
      if (sp?.kind !== 'burst') P.hearts.userData.fired = false;
    }
    // Batmissile: the car narrows into a long rocket with a roaring afterburner.
    const body = this.model.userData.body;
    const missile = sp?.kind === 'missile';
    const sx = missile ? 0.55 : 1,
      sz = missile ? 1.18 : 1;
    body.scale.x += (sx - body.scale.x) * Math.min(1, dt * 10);
    body.scale.z += (sz - body.scale.z) * Math.min(1, dt * 10);
    // The Great Eagle (the track item) is golden, so it's never mistaken for a rescue.
    if (k.eagleTime > 0) {
      const gold = this.goldEagle();
      gold.group.visible = true;
      gold.group.position.set(0, this.lift === 'angel' ? 0 : 3.3, 0);
      gold.flap(this.t * 1.4);
    } else if (this.gold) this.gold.group.visible = false;
  }

  /** Rose's Spark Burst: a ring of purple sparks blasting out, then a sparkling trail. */
  private sparkBurst(on: boolean, burst: THREE.Group, dt: number, fx: Effects): void {
    if (!on) {
      this.burstAge = -1;
      burst.visible = false;
      return;
    }
    const centre = tV.set(0, 0.8, 0);
    this.root.localToWorld(centre);
    if (this.burstAge < 0) {
      this.burstAge = 0;
      // The explosion: sparks flung out all round, low and fast, a few high.
      for (let i = 0; i < 170; i++) {
        const a = Math.random() * Math.PI * 2;
        const v = 30 + Math.random() * 45;
        const up = i % 5 === 0 ? 8 + Math.random() * 14 : Math.random() * 5;
        tmp.set(Math.cos(a) * v, up, Math.sin(a) * v);
        const c = this.burstLook.sparks[i % this.burstLook.sparks.length]!;
        fx.sparks.emit(centre, tmp, c, 0.5, 0.3 + Math.random() * 0.35, 0.7 + Math.random() * 0.5);
      }
      for (let i = 0; i < 10; i++) {
        tmp.set((Math.random() - 0.5) * 8, Math.random() * 4, (Math.random() - 0.5) * 8);
        fx.sparks.emit(centre, tmp, this.burstLook.sparks[1]!, 0.35, 1, 0.3, 2);
      }
    }
    this.burstAge += dt;
    const t = this.burstAge;
    // The shockwave reaches the blast's full radius in half a second, then fades.
    const grow = 1 - (1 - Math.min(1, t / 0.5)) ** 3;
    const fade = Math.max(0, 1 - Math.max(0, t - 0.35) / 0.45);
    burst.visible = fade > 0;
    for (const m of burst.children as THREE.Mesh[]) {
      const mat = m.material as THREE.MeshBasicMaterial;
      if (m.name === 'flash') {
        m.scale.setScalar(1.5 + 5 * grow);
        mat.opacity = 0.35 * Math.max(0, 1 - t / 0.3);
      } else {
        m.scale.setScalar(Math.max(0.01, BURST_RADIUS * grow));
        mat.opacity = (m.name === 'wave' ? 0.9 : 0.7) * fade;
      }
    }
    // Then purple sparkles swirl round the car while the boost lasts.
    for (let i = 0; i < 3; i++) {
      const a = Math.random() * Math.PI * 2;
      tmp.set(Math.cos(a) * 1.6, 0.3 + Math.random() * 1.2, Math.sin(a) * 2.4);
      this.root.localToWorld(tmp);
      tA.set(Math.cos(a) * 2, 1.5, Math.sin(a) * 2);
      fx.sparks.emit(tmp, tA, this.burstLook.sparks[i % 3]!, 0.9, 0.35, 0.45);
    }
  }

  /** The Love Burst's hearts: flung out of the blast in every direction, spinning, then gone. */
  private explodeHearts(on: boolean, hearts: THREE.Group): void {
    const t = this.burstAge;
    hearts.visible = on && t >= 0 && t < 1.1;
    if (!hearts.visible) return;
    if (!hearts.userData.fired) {
      // A fresh blast: each heart its own direction, speed and spin.
      hearts.userData.fired = true;
      hearts.children.forEach((c, i) => {
        const a = (i / hearts.children.length) * Math.PI * 2 + Math.random() * 0.3;
        c.userData.dir = new THREE.Vector3(Math.cos(a), 0.25 + Math.random() * 0.9, Math.sin(a));
        c.userData.speed = 9 + Math.random() * 9;
        c.userData.spin = (Math.random() - 0.5) * 8;
      });
    }
    for (const c of hearts.children) {
      const m = c as THREE.Mesh;
      const d = m.userData.dir as THREE.Vector3;
      // Fast out of the blast, slowing as it goes.
      const out = (m.userData.speed as number) * (1 - Math.exp(-t * 3)) * 0.33;
      m.position.set(d.x * out, 1 + d.y * out - 1.5 * t * t, d.z * out);
      m.rotation.set(0, Math.atan2(d.x, d.z) + (m.userData.spin as number) * t, 0);
      m.scale.setScalar(0.4 + 1.1 * Math.min(1, t / 0.25));
      (m.material as THREE.MeshBasicMaterial).opacity = 0.95 * Math.max(0, 1 - t / 1.1);
    }
  }

  private goldEagle() {
    if (!this.gold && this.lift === 'angel') {
      this.gold = angelWings();
      this.gold.group.scale.setScalar(1.3);
      this.root.add(this.gold.group);
    }
    if (!this.gold && this.lift === 'whirlwind') {
      this.gold = whirlwind(true);
      this.root.add(this.gold.group);
    }
    if (!this.gold) {
      this.gold = greatEagle();
      this.gold.group.scale.setScalar(1.7);
      this.gold.group.traverse((o) => {
        const m = o as THREE.Mesh;
        if (m.isMesh) {
          const mat = (m.material as THREE.MeshStandardMaterial).clone();
          mat.color = new THREE.Color(0xd9a93a);
          mat.emissive = new THREE.Color(0x3a2606);
          mat.metalness = 0.6;
          m.material = mat;
        }
      });
      this.root.add(this.gold.group);
    }
    return this.gold;
  }

  private rescueEagle() {
    if (!this.eagle && this.lift === 'angel') {
      this.eagle = angelWings();
      this.eagle.group.scale.setScalar(1.3);
      this.root.add(this.eagle.group);
    }
    if (!this.eagle && this.lift === 'whirlwind') {
      this.eagle = whirlwind();
      this.root.add(this.eagle.group);
    }
    if (!this.eagle) {
      this.eagle = greatEagle();
      this.eagle.group.scale.setScalar(1.6);
      this.root.add(this.eagle.group);
    }
    return this.eagle;
  }

  /**
   * Build and show every effect this kart can ever display (shield, blade, flame, eagles…)
   * for the loading screen's warm-up render, so none of them stalls the race the first
   * time it appears. Returns a function that hides them again.
   */
  warmup(): () => void {
    this.fxParts ??= this.buildFx();
    const parts = [
      ...Object.values(this.fxParts).filter((o) => o !== null),
      this.goldEagle().group,
      this.rescueEagle().group,
      this.streaks,
      ...this.flames,
    ];
    parts.forEach((o) => (o.visible = true));
    return () => {
      parts.forEach((o) => (o.visible = false));
      this.streaks.visible = false;
    };
  }

  /** Called per viewport: the owner's own chase camera sits inside the flame jet. */
  setViewer(own: boolean): void {
    if (this.fxParts) this.fxParts.jet.visible = this.flameOn && !own;
  }
  private flameOn = false;

  /** Where a name hangs over the vehicle (in the world): a little above its roof. */
  namePoint(out: THREE.Vector3): THREE.Vector3 {
    out.set(this.bounds.center.x, this.top + 0.8, this.bounds.center.z);
    return this.root.localToWorld(out);
  }

  /** True when any part of this kart would sit right on top of the given camera. */
  crowds(cam: THREE.Vector3): boolean {
    if (this.size > 1.3) {
      // A giant is long and low: only hide it from a camera that's inside it (it's driving over
      // them), so you see it coming, and see it go.
      this.root.worldToLocal(tmp.copy(cam));
      return this.box.distanceToPoint(tmp) * this.size < 0.8;
    }
    tmp.copy(this.bounds.center);
    this.root.localToWorld(tmp);
    return tmp.distanceTo(cam) < this.bounds.radius + 1.2;
  }

  /**
   * 8-Player Local: when the race is put right after a late input, the kart is drawn from
   * where it was and eased onto its true place over about a tenth of a second.
   */
  private readonly smooth = new THREE.Vector3();
  correct(dx: number, dy: number, dz: number): void {
    this.smooth.x += dx;
    this.smooth.y += dy;
    this.smooth.z += dz;
    // A big jump (a rescue, a respawn) is real: show it at once.
    if (this.smooth.lengthSq() > 25) this.smooth.set(0, 0, 0);
  }

  /** Growing into a giant and back (the Drift Bug), and being squashed flat by one. */
  private resize(k: KartState, dt: number, fx: Effects): void {
    const was = this.size;
    const lag = k.size - this.size;
    this.size = Math.abs(lag) < 0.002 ? k.size : this.size + lag * (1 - Math.exp(-dt * 22));
    // It stretches upwards as it shoots up, and sags as it comes back down.
    const s = this.size;
    this.root.scale.set(s, s * (1 + THREE.MathUtils.clamp(lag, -1, 1) * 0.16), s);
    if (was === 1 && s > 1) {
      // Off it goes: a ring of dust blown out from underneath.
      for (let i = 0; i < 40; i++) {
        const a = (i / 40) * Math.PI * 2;
        tmp.set(Math.cos(a) * 13, 1.5 + Math.random() * 2, Math.sin(a) * 13);
        tA.set(Math.cos(a) * 1.4, 0.3, Math.sin(a) * 1.4).add(this.pos);
        fx.smoke.emit(tA, tmp, HOOF_DUST, 0.55, 1.4, 0.9, 2.6);
      }
    }
    if (s > 1.5 && !k.air && Math.abs(k.speed) > 5) {
      // Huge tyres churning up the road.
      for (const x of [-0.75, 0.75]) {
        if (Math.random() < 0.4) continue;
        this.root.localToWorld(tA.set(x + (Math.random() - 0.5) * 0.35, 0.05, 1.4));
        tmp
          .copy(this.fwd)
          .multiplyScalar(-4 - Math.random() * 5)
          .addScaledVector(this.up, 1.5 + Math.random() * 3);
        fx.smoke.emit(tA, tmp, HOOF_DUST, 0.16, 0.45 * s, 0.7, 2.6);
      }
    }
    // Squashed: flat at once, held there while it goes over, then springing back up.
    const q = k.squashTime;
    if (q > 0) {
      const t = SQUASH_TIME - q;
      const down = Math.min(1, t / 0.07);
      const back = Math.max(0, t - 0.6) / (SQUASH_TIME - 0.6);
      const flat = down * (1 - back) ** 2 * (back > 0 ? Math.cos(back * 9) : 1);
      this.model.scale.set(1 + 0.22 * flat, 1 - 0.78 * flat, 1 + 0.22 * flat);
      this.squashed = true;
    } else if (this.squashed) {
      this.squashed = false;
      this.model.scale.setScalar(1);
    }
  }
  private squashed = false;

  update(k: KartState, steer: number, alpha: number, dt: number, fx: Effects): void {
    this.t += dt;
    lerpV(this.pos, k.prevPos, k.pos, alpha);
    if (this.smooth.lengthSq() > 1e-8) {
      this.pos.add(this.smooth);
      this.smooth.multiplyScalar(Math.exp(-dt * 25));
    }
    lerpV(this.fwd, k.prevFwd, k.fwd, alpha).normalize();
    lerpV(this.up, k.prevUp, k.up, alpha).normalize();
    const right = tRight.crossVectors(this.fwd, this.up).normalize();
    const back = tBack.copy(this.fwd).negate();
    this.root.position.copy(this.pos);
    // In the air, pitch the nose along the flight path.
    const targetPitch = k.air ? Math.atan2(k.vel.y, Math.hypot(k.vel.x, k.vel.z)) * 0.8 : 0;
    this.airPitch += (targetPitch - this.airPitch) * Math.min(1, dt * 6);
    const up = tUp.copy(this.up);
    if (Math.abs(this.airPitch) > 0.01) {
      tQ.setFromAxisAngle(right, this.airPitch);
      back.applyQuaternion(tQ);
      up.applyQuaternion(tQ);
      right.crossVectors(tA.copy(back).negate(), up).normalize();
    }
    this.root.quaternion.setFromRotationMatrix(tM.makeBasis(right, up, back));
    this.resize(k, dt, fx);
    // Off a bridge: an eagle has caught the kart and holds it up (the sim flies it across).
    if (k.carry) {
      const eagle = this.rescueEagle();
      eagle.group.visible = true;
      eagle.group.position.set(0, this.lift === 'angel' ? 0 : 3.2, 0);
      // Beating hard to hold the weight, then gliding as it carries you across.
      eagle.flap(this.t * (k.carry.time < CARRY_LIFT + CARRY_HOLD ? 1.6 : 0.8));
    } else if (k.rescueTime > 0) {
      // Eagle rescue: carried down from the sky.
      const eagle = this.rescueEagle();
      const t = k.rescueTime / RESCUE_TIME;
      this.root.position.addScaledVector(this.up, t * t * 16);
      eagle.group.visible = true;
      eagle.group.position.set(0, this.lift === 'angel' ? 0 : 3.2 + (1 - t) * 3 * (1 - t), 0);
      eagle.flap(this.t);
    } else if (this.eagle) {
      this.eagle.group.visible = false;
    }
    this.itemVisuals(k, dt, fx);

    const ud = this.model.userData;
    const lvl = k.drift.active ? driftLevel(k.drift.charge) : -1;

    // Body: drift yaw, lean into corners, hover bob, bump shake.
    const targetYaw = k.drift.active ? k.drift.dir * -0.38 : -steer * 0.06;
    this.yawOff += (targetYaw - this.yawOff) * Math.min(1, dt * 8);
    const targetLean =
      -steer * Math.min(1, Math.abs(k.speed) / 20) * 0.07 +
      (k.drift.active ? k.drift.dir * 0.05 : 0);
    this.lean += (targetLean - this.lean) * Math.min(1, dt * 6);
    const body = ud.body;
    body.rotation.set(0, this.yawOff, this.lean);
    if (ud.hover) body.position.y = Math.sin(this.t * 3.1) * 0.08 + Math.sin(this.t * 7.3) * 0.02;
    if (k.stunTime > 0 && k.stunTotal > 0) {
      // Spin out: whole turns that ease off and come back round facing forward.
      const turns = Math.max(1, Math.round(k.stunTotal * 2.2));
      const t = 1 - k.stunTime / k.stunTotal;
      // (The whole model, so the wheels go round with the body.)
      this.model.rotation.y = turns * Math.PI * 2 * (1 - (1 - t) * (1 - t));
    } else this.model.rotation.y = 0;
    if (k.wobbleTime > 0) {
      // Knocked off balance from behind: a fishtailing wobble that settles.
      const w = Math.min(1, k.wobbleTime / 0.9);
      body.rotation.y += Math.sin(this.t * 20) * 0.32 * w;
      body.rotation.z += Math.sin(this.t * 17 + 1) * 0.1 * w;
    }
    if (k.bump > 0.05) body.position.x = (Math.random() - 0.5) * k.bump * 0.15;
    else body.position.x = 0;

    // Wheels spin with speed; fronts steer.
    this.wheelSpin += (k.speed * dt) / (0.42 * this.size);
    ud.wheels.forEach((w, i) => {
      w.rotation.order = 'YXZ';
      w.rotation.x = -this.wheelSpin;
      w.rotation.y = i < 2 ? -steer * 0.35 : 0;
    });

    ud.animate?.(this.t, k.speed, dt);

    const draft = Math.min(1, k.draft / 1.1);
    this.streaks.visible = draft > 0.12 && !k.air;
    if (this.streaks.visible) {
      this.streaks.children.forEach((c) => {
        const m = c as THREE.Mesh;
        // Streaks flow back past the kart (local +z is behind); faster as the charge builds.
        m.position.z = ((((this.t * (8 + draft * 10) + m.userData.phase * 4) % 6) + 6) % 6) - 2;
        (m.material as THREE.MeshBasicMaterial).opacity = 0.15 + draft * 0.45;
      });
    }

    // Boost flames; pod engines always idle with a short blue glow.
    // Specials (except the morgul gallop) roar like a boost.
    const boost = k.boostTime > 0 || (k.special && k.special.kind !== 'morgul') ? 1 : 0;
    const idle = ud.hover ? 0.35 : 0.0;
    const len = Math.max(
      boost * (1.1 + Math.sin(this.t * 40) * 0.15),
      idle * (0.8 + Math.sin(this.t * 25) * 0.1),
    );
    for (const f of this.flames) {
      const s = len > 0.01 ? len : 0.001;
      f.scale.set(Math.max(0.6, s), Math.max(0.6, s), s);
      f.visible = len > 0.01;
    }

    // Particles, in world space.
    const toWorld = (local: THREE.Vector3) => tWp.copy(local).applyMatrix4(body.matrixWorld);
    this.root.updateMatrixWorld();
    if (lvl >= 0 && Math.abs(k.speed) > 5) {
      const rearL = ud.rear?.[0] ?? (ud.hover ? ud.exhausts[0]! : REAR_L);
      const rearR = ud.rear?.[1] ?? (ud.hover ? ud.exhausts[1]! : REAR_R);
      for (let side = 0; side < 2; side++) {
        const wp = toWorld(side ? rearR : rearL);
        const n = lvl > 0 ? 3 : 1;
        for (let i = 0; i < n; i++) {
          tmp
            .set((Math.random() - 0.5) * 4, 1.5 + Math.random() * 3, (Math.random() - 0.5) * 4)
            .addScaledVector(right, -k.drift.dir * 3);
          fx.sparks.emit(
            wp,
            tmp,
            DRIFT_COLORS[lvl]!,
            1,
            lvl > 0 ? 0.22 : 0.12,
            0.25 + Math.random() * 0.2,
          );
        }
        if (!ud.hover && Math.random() < 0.6) {
          fx.smoke.emit(
            wp,
            tmp.set(0, 0.6, 0).addScaledVector(this.fwd, -2),
            DRIFT_SMOKE,
            0.35,
            0.8,
            0.9,
            2.2,
          );
        }
      }
    }
    if (boost && ud.dust && Math.abs(k.speed) > 5) {
      // Hooves at full stretch: dust thrown up behind.
      for (let i = 0; i < 2; i++) {
        const wp = toWorld(tB.set((Math.random() - 0.5) * 0.9, 0.1, 0.4 + Math.random() * 0.8));
        fx.smoke.emit(
          wp,
          tA
            .copy(back)
            .multiplyScalar(4)
            .setY(tA.y + 1.2),
          HOOF_DUST,
          0.6,
          0.7,
          0.9,
          2.2,
        );
      }
    }
    if (boost && ud.ghost) {
      // Wraith boost: a trail of shadowy smoke instead of jet flames.
      for (let i = 0; i < 3; i++) {
        const wp = toWorld(
          tB.set((Math.random() - 0.5) * 0.8, 0.6 + Math.random() * 1.6, 0.6 + Math.random() * 0.6),
        );
        fx.smoke.emit(
          wp,
          tA
            .copy(back)
            .multiplyScalar(3)
            .setY(tA.y + 0.8),
          WRAITH_SMOKE,
          0.7,
          0.9,
          0.8,
          2.5,
        );
      }
    }
    if (boost) {
      for (const ex of ud.exhausts) {
        const wp = toWorld(tB.copy(ex).setZ(ex.z + 0.6));
        fx.sparks.emit(
          wp,
          tA
            .copy(back)
            .multiplyScalar(6)
            .add(tB.set((Math.random() - 0.5) * 2, Math.random() * 2, 0)),
          DRIFT_COLORS[2]!,
          1,
          0.18,
          0.2,
        );
      }
    }
    if (k.bump > this.lastBump + 0.25) {
      for (let i = 0; i < 24; i++) {
        tmp.set((Math.random() - 0.5) * 10, Math.random() * 7, (Math.random() - 0.5) * 10);
        fx.sparks.emit(
          tWp.copy(this.pos).addScaledVector(this.up, 0.6),
          tmp,
          BUMP_SPARK,
          1,
          0.14,
          0.4,
        );
      }
    }
    this.lastBump = k.bump;
  }
}
