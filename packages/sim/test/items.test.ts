import { describe, expect, it } from 'vitest';
import { type PadState, VEHICLES, neutralPad, vehicleById } from '@epic/shared';
import {
  FARM_TRACK,
  type ItemKind,
  type KartState,
  MIDDLE_EARTH,
  Race,
  clone,
} from '../src/index.ts';
import { PROVING } from './tracks/proving.ts';

/** Human karts on the proving ground's start straight, already racing. */
function setup(ids: string[], at: [number, number][], track = PROVING) {
  const race = new Race(
    track,
    ids.map((id) => ({ vehicle: vehicleById(id), human: true })),
    2,
  );
  race.phase = 'racing';
  race.time = 1;
  race.karts.forEach((k, i) => place(race, k, at[i]![0], at[i]![1]));
  return race;
}
function place(race: Race, k: KartState, s: number, lat: number) {
  const f = race.track.frameAtS(s);
  k.pos = race.track.pointAt(s, lat, k.params.rideHeight);
  k.prevPos = clone(k.pos);
  k.fwd = clone(f.tan);
  k.up = clone(f.up);
  k.hint = race.track.nearestIndex(k.pos);
  k.s = s;
  k.lat = lat;
  k.progress = s;
}
const gas: PadState = { ...neutralPad(), throttle: 1 };
const give = (k: KartState, item: ItemKind) => {
  k.item = item;
  k.itemCount = item === 'boost3' ? 3 : 1;
};
const run = (race: Race, steps: number, pads: PadState[] = []) => {
  for (let i = 0; i < steps; i++) race.step(pads.length ? pads : race.karts.map(() => gas));
};

