import { TrackBuilder } from '../../src/builder.ts';

/** A small rolling course for the tests: no hazards, items or jumps. (Not a map in the game.) */
export const SHIRE = (() => {
  const b = new TrackBuilder(6, 8);
  b.straight(110); // village green start
  b.hill(90, 7); // first blind crest
  b.turn(85, 60, 8);
  b.straight(50, -4);
  b.turn(-55, 55, 6);
  b.straight(64); // stone bridge over the brook
  b.turn(95, 48, 10);
  b.turn(-30, 80);
  b.turn(30, 80);
  b.straight(40);
  b.straight(90, 14); // climb toward the watchtower
  b.turn(110, 42, 12);
  b.straight(80, -10);
  b.turn(-35, 70, 6);
  b.hill(70, 5);
  b.turn(60, 70, 8);
  b.closeLoop();
  return b.build({
    id: 'shire',
    name: 'Shire Downs',
    defaultWidth: 16,
    laps: 3,
    boostPads: [],
    itemRows: [],
  });
})();
