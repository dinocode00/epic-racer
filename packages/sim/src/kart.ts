import type { PadState, VehicleDef } from '@epic/shared';
import type { Track } from './track.ts';
import {
  type Vec3,
  add,
  addScaled,
  approach,
  clamp,
  clone,
  cross,
  dot,
  norm,
  reject,
  rotateAround,
  scale,
  sub,
  v3,
} from './vec.ts';
import { M } from './dmath.ts';

export type ItemKind =
  'boost' | 'boost3' | 'shot' | 'homing' | 'trap' | 'shield' | 'whip' | 'special' | 'eagle';
export type SpecialKind = 'morgul' | 'flame' | 'missile' | 'jacks' | 'burst' | 'giant';

/** Each vehicle's special ability. */
export const SPECIAL_OF: Record<string, SpecialKind> = {
  nazgul: 'morgul',
  pod: 'flame',
  bat: 'missile',
  mach5: 'jacks',
  corolla: 'flame',
  landcruiser: 'jacks',
  delorean: 'flame',
  mystery: 'missile',
  chevy: 'missile',
  nitemare: 'flame',
  rose: 'burst',
  whitehorse: 'burst',
  bug: 'giant',
};
/** Top-speed multiplier while a special runs (the jacks ride on a normal boost). */
const SPECIAL_SPEED: Record<SpecialKind, number> = {
  morgul: 1.28,
  flame: 1.42,
  missile: 1.35,
  jacks: 1.3,
  burst: 1.4,
  giant: 1.42,
};

/**
 * The Drift Bug's special: it swells to `size` times itself and drives over everyone. Under a
 * roof (the mine, Moria, the barn) it only grows to `indoors`, or its driver couldn't see past it.
 */
export const GIANT = { time: 5, size: 4, indoors: 2.4, rate: 7 };
/** The Drift Bug's own half width, half length and height (m), for what it drives over. */
export const BUG_SIZE = { w: 0.86, l: 2.0, h: 1.46 };
/** Big enough to drive over the others instead of bumping into them. */
export const isGiant = (k: KartState): boolean => k.size > 1.5;
/** Specials that nothing can stop while they run: no item or hazard touches them. */
export const isUnstoppable = (k: KartState): boolean =>
  k.special?.kind === 'missile' || k.special?.kind === 'giant';
/** How long a kart that's been driven over stays flat. */
export const SQUASH_TIME = 1.1;

export interface KartParams {
  topSpeed: number;
  accel: number;
  turnRate: number;
  mass: number;
  rideHeight: number;
}

export function paramsFor(v: VehicleDef): KartParams {
  return {
    topSpeed: 38 + (v.speed - 3) * 2,
    accel: 19 + (3 - v.weight) * 1.6 + (v.handling - 3) * 0.5,
    turnRate: 2.3 + (v.handling - 3) * 0.17,
    mass: 1 + (v.weight - 3) * 0.3,
    rideHeight: v.hover ? 0.7 : 0,
  };
}

/** Seconds of going the wrong way before the kart is turned round. */
export const WRONG_WAY_FLIP = 2;

/** Drift charge thresholds in seconds: blue, orange, purple sparks. */
export const DRIFT_LEVELS = [0.7, 1.5, 2.5];
const BOOST_FOR_LEVEL = [0, 0.5, 1.0, 1.6];
/** Gravity in the air. Heavier than real life so jumps feel snappy. */
export const GRAVITY = 21;
/** How fast steering turns a kart in the air (radians a second). */
const AIR_TURN = 0.9;
/** Speed (m/s) an invisible wall pushes an airborne kart back off it. */
const AIR_WALL_KICK = 1.5;
/** Big air for every kart, whatever it weighs: floatier than GRAVITY, with a harder kick. */
const AIR_GRAVITY = GRAVITY * 0.8;
const AIR_POP = 1.24;
/** How long the Great Eagle rescue takes after a fall. */
export const RESCUE_TIME = 1.8;

