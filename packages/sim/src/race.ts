import { type PadState, type TrackDef, type VehicleDef, neutralPad } from '@epic/shared';
import {
  AI_NORMAL,
  AI_POWER,
  AI_STYLES,
  type AiBrain,
  aiDrive,
  aiLevelIndex,
  createBrain,
} from './ai.ts';
import { type HazardState, collideHazards, createHazards, updateHazards } from './hazards.ts';
import { type ItemSnap, ItemSystem } from './items.ts';
import {
  type KartParams,
  type KartState,
  type TrackRules,
  createKart,
  isGiant,
  spinOut,
  stepKart,
} from './kart.ts';
import { Track } from './track.ts';
import { addScaled, cross, dist2, dot, norm, reject, sub } from './vec.ts';
import { assignData, cloneData, hashData } from './snapshot.ts';

export const STEP = 1 / 60;
export const COUNTDOWN = 3;

export interface Entrant {
  vehicle: VehicleDef;
  /** null = AI driver */
  human: boolean;
}

export type Phase = 'countdown' | 'racing' | 'finished';

/** Everything about a race that changes as it runs, as plain data (Race.save / Race.load). */
export interface RaceSnap {
  phase: Phase;
  time: number;
  firstThrottle: number[];
  padCooldown: number[];
  /** Karts without their vehicle (which never changes). */
  karts: Omit<KartState, 'vehicle'>[];
  brains: (AiBrain | null)[];
  autoBrains: (AiBrain | null)[];
  assisted: boolean[];
  hazards: Omit<HazardState, 'def'>[];
  items: ItemSnap;
}

export class Race {
  readonly track: Track;
  readonly karts: KartState[];
  readonly brains: (AiBrain | null)[];
  /** The autopilot driving a player's kart while their input says so (PadState.auto). */
  readonly autoBrains: (AiBrain | null)[];
  /** Player karts the autopilot has driven at some point this race (their times don't count). */
  assisted: boolean[];
  readonly laps: number;
  phase: Phase = 'countdown';
  /** Seconds since the green light (negative during countdown). */
  time = -COUNTDOWN;
  private firstThrottle: number[] = [];
  private padCooldown: number[] = [];
  readonly hazards: HazardState[];
  readonly rules: TrackRules;
  /** Each AI kart's engine: as tuned to the difficulty, and at full power for a jump. */
  private aiEngine: ({ full: KartParams; tuned: KartParams } | null)[] = [];
  readonly items: ItemSystem;

