# Verdigris Run

An original desert speed map: two laps of 6.5 km through canyons, a dark mine and
fields of crystal, with seven hairpins that need a drift. ([blueprint.html](blueprint.html) is the
plan of the first version; the route and scenery have changed since.)

- **Route:** `packages/sim/src/tracks/verdigris.ts`, checked by `packages/sim/test/verdigris.test.ts`.
- **Look:** `apps/game/src/render/verdigris/`
  - `shape.ts`: canyons, cliffs and the mountain over the mine; the ground, walls and mine all read it.
  - `ground.ts` (land and its paint), `canyon.ts` (walls, cliffs, rocks), `mine.ts` (the Blackvein),
    `lands.ts` (the geode, arch, spires and crystals), `air.ts` (grit, haze, light shafts).
  - `hazards.ts`, `whirlwind.ts` (the rescuer), `stands.ts` and `screen.ts` (the start, its crowd and the big
    screen), `crystals.ts`, `theme.ts` (each land's light and road).

## Keeping it quick to draw

- Photo textures stay compressed on the graphics card (KTX2, made with `tools/textures/ktx2.mjs`).
- Rocks sculpted in Blender (`tools/blender/verdigris.py`) carry their shading in their corners'
  colours, and each model is drawn many times at once.
- The mine has no real lights: its lamplight is worked out once and painted into the rock.
- Light graphics (a Fire TV) go without the fine bumps, haze and light shafts.

## Credits

Surfaces are from [Poly Haven](https://polyhaven.com), free for any use (CC0): Cliff Side (`cliff`),
Sandstone Cracks (`sand`), Mud Cracked Dry 03 (`salt`, made paler), Rock Face 03 (`cave`), Wood Planks
Grey (`deck`) and Rusty Metal 02 (`rust`).

## The rule for this map

Desert, caves and canyon only: no grass, no plants, no water, and nothing that could pass for them
from a moving kart (green rock reads as moss, white steam as water, a clear mirror as a pool).