export interface KartState {
  id: number;
  vehicle: VehicleDef;
  params: KartParams;
  pos: Vec3;
  fwd: Vec3;
  up: Vec3;
  /** Previous step, for render interpolation. */
  prevPos: Vec3;
  prevFwd: Vec3;
  prevUp: Vec3;
  speed: number;
  /** Sideways velocity in m/s, positive = right. */
  slide: number;
  hint: number;
  s: number;
  /** Lateral offset from the centre line. */
  lat: number;
  /** Unwrapped distance travelled along the track since the start line. */
  progress: number;
  drift: { active: boolean; dir: number; charge: number };
  boostTime: number;
  /** Spin-out timer (hit, bad start): no control, losing speed; heading is kept. */
  stunTime: number;
  /** Length of the current spin-out, so the renderer can spin the body whole turns. */
  stunTotal: number;
  /** Knocked off balance by a hit from behind: weak steering, sliding sideways. */
  wobbleTime: number;
  /** Seconds in a row spent going the wrong way round the track. */
  wrongWayTime: number;
  /** Seconds spent tucked in behind another kart; a full charge fires a boost. */
  draft: number;
  /** Held item (one slot), how many uses it has left, and the roulette in progress. */
  item: ItemKind | null;
  itemCount: number;
  rollTime: number;
  rollItem: ItemKind | null;
  /** Holding ITEM with a shot or trap: it trails behind as a shield. */
  trailing: boolean;
  /** Mithril shield: blocks the next item hit. */
  shieldTime: number;
  /** Can't be hit by items again for a moment after a hit. */
  immuneTime: number;
  /** The vehicle's special ability while it runs. */
  special: { kind: SpecialKind; time: number; side: number } | null;
  /** How many times its normal size it is just now (the Drift Bug's special; otherwise 1). */
  size: number;
  /** Seconds left of being squashed flat, after a giant drove over it. */
  squashTime: number;
  /** Carried forward by a Great Eagle (the track item). */
  eagleTime: number;
  /**
   * The eagle (Angel Wings at the farm) flies the kart up to the racer just ahead and sets it
   * down in front of them (just behind them when they lead). The items keep `goal` (race
   * progress to reach) and `pace` (that racer's speed) up to date; `v` is how fast we're flying,
   * `time` how long we've been at it.
   */
  eagleChase: EagleChase | null;
  /** An attack is closing in (for the HUD warning). */
  threat: 'homing' | 'whip' | null;
  /** Slowed by mud, a searchlight... */
  slowTime: number;
  /** Last impact strength 0..1, decays; renderer uses it for shake and sparks. */
  bump: number;
  /** Airborne state: world velocity is used instead of speed/fwd. */
  air: boolean;
  vel: Vec3;
  airTime: number;
  /** Arc length where the kart left the ground. */
  launchS: number;
  /** In the air at (or just off) an invisible wall: which side (-1 left, +1 right), else 0. */
  airWall: number;
  /** > 0 while the eagle carries the kart back to the road (or across a bridge). */
  rescueTime: number;
  /**
   * Fell off an eagle bridge (see TrackDef.eagleBridges): a Great Eagle has caught the kart
   * and, after holding it up in the air a moment, carries it over past the bridge's far end.
   */
  carry: BridgeCarry | null;
  /** Last place the kart was safely on the road, for rescues. */
  safeS: number;
  hitCooldown: number;
  finished: boolean;
  finishTime: number;
  place: number;
}

/** A Great Eagle carrying a kart that fell off a bridge across to the far side. */
export interface BridgeCarry {
  /** Where the eagle caught it. */
  from: Vec3;
  fromS: number;
  fromLat: number;
  /** Where it'll be set down, past the bridge. */
  toS: number;
  /** Seconds since the catch. */
  time: number;
}
/** The bridge carry: swept up out of the fall, held in the air, then flown across. */
export const CARRY_LIFT = 0.6;
export const CARRY_HOLD = 1.4;
export const CARRY_FLY = 1.0;
export const CARRY_TIME = CARRY_LIFT + CARRY_HOLD + CARRY_FLY;
/** How high over the road the eagle holds a kart it has caught (m). */
const CARRY_HEIGHT = 7;

/** What the track says about a given arc length. */
export interface TrackRules {
  isGap(s: number): boolean;
  isOpen(s: number): boolean;
  /** Kicker ramps crossed between two arc lengths (handles wrap). */
  kickerBetween(s0: number, s1: number): number | null;
  /** Where to set a rescued kart down so it has a run-up before any gap. */
  rescueS(s: number): number;
  /** Is this the run-up to a jump? A kart set down here gets going at full speed. */
  runUp?(s: number): boolean;
  /** Can a kart fly off a crest here (see TrackDef.crestAir)? */
  crestAir?(s: number): boolean;
  /**
   * On an eagle bridge (see TrackDef.eagleBridges): the arc length past its far end where a
   * kart that falls off is set down. Null anywhere else.
   */
  eagleBridge?(s: number): number | null;
  /**
   * Over a gap every kart gets across (see TrackDef.sureGaps): where the gap ends (arc length).
   * Null anywhere else.
   */
  sureGapEnd?(s: number): number | null;
}

