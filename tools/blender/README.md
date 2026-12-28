# Blender models

Some characters are modelled, rigged and animated in [Blender](https://www.blender.org) instead
of being built from code. Blender is driven by Python scripts here, with no window, so a model
is rebuilt from scratch by one command and the script is the source of truth.

| Script                                         | Output                                                                                                                                                                                     | Used by                                              |
| ---------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | ---------------------------------------------------- |
| `nazgul.py`                                    | `apps/game/src/render/models/nazgul.glb`                                                                                                                                                   | `apps/game/src/render/rigged.ts`                     |
| `cat.py`                                       | `apps/game/src/render/models/cat.glb` (both barn cats)                                                                                                                                     | `apps/game/src/render/rigged.ts`, `farm/critters.ts` |
| `trees.py`                                     | `apps/game/src/farm/treesAo.json` (shading in the crowns)                                                                                                                                  | `apps/game/src/farm/treesAo.ts`                      |
| `pumpkin.py`                                   | `apps/game/src/render/models/pumpkins.glb` (pumpkin bodies and stem)                                                                                                                       | `apps/game/src/farm/plants.ts`                       |
| `verdigris.py`                                 | `apps/game/src/render/models/verdigris.glb` (canyon buttresses, boulders, rock towers)                                                                                                     | `apps/game/src/render/verdigris/`                    |
| `tractors.py`                                  | `apps/game/src/render/models/tractors.glb` (a 1954 Allis-Chalmers WD45 and a 1953 Case SC)                                                                                                 | `apps/game/src/farm/tractors.ts`                     |
| `podracer.py`                                  | `apps/game/src/render/models/podracer.glb` (the pod racer and its pilot)                                                                                                                   | `apps/game/src/render/blenderVehicles.ts`            |
| `corolla.py`                                   | `apps/game/src/render/models/corolla.glb` ('95 Corolla)                                                                                                                                    | `apps/game/src/render/blenderVehicles.ts`            |
| `landcruiser.py`                               | `apps/game/src/render/models/landcruiser.glb` ('89 Land Cruiser)                                                                                                                           | `apps/game/src/render/blenderVehicles.ts`            |
| `mach5.py`                                     | `apps/game/src/render/models/mach5.glb` (the Mach 5)                                                                                                                                       | `apps/game/src/render/blenderVehicles.ts`            |
| `delorean.py`                                  | `apps/game/src/render/models/delorean.glb` (the DeLorean time machine)                                                                                                                     | `apps/game/src/render/blenderVehicles.ts`            |
| `mystery.py`                                   | `apps/game/src/render/models/mystery.glb` (the Mystery Machine)                                                                                                                            | `apps/game/src/render/blenderVehicles.ts`            |
| `batmobile.py`                                 | `apps/game/src/render/models/batmobile.glb` (the 1989 Batmobile)                                                                                                                           | `apps/game/src/render/blenderVehicles.ts`            |
| `chevy.py`                                     | `apps/game/src/render/models/chevy.glb` (grandpa's 1988-93 Chevy C1500 pickup)                                                                                                             | `apps/game/src/render/blenderVehicles.ts`            |
| `nitemare.py`                                  | `apps/game/src/render/models/nitemare.glb` (Westley's Hot Wheel, a red race coupe)                                                                                                         | `apps/game/src/render/blenderVehicles.ts`            |
| `rose.py`                                      | `apps/game/src/render/models/rose.glb` (Rose's Hot Wheel, a purple sports coupe)                                                                                                           | `apps/game/src/render/blenderVehicles.ts`            |
| `bug.py`                                       | `apps/game/src/render/models/bug.glb` (the '60s VW Drift Bug, black, with an H on its doors)                                                                                               | `apps/game/src/render/blenderVehicles.ts`            |
| `whitehorse.py`                                | `apps/game/src/render/models/whitehorse.glb` (Kirk & Pam: a white horse with a lifelike face from `horse_head.py`, and the two of them riding it, as MakeHuman people from `mh_riders.py`) | `apps/game/src/render/rigged.ts`                     |
| `buildings.py --what vehicle-<id> --normalize` | `apps/game/src/render/models/ao/<id>.jpg` + `.json` (each code-built vehicle; for the Blender-built ones, their stand-ins)                                                                 | `apps/game/src/render/vehicleAo.ts`                  |
| `grandpa.py`                                   | `apps/game/src/farm/grandpa/skin.json` (skin weights)                                                                                                                                      | `apps/game/src/farm/grandpa/skin.ts`                 |
| `buildings.py`                                 | `apps/game/src/farm/buildingsAo.jpg` + `.json` (baked soft shadows)                                                                                                                        | `apps/game/src/farm/buildingsAo.ts`                  |

`kit.py` holds the shared helpers (swept tubes, lofts, cloth cards, skin weights, posing).
`vehicle.py` holds the racing vehicles' helpers: lathes, lofts and plates, bevels and shading
by angle, occlusion baked into vertex colour (with the road under the vehicle), joining the
parts into the nodes the game looks for (`body`, `wheel_FL`..., `fan_*`, `exhaust_*`, `rear_*`),
export and preview renders. Code-built vehicles that have a Blender model are only used if its
file fails to load.

## Rebuilding a model

Blender is only needed to change a model. The exported `.glb` is committed, so playing or
building the game needs nothing extra.

```sh
python3 -m venv .tools/blender && .tools/blender/bin/pip install bpy   # once (about 450 MB)
.tools/blender/bin/python tools/blender/nazgul.py -- apps/game/src/render/models/nazgul.glb
```

Add `--preview some/dir` to also render pictures of the rest pose and of each clip with
Blender's own renderer, which is the quick way to check a change before opening the game.

### MakeHuman riders

`mh_riders.py` makes Kirk and Pam from [MPFB](https://extensions.blender.org/add-ons/mpfb/),
the MakeHuman plugin for Blender (its base mesh and targets are CC0). Install it into the
headless Blender once before building `whitehorse.py`:

```sh
curl -L -o /tmp/mpfb.zip "https://extensions.blender.org/download/sha256:c075b3e9b94b8e5556a5f03f4653602d02ea306de08126e8f55ed6dee28a2dad/add-on-mpfb-v2.0.18.zip?repository=%2Fapi%2Fv1%2Fextensions%2F&blender_version_min=4.2.0"
.tools/blender/bin/python -c "import bpy; bpy.ops.extensions.package_install_files(filepath='/tmp/mpfb.zip', repo='user_default', enable_on_install=True); bpy.ops.wm.save_userpref()"
.tools/blender/bin/python tools/blender/whitehorse.py -- apps/game/src/render/models/whitehorse.glb
```

`mh_look.py` paints their skin, faces and hair. `--riders painted` builds the earlier riders
with faces painted by the game (`apps/game/src/render/riderFaces.ts`) instead.

Grandpa is still built by the game's code; Blender only works out how his clothes bend.
After changing his meshes, export him from the game first, then redo the weights:

```sh
node tools/blender/export.cjs /tmp/grandpa-export.json
.tools/blender/bin/python tools/blender/grandpa.py -- /tmp/grandpa-export.json apps/game/src/farm/grandpa/skin.json
```

The buildings' soft shadows are redone the same way (after changing any building):

```sh
node tools/blender/export.cjs /tmp/buildings-export.json buildings
.tools/blender/bin/python tools/blender/buildings.py -- /tmp/buildings-export.json /tmp/buildingsAo
# then convert /tmp/buildingsAo.png to a grey JPEG at apps/game/src/farm/buildingsAo.jpg
# (e.g. ffmpeg -i /tmp/buildingsAo.png -pix_fmt gray -q:v 3 ...) and copy the .json beside it
```

If the weights or the shadows get out of date, the changed pieces simply stay rigid until this is rerun.

## How a model reaches the game

- **Skin**: overlapping parts are melted into one surface (voxel remesh), smoothed and thinned,
  then bound to the skeleton with Blender's automatic weights.
- **Animation**: each clip is a Python function from time to a pose. Legs are placed from hoof
  targets (inverse kinematics), so hooves plant and push off. The script checks its own pose
  maths against Blender before keyframing.
- **Materials**: only their names matter. `rigged.ts` swaps in the game's own materials by
  name, so Blender-built and code-built models share one look. A new material name must be
  added there (the test in `apps/game/test/models.test.ts` fails otherwise).
- **Delivery**: the `.glb` is bundled into the script as data (`?inline`), so there is no extra
  file to host.