  /** `aiLevel`: AI difficulty, 0 kids .. 4 expert (see AI_LEVELS). */
  constructor(def: TrackDef, entrants: Entrant[], laps = def.laps, aiLevel = AI_NORMAL) {
    this.track = new Track(def);
    this.laps = laps;
    // Grid: two columns, staggered, behind the start line.
    this.karts = entrants.map((e, i) => {
      const row = Math.floor(i / 2);
      const col = i % 2 === 0 ? -1 : 1;
      const s = this.track.length - 8 - row * 8 - (col > 0 ? 4 : 0);
      const k = createKart(i, e.vehicle, this.track, s, col * 3.6);
      // AI karts' engines follow the difficulty (players' never change): top speed and pick-up
      // both, except on the run-up to a jump over a gap, where they get full power to clear it.
      if (!e.human) {
        const lv = aiLevelIndex(aiLevel);
        const full = k.params;
        const p = AI_POWER[lv]!;
        this.aiEngine[i] = {
          full,
          tuned: { ...full, topSpeed: full.topSpeed * p, accel: full.accel * p },
        };
        k.params = this.aiEngine[i]!.tuned;
      }
      return k;
    });
    // Every AI drives its own way: styles dealt round the grid, starting somewhere different on
    // each track (so the same car isn't always the same kind of driver).
    const deal = Math.floor(this.track.length) % AI_STYLES.length;
    let dealt = 0;
    this.brains = entrants.map((e, i) =>
      e.human
        ? null
        : createBrain(
            i + 1,
            0.55 + (0.45 * ((i * 37) % 10)) / 10,
            aiLevel,
            AI_STYLES[(deal + dealt++) % AI_STYLES.length],
          ),
    );
    this.autoBrains = entrants.map(() => null);
    this.assisted = entrants.map(() => false);
    this.firstThrottle = entrants.map(() => NaN);
    this.padCooldown = entrants.map(() => 0);
    this.hazards = createHazards(def.hazards ?? []);
    this.items = new ItemSystem(
      this.track,
      this.karts,
      this.brains.map((b) => b !== null),
      laps,
      this.brains.map((b) => b?.style ?? null),
      aiLevel,
    );
    const L = this.track.length;
    const inRanges = (ranges: [number, number][] | undefined) => (s: number) =>
      (ranges ?? []).some(([a, b]) => s >= a && s <= b);
    const kickers = def.kickers ?? [];
    this.rules = {
      isGap: inRanges(def.gaps),
      isOpen: inRanges(def.open),
      kickerBetween: (s0, s1) => {
        let d = s1 - s0;
        if (d < -L / 2) d += L;
        if (d <= 0 || d > 20) return null;
        for (const k of kickers) {
          let rel = k.s - s0;
          if (rel < 0) rel += L;
          if (rel > 0 && rel <= d) return k.pop;
        }
        return null;
      },
      // Not in the tubes, and not on the run-up to a ramp or a gap (the ramp does the throwing).
      crestAir: (s) => {
        if (!def.crestAir) return false;
        if ((def.tubes ?? []).some(([a, b]) => s >= a - 4 && s <= b + 4)) return false;
        const before = (at: number, d: number) => {
          let ahead = at - s;
          if (ahead < -L / 2) ahead += L;
          return ahead > -4 && ahead < d;
        };
        if (kickers.some((k) => before(k.s, 40))) return false;
        return !(def.gaps ?? []).some(([g0]) => before(g0, 90));
      },
      runUp: (s) =>
        (def.gaps ?? []).some(([g0]) => {
          let ahead = g0 - s;
          if (ahead < 0) ahead += L;
          return ahead < 140;
        }),
      sureGapEnd: (s) => {
        for (const [a, b] of def.sureGaps ?? []) if (s >= a && s < b) return b;
        return null;
      },
      eagleBridge: (s) => {
        for (const [a, b] of def.eagleBridges ?? []) if (s >= a - 2 && s <= b) return (b + 14) % L;
        return null;
      },
      rescueS: (s) => {
        // Never drop a kart just before a gap: back it up for a proper run-up.
        for (const [g0] of def.gaps ?? []) {
          let ahead = g0 - s;
          if (ahead < 0) ahead += L;
          if (ahead < 110) return g0 - 120;
        }
        return s;
      },
    };
  }

  /** A copy of everything that changes as the race runs. */
  save(): RaceSnap {
    return {
      phase: this.phase,
      time: this.time,
      firstThrottle: [...this.firstThrottle],
      padCooldown: [...this.padCooldown],
      karts: cloneData(this.karts),
      brains: cloneData(this.brains),
      autoBrains: cloneData(this.autoBrains),
      assisted: [...this.assisted],
      hazards: cloneData(this.hazards),
      items: this.items.save(),
    };
  }

  /** Put the race back exactly as it was when `s` was saved (live objects are kept). */
  load(s: RaceSnap): void {
    this.phase = s.phase;
    this.time = s.time;
    this.firstThrottle = [...s.firstThrottle];
    this.padCooldown = [...s.padCooldown];
    s.karts.forEach((k, i) => assignData(this.karts[i]!, k));
    s.brains.forEach((b, i) => (this.brains[i] = cloneData(b)));
    s.autoBrains.forEach((b, i) => (this.autoBrains[i] = cloneData(b)));
    this.assisted = [...s.assisted];
    s.hazards.forEach((h, i) => assignData(this.hazards[i]!, h));
    this.items.load(s.items);
  }

  /** Fingerprint of the race's state: two laptops in step have the same one. */
  hash(s: RaceSnap = this.save()): number {
    return hashData(s);
  }

  get leaderProgress(): number {
    return Math.max(...this.karts.map((k) => k.progress));
  }

  lapOf(k: KartState): number {
    return Math.min(this.laps, Math.max(1, Math.floor(k.progress / this.track.length) + 1));
  }