export const NO_RULES: TrackRules = {
  isGap: () => false,
  isOpen: () => false,
  kickerBetween: () => null,
  rescueS: (s) => s,
};

export function createKart(
  id: number,
  vehicle: VehicleDef,
  track: Track,
  s: number,
  lateral: number,
): KartState {
  const f = track.frameAtS(s);
  const params = paramsFor(vehicle);
  const pos = track.pointAt(s, lateral, params.rideHeight);
  const hint = track.nearestIndex(pos);
  return {
    id,
    vehicle,
    params,
    pos,
    fwd: clone(f.tan),
    up: clone(f.up),
    prevPos: clone(pos),
    prevFwd: clone(f.tan),
    prevUp: clone(f.up),
    speed: 0,
    slide: 0,
    hint,
    s,
    lat: lateral,
    progress: s > track.length / 2 ? s - track.length : s,
    drift: { active: false, dir: 0, charge: 0 },
    boostTime: 0,
    stunTime: 0,
    stunTotal: 0,
    wobbleTime: 0,
    wrongWayTime: 0,
    draft: 0,
    item: null,
    itemCount: 0,
    rollTime: 0,
    rollItem: null,
    trailing: false,
    shieldTime: 0,
    immuneTime: 0,
    special: null,
    size: 1,
    squashTime: 0,
    eagleTime: 0,
    eagleChase: null,
    threat: null,
    slowTime: 0,
    bump: 0,
    air: false,
    vel: v3(),
    airTime: 0,
    launchS: s,
    airWall: 0,
    rescueTime: 0,
    carry: null,
    safeS: s,
    hitCooldown: 0,
    finished: false,
    finishTime: 0,
    place: id + 1,
  };
}

/**
 * Spin the kart out: it loses speed and control for `seconds`, but keeps facing the way it
 * was going (the body spins whole turns on screen and comes back round).
 */
export function spinOut(k: KartState, seconds: number, keepSpeed: number): void {
  k.stunTime = seconds;
  k.stunTotal = seconds;
  k.speed *= keepSpeed;
  k.drift = { active: false, dir: 0, charge: 0 };
}

export function driftLevel(charge: number): number {
  let l = 0;
  for (const t of DRIFT_LEVELS) if (charge >= t) l++;
  return l;
}

/** Launch a kart into the air with its current motion plus `pop` m/s upward. */
export function launch(k: KartState, pop: number): void {
  const right = cross(k.fwd, k.up);
  k.vel = add(add(scale(k.fwd, k.speed), scale(right, k.slide)), scale(k.up, pop * AIR_POP));
  k.air = true;
  k.airTime = 0;
  k.launchS = k.s;
  k.airWall = 0;
  k.drift = { active: false, dir: 0, charge: 0 };
}

function updateProgress(k: KartState, track: Track, s: number): void {
  let ds = s - k.s;
  if (ds < -track.length / 2) ds += track.length;
  if (ds > track.length / 2) ds -= track.length;
  k.progress += ds;
  k.s = s;
}

/** Put a fallen kart back on the road a little behind where it was last safe. */
export function rescue(k: KartState, track: Track, rules: TrackRules = NO_RULES): void {
  const s = ((rules.rescueS(k.safeS - 12) % track.length) + track.length) % track.length;
  const f = track.frameAtS(s);
  k.pos = track.pointAt(s, 0, k.params.rideHeight);
  k.prevPos = clone(k.pos);
  k.fwd = clone(f.tan);
  k.up = clone(f.up);
  k.hint = track.nearestIndex(k.pos);
  updateProgress(k, track, s);
  k.lat = 0;
  k.speed = 20; // the eagle sets you down rolling
  k.slide = 0;
  k.air = false;
  k.vel = v3();
  k.rescueTime = RESCUE_TIME;
  k.stunTime = 0;
  k.wobbleTime = 0;
  k.boostTime = 0;
  // Set down before a jump: the eagle lets go at full tilt with a boost, so the next try makes it.
  if (rules.runUp?.(s)) {
    k.speed = k.params.topSpeed;
    k.boostTime = 2;
  }
}

