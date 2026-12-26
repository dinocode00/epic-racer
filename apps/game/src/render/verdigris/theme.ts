import type { Atmosphere, RegionLook, Theme } from '../themes.ts';
import type { RoadStyle } from '../trackMesh.ts';
import * as tex from '../textures.ts';
import { dressAir } from './air.ts';
import { dressCanyons } from './canyon.ts';
import { terrainOpts, terrainPaint } from './ground.ts';
import { dressLands, gate } from './lands.ts';
import { type Surface, colourMap, normalMap } from './materials.ts';
import { dressMine } from './mine.ts';
import { SUN } from './shape.ts';

/** Verdigris Run: eleven lands round the bed of a dried-up copper sea. */

const air = (a: Partial<Atmosphere>): Atmosphere => ({
  skyTop: 0x3f7fb0,
  skyHorizon: 0xf3d9ae,
  fog: 0xe6c79a,
  fogNear: 180,
  fogFar: 1700,
  sun: 0xffe2b0,
  sunIntensity: 3.3,
  hemiSky: 0xdbe2ea,
  hemiGround: 0x9a6a44,
  hemiIntensity: 1.05,
  env: 0.5,
  ...a,
});

/** A road in one of the photo surfaces, repeated `across` times over its width. */
const road = (s: Surface, across: number, r: Partial<RoadStyle> = {}): RoadStyle => ({
  road: () => colourMap(s, across, 1),
  roadNormal: () => normalMap(s, across, 1),
  roadTile: 18 / across,
  roadRoughness: 0.93,
  worn: 0.8,
  underside: () => colourMap('cliff'),
  barrier: ROCKS,
  kerbs: false,
  gantry: gate,
  padColor: 0xffd070,
  ...r,
});
const barrier = (
  s: Surface,
  height: number,
  thickness: number,
  tile: number,
  tint?: number,
): RoadStyle['barrier'] => ({
  map: () => colourMap(s),
  normal: () => normalMap(s),
  height,
  thickness,
  tile,
  mirrorRight: false,
  ...(tint === undefined ? {} : { tint }),
});
const ROCKS = barrier('cliff', 1, 0.9, 5);
const BOARDS = barrier('deck', 1.05, 0.35, 3);
const SALT = barrier('salt', 0.8, 1, 4, 0xdcb98c);
const PLATES = barrier('rust', 1.15, 0.4, 4, 0xe8d0bc);
const BLACK = barrier('cave', 1, 0.8, 4, 0xd8b090);
const PROPS = barrier('deck', 1.1, 0.4, 3, 0x9a8a7a);

