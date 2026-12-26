import type { HazardDef } from '@epic/shared';
import { TrackBuilder } from '../builder.ts';
import { Track } from '../track.ts';

/**
 * Verdigris Run: an original desert speed map. One big clockwise lap through canyons, a dark mine
 * and fields of crystal: hardly a straight in it, and seven hairpins so tight that a kart at full
 * speed hits the wall unless it drifts.
 *
 *  The Grandstand  the start: racing stands, a cheering crowd and the big screen; a sharp chicane
 *                  and a leap over the rim
 *  The Flats       flat-out over cracked salt; sand blowholes, a blue super pad, the biggest kicker
 *  Ribbon Slot     one bend straight into the next between towering striped walls, then two
 *                  hairpins up the canyon's side; ore buckets, gusts
 *  Blackvein       the mine: pitch dark, narrow and never straight, with a hairpin at the bottom
 *                  of it; ore carts, stamping presses; leap out of its mouth into daylight
 *  The Geode       a loop-the-loop round the inside of a giant split geode
 *  Shard Field     weave between spires of crystal while lightning strikes; a hairpin, a kicker
 *  Broken Arch     a natural bridge of rock: narrow, curving, no railings, broken in the middle
 *  Prism Steps     hairpin after hairpin up a hill of prisms, their beams sweeping the road
 *  Dry Falls       off the lip of the great cliff: the biggest drop on the map
 *  The Narrows     a deep gorge: high walls, one bend straight into the next
 *  Crystal Canyon  crystals as tall as the walls, great ones swinging over the road, a hairpin
 *                  round the tallest, and home to the stands
 */
const bump = (
  kind: string,
  lat: number,
  r: number,
  extra: Partial<HazardDef> = {},
): Omit<HazardDef, 's'> => ({ kind, lat, r, effect: 'bump', ...extra });

/** Lengths of the two straights that make the lap close. */
const CLOSE = { east: 70.41, north: 27.93 };
/** The radius of a hairpin: a kart at full speed turns in about 20 m, or 15 m drifting. */
const HAIRPIN = 14;