/** Advance one kart by dt seconds. Arcade physics: glued to the road unless airborne. */
export function stepKart(
  k: KartState,
  pad: PadState,
  track: Track,
  dt: number,
  frozen = false,
  rules: TrackRules = NO_RULES,
): void {
  k.prevPos = clone(k.pos);
  k.prevFwd = clone(k.fwd);
  k.prevUp = clone(k.up);
  k.bump = Math.max(0, k.bump - dt * 3);
  k.hitCooldown = Math.max(0, k.hitCooldown - dt);
  k.slowTime = Math.max(0, k.slowTime - dt);
  k.squashTime = Math.max(0, k.squashTime - dt);

  if (k.carry) return stepCarry(k, track, dt);
  if (k.rescueTime > 0) {
    k.rescueTime = Math.max(0, k.rescueTime - dt);
    return;
  }
  if (k.eagleTime > 0) return stepEagle(k, track, dt, rules);
  if (k.air) return stepAir(k, pad, track, dt, rules);

  const P = k.params;
  const here = track.project(k.pos, k.hint);
  const up = here.frame.up;
  let fwd = norm(reject(k.fwd, up));
  let spd = k.speed;

  const stunned = k.stunTime > 0;
  const wobbling = k.wobbleTime > 0;
  const steer = stunned || frozen ? 0 : pad.steer * (wobbling ? 0.35 : 1);
  const throttle = stunned || frozen ? 0 : pad.throttle;
  const brake = stunned || frozen ? 0 : pad.brake;

  // --- Drift ---
  if (!k.drift.active && pad.drift && !stunned && Math.abs(steer) > 0.3 && spd > 12) {
    k.drift = { active: true, dir: Math.sign(steer), charge: 0 };
  }
  if (k.drift.active && (!pad.drift || spd < 8 || stunned)) {
    const lvl = driftLevel(k.drift.charge);
    if (!stunned && lvl > 0) k.boostTime = Math.max(k.boostTime, BOOST_FOR_LEVEL[lvl]!);
    k.drift = { active: false, dir: 0, charge: 0 };
  }

  // --- Steering ---
  let yawRate: number;
  if (k.drift.active) {
    const d = k.drift.dir;
    yawRate = d * P.turnRate * 1.1 * (0.6 + 0.4 * steer * d);
    k.drift.charge += dt * (0.7 + 0.5 * Math.abs(steer));
  } else {
    const lowSpeed = clamp(Math.abs(spd) / 5, 0, 1);
    // Grip fades with speed: at full tilt the tightest corners need a lift or a drift. Cranking
    // the wheel over claws some of it back, so the turn sharpens the further you steer.
    const highSpeed = 1 - 0.3 * clamp(Math.abs(spd) / P.topSpeed, 0, 1) * (1 - 0.4 * steer * steer);
    yawRate = steer * P.turnRate * lowSpeed * highSpeed * Math.sign(spd || 1);
  }
  if (stunned) yawRate = 0; // spinning on screen only: the kart keeps its heading
  fwd = rotateAround(fwd, up, -yawRate * dt);

  // --- Longitudinal ---
  const specialMul = k.special ? SPECIAL_SPEED[k.special.kind] : 0;
  const boosting = k.boostTime > 0 || specialMul > 0;
  const drafting = k.draft > 0.15 ? 1.06 : 1; // a slipstream tow even before it charges
  const top =
    P.topSpeed * (specialMul || (boosting ? 1.3 : drafting)) * (k.slowTime > 0 ? 0.55 : 1);
  if (throttle > 0 && spd >= -0.5) {
    spd += throttle * P.accel * Math.max(0, 1 - spd / top) * dt * 1.6;
  } else if (throttle > 0) {
    // Knocked backwards (a wall, another kart): the gas stops the roll first, quickly.
    spd = approach(spd, 0, 30 * throttle * dt);
  }
  if (boosting) spd = Math.max(spd, Math.min(top, spd + 30 * dt));
  if (spd > top) spd = approach(spd, top, (k.slowTime > 0 ? 30 : 12) * dt);
  if (brake > 0) {
    spd = spd > 0.5 ? spd - 34 * brake * dt : Math.max(-9, spd - 12 * brake * dt);
  }
  if (throttle === 0 && brake === 0) spd = approach(spd, 0, 5 * dt);
  if (stunned) spd = approach(spd, 0, 9 * dt);
  // Gravity along slopes, in world space: a little climbing penalty, downhill boost.
  spd -= 7 * fwd.y * dt;

  // --- Lateral slide ---
  const targetSlide = k.drift.active ? -k.drift.dir * spd * 0.17 : 0;
  // A shove from behind leaves you sliding sideways for a moment.
  k.slide = approach(k.slide, targetSlide, (wobbling ? 7 : 28) * dt);

  // --- Integrate ---
  const right = cross(fwd, up);
  let pos = add(k.pos, add(scale(fwd, spd * dt), scale(right, k.slide * dt)));

  // --- Constrain to the road surface and walls ---
  const p2 = track.project(pos, here.index);
  const half = p2.frame.width / 2 - 1.1;
  let lat = p2.lateral;
  const open = rules.isOpen(p2.s);
  const gap = rules.isGap(p2.s);
  if (Math.abs(lat) > half && !open && !gap) {
    const side = Math.sign(lat);
    lat = side * half;
    const n = scale(p2.frame.right, side);
    const into = dot(fwd, n);
    if (into > 0) {
      // Turned to run along the wall, plus a small kick away from it.
      fwd = norm(addScaled(fwd, n, -into * 1.07));
      // However hard you hit it, a wall turns you along the road, never back the way you came.
      const along = dot(fwd, p2.frame.tan);
      if (along < 0.3 && dot(k.fwd, p2.frame.tan) > 0)
        fwd = norm(addScaled(reject(fwd, n), p2.frame.tan, 0.3 - along));
      spd *= 1 - 0.55 * into;
      k.bump = Math.max(k.bump, into);
      if (into > 0.5 && k.drift.active) k.drift = { active: false, dir: 0, charge: 0 };
    }
    k.slide = 0;
  }
  // A giant is eased in from the edges, so its wheels stay on the road.
  if (k.size > 1 && !open && !gap) {
    const room = Math.max(1, half - BUG_SIZE.w * (k.size - 1));
    if (Math.abs(lat) > room) lat = Math.sign(lat) * Math.max(room, Math.abs(lat) - 14 * dt);
  }

  k.speed = spd;
  k.boostTime = Math.max(0, k.boostTime - dt);
  k.stunTime = Math.max(0, k.stunTime - dt);
  k.wobbleTime = Math.max(0, k.wobbleTime - dt);
  k.fwd = norm(reject(fwd, p2.frame.up));
  k.up = clone(p2.frame.up);
  k.hint = p2.index;
  const s0 = k.s;

  // Off the edge or into a gap: now we're flying (or falling).
  if (gap || (open && Math.abs(lat) > p2.frame.width / 2 + 0.3)) {
    k.pos = pos;
    updateProgress(k, track, p2.s);
    k.lat = lat;
    launch(k, 0);
    return;
  }

  pos = addScaled(addScaled(p2.frame.pos, p2.frame.right, lat), p2.frame.up, P.rideHeight);
  k.pos = pos;
  k.lat = lat;
  const before = k.progress;
  updateProgress(k, track, p2.s);
  if (Math.abs(lat) < half - 1.5) k.safeS = p2.s;

  // Going the wrong way round (lost after a spin, or reversing off a wall) for a while:
  // turn the kart to face down the road again, still rolling.
  k.wrongWayTime = k.progress - before < -1.5 * dt ? k.wrongWayTime + dt : 0;
  if (k.wrongWayTime >= WRONG_WAY_FLIP) {
    k.fwd = norm(reject(p2.frame.tan, p2.frame.up));
    k.speed = Math.min(Math.abs(k.speed), 15);
    k.slide = 0;
    k.drift = { active: false, dir: 0, charge: 0 };
    k.wrongWayTime = 0;
  }

  // Kicker ramps throw you into the air.
  const pop = rules.kickerBetween(s0, p2.s);
  if (pop !== null && spd > 8) {
    launch(k, pop);
    return;
  }
  // Over a crest too fast for gravity to keep you on the road: off you go, flying on from
  // where the road was taking you.
  if (spd > 15 && rules.crestAir?.(p2.s)) {
    const LOOK = 6;
    const ahead = track.frameAtS(p2.s + LOOK);
    const f = p2.frame;
    // How fast the road bends away underneath (1/m): positive over a crest.
    const bend = -dot(sub(ahead.tan, f.tan), f.up) / LOOK;
    const hold = GRAVITY * Math.max(0, f.up.y);
    if (bend > 0 && spd * spd * bend > hold * 1.15) launch(k, 0);
  }
}

