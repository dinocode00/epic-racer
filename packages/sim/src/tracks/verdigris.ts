import type { HazardDef } from '@epic/shared';
import { TrackBuilder } from '../builder.ts';
import { Track } from '../track.ts';

/**
 * Verdigris Run: an original desert speed map. One big clockwise lap over the bed of a
 * dried-up copper sea: nearly all corners, two deep canyons and a mine you can hardly see in.
 *
 *  Windwharf     the start: a harbour town left high and dry, land-yachts crossing, a chicane
 *                between the piers and a leap over the harbour wall
 *  Mirror Pan    flat-out over the salt; geysers, a blue super pad and the biggest kicker
 *  Ribbon Slot   S-bends and two switchbacks between towering striped walls; ore buckets, gusts
 *  Blackvein     the mine: pitch dark, narrow and never straight; ore carts, stamping presses;
 *                leap out of its mouth into daylight
 *  The Nautilus  a loop-the-loop round the inside of a giant fossil shell
 *  Glass Field   weave between spires of fused sand while lightning strikes; a kicker
 *  The Aqueduct  narrow, curving, no railings, broken in the middle (the skysail crew of
 *                Windwharf catch whoever falls)
 *  Sunmirrors    sweeping beams of light slow whoever they catch; hairpins round the tower
 *  Dry Falls     off the lip of a dead waterfall: the biggest drop on the map
 *  The Narrows   the old river's gorge: high walls, one bend straight into the next
 *  Hullgrave     through the wrecks on the old sea bed, swinging anchors, and home
 */
const bump = (
  kind: string,
  lat: number,
  r: number,
  extra: Partial<HazardDef> = {},
): Omit<HazardDef, 's'> => ({ kind, lat, r, effect: 'bump', ...extra });

/** Lengths of the two straights that make the lap close (east-west, north-south). */
const CLOSE = { plain: 170, home: 30, rise: 128 };

