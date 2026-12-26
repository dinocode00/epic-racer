# Verdigris Run

An original desert speed map: two laps of 6.3 km over the bed of a dried-up copper sea. The plan,
with a measured course map and pictures, is in [blueprint.html](blueprint.html).

- **Route:** `packages/sim/src/tracks/verdigris.ts`, checked by `packages/sim/test/verdigris.test.ts`.
- **Look:** `apps/game/src/render/verdigris/`
  - `shape.ts`: canyons, cliffs and the mountain over the mine; the ground, walls and mine all read it.
  - `ground.ts` (land and its paint), `canyon.ts` (walls, cliffs, rocks), `mine.ts` (the Blackvein),
    `lands.ts` (the town, shell, aqueduct, mirrors, wrecks), `air.ts` (grit, haze, light shafts).
  - `hazards.ts`, `skysail.ts` (the rescuer), `theme.ts` (each land's light and road).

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