export interface EagleChase {
  /** The racer we're flying up to. */
  target: number;
  /** Where we set down: this far (m) in front of them (negative: behind). */
  offset: number;
  goal: number;
  pace: number;
  v: number;
  time: number;
  /** Caught up (or gave up): now setting down. */
  done: boolean;
}

/** The Great Eagle carries the kart forward high over the road, then sets it down. */
const EAGLE_SPEED = 70;
const EAGLE_HEIGHT = 7;
/** Chasing: top flying speed (m/s), how fast it gets there, and the longest a chase may last. */
const CHASE_MAX = 600;
const CHASE_ACCEL = 260;
const CHASE_LIMIT = 14;
/** While chasing, the carry's clock is held here: wings up, kart high. */
const CHASE_HOLD = 0.5;
function stepEagle(k: KartState, track: Track, dt: number, rules: TrackRules): void {
  k.eagleTime = Math.max(0, k.eagleTime - dt);
  let v = EAGLE_SPEED;
  const c = k.eagleChase;
  if (c) {
    c.time += dt;
    const left = c.goal - k.progress;
    if (!c.done && (left < 3 || c.time > CHASE_LIMIT)) {
      c.done = true;
      // There: set down at their pace now, not carried on up the road past them.
      k.eagleTime = Math.min(k.eagleTime, CHASE_HOLD);
      c.v = Math.min(c.v, Math.max(c.pace, 30) + 4);
    }
    if (!c.done) {
      k.eagleTime = Math.max(k.eagleTime, CHASE_HOLD);
      // Close the gap fast, easing off to the other racer's pace as we come up behind them.
      const want = Math.min(CHASE_MAX, Math.max(c.pace, 30) + left * 2.5);
      c.v = Math.min(want, c.v + CHASE_ACCEL * dt);
    }
    v = c.v;
  }
  // Never set down over a gap: keep flying until there's road underneath.
  if (k.eagleTime === 0 && rules.isGap((k.s + 8) % track.length)) k.eagleTime = 0.1;
  const s = (k.s + v * dt) % track.length;
  const f = track.frameAtS(s);
  const lat = k.lat * M.exp(-dt * 2);
  const lift = k.eagleTime > 0 ? Math.min(1, k.eagleTime * 2, (2.6 - k.eagleTime) * 3 + 0.3) : 0;
  k.pos = track.pointAt(s, lat, k.params.rideHeight + EAGLE_HEIGHT * lift);
  k.fwd = clone(f.tan);
  k.up = clone(f.up);
  k.hint = track.nearestIndex(k.pos);
  updateProgress(k, track, s);
  k.lat = lat;
  k.air = false;
  k.vel = v3();
  k.slide = 0;
  k.stunTime = 0;
  k.wobbleTime = 0;
  k.boostTime = Math.max(0, k.boostTime - dt);
  if (k.eagleTime === 0) {
    // Set down rolling (after a chase, at the pace of the racer just ahead).
    k.speed = Math.max(k.speed, 36, c ? Math.min(c.v, k.params.topSpeed) : 0);
    k.eagleChase = null;
    k.boostTime = Math.max(k.boostTime, 0.6);
    k.safeS = s;
  }
}