export const VERDIGRIS = (() => {
  const b = new TrackBuilder(6, 9);

  // ------------------------------------------------------------ The Grandstand
  b.region('grandstand').mark('start');
  b.pad(48, -3);
  b.straight(112);
  b.turn(60, 36, 8);
  b.pad(8, -3);
  b.turn(-120, 32, 10).turn(60, 36, 8);
  b.straight(25);
  b.mark('rimLeap').ramp(26, 23).flight({ speed: 34, drop: 3, pop: 9, landing: 45, sure: true });

  // ------------------------------------------------------------ The Flats
  b.region('flats').mark('flats');
  b.straight(30, 8);
  b.turn(-60, 45, 8);
  for (let i = 0; i < 2; i++)
    b.hazard(12 + i * 26, {
      kind: 'geyser',
      lat: [-4, 4][i]!,
      r: 2.4,
      effect: 'launch',
      strike: { period: 5, warn: 1.3, active: 0.6, phase: i * 1.3 },
    });
  b.straight(46);
  b.turn(100, 42, 10);
  for (let i = 0; i < 2; i++)
    b.hazard(12 + i * 26, {
      kind: 'geyser',
      lat: [3, -3][i]!,
      r: 2.4,
      effect: 'launch',
      strike: { period: 5, warn: 1.3, active: 0.6, phase: 2.6 + i * 1.3 },
    });
  b.straight(50, 5);
  b.pad(6, 0, true);
  b.straight(45);
  b.mark('flatsKicker').kicker(22);
  b.straight(212);

  // ------------------------------------------------------------ Ribbon Slot
  b.region('ribbonSlot').mark('ribbonSlot').width(15);
  b.turn(90, 32, 10);
  b.straight(14, 3);
  b.turn(-105, 27, 10);
  b.hazard(6, bump('oreBucket', 0, 1.6, { move: { axis: 'lat', amp: 4.5, period: 4 } }));
  b.straight(20, 4);
  b.turn(110, 25, 10);
  b.pad(8, 2);
  b.straight(20, 4);
  b.turn(-115, 25, 10);
  b.hazard(8, { kind: 'gust', lat: 2.5, r: 3.5, effect: 'slow' });
  b.straight(26, 5);
  b.turn(70, 30, 10);
  b.straight(30, 4);
  // The hairpins, up the canyon side.
  b.mark('hairpin1').turn(160, HAIRPIN, 12);
  b.pad(14, 2.5);
  b.straight(34, 5);
  b.turn(-45, 34, 8);
  b.hazard(8, bump('oreBucket', 0, 1.6, { move: { axis: 'lat', amp: 4.5, period: 4, phase: 2 } }));
  b.straight(26, 4);
  b.turn(45, 34, 8);
  b.straight(30, 4);
  b.mark('hairpin2').turn(-165, HAIRPIN, 12);
  b.straight(34, 5);
  b.turn(55, 30, 8);
  b.straight(14, 1);
  b.turn(-50, 30, 8);
  b.straight(24, 2);

  // ------------------------------------------------------------ Blackvein
  b.region('blackvein').mark('mineMouth').begin('tunnels').width(14);
  b.straight(26, 2);
  b.turn(-80, 28, 8);
  b.hazard(4, {
    kind: 'oreCart',
    lat: -3,
    r: 1.7,
    effect: 'spin',
    move: { axis: 's', amp: 12, period: 7 },
  });
  b.straight(20, 2);
  b.turn(105, 26, 8);
  b.straight(14, 2);
  b.turn(-100, 25, 8);
  b.hazard(10, {
    kind: 'stampPress',
    lat: 3,
    r: 2.4,
    effect: 'launch',
    strike: { period: 4.5, warn: 1.4, active: 0.5 },
  });
  b.straight(30, 2);
  b.mark('deepVein').turn(150, 15, 10);
  b.pad(12, 0);
  b.straight(30, 2);
  b.turn(-85, 26, 8);
  b.hazard(6, {
    kind: 'oreCart',
    lat: 3,
    r: 1.7,
    effect: 'spin',
    move: { axis: 's', amp: 12, period: 6, phase: 2 },
  });
  b.straight(24, 2);
  b.turn(80, 28, 8);
  b.straight(12, 1);
  b.turn(-60, 30, 8);
  b.hazard(14, {
    kind: 'stampPress',
    lat: -3,
    r: 2.4,
    effect: 'launch',
    strike: { period: 4.5, warn: 1.4, active: 0.5, phase: 2.2 },
  });
  b.straight(24, 1);
  b.turn(55, 34, 8);
  b.pad(20, 0);
  b.straight(48, 2).end('tunnels').width();
  b.mark('mineLeap').ramp(28, 25).flight({ speed: 36, drop: 11, pop: 10, landing: 55, sure: true });
  b.straight(60);

  // ------------------------------------------------------------ The Geode
  b.region('geode').mark('geode');
  b.turn(-50, 45, 8).turn(85, 45, 8);
  b.pad(20, 0);
  b.straight(60);
  b.mark('loop').loop(26, 28);
  b.straight(55);

  // ------------------------------------------------------------ Shard Field
  b.region('shardField').mark('shardField');
  b.pad(10, 3);
  b.turn(70, 45, 8);
  for (let i = 0; i < 2; i++) {
    const k = i ? 1 : -1;
    b.hazard(10, bump('crystalSpire', 4.5 * k, 1.7));
    b.hazard(38, bump('crystalSpire', -4 * k, 1.7));
    b.hazard(24, {
      kind: 'lightning',
      lat: 1.5 * k,
      r: 2.6,
      effect: 'spin',
      strike: { period: 5.5, warn: 1.4, active: 0.4, phase: i * 2.4 },
    });
    b.straight(48);
    b.turn(95 * k, 34, 10);
  }
  for (let i = 0; i < 2; i++) b.hazard(18 + i * 28, bump('crystalSpire', [-4.5, 3][i]!, 1.7));
  b.straight(66);
  b.mark('shardHairpin').turn(-170, HAIRPIN, 12);
  b.pad(14, -3);
  b.straight(44);
  b.turn(60, 40, 8);
  b.straight(20);
  b.mark('shardKicker').kicker(17);
  b.straight(160);

  // ------------------------------------------------------------ Broken Arch
  b.region('brokenArch');
  b.turn(40, 60, 8);
  b.straight(24, 7);
  b.mark('brokenArch').width(11).begin('open').begin('eagleBridges');
  b.straight(20);
  b.turn(35, 80);
  b.straight(24);
  b.mark('archBreak').ramp(16, 16).flight({ speed: 31, drop: 0, pop: 8, landing: 28, open: true });
  b.straight(26);
  b.end('open').end('eagleBridges').width();
  b.straight(16);

  // ------------------------------------------------------------ Prism Steps
  b.region('prismSteps').mark('prismSteps');
  b.turn(-80, 40, 8);
  b.hazard(20, {
    kind: 'sunBeam',
    lat: 0,
    r: 3.6,
    effect: 'slow',
    move: { axis: 'lat', amp: 7, period: 5 },
  });
  b.straight(56, 9);
  b.mark('step1').turn(165, HAIRPIN, 12);
  b.pad(14, 3);
  b.straight(60, 9);
  b.mark('step2').turn(-165, HAIRPIN, 12);
  b.hazard(26, {
    kind: 'sunBeam',
    lat: 0,
    r: 3.6,
    effect: 'slow',
    move: { axis: 'lat', amp: 7, period: 5, phase: 2.1 },
  });
  b.straight(60, 9);
  b.turn(110, 28, 10);
  b.hazard(20, {
    kind: 'sunBeam',
    lat: 0,
    r: 3.6,
    effect: 'slow',
    move: { axis: 'lat', amp: 7, period: 5, phase: 4 },
  });
  b.straight(40, 8);
  b.pad(8, 0);
  b.straight(40, 8);

  // ------------------------------------------------------------ Dry Falls
  b.region('dryFalls').mark('dryFalls');
  b.ramp(30, 18).flight({ speed: 40, drop: 32, pop: 8, landing: 90, sure: true });
  b.mark('fallsRunout').straight(110);
  b.turn(35, 90, 6).turn(-35, 90, 6);

  // ------------------------------------------------------------ The Narrows
  b.region('narrows').mark('narrows').width(15);
  b.turn(-80, 34, 10);
  b.hazard(12, {
    kind: 'dustDevil',
    lat: 0,
    r: 2.4,
    effect: 'spin',
    move: { axis: 'lat', amp: 5, period: 6 },
  });
  b.straight(26);
  b.turn(120, 27, 10);
  b.pad(8, -2.5);
  b.straight(26);
  b.turn(-115, 25, 10);
  b.hazard(14, {
    kind: 'dustDevil',
    lat: 0,
    r: 2.4,
    effect: 'spin',
    move: { axis: 'lat', amp: 5, period: 5, phase: 3 },
  });
  b.straight(28);
  b.turn(110, 27, 10);
  b.straight(18);
  b.turn(-30, 40, 8);
  b.width();
  // Over the rockfall at the gorge's mouth.
  b.straight(24);
  b.mark('rockLeap').ramp(22, 21).flight({ speed: 35, drop: 0, pop: 8, landing: 40, sure: true });

  // ------------------------------------------------------------ Crystal Canyon
  b.region('crystalCanyon').mark('crystalCanyon');
  b.straight(16);
  b.turn(100, 40, 8);
  b.pad(8, 0, true);
  b.straight(42);
  b.mark('canyonKicker').kicker(16);
  b.straight(155);
  b.mark('crystalWalls').width(15);
  b.turn(70, 30, 10);
  b.hazard(14, bump('crystalPendulum', 0, 1.8, { move: { axis: 'lat', amp: 5, period: 5 } }));
  b.straight(40, 3);
  b.turn(-120, 26, 10);
  b.straight(24, 3);
  b.turn(130, 25, 10);
  b.pad(8, 2);
  b.straight(50, 4);
  b.mark('crystalHairpin').turn(-165, HAIRPIN, 12);
  b.straight(44, 4);
  b.turn(130, 26, 10);
  b.hazard(
    14,
    bump('crystalPendulum', 0, 1.8, { move: { axis: 'lat', amp: 5, period: 5, phase: 1.7 } }),
  );
  b.straight(34, 2);
  b.turn(-105, 27, 10);
  b.straight(24, 2);
  b.turn(130, 27, 10);
  b.pad(14, -2);
  b.straight(36);
  b.turn(50, 32, 8).turn(-50, 32, 8);
  b.straight(CLOSE.east);
  b.mark('canyonMouth').turn(-70, 36, 10).width();
  b.straight(20);
  // The last corners, in sight of the stands.
  b.turn(-50, 34, 8).turn(100, 32, 10).turn(-50, 34, 8);
  b.straight(CLOSE.north);
  b.closeLoop();

  const def = b.build({
    id: 'verdigris',
    name: 'Verdigris Run',
    defaultWidth: 18,
    laps: 2,
    padBoost: { time: 1.7, kick: 10 },
    superBoost: { time: 2.8, kick: 26 },
  });
  // The stands stretch back over the line, to the last corner.
  def.regions!.push(['grandstand', new Track(def).length - 130]);
  const m = def.marks!;
  // Power-up rows, on open road clear of jumps and hazards: about one every 550 m.
  def.itemRows = [
    25,
    m.flats! + 15,
    m.flatsKicker! + 200,
    m.mineMouth! - 16,
    m.geode! - 15,
    m.shardHairpin! - 12,
    m.shardKicker! + 150,
    m.prismSteps! - 6,
    m.narrows! - 15,
    m.canyonKicker! + 140,
    m.canyonMouth! - 14,
  ];
  return def;
})();
