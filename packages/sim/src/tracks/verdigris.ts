import type { HazardDef } from '@epic/shared';
import { TrackBuilder } from '../builder.ts';
import { Track } from '../track.ts';

/**
 * Verdigris Run: BLUEPRINT (not in the lobby yet, no scenery). An original desert speed map:
 * one big clockwise lap over the bed of a dried-up copper sea. See docs/verdigris.
 *
 *  Windwharf     the start: a harbour town left high and dry, land-yachts crossing
 *  Mirror Pan    flat-out over the salt; geysers, a blue super pad and the biggest kicker
 *  Ribbon Slot   S-bends between striped canyon walls; swinging ore buckets, gusts
 *  Copper Works  underground: ore carts and stamping presses; leap out of the mine mouth
 *  The Nautilus  a loop-the-loop round the inside of a giant fossil shell
 *  Glass Field   slalom between spires of fused sand while lightning strikes
 *  The Aqueduct  narrow, no railings, broken in the middle (fall and you're carried across)
 *  Sunmirrors    sweeping beams of light slow whoever they catch
 *  Dry Falls     off the lip of a dead waterfall: the biggest drop on the map
 *  Hullgrave     through the wrecks on the old sea bed, swinging anchors, and home
 */
const bump = (
  kind: string,
  lat: number,
  r: number,
  extra: Partial<HazardDef> = {},
): Omit<HazardDef, 's'> => ({ kind, lat, r, effect: 'bump', ...extra });