function stepAir(k: KartState, pad: PadState, track: Track, dt: number, rules: TrackRules): void {
  k.airTime += dt;
  // Air control: a little yaw around world up. Against an invisible wall, steering away from
  // it turns as hard as on the road: the wall itself bends you round a curve about as fast as
  // the gentle air yaw, which would leave you pinned to it.
  const worldUp = v3(0, 1, 0);
  const away = k.airWall !== 0 && pad.steer * k.airWall < 0;
  const rate = away ? Math.max(AIR_TURN, k.params.turnRate) : AIR_TURN;
  const yaw = -pad.steer * rate * dt;
  k.vel = rotateAround(k.vel, worldUp, yaw);
  k.vel.y -= AIR_GRAVITY * dt;
  // Over a gap every kart gets across: carried on toward the landing if coming up short.
  const sureEnd = rules.sureGapEnd?.(k.s) ?? null;
  if (sureEnd !== null) carryAcross(k, track, sureEnd, dt);
  const pos = add(k.pos, scale(k.vel, dt));
  // ... and never below the road it lands on.
  if (sureEnd !== null) {
    const floor = track.frameAtS(sureEnd).pos.y + k.params.rideHeight;
    if (pos.y < floor) {
      pos.y = floor;
      if (k.vel.y < 0) k.vel.y = 0;
    }
  }
  let p = track.project(pos, k.hint, 40);
  // Over a gap the centre line is only a notional arc: a kart flying far above or below it is
  // placed by how far across it has got over the ground.
  if (rules.isGap(p.s)) p = track.projectFlat(pos, k.hint, 40);
  k.hint = p.index;
  updateProgress(k, track, p.s);
  k.lat = p.lateral;
  // Face where we're going (horizontally), tilt toward the road's up as we come down.
  const horiz = reject(k.vel, k.up);
  if (dot(horiz, horiz) > 1) k.fwd = norm(horiz);
  k.up = norm(add(scale(k.up, 0.9), scale(p.frame.up, 0.1)));
  k.boostTime = Math.max(0, k.boostTime - dt);
  k.stunTime = Math.max(0, k.stunTime - dt);

  const half = p.frame.width / 2 - 1.1;
  const open = rules.isOpen(p.s);
  const gap = rules.isGap(p.s);
  let lat = p.lateral;
  // Invisible walls keep jumps on course, except where the edges are open.
  k.airWall = 0;
  if (!open && Math.abs(lat) > half) {
    lat = Math.sign(lat) * half;
    // As on the road, the wall turns you to run along it and keeps most of your pace (just
    // stopping the part of it going into the wall would leave a kart that hit it square
    // dropping like a stone, with nothing for the steering to turn), plus a small push off it.
    const n = norm(reject(scale(p.frame.right, Math.sign(lat)), worldUp));
    const tan = norm(reject(p.frame.tan, worldUp));
    const flat = reject(k.vel, worldUp);
    let spd = M.hypot(flat.x, flat.z);
    if (spd > 0.1) {
      let dir = scale(flat, 1 / spd);
      const into = dot(dir, n);
      if (into > 0) {
        const wasAlong = dot(dir, tan);
        dir = norm(addScaled(dir, n, -into * 1.07));
        // However hard you hit it, never turned back the way you came.
        const along = dot(dir, tan);
        if (along < 0.3 && wasAlong > 0) dir = norm(addScaled(reject(dir, n), tan, 0.3 - along));
        spd *= 1 - 0.55 * into;
      }
      k.vel = add(scale(dir, spd), v3(0, k.vel.y, 0));
    }
    const off = dot(k.vel, n);
    if (off > -AIR_WALL_KICK) k.vel = addScaled(k.vel, n, -off - AIR_WALL_KICK);
  }
  // Up against it, or just pushed off: steering away from it still turns hard.
  if (!open && Math.abs(lat) > half - 0.8) k.airWall = Math.sign(lat);
  const height = p.height;
  const falling = dot(k.vel, p.frame.up) <= 0;
  // Never touch down behind the take-off point: a kart dribbling off a lip would otherwise
  // drop back onto the ramp and get stuck there.
  let back = p.s - k.launchS;
  if (back > track.length / 2) back -= track.length;
  if (back < -track.length / 2) back += track.length;
  const overRoad = !gap && Math.abs(lat) <= p.frame.width / 2 && back > -1;

  // (A moment's grace after take-off, so going over a crest is a flight, not a stutter.)
  if (overRoad && falling && height <= k.params.rideHeight && k.airTime > 0.12) {
    // Touch down.
    const along = dot(k.vel, p.frame.tan);
    const impact = -dot(k.vel, p.frame.up);
    k.air = false;
    k.speed = Math.max(0, along) * 0.96;
    k.fwd = norm(reject(along >= 0 ? k.vel : p.frame.tan, p.frame.up));
    k.up = clone(p.frame.up);
    k.pos = addScaled(addScaled(p.frame.pos, p.frame.right, lat), p.frame.up, k.params.rideHeight);
    k.lat = lat;
    k.bump = Math.max(k.bump, clamp(impact / 25, 0, 1));
    k.vel = v3();
    return;
  }
  // Apply any invisible-wall correction sideways.
  k.pos = lat !== p.lateral ? addScaled(pos, p.frame.right, lat - p.lateral) : pos;
  // Off one of the eagle bridges (or short of its gap): an eagle catches you on the way down
  // and carries you across.
  const across = rules.eagleBridge?.(p.s) ?? null;
  if (across !== null && !overRoad && (height < -3 || k.airTime > 5))
    return catchOnBridge(k, across);
  // Fell into the abyss: the Great Eagles bring you back.
  if ((height < -14 && sureEnd === null) || k.airTime > 7) rescue(k, track, rules);
}