export const VERDIGRIS = (() => {
  const b = new TrackBuilder(6, 9);

  // ------------------------------------------------------------ Windwharf
  b.region('windwharf').mark('start');
  b.pad(48, -3);
  for (let i = 0; i < 2; i++)
    b.hazard(70 + i * 62, {
      kind: 'landYacht',
      lat: 0,
      r: 1.8,
      effect: 'bump',
      move: { axis: 'lat', amp: 7, period: 7, phase: i * 2.4 },
    });
  b.straight(80);
  b.turn(38, 60, 6).turn(-76, 60, 8).turn(38, 60, 6);
  b.straight(25);
  b.mark('pierLeap').ramp(26, 23).flight({ speed: 34, drop: 3, pop: 9, landing: 45, sure: true });

  // ------------------------------------------------------------ Mirror Pan
  b.region('mirrorPan').mark('mirrorPan');
  b.straight(30, 8);
  b.turn(-40, 75, 8).turn(75, 75, 8);
  for (let i = 0; i < 4; i++)
    b.hazard(10 + i * 26, {
      kind: 'geyser',
      lat: [-4, 4, 0, -3][i]!,
      r: 2.4,
      effect: 'launch',
      strike: { period: 5, warn: 1.3, active: 0.6, phase: i * 1.3 },
    });
  b.straight(100, 5);
  b.pad(6, 0, true);
  b.straight(45);
  b.mark('panKicker').kicker(24);
  b.straight(235);

  // ------------------------------------------------------------ Ribbon Slot
  b.region('ribbonSlot').mark('ribbonSlot').width(15);
  b.turn(80, 42, 10);
  b.straight(20, 4);
  b.hazard(6, bump('oreBucket', 0, 1.6, { move: { axis: 'lat', amp: 4.5, period: 4 } }));
  b.turn(-75, 38, 10);
  b.straight(24, 5);
  b.turn(65, 36, 10);
  b.hazard(8, { kind: 'gust', lat: 2.5, r: 3.5, effect: 'slow' });
  b.straight(24, 5);
  b.turn(-60, 40, 10);
  b.straight(30, 5);
  // The switchbacks, up the canyon side.
  b.mark('switchback1').turn(168, 34, 10);
  b.pad(8, 2.5);
  b.hazard(48, bump('oreBucket', 0, 1.6, { move: { axis: 'lat', amp: 4.5, period: 4, phase: 2 } }));
  b.straight(80, 12);
  b.mark('switchback2').turn(-168, 34, 10);
  b.straight(40, 6);
  b.turn(45, 45, 8);
  b.straight(30, 3);

  // ------------------------------------------------------------ Blackvein
  b.region('blackvein').mark('mineMouth').begin('tunnels').width(14);
  b.straight(30, 2);
  b.turn(-70, 36, 8);
  b.hazard(4, {
    kind: 'oreCart',
    lat: -3,
    r: 1.7,
    effect: 'spin',
    move: { axis: 's', amp: 12, period: 7 },
  });
  b.straight(22, 2);
  b.turn(95, 34, 8);
  b.straight(18, 2);
  b.turn(-85, 32, 8);
  b.hazard(10, {
    kind: 'stampPress',
    lat: 3,
    r: 2.4,
    effect: 'launch',
    strike: { period: 4.5, warn: 1.4, active: 0.5 },
  });
  b.straight(34, 2);
  b.turn(80, 34, 8);
  b.straight(16, 2);
  b.mark('deepVein').turn(60, 30, 8);
  b.straight(20, 2);
  b.turn(-90, 32, 8);
  b.hazard(6, {
    kind: 'oreCart',
    lat: 3,
    r: 1.7,
    effect: 'spin',
    move: { axis: 's', amp: 12, period: 6, phase: 2 },
  });
  b.straight(26, 2);
  b.turn(75, 36, 8);
  b.hazard(14, {
    kind: 'stampPress',
    lat: -3,
    r: 2.4,
    effect: 'launch',
    strike: { period: 4.5, warn: 1.4, active: 0.5, phase: 2.2 },
  });
  b.pad(34, 0);
  b.straight(60, 3).end('tunnels').width();
  b.mark('mineLeap').ramp(28, 25).flight({ speed: 36, drop: 11, pop: 10, landing: 55, sure: true });
  b.straight(110);

  // ------------------------------------------------------------ The Nautilus
  b.region('nautilus').mark('nautilus');
  b.turn(35, 70, 8);
  b.pad(20, 0);
  b.straight(60);
  b.mark('loop').loop(26, 28);
  b.straight(55);

  // ------------------------------------------------------------ Glass Field
  b.region('glassField').mark('glassField');
  b.pad(10, 3);
  b.turn(45, 60, 8);
  for (let i = 0; i < 2; i++) {
    const k = i ? 1 : -1;
    b.hazard(12, bump('glassSpire', 4.5 * k, 1.7));
    b.hazard(42, bump('glassSpire', -4 * k, 1.7));
    b.hazard(26, {
      kind: 'lightning',
      lat: 1.5 * k,
      r: 2.6,
      effect: 'spin',
      strike: { period: 5.5, warn: 1.4, active: 0.4, phase: i * 2.4 },
    });
    b.straight(56);
    b.turn(62 * k, 48, 8);
  }
  for (let i = 0; i < 3; i++) b.hazard(16 + i * 28, bump('glassSpire', [-4.5, 0, 4.5][i]!, 1.7));
  b.straight(100);
  b.mark('glassHairpin').turn(-105, 34, 10);
  b.pad(10, -3);
  b.straight(36);
  b.mark('glassKicker').kicker(17);
  b.straight(CLOSE.plain);

  // ------------------------------------------------------------ The Aqueduct
  b.region('aqueduct');
  b.turn(60, 45, 8);
  b.straight(24, 7);
  b.mark('aqueduct').width(11).begin('open').begin('eagleBridges');
  b.straight(20);
  b.turn(35, 80);
  b.straight(24);
  b.mark('aqueductBreak')
    .ramp(16, 16)
    .flight({ speed: 31, drop: 0, pop: 8, landing: 28, open: true });
  b.straight(26);
  b.end('open').end('eagleBridges').width();
  b.straight(16);

  // ------------------------------------------------------------ Sunmirrors
  b.region('sunmirrors').mark('sunmirrors');
  b.turn(-80, 45, 8);
  for (let i = 0; i < 2; i++)
    b.hazard(20 + i * 42, {
      kind: 'sunBeam',
      lat: 0,
      r: 3.6,
      effect: 'slow',
      move: { axis: 'lat', amp: 7, period: 5, phase: i * 2.1 },
    });
  b.straight(85, 13);
  b.turn(95, 38, 10);
  b.pad(10, 3);
  b.straight(44, 8);
  b.turn(-110, 36, 10);
  b.hazard(28, {
    kind: 'sunBeam',
    lat: 0,
    r: 3.6,
    effect: 'slow',
    move: { axis: 'lat', amp: 7, period: 5, phase: 4 },
  });
  b.straight(50, 10);
  b.mark('towerHairpin').turn(130, 32, 10);
  b.pad(10, 0);
  b.straight(46, 10);

  // ------------------------------------------------------------ Dry Falls
  b.region('dryFalls').mark('dryFalls');
  b.ramp(30, 18).flight({ speed: 40, drop: 32, pop: 8, landing: 90, sure: true });
  b.mark('fallsRunout').straight(215);

  // ------------------------------------------------------------ The Narrows
  b.region('narrows').mark('narrows').width(15);
  b.turn(-65, 44, 10);
  b.hazard(12, {
    kind: 'dustDevil',
    lat: 0,
    r: 2.4,
    effect: 'spin',
    move: { axis: 'lat', amp: 5, period: 6 },
  });
  b.straight(26);
  b.turn(105, 38, 10);
  b.pad(8, -2.5);
  b.straight(30);
  b.turn(-95, 36, 10);
  b.hazard(14, {
    kind: 'dustDevil',
    lat: 0,
    r: 2.4,
    effect: 'spin',
    move: { axis: 'lat', amp: 5, period: 5, phase: 3 },
  });
  b.straight(28);
  b.turn(85, 38, 10);
  b.straight(20);
  b.turn(-25, 45, 8);
  b.width();
  // Over the sandbar at the gorge's mouth.
  b.straight(20);
  b.mark('barLeap').ramp(22, 21).flight({ speed: 35, drop: 0, pop: 8, landing: 40, sure: true });

  // ------------------------------------------------------------ Hullgrave
  b.region('hullgrave').mark('hullgrave');
  b.straight(CLOSE.home);
  b.turn(75, 55, 8);
  b.pad(8, 0, true);
  b.straight(42);
  b.mark('hullKicker').kicker(18);
  b.straight(165);
  b.turn(-55, 50, 8);
  b.hazard(16, bump('anchor', 0, 1.8, { move: { axis: 'lat', amp: 6, period: 5 } }));
  b.straight(34, 5);
  b.turn(70, 48, 8);
  b.hazard(16, bump('anchor', 0, 1.8, { move: { axis: 'lat', amp: 6, period: 5, phase: 1.7 } }));
  b.pad(34, 3);
  b.straight(44, 6);
  // Up off the sea bed and through the harbour gates.
  b.mark('harbourRise').turn(50, 50, 8);
  b.straight(CLOSE.rise, 10);
  b.turn(-50, 50, 8);
  b.closeLoop();

  const def = b.build({
    id: 'verdigris',
    name: 'Verdigris Run',
    defaultWidth: 18,
    laps: 2,
    padBoost: { time: 1.7, kick: 10 },
    superBoost: { time: 2.8, kick: 26 },
  });
  def.regions!.push(['windwharf', new Track(def).length - 60]);
  const m = def.marks!;
  // Power-up rows, on open road clear of jumps and hazards: about one every 550 m.
  def.itemRows = [
    25,
    m.mirrorPan! + 15,
    m.panKicker! + 224,
    m.mineMouth! - 19,
    m.nautilus! - 15,
    m.glassHairpin! - 14,
    m.glassKicker! + 160,
    m.sunmirrors! - 6,
    m.narrows! - 15,
    m.hullKicker! + 158,
    m.harbourRise! + 100,
  ];
  return def;
})();