  /** Advance one fixed step. `pads[i]` is the input for kart i (ignored for AI). */
  step(pads: (PadState | undefined)[]): void {
    const dt = STEP;
    this.time += dt;
    const frozen = this.phase === 'countdown';
    const lead = this.leaderProgress;
    const leaderLap = Math.max(1, Math.floor(lead / this.track.length) + 1);
    updateHazards(this.hazards, this.time, leaderLap);

    // How far the best human has got (the kids-level AI waits for them).
    let humanBest: number | undefined;
    this.karts.forEach((k, i) => {
      if (this.brains[i] === null) humanBest = Math.max(humanBest ?? -Infinity, k.progress);
    });
    const countdown = frozen ? { left: -this.time } : undefined;
    const used: (PadState | undefined)[] = [];
    this.karts.forEach((k, i) => {
      const brain = this.brains[i];
      let pad: PadState;
      if (brain)
        pad = aiDrive(brain, k, this.track, lead, dt, this.hazards, {
          karts: this.karts,
          raceLength: this.track.length * this.laps,
          runUp: this.rules.runUp,
          humanBest,
          countdown,
        });
      else {
        const p = pads[i];
        if (p?.auto) {
          // A player's autopilot (away, or a demo) drives like a steady racing-line AI. It's
          // part of the race input, so every laptop in 8-Player Local hands over on one step.
          const ab = (this.autoBrains[i] ??= createBrain(200 + i, p.auto));
          this.assisted[i] = true;
          pad = aiDrive(ab, k, this.track, lead, dt, [], { runUp: this.rules.runUp, countdown });
        } else {
          this.autoBrains[i] = null;
          pad = p ?? neutralPad();
        }
        used[i] = pad;
      }
      if (k.finished) pad = brain ? pad : { ...neutralPad(), throttle: 0.4 };

      if (frozen) {
        // Start boost: first press of gas in the last second before green = boost.
        if (pad.throttle > 0.5 && Number.isNaN(this.firstThrottle[i]!))
          this.firstThrottle[i] = this.time;
        if (pad.throttle < 0.1) this.firstThrottle[i] = NaN;
      }
      const engine = this.aiEngine[i];
      if (engine) k.params = this.rules.runUp?.(k.s) ? engine.full : engine.tuned;
      stepKart(k, pad, this.track, dt, frozen, this.rules);
      if (!frozen) collideHazards(k, this.hazards, this.track);
    });

    if (frozen && this.time >= 0) {
      this.phase = 'racing';
      this.karts.forEach((k, i) => {
        const t = this.firstThrottle[i]!;
        if (Number.isNaN(t)) return;
        if (t > -1.0) k.boostTime = 1.0;
        else if (t < -2.0) spinOut(k, 0.6, 1); // revved too early
      });
    }

    this.items.step(this.time, dt, used, !frozen);
    if (!frozen) this.slipstream();
    this.collideKarts();
    this.applyBoostPads();
    this.updatePlaces();
  }

  /**
   * Tucking in close behind another kart charges a slipstream: a small tow at once, and a
   * boost when the charge is full.
   */
  private slipstream(): void {
    const FULL = 1.1;
    for (const A of this.karts) {
      if (A.air || A.rescueTime > 0 || A.eagleTime > 0 || A.stunTime > 0 || A.speed < 18) {
        A.draft = Math.max(0, A.draft - STEP * 2);
        continue;
      }
      const right = cross(A.fwd, A.up);
      const behindSomeone = this.karts.some((B) => {
        if (B === A || B.air || B.rescueTime > 0 || B.eagleTime > 0) return false;
        const rel = sub(B.pos, A.pos);
        const ahead = dot(rel, A.fwd);
        return (
          ahead > 2.5 &&
          ahead < 16 &&
          Math.abs(dot(rel, right)) < 1.8 + ahead * 0.06 &&
          dot(A.fwd, B.fwd) > 0.8
        );
      });
      if (behindSomeone) {
        A.draft += STEP;
        if (A.draft >= FULL) {
          A.boostTime = Math.max(A.boostTime, 1.0);
          A.draft = 0;
        }
      } else A.draft = Math.max(0, A.draft - STEP * 2);
    }
  }

  /** A rear-ender knocks the kart in front off balance: it wobbles and slides aside. */
  private rearEnd(
    hitter: KartState,
    victim: KartState,
    n: { x: number; y: number; z: number },
    closing: number,
  ): void {
    if (victim.hitCooldown > 0) return;
    const right = cross(victim.fwd, victim.up);
    let side = Math.sign(dot(n, right));
    if (side === 0) side = victim.id % 2 ? 1 : -1;
    victim.wobbleTime = 0.9;
    victim.slide = side * (6 + closing * 0.5);
    victim.speed = Math.max(0, victim.speed * 0.82);
    victim.drift = { active: false, dir: 0, charge: 0 };
    victim.bump = 1;
    victim.hitCooldown = 0.8;
    hitter.speed -= closing * 0.35;
    hitter.bump = Math.max(hitter.bump, 0.4);
  }