/** How hard a kart coming up short over a sure gap is carried on (m/s^2). */
const CARRY_ACROSS = 45;
/**
 * Over a sure gap: if, falling as it is, the kart wouldn't reach the far side before dropping
 * to the landing's height, push it on along the course (in the air, a little at a time).
 */
function carryAcross(k: KartState, track: Track, end: number, dt: number): void {
  const L = track.length;
  const left = ((((end - k.s) % L) + L) % L) + 3;
  const land = track.frameAtS(end).pos.y + k.params.rideHeight;
  const above = k.pos.y - land;
  const vy = k.vel.y;
  const disc = vy * vy + 2 * AIR_GRAVITY * above;
  const time = above > 0 && disc > 0 ? (vy + Math.sqrt(disc)) / AIR_GRAVITY : 0.05;
  const need = Math.min(90, left / Math.max(time, 0.05));
  const t = track.frameAtS(k.s).tan;
  const flat = M.hypot(t.x, t.z) || 1;
  const dir = v3(t.x / flat, 0, t.z / flat);
  const along = dot(k.vel, dir);
  if (along < need) k.vel = addScaled(k.vel, dir, Math.min(need - along, CARRY_ACROSS * dt));
}

/** A Great Eagle catches a kart falling off a bridge (it'll be carried across: stepCarry). */
export function catchOnBridge(k: KartState, toS: number): void {
  k.carry = { from: clone(k.pos), fromS: k.s, fromLat: k.lat, toS, time: 0 };
  // Inert while carried: hazards, items and other karts all leave it alone.
  k.rescueTime = CARRY_TIME;
  k.air = false;
  k.vel = v3();
  k.speed = 0;
  k.slide = 0;
  k.boostTime = 0;
  k.stunTime = 0;
  k.wobbleTime = 0;
  k.drift = { active: false, dir: 0, charge: 0 };
}