describe('items', () => {
  it('a tap of ITEM uses every kind of item a human can hold', () => {
    const kinds: ItemKind[] = [
      'boost',
      'boost3',
      'shot',
      'homing',
      'trap',
      'shield',
      'whip',
      'special',
      'eagle',
    ];
    for (const kind of kinds) {
      const race = setup(
        ['bat', 'pod'],
        [
          [60, 0],
          [120, 3],
        ],
      );
      const k = race.karts[0]!;
      run(race, 5);
      give(k, kind);
      const before = k.itemCount;
      run(race, 1, [{ ...gas, item: true }, gas]); // one step down, then let go
      run(race, 5);
      expect(`${kind}: ${k.itemCount}`).toBe(`${kind}: ${before - 1}`);
    }
  });

  it('driving through a box rolls an item into the empty slot', () => {
    const row = PROVING.itemRows![0]!;
    const race = setup(['bat'], [[row - 25, 0]]);
    const k = race.karts[0]!;
    k.speed = 25;
    run(race, 60 * 3);
    expect(k.item).not.toBeNull();
  });

  it('the leader never draws the eagle or the whip; the back of the field often does', () => {
    const race = setup(
      ['bat', 'pod'],
      [
        [400, 0],
        [20, 3],
      ],
    );
    race.step([gas, gas]);
    const [lead, back] = race.karts;
    const lead50 = Array.from({ length: 200 }, () => race.items.roll(lead!));
    const back50 = Array.from({ length: 200 }, () => race.items.roll(back!));
    expect(lead50.filter((i) => i === 'eagle' || i === 'whip').length).toBe(0);
    expect(back50.filter((i) => i === 'eagle' || i === 'special').length).toBeGreaterThan(60);
  });

  it('a straight shot spins the racer ahead; a shield blocks the next one; no double hits', () => {
    const race = setup(
      ['bat', 'pod'],
      [
        [20, 0],
        [60, 0],
      ],
    );
    const [a, b] = race.karts;
    a!.speed = b!.speed = 25;
    give(a!, 'shot');
    race.items.use(a!);
    run(race, 60);
    expect(b!.stunTime).toBeGreaterThan(0);
    expect(b!.immuneTime).toBeGreaterThan(0);
    // Immune: a second shot straight away does nothing.
    const stun = b!.stunTime;
    give(a!, 'shot');
    place(race, a!, b!.s - 15, b!.lat);
    race.items.use(a!);
    run(race, 20);
    expect(b!.stunTime).toBeLessThanOrEqual(stun);
    // Shielded after the immunity wears off: blocked.
    run(race, 120);
    b!.shieldTime = 8;
    give(a!, 'shot');
    place(race, a!, b!.s - 15, b!.lat);
    race.items.use(a!);
    run(race, 30);
    expect(b!.shieldTime).toBe(0);
    expect(b!.stunTime).toBe(0);
  });

  it('holding a shot behind you soaks up a shot from behind', () => {
    const race = setup(
      ['bat', 'pod'],
      [
        [20, 0],
        [50, 0],
      ],
    );
    const [a, b] = race.karts;
    a!.speed = b!.speed = 25;
    give(b!, 'trap');
    b!.trailing = true;
    give(a!, 'shot');
    race.items.use(a!);
    race.step([gas, { ...gas, item: true }]);
    run(race, 40, [gas, { ...gas, item: true }]);
    expect(b!.stunTime).toBe(0);
    expect(b!.item).toBeNull();
  });

  it('Nazgûl: the Morgul blade cuts a racer alongside and leaves it chilled', () => {
    const race = setup(
      ['nazgul', 'pod'],
      [
        [20, -1.5],
        [30, 2.0],
      ],
    );
    const [n, p] = race.karts;
    n!.speed = 30;
    p!.speed = 22;
    give(n!, 'special');
    race.items.use(n!);
    expect(n!.special?.kind).toBe('morgul');
    let cut = false;
    for (let i = 0; i < 120 && !cut; i++) {
      race.step([gas, gas]);
      cut = p!.stunTime > 0;
    }
    expect(cut).toBe(true);
    expect(p!.slowTime).toBeGreaterThan(0.5);
  });

  it('Pod Racer: the flame vent scorches whoever is tailing', () => {
    const race = setup(
      ['pod', 'bat'],
      [
        [40, 0],
        [33, 0],
      ],
    );
    const [p, b] = race.karts;
    p!.speed = b!.speed = 30;
    give(p!, 'special');
    race.items.use(p!);
    run(race, 10);
    expect(b!.stunTime).toBeGreaterThan(0);
    expect(p!.stunTime).toBe(0);
  });

  it('Batmobile: the Batmissile knocks aside whoever it touches and shrugs off hits', () => {
    const race = setup(
      ['bat', 'mach5'],
      [
        [20, 0],
        [26, 0.3],
      ],
    );
    const [b, m] = race.karts;
    b!.speed = 40;
    m!.speed = 20;
    give(b!, 'special');
    race.items.use(b!);
    run(race, 30);
    expect(m!.stunTime).toBeGreaterThan(0);
    expect(Math.abs(m!.slide)).toBeGreaterThan(2);
    expect(b!.stunTime).toBe(0);
    expect(race.items.hit(b!, m!.id)).toBe(false);
  });

  it('Mach 5: the auto-jacks vault it into the air and the robot bird chases the racer ahead', () => {
    const race = setup(
      ['mach5', 'bat'],
      [
        [20, 0],
        [70, 0],
      ],
    );
    const [m, b] = race.karts;
    m!.speed = 30;
    b!.speed = 25;
    race.step([gas, gas]);
    give(m!, 'special');
    race.items.use(m!);
    expect(m!.air).toBe(true);
    expect(race.items.projectiles.some((p) => p.kind === 'robot' && p.target === b!.id)).toBe(true);
    run(race, 120);
    expect(b!.stunTime > 0 || b!.immuneTime > 0).toBe(true);
  });

  it("Rose's Hot Wheel: the Spark Burst stops every racer close by and boosts her away", () => {
    const race = setup(
      ['rose', 'bat', 'pod', 'mach5', 'corolla'],
      [
        [60, 0],
        [72, 2], // just ahead
        [50, -3], // just behind
        [64, 0], // right alongside, but shielded
        [140, 0], // far up the road
      ],
    );
    const [r, ahead, behind, shielded, far] = race.karts;
    for (const k of race.karts) k.speed = 30;
    shielded!.shieldTime = 5;
    give(r!, 'special');
    race.items.use(r!);
    expect(r!.special?.kind).toBe('burst');
    expect(ahead!.stunTime).toBeGreaterThan(1);
    expect(ahead!.speed).toBeLessThan(10);
    expect(behind!.stunTime).toBeGreaterThan(1);
    expect(shielded!.stunTime).toBe(0);
    expect(shielded!.shieldTime).toBe(0);
    expect(far!.stunTime).toBe(0);
    expect(r!.stunTime).toBe(0);
    run(race, 60);
    expect(r!.speed).toBeGreaterThan(far!.speed);
  });

  it('VW Drift Bug: grows to 4x, speeds up, drives over racers (who spin out) and shrinks back', () => {
    const race = setup(
      ['bug', 'corolla', 'bat', 'pod'],
      [
        [100, 0],
        [118, 1], // in its way
        [124, -1.5], // in its way, but shielded
        [400, 0], // far up the road
      ],
    );
    const [bug, car, shielded, far] = race.karts;
    for (const k of race.karts) k.speed = 25;
    shielded!.shieldTime = 8;
    give(bug!, 'special');
    race.items.use(bug!);
    expect(bug!.special?.kind).toBe('giant');
    let biggest = 1,
      fastest = 0,
      spun = 0,
      flat = false,
      shieldedSpun = false;
    for (let i = 0; i < 60 * 6; i++) {
      race.step([gas]);
      biggest = Math.max(biggest, bug!.size);
      fastest = Math.max(fastest, bug!.speed);
      spun = Math.max(spun, car!.stunTime);
      flat ||= car!.squashTime > 0;
      shieldedSpun ||= shielded!.stunTime > 0;
      if (i === 60) expect(race.items.hit(bug!, car!.id)).toBe(false); // nothing stops it
    }
    expect(biggest).toBeCloseTo(4, 5);
    expect(fastest).toBeGreaterThan(bug!.params.topSpeed * 1.25);
    expect(spun).toBeGreaterThan(0.5);
    expect(flat).toBe(true);
    expect(shielded!.shieldTime).toBe(0);
    expect(shieldedSpun).toBe(false);
    expect(far!.stunTime).toBe(0);
    // Back to normal, and out of everyone's way again.
    expect(bug!.special).toBeNull();
    expect(bug!.size).toBe(1);
    expect(car!.squashTime).toBe(0);
  });

  it('the giant Bug stays small enough underground to see past, and keeps to the road', () => {
    const [from] = MIDDLE_EARTH.tunnels![0]!;
    const race = setup(['bug'], [[from - 90, 0]], MIDDLE_EARTH);
    const [bug] = race.karts;
    bug!.speed = 35;
    give(bug!, 'special');
    race.items.use(bug!);
    let outside = 1;
    for (let i = 0; i < 60 * 4; i++) {
      race.step([gas]);
      if (bug!.s < from - 40) outside = Math.max(outside, bug!.size);
      else if (bug!.s > from && bug!.s < from + 100) expect(bug!.size).toBeLessThanOrEqual(2.41);
    }
    expect(bug!.s).toBeGreaterThan(from + 20);
    expect(outside).toBeGreaterThan(3);
  });

  it("Kirk & Pam's Love Burst works like the Spark Burst", () => {
    const race = setup(
      ['whitehorse', 'bat'],
      [
        [60, 0],
        [70, 2], // close by
      ],
    );
    const [h, near] = race.karts;
    for (const k of race.karts) k.speed = 30;
    give(h!, 'special');
    race.items.use(h!);
    expect(h!.special?.kind).toBe('burst');
    expect(near!.stunTime).toBeGreaterThan(1);
    expect(h!.stunTime).toBe(0);
  });

  it('the Great Eagle carries you well up the road, safe, and sets you down on it', () => {
    const race = new Race(MIDDLE_EARTH, [{ vehicle: VEHICLES[1]!, human: true }], 2);
    race.phase = 'racing';
    race.time = 1;
    const k = race.karts[0]!;
    place(race, k, 2400, 0); // just before the Anduin jump: the eagle flies over the gap
    k.progress = 2400;
    give(k, 'eagle');
    race.items.use(k);
    expect(race.items.hit(k, 99)).toBe(false);
    run(race, 60 * 4);
    expect(k.eagleTime).toBe(0);
    expect(k.progress - 2400).toBeGreaterThan(150);
    expect(k.rescueTime).toBe(0);
    const gap = MIDDLE_EARTH.gaps!.find(([a, b]) => k.s > a && k.s < b);
    expect(gap).toBeUndefined();
  });

  /** Eight racers spread out, us (the last kart) at `me`; flies our eagle, returns the gaps. */
  function eagleFrom(def: typeof MIDDLE_EARTH, at: number[]) {
    const n = at.length;
    const race = new Race(
      def,
      Array.from({ length: n }, (_, i) => ({
        vehicle: VEHICLES[i % VEHICLES.length]!,
        human: true,
      })),
      2,
    );
    race.phase = 'racing';
    race.time = 1;
    race.karts.forEach((k, i) => place(race, k, at[i]!, 0));
    run(race, 1);
    const me = race.karts[n - 1]!;
    const placeBefore = me.place;
    const ahead = race.karts.find((q) => q.place === placeBefore - 1)!;
    give(me, 'eagle');
    race.items.use(me);
    expect(me.eagleChase).not.toBeNull();
    let steps = 0;
    while ((me.eagleTime > 0 || me.eagleChase) && steps < 60 * 20) {
      run(race, 1);
      steps++;
    }
    expect(me.eagleTime).toBe(0);
    expect(me.rescueTime).toBe(0);
    expect(steps / 60).toBeLessThan(15);
    const gap = me.progress - ahead.progress;
    run(race, 60 * 2);
    expect(me.rescueTime).toBe(0);
    return { placeBefore, gap };
  }

  it('the eagle drops you just in front of the racer ahead: from last you overtake seventh', () => {
    for (const def of [MIDDLE_EARTH, FARM_TRACK]) {
      // Seventh place well up the road, the rest of the field ahead of it, us far behind.
      const { placeBefore, gap } = eagleFrom(def, [3200, 3260, 3320, 3380, 3440, 3500, 2600, 300]);
      expect(placeBefore).toBe(8);
      expect(gap).toBeGreaterThan(0);
      expect(gap).toBeLessThan(30);
    }
  });

  it('from the middle of the field, even close behind, you still overtake the racer ahead', () => {
    // Fifth, 60 m behind fourth: set down in front of fourth.
    const { placeBefore, gap } = eagleFrom(
      MIDDLE_EARTH,
      [3600, 3500, 3400, 3000, 200, 150, 100, 2940],
    );
    expect(placeBefore).toBe(5);
    expect(gap).toBeGreaterThan(0);
    expect(gap).toBeLessThan(30);
  });

  it('from second the eagle only brings you up right behind the leader', () => {
    for (const def of [MIDDLE_EARTH, FARM_TRACK]) {
      const { placeBefore, gap } = eagleFrom(def, [3400, 100, 150, 200, 250, 300, 350, 1200]);
      expect(placeBefore).toBe(2);
      expect(gap).toBeLessThan(0);
      expect(gap).toBeGreaterThan(-40);
    }
  });

  it('in the lead the eagle is the usual carry up the road', () => {
    const race = setup(
      ['bat', 'pod'],
      [
        [1200, 0],
        [400, 0],
      ],
    );
    run(race, 1);
    const [first] = race.karts;
    give(first!, 'eagle');
    race.items.use(first!);
    expect(first!.eagleChase).toBeNull();
    expect(first!.eagleTime).toBeGreaterThan(0);
  });

  it("the Balrog's whip warns the leader, then lashes; late in the race it becomes boosts", () => {
    const race = setup(
      ['bat', 'pod'],
      [
        [300, 0],
        [100, 0],
      ],
    );
    run(race, 1);
    const [lead, back] = race.karts;
    give(back!, 'whip');
    race.items.use(back!);
    run(race, 30);
    expect(lead!.threat).toBe('whip');
    run(race, 100);
    expect(lead!.stunTime > 0 || lead!.immuneTime > 0).toBe(true);
    lead!.progress = race.track.length * 2 * 0.97;
    give(back!, 'whip');
    race.items.use(back!);
    expect(back!.item).toBe('boost3');
  });

  it('eight AI racers finish Middle-earth using items, nobody stuck', () => {
    const race = new Race(
      MIDDLE_EARTH,
      Array.from({ length: 8 }, (_, i) => ({ vehicle: VEHICLES[i % 4]!, human: false })),
    );
    let used = 0,
      hits = 0;
    while (race.phase !== 'finished' && race.time < 900) {
      race.step([]);
      for (const e of race.items.events) {
        if (e.kind === 'use') used++;
        if (e.kind === 'hit') hits++;
      }
    }
    console.log(
      'items used',
      used,
      'hits',
      hits,
      'finish',
      race.karts.map((k) => k.finishTime.toFixed(0)).join(' '),
    );
    expect(race.phase).toBe('finished');
    expect(used).toBeGreaterThan(40);
    expect(hits).toBeGreaterThan(5);
  });
});
