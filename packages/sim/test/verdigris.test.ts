import { describe, expect, it } from 'vitest';
import { VEHICLES, neutralPad } from '@epic/shared';
import { Race, Track } from '../src/index.ts';
import { VERDIGRIS } from '../src/tracks/verdigris.ts';

const t = new Track(VERDIGRIS);
const L = t.length;

describe('Verdigris Run', () => {
  it('never runs into itself', () => {
    const clashes: string[] = [];
    for (let i = 0; i < t.count; i += 3)
      for (let j = i + 60; j < t.count; j += 3) {
        if (t.count - j + i < 60) continue;
        const a = t.frame(i).pos,
          b = t.frame(j).pos;
        const flat = Math.hypot(a.x - b.x, a.z - b.z);
        if (flat < (t.frame(i).width + t.frame(j).width) / 2 + 6 && Math.abs(a.y - b.y) < 8)
          clashes.push(`${(i * t.spacing).toFixed(0)}~${(j * t.spacing).toFixed(0)}`);
      }
    expect(clashes).toEqual([]);
  });

  it('is nearly all corners, and dark and winding down the mine', () => {
    const turning = (s0: number, s1: number) => {
      let sum = 0;
      for (let s = s0; s < s1; s += 2) {
        const a = t.frameAtS(s),
          c = t.frameAtS(s + 2);
        if (a.up.y > 0.8 && c.up.y > 0.8)
          sum += Math.abs(
            Math.atan2(
              a.tan.x * c.tan.z - a.tan.z * c.tan.x,
              a.tan.x * c.tan.x + a.tan.z * c.tan.z,
            ),
          );
      }
      return (sum * 180) / Math.PI;
    };
    expect(turning(0, L)).toBeGreaterThan(2800);
    const [t0, t1] = VERDIGRIS.tunnels![0]!;
    expect(t1 - t0).toBeGreaterThan(500);
    expect(turning(t0, t1)).toBeGreaterThan(500);
  });

  it('has pads, kickers and power-ups clear of jumps and hazards', () => {
    const inside = (s: number, rs: [number, number][] = []) =>
      rs.some(([a, b]) => s >= a - 5 && s <= b + 5);
    const ahead = (from: number, to: number) => (to - from + L) % L;
    expect(VERDIGRIS.pads!.length).toBeGreaterThanOrEqual(12);
    expect(VERDIGRIS.pads!.filter((p) => p.super).length).toBe(2);
    for (const p of VERDIGRIS.pads!) {
      expect(inside(p.s, VERDIGRIS.gaps) || inside(p.s, VERDIGRIS.open)).toBe(false);
      expect(Math.abs(p.lat) + p.width / 2).toBeLessThan(t.frameAtS(p.s).width / 2);
    }
    for (const r of VERDIGRIS.itemRows!)
      expect(inside(r, VERDIGRIS.gaps) || inside(r, VERDIGRIS.open)).toBe(false);
    const ramps = VERDIGRIS.kickers!.filter((k) => k.ramp);
    expect(ramps.length).toBe(3);
    for (const k of ramps) {
      const run = 110 + (k.pop - 14) * 10;
      for (const [a] of [...VERDIGRIS.gaps!, ...VERDIGRIS.open!, ...VERDIGRIS.tunnels!])
        expect(ahead(k.s, a)).toBeGreaterThan(run);
      for (const h of VERDIGRIS.hazards!) expect(ahead(k.s, h.s)).toBeGreaterThan(run);
      for (const r of VERDIGRIS.itemRows!) expect(ahead(k.s, r)).toBeGreaterThan(run);
    }
  });

  it('every leap onto solid ground lands, however slow or fast', () => {
    expect(VERDIGRIS.sureGaps!.length).toBe(4); // the pier, the mine mouth, Dry Falls, the bar
    for (const gap of VERDIGRIS.sureGaps!)
      for (const speed of [8, 25, 45, 58, 72]) {
        const race = new Race(VERDIGRIS, [{ vehicle: VEHICLES[2]!, human: true }], 1);
        for (let i = 0; i < 300; i++) race.step([neutralPad()]);
        const k = race.karts[0]!,
          tr = race.track,
          s = gap[0] - 1;
        k.pos = tr.pointAt(s, 0, k.params.rideHeight);
        k.hint = tr.nearestIndex(k.pos);
        k.s = k.progress = k.safeS = s;
        k.fwd = { ...tr.frameAtS(s).tan };
        k.speed = speed;
        let flew = false,
          landed = -1;
        for (let i = 0; i < 600 && landed < 0; i++) {
          race.step([{ ...neutralPad(), throttle: 1 }]);
          expect(k.rescueTime).toBe(0);
          if (k.air) flew = true;
          else if (flew) landed = k.s;
        }
        expect(landed).toBeGreaterThan(gap[1]);
      }
  });

  it('eight AI karts finish two laps', () => {
    const race = new Race(
      VERDIGRIS,
      Array.from({ length: 8 }, (_, i) => ({
        vehicle: VEHICLES[i % VEHICLES.length]!,
        human: false,
      })),
    );
    const falls: Record<string, number> = {};
    const was = new Array(8).fill(0);
    while (race.phase !== 'finished' && race.time < 700) {
      race.step([]);
      race.karts.forEach((k, i) => {
        if (k.rescueTime > 0 && was[i] <= 0) {
          const key = String(Math.round(k.s / 50) * 50);
          falls[key] = (falls[key] ?? 0) + 1;
        }
        was[i] = k.rescueTime;
      });
    }
    console.log(
      'lap',
      L.toFixed(0),
      'times',
      race.karts.map((k) => k.finishTime.toFixed(0)).join(' '),
      'rescues',
      JSON.stringify(falls),
    );
    expect(race.phase).toBe('finished');
  });
});