const ease = (u: number) => u * u * (3 - 2 * u);

function stepCarry(k: KartState, track: Track, dt: number): void {
  const c = k.carry!;
  c.time += dt;
  k.rescueTime = Math.max(0, CARRY_TIME - c.time);
  const L = track.length;
  const ride = k.params.rideHeight;
  // Held just beside the deck where the kart went over, up in the air.
  const edge = track.frameAtS(c.fromS).width / 2 + 2;
  const holdLat = clamp(c.fromLat, -edge, edge);
  const hover = track.pointAt(c.fromS, holdLat, ride + CARRY_HEIGHT);
  let s = c.fromS,
    lat = holdLat;
  if (c.time < CARRY_LIFT) {
    // Swept up out of the fall.
    k.pos = lerpV(c.from, hover, ease(c.time / CARRY_LIFT));
  } else if (c.time < CARRY_LIFT + CARRY_HOLD) {
    // Held up there a moment, wings beating.
    const t = c.time - CARRY_LIFT;
    k.pos = add(hover, v3(0, M.sin(t * 5) * 0.35, 0));
  } else {
    // Then flown along the bridge and set down past its far end.
    const u = ease(Math.min(1, (c.time - CARRY_LIFT - CARRY_HOLD) / CARRY_FLY));
    const span = (((c.toS - c.fromS) % L) + L) % L;
    s = (c.fromS + span * u) % L;
    lat = holdLat * (1 - u);
    k.pos = track.pointAt(s, lat, ride + CARRY_HEIGHT * (1 - u) * (1 - u * 0.3));
  }
  const f = track.frameAtS(s);
  k.fwd = clone(f.tan);
  k.up = clone(f.up);
  k.hint = track.nearestIndex(k.pos);
  updateProgress(k, track, s);
  k.lat = lat;
  if (c.time >= CARRY_TIME) {
    // Set down on the far side, rolling.
    k.carry = null;
    k.rescueTime = 0;
    k.pos = track.pointAt(c.toS, 0, ride);
    k.hint = track.nearestIndex(k.pos);
    updateProgress(k, track, c.toS);
    k.lat = 0;
    k.speed = 18;
    k.safeS = c.toS;
  }
}

const lerpV = (a: Vec3, b: Vec3, t: number): Vec3 => addScaled(a, sub(b, a), t);