  private collideKarts(): void {
    const R = 1.5;
    for (let a = 0; a < this.karts.length; a++) {
      for (let b = a + 1; b < this.karts.length; b++) {
        const A = this.karts[a]!,
          B = this.karts[b]!;
        if (A.air || B.air || A.rescueTime > 0 || B.rescueTime > 0) continue;
        if (A.eagleTime > 0 || B.eagleTime > 0) continue;
        // A giant doesn't bump anyone: it drives over them (see items.ts).
        if (isGiant(A) !== isGiant(B)) continue;
        const d2 = dist2(A.pos, B.pos);
        if (d2 >= 4 * R * R || d2 < 1e-6) continue;
        const d = Math.sqrt(d2);
        const n = norm(reject(sub(B.pos, A.pos), A.up));
        const overlap = 2 * R - d;
        const ma = A.params.mass,
          mb = B.params.mass;
        A.pos = addScaled(A.pos, n, (-overlap * mb) / (ma + mb));
        B.pos = addScaled(B.pos, n, (overlap * ma) / (ma + mb));
        // Closing speed along the contact normal. Only resolve when moving together.
        // The Batmissile ploughs through: whoever it touches is knocked aside.
        const aMissile = A.special?.kind === 'missile',
          bMissile = B.special?.kind === 'missile';
        if (aMissile !== bMissile) {
          if (aMissile) this.items.ram(A, B);
          else this.items.ram(B, A);
          continue;
        }
        const closing = dot(A.fwd, n) * A.speed - dot(B.fwd, n) * B.speed;
        // Rear-enders: the one in front pays for it.
        const aHitsB = dot(A.fwd, n) > 0.7 && dot(B.fwd, n) > 0.5;
        const bHitsA = dot(B.fwd, n) < -0.7 && dot(A.fwd, n) < -0.5;
        if (closing > 1.5 && (aHitsB || bHitsA)) {
          if (aHitsB) this.rearEnd(A, B, n, closing);
          else this.rearEnd(B, A, { x: -n.x, y: -n.y, z: -n.z }, closing);
          continue;
        }
        if (closing > 0) {
          const j = (closing * 1.2) / (1 / ma + 1 / mb);
          A.speed -= (j * dot(A.fwd, n)) / ma;
          B.speed += (j * dot(B.fwd, n)) / mb;
          A.bump = Math.max(A.bump, Math.min(1, closing / 10));
          B.bump = Math.max(B.bump, Math.min(1, closing / 10));
        }
      }
    }
  }

  private applyBoostPads(): void {
    const def = this.track.def;
    // A pad is the centre strip of the road unless the track places its own.
    const pads =
      def.pads ?? (def.boostPads ?? []).map((s) => ({ s, lat: 0, width: 6, super: false }));
    const power = def.padBoost ?? { time: 1.1, kick: 0 };
    this.karts.forEach((k, i) => {
      this.padCooldown[i] = Math.max(0, this.padCooldown[i]! - STEP);
      if (this.padCooldown[i]! > 0) return;
      for (const p of pads) {
        const ds = (((k.s - p.s) % this.track.length) + this.track.length) % this.track.length;
        if (ds < 3 && !k.air && Math.abs(k.lat - p.lat) < p.width / 2) {
          const pw = p.super && def.superBoost ? def.superBoost : power;
          k.boostTime = Math.max(k.boostTime, pw.time);
          // A shove on top of the boost, up to well past top speed.
          if (pw.kick)
            k.speed = Math.min(k.speed + pw.kick, k.params.topSpeed * (p.super ? 1.85 : 1.5));
          this.padCooldown[i] = 1;
        }
      }
    });
  }

  private updatePlaces(): void {
    const L = this.track.length * this.laps;
    for (const k of this.karts) {
      if (!k.finished && this.phase === 'racing' && k.progress >= L) {
        k.finished = true;
        k.finishTime = this.time;
      }
    }
    const order = [...this.karts].sort((a, b) => {
      if (a.finished && b.finished) return a.finishTime - b.finishTime;
      if (a.finished !== b.finished) return a.finished ? -1 : 1;
      return b.progress - a.progress;
    });
    order.forEach((k, i) => (k.place = i + 1));
    // The race ends when every human has finished (or every kart, in an all-AI race).
    const humans = this.karts.filter((_, i) => this.brains[i] === null);
    const watch = humans.length > 0 ? humans : this.karts;
    if (this.phase === 'racing' && watch.every((k) => k.finished)) this.phase = 'finished';
  }
}