export const VERDIGRIS = (() => {
  const b = new TrackBuilder(6, 9);

  // ------------------------------------------------------------ Windwharf
  b.region('windwharf').mark('start');
  b.pad(60, -3);
  for (let i = 0; i < 2; i++)
    b.hazard(90 + i * 35, {
      kind: 'landYacht',
      lat: 0,
      r: 1.8,
      effect: 'bump',
      move: { axis: 'lat', amp: 9, period: 7, phase: i * 2.4 },
    });
  b.straight(150);
  b.mark('pierLeap').ramp(24, 20).flight({ speed: 34, drop: 3, pop: 6, landing: 40, sure: true });
  b.turn(25, 120, 6);

  // ------------------------------------------------------------ Mirror Pan
  b.region('mirrorPan').mark('mirrorPan');
  for (let i = 0; i < 4; i++)
    b.hazard(50 + i * 32, {
      kind: 'geyser',
      lat: [-4, 4, 0, -3][i]!,
      r: 2.4,
      effect: 'launch',
      strike: { period: 5, warn: 1.3, active: 0.6, phase: i * 1.3 },
    });
  b.straight(180, 12);
  b.pad(10, 0, true);
  b.straight(50);
  b.mark('panKicker').kicker(22);
  b.straight(250);

  // ------------------------------------------------------------ Ribbon Slot
  b.region('ribbonSlot').mark('ribbonSlot').width(14);
  b.turn(70, 60, 10);
  b.hazard(20, bump('oreBucket', 0, 1.6, { move: { axis: 'lat', amp: 5, period: 4 } }));
  b.straight(50, 14);
  b.turn(-50, 50, 10);
  b.hazard(20, { kind: 'gust', lat: 3, r: 3.5, effect: 'slow' });
  b.straight(50, 14);
  b.turn(75, 45, 10);
  b.hazard(20, bump('oreBucket', 0, 1.6, { move: { axis: 'lat', amp: 5, period: 4, phase: 2 } }));
  b.pad(40, 2.5);
  b.straight(60, 14);
  b.turn(-50, 50, 10);
  b.width();
  b.straight(30);

  // ------------------------------------------------------------ Copper Works
  b.region('copperWorks').mark('mineMouth').begin('tunnels');
  for (let i = 0; i < 3; i++)
    b.hazard(30 + i * 35, {
      kind: 'oreCart',
      lat: [-4, 4, 0][i]!,
      r: 1.7,
      effect: 'spin',
      move: { axis: 's', amp: 14, period: 7, phase: i * 2 },
    });
  b.straight(150, 8);
  b.turn(60, 50, 8);
  for (let i = 0; i < 4; i++)
    b.hazard(20 + i * 28, {
      kind: 'stampPress',
      lat: [-4, 4, -4, 4][i]!,
      r: 2.6,
      effect: 'launch',
      strike: { period: 4.5, warn: 1.2, active: 0.5, phase: i * 1.1 },
    });
  b.straight(140, 8);
  b.pad(8, 0);
  b.straight(30).end('tunnels');
  b.mark('mineLeap').ramp(24, 22).flight({ speed: 34, drop: 6, pop: 7, landing: 45, sure: true });
  b.straight(40);

  // ------------------------------------------------------------ The Nautilus
  b.region('nautilus').mark('nautilus');
  b.pad(20, 0);
  b.straight(60);
  b.mark('loop').loop(24, 26);
  b.straight(80);
  b.turn(50, 80, 8);

  // ------------------------------------------------------------ Glass Field
  b.region('glassField').mark('glassField');
  for (let i = 0; i < 9; i++)
    b.hazard(30 + i * 40, bump('glassSpire', [-5, 4, 0, 5, -3, 3, -5, 1, 5][i]!, 1.7));
  for (let i = 0; i < 5; i++)
    b.hazard(50 + i * 80, {
      kind: 'lightning',
      lat: [3, -4, 4, -1, -3][i]!,
      r: 2.6,
      effect: 'spin',
      strike: { period: 5.5, warn: 1.4, active: 0.4, phase: i * 1.5 },
    });
  b.pad(12, 3);
  b.straight(390);
  b.turn(110, 45, 10);
  b.pad(12, -3);
  b.straight(40);
  b.mark('glassKicker').kicker(15);
  b.straight(130);

  // ------------------------------------------------------------ The Aqueduct
  b.region('aqueduct');
  b.turn(-60, 60, 8);
  b.straight(30, 8);
  b.mark('aqueduct').width(10).begin('open').begin('eagleBridges');
  b.straight(80);
  b.mark('aqueductBreak')
    .ramp(16, 16)
    .flight({ speed: 31, drop: 0, pop: 7, landing: 28, open: true });
  b.straight(40);
  b.end('open').end('eagleBridges').width();

  // ------------------------------------------------------------ Sunmirrors
  b.region('sunmirrors').mark('sunmirrors');
  b.straight(20);
  b.turn(-75, 55, 8);
  for (let i = 0; i < 3; i++)
    b.hazard(40 + i * 65, {
      kind: 'sunBeam',
      lat: 0,
      r: 4,
      effect: 'slow',
      move: { axis: 'lat', amp: 8, period: 5, phase: i * 2.1 },
    });
  b.pad(195, 3);
  b.straight(220, 8);
  b.turn(65, 60, 8);
  b.straight(60, 6);
  b.turn(-65, 60, 8);
  b.straight(130, 4);
  b.mark('towerHairpin').turn(130, 32, 8);
  b.pad(10, 0);
  b.straight(40, 6);

  // ------------------------------------------------------------ Dry Falls
  b.region('dryFalls').mark('dryFalls');
  b.ramp(28, 24).flight({ speed: 32, drop: 30, pop: 9, landing: 60, sure: true });
  b.pad(130, -3);
  b.mark('fallsRunout').straight(190);
  for (let i = 0; i < 2; i++)
    b.hazard(20 + i * 40, {
      kind: 'dustDevil',
      lat: 0,
      r: 2.6,
      effect: 'spin',
      move: { axis: 'lat', amp: 7, period: 6, phase: i * 3 },
    });
  b.straight(90);

  // ------------------------------------------------------------ Hullgrave
  b.region('hullgrave').mark('hullgrave');
  b.turn(50, 90, 8);
  b.pad(10, 0, true);
  b.straight(45);
  b.mark('hullKicker').kicker(16);
  b.straight(150);
  for (let i = 0; i < 3; i++)
    b.hazard(
      20 + i * 35,
      bump('anchor', 0, 1.8, { move: { axis: 'lat', amp: 7, period: 5, phase: i * 1.7 } }),
    );
  b.straight(130);
  b.pad(8, 3);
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
    m.mineMouth! - 18,
    m.nautilus! - 25,
    m.glassField! + 375,
    m.sunmirrors! + 10,
    m.towerHairpin! - 60,
    m.fallsRunout! + 160,
    m.hullKicker! + 142,
  ];
  return def;
})();