const LOOKS: Record<string, RegionLook> = {
  windwharf: {
    atmosphere: air({}),
    road: road('deck', 3, { worn: 0.5, barrier: BOARDS, roadTint: 0xe0d0b4 }),
  },
  mirrorPan: {
    atmosphere: air({
      skyTop: 0x4f93c4,
      skyHorizon: 0xf7efdc,
      fog: 0xf2e6cc,
      fogNear: 140,
      fogFar: 1500,
      sun: 0xfff2d8,
      sunIntensity: 3.5,
      hemiGround: 0xd8ccb4,
      hemiIntensity: 1.2,
    }),
    road: road('sand', 3, { barrier: SALT, roadTint: 0xe0c6aa, worn: 1 }),
  },
  ribbonSlot: {
    atmosphere: air({
      skyTop: 0x4680ac,
      skyHorizon: 0xf0be8a,
      fog: 0xd0a078,
      fogNear: 70,
      fogFar: 720,
      sun: 0xffdfb8,
      sunIntensity: 2.8,
      hemiSky: 0xd8c8b4,
      hemiGround: 0xb08468,
      hemiIntensity: 1.55,
      env: 0.32,
    }),
    road: road('sand', 2.5, { roadTint: 0xe6c8b0, worn: 1 }),
  },
  blackvein: {
    atmosphere: air({
      skyHorizon: 0xe8bc8c,
      fog: 0xc79468,
      fogNear: 100,
      fogFar: 900,
      sunIntensity: 2.8,
    }),
    road: road('cave', 2, { barrier: PROPS, worn: 0.6 }),
  },
  nautilus: {
    atmosphere: air({ skyHorizon: 0xf6dcb8, fog: 0xecd0a6, sunIntensity: 3.4 }),
    road: road('salt', 3, { barrier: SALT, roadTint: 0xe6c69c, worn: 0.7 }),
  },
  glassField: {
    atmosphere: air({
      skyTop: 0x4a4450,
      skyHorizon: 0xd29a68,
      fog: 0xb0805a,
      fogNear: 80,
      fogFar: 900,
      sun: 0xffd2a0,
      sunIntensity: 1.9,
      hemiSky: 0xd0b8a4,
      hemiGround: 0x6a4a38,
      hemiIntensity: 0.95,
      env: 0.6,
    }),
    road: road('cave', 2.5, { barrier: BLACK, roadTint: 0xe0bc9c, worn: 0.6 }),
  },
  aqueduct: {
    atmosphere: air({ fog: 0xe2c496 }),
    road: road('sand', 2, {
      road: () => tex.paving('#dcc59a'),
      roadNormal: () => null,
      roadTile: 8,
      worn: 0,
    }),
  },
  sunmirrors: {
    atmosphere: air({
      skyTop: 0x3f86bc,
      skyHorizon: 0xffe6b0,
      fog: 0xf6dba4,
      sun: 0xfff0c4,
      sunIntensity: 3.9,
      env: 0.7,
    }),
    road: road('sand', 3, { roadTint: 0xf4dcae, worn: 0.8 }),
  },
  dryFalls: {
    atmosphere: air({ skyHorizon: 0xf6cc98, fog: 0xe0b484, fogFar: 1500 }),
    road: road('sand', 3, { roadTint: 0xeec29a, worn: 0.9 }),
  },
  narrows: {
    atmosphere: air({
      skyTop: 0x40749c,
      skyHorizon: 0xe8ae7c,
      fog: 0xbd9070,
      fogNear: 55,
      fogFar: 620,
      sun: 0xffd6a8,
      sunIntensity: 2.6,
      hemiSky: 0xcdb9a6,
      hemiGround: 0xa27c62,
      hemiIntensity: 1.45,
      env: 0.28,
    }),
    road: road('sand', 2.5, { roadTint: 0xd8baa2, worn: 1 }),
  },
  hullgrave: {
    atmosphere: air({
      skyTop: 0x4a789a,
      skyHorizon: 0xead2a4,
      fog: 0xcdb78c,
      fogNear: 90,
      fogFar: 1100,
      sunIntensity: 2.9,
      hemiSky: 0xd8d0c4,
    }),
    road: road('sand', 3, { barrier: PLATES, roadTint: 0xd8c4a0, worn: 0.9 }),
  },
};

/** Down the Blackvein: only just enough to steer by. */
const UNDERGROUND: Atmosphere = air({
  skyTop: 0x030303,
  skyHorizon: 0x060504,
  fog: 0x070605,
  fogNear: 10,
  fogFar: 92,
  sun: 0x201810,
  sunIntensity: 0,
  hemiSky: 0x7a86a0,
  hemiGround: 0x4a3626,
  hemiIntensity: 0.85,
  env: 0.07,
});

export const VERDIGRIS_THEME: Theme = {
  sky: { top: 0x3f7fb0, horizon: 0xf3d9ae },
  fog: { color: 0xe6c79a, near: 180, far: 1700 },
  sunDir: SUN,
  sunColor: 0xffe2b0,
  sunIntensity: 3.3,
  hemi: { sky: 0xdbe2ea, ground: 0x9a6a44, intensity: 1.05 },
  terrain: terrainOpts,
  terrainLook: {},
  terrainPaint,
  road: () => LOOKS.windwharf!.road,
  foliage: { count: 0, pineShare: 0 },
  grass: false,
  mirrored: 0xb08a5e,
  grandstand: false,
  clouds: false,
  regions: { looks: LOOKS, underground: UNDERGROUND },
  dress: (ctx) => {
    dressCanyons(ctx);
    const hooks = [dressMine(ctx), dressLands(ctx), dressAir(ctx)];
    return (t, dt) => hooks.forEach((h) => h(t, dt));
  },
};
