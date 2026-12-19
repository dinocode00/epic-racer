import * as THREE from 'three';
import { type GLTF, GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { clone as cloneSkinned } from 'three/examples/jsm/utils/SkeletonUtils.js';
import { ragMaterial } from './horse.ts';
import { coatBump } from './textures.ts';
import { KIRK_SKIN, PAM_SKIN, riderFace } from './riderFaces.ts';
import { DETAIL, MAT, type VehicleModel } from './modelKit.ts';
import batmobileGlb from './models/batmobile.glb?url';
import catGlb from './models/cat.glb?url';
import chevyGlb from './models/chevy.glb?url';
import corollaGlb from './models/corolla.glb?url';
import deloreanGlb from './models/delorean.glb?url';
import landcruiserGlb from './models/landcruiser.glb?url';
import mach5Glb from './models/mach5.glb?url';
import mysteryGlb from './models/mystery.glb?url';
import nazgulGlb from './models/nazgul.glb?url';
import nitemareGlb from './models/nitemare.glb?url';
import podracerGlb from './models/podracer.glb?url';
import roseGlb from './models/rose.glb?url';
import pumpkinsGlb from './models/pumpkins.glb?url';
import tractorsGlb from './models/tractors.glb?url';
import whitehorseGlb from './models/whitehorse.glb?url';
import whitehorseHeadGlb from './models/whitehorse-head.glb?url';
import { wraithCloak } from './nazgul.ts';

/**
 * Vehicles modelled, rigged and animated in Blender (see tools/blender), as opposed to the
 * ones built from code. The .glb carries the skinned meshes, the skeleton and the clips;
 * materials are matched by name to the game's own, so both kinds share one look.
 *
 * The .glb files sit next to the script and are fetched at start-up. (They used to ride inside
 * the script as text, which took about three times the memory: too much for a Fire TV.)
 */

const loaded = new Map<string, GLTF>();

/** A model file's bytes, or why it couldn't be had (never rejects, so none goes unhandled). */
async function download(url: string): Promise<ArrayBuffer | Error> {
  try {
    const r = await fetch(url);
    return r.ok ? await r.arrayBuffer() : new Error(`HTTP ${r.status}`);
  } catch (e) {
    return e instanceof Error ? e : new Error(String(e));
  }
}

/**
 * A draft of Kirk & Pam's horse with a lifelike face (tools/blender/horse_head.py), to compare:
 * ?horse=draft in the page's address. Without it, the published horse.
 */
function whitehorseUrl(): string {
  const pick =
    typeof location === 'undefined' ? null : new URLSearchParams(location.search).get('horse');
  return pick === 'draft' ? whitehorseHeadGlb : whitehorseGlb;
}

/** Parse the models once, before any vehicle is built. Never throws. */
export async function preloadRigged(): Promise<void> {
  if (loaded.size) return;
  const files = [
    ['nazgul', nazgulGlb],
    ['cat', catGlb],
    ['pumpkins', pumpkinsGlb],
    ['tractors', tractorsGlb],
    ['podracer', podracerGlb],
    ['corolla', corollaGlb],
    ['landcruiser', landcruiserGlb],
    ['mach5', mach5Glb],
    ['delorean', deloreanGlb],
    ['mystery', mysteryGlb],
    ['batmobile', batmobileGlb],
    ['chevy', chevyGlb],
    ['nitemare', nitemareGlb],
    ['rose', roseGlb],
    ['whitehorse', whitehorseUrl()],
  ] as const;
  // Download them all at once, then parse one at a time (in order, as before).
  const downloads = files.map(([, url]) => download(url));
  for (const [i, [id]] of files.entries()) {
    try {
      const data = await downloads[i]!;
      if (data instanceof Error) throw data;
      loaded.set(id, await new GLTFLoader().parseAsync(data, ''));
    } catch (e) {
      console.warn(`Blender model "${id}" failed to load; using the code-built one.`, e);
    }
  }
}

export const hasRigged = (id: string): boolean => loaded.has(id);

/** One of the loaded Blender files, if it loaded. */
export const blenderModel = (id: string): GLTF | undefined => loaded.get(id);

/** A mesh's geometry from one of the loaded Blender files (static models), by mesh name. */
export function modelGeometry(id: string, mesh: string): THREE.BufferGeometry | null {
  let g: THREE.BufferGeometry | null = null;
  loaded.get(id)?.scene.traverse((o) => {
    if ((o as THREE.Mesh).isMesh && o.name === mesh) g = (o as THREE.Mesh).geometry;
  });
  return g;
}

let shared: Record<string, THREE.Material> | null = null;
/** The game's materials for each material name used in the Blender file. */
function nazgulMaterials(): Record<string, THREE.Material> {
  const coat = DETAIL.coat(0x16161b);
  return (shared ??= {
    coat,
    hair: coat,
    hoof: MAT.paint(0x141416, 0.55, 0.3),
    rag: ragMaterial(0x121216),
    eye: MAT.glow(0xff2a10, 3),
    dark: MAT.paint(0x050505, 0.9, 0),
    steel: DETAIL.steel(),
    leather: MAT.paint(0x2a1d16, 0.6, 0.1),
    robe: DETAIL.fabric(0x1a1a20),
    hood: DETAIL.fabric(0x17171c),
    void: new THREE.MeshBasicMaterial({ color: 0x000000 }),
    blade: new THREE.MeshStandardMaterial({
      color: 0xd7dce6,
      metalness: 1,
      roughness: 0.12,
      emissive: 0x2a3550,
      emissiveIntensity: 0.6,
    }),
    grip: MAT.paint(0x111111, 0.8, 0),
  });
}

const V = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z);
const tmp = new THREE.Vector3();

/**
 * The Nazgûl from Blender: one skinned horse and rider playing an "Idle" and a "Gallop" clip,
 * blended by speed. The cloak stays procedural (it answers to speed) and hangs from the
 * rider's shoulders wherever the animation carries them.
 */
export function nazgulRigged(accent: number): VehicleModel {
  const gltf = loaded.get('nazgul')!;
  const root = new THREE.Group() as VehicleModel;
  const body = new THREE.Group();
  const scene = cloneSkinned(gltf.scene);
  body.add(scene);

  const mats = nazgulMaterials();
  let shoulders: THREE.Object3D | null = null;
  scene.traverse((o) => {
    if (o.name === 'r_head') shoulders = o;
    const m = o as THREE.Mesh;
    if (!m.isMesh) return;
    const name = (m.material as THREE.Material).name;
    m.material = name === 'trim' ? MAT.glow(accent, 1.2) : (mats[name] ?? m.material);
    m.castShadow = name !== 'rag';
    m.receiveShadow = true;
    // The skeleton moves the mesh well outside its rest-pose bounds.
    m.frustumCulled = false;
  });

  const cloak = wraithCloak();
  cloak.mesh.castShadow = false;
  body.add(cloak.mesh);

  const gait = gaitClips(scene, gltf.animations);
  const animate = (t: number, speed: number, dt: number): void => {
    gait(speed, dt);
    if (shoulders) {
      shoulders.getWorldPosition(tmp);
      body.worldToLocal(tmp);
      cloak.mesh.position.set(tmp.x, tmp.y + 0.02, tmp.z + 0.1);
    }
    cloak.update(t, speed, dt);
  };
  root.add(body);
  animate(0, 0, 0);

  root.userData = {
    body,
    wheels: [],
    exhausts: [],
    hover: false,
    ghost: true,
    camHeight: 3.7,
    rear: [V(-0.2, 0.05, 0.75), V(0.2, 0.05, 0.75)],
    animate,
  };
  return root;
}

/**
 * A horse's "Idle" and "Gallop" clips, blended by speed: standing, then a collected canter,
 * then the full gallop. Returns the per-frame update.
 */
function gaitClips(
  scene: THREE.Object3D,
  clips: THREE.AnimationClip[],
): (speed: number, dt: number) => void {
  const mixer = new THREE.AnimationMixer(scene);
  const clip = (name: string) => mixer.clipAction(THREE.AnimationClip.findByName(clips, name)!);
  const idle = clip('Idle').play();
  const gallop = clip('Gallop').play();
  idle.time = Math.random() * idle.getClip().duration;
  gallop.time = Math.random();
  let gait = 0;
  return (speed, dt) => {
    const v = Math.abs(speed);
    const target = v > 0.8 ? Math.min(1, 0.35 + v / 18) : 0;
    gait += (target - gait) * Math.min(1, dt * 4);
    idle.setEffectiveWeight(1 - gait);
    gallop.setEffectiveWeight(gait);
    // Strides a second (the clip is one stride); played backwards when backing up.
    gallop.timeScale = Math.min(2.6, 0.6 + v / 5) * (speed < -0.8 ? -1 : 1);
    mixer.update(dt);
  };
}

let whiteMats: Record<string, THREE.Material> | null = null;
/** The game's materials for Kirk & Pam's material names (tools/blender/whitehorse.py). */
function whiteHorseMaterials(): Record<string, THREE.Material> {
  const fabric = (c: number) => {
    const m = DETAIL.fabric(c);
    m.side = THREE.FrontSide;
    return m;
  };
  return (whiteMats ??= {
    coat: new THREE.MeshStandardMaterial({
      color: 0xf3f1ec,
      roughness: 0.48,
      metalness: 0.04,
      bumpMap: coatBump(),
      bumpScale: 0.5,
    }),
    hair: new THREE.MeshStandardMaterial({ color: 0xf2ecdd, roughness: 0.6 }),
    mane: ragMaterial(0xf4eee0),
    hoof: MAT.paint(0x4d4946, 0.5, 0.15),
    eye: MAT.paint(0x0b0b0c, 0.12, 0),
    dark: MAT.paint(0x4a3636, 0.8, 0),
    steel: DETAIL.steel(0xb8bcc4),
    leather: MAT.paint(0x4a2c18, 0.6, 0.1),
    saddle: MAT.paint(0x6b3f22, 0.55, 0.08),
    // Kirk's skin, a little ruddy; Pam's, fairer. Their faces are painted (riderFaces.ts).
    skin: MAT.paint(KIRK_SKIN, 0.6, 0),
    skin_pam: MAT.paint(PAM_SKIN, 0.6, 0),
    face_kirk: new THREE.MeshStandardMaterial({ map: riderFace('kirk'), roughness: 0.6 }),
    face_pam: new THREE.MeshStandardMaterial({ map: riderFace('pam'), roughness: 0.6 }),
    shirt: fabric(0xf7f7f4),
    denim: fabric(0x3a5a92),
    brown_hair: MAT.paint(0x5b3a22, 0.75, 0),
    blonde_hair: MAT.paint(0xeccb7c, 0.5, 0.05),
    boot: MAT.paint(0x5a3720, 0.55, 0.05),
    sneaker: MAT.paint(0xf4f4f4, 0.6, 0),
  });
}

/**
 * Kirk & Pam from Blender: a white horse carrying the two of them, Kirk at the reins and Pam
 * behind with her arms round him, playing an "Idle" and a "Gallop" clip blended by speed.
 */
export function whiteHorseRigged(): VehicleModel {
  const gltf = loaded.get('whitehorse')!;
  const root = new THREE.Group() as VehicleModel;
  const body = new THREE.Group();
  const scene = cloneSkinned(gltf.scene);
  body.add(scene);
  const mats = whiteHorseMaterials();
  scene.traverse((o) => {
    const m = o as THREE.Mesh;
    if (!m.isMesh) return;
    const name = (m.material as THREE.Material).name;
    m.material = mats[name] ?? m.material;
    // A coat painted in the model (the draft face: its muzzle, lids, nostrils) takes the paint.
    if (name === 'coat' && m.geometry.attributes.color) {
      const painted = (m.material as THREE.MeshStandardMaterial).clone();
      painted.vertexColors = true;
      m.material = painted;
    }
    m.castShadow = name !== 'mane';
    m.receiveShadow = true;
    // The skeleton moves the mesh well outside its rest-pose bounds.
    m.frustumCulled = false;
  });
  const gait = gaitClips(scene, gltf.animations);
  const animate = (_t: number, speed: number, dt: number): void => gait(speed, dt);
  root.add(body);
  animate(0, 0, 0);
  root.userData = {
    body,
    wheels: [],
    exhausts: [],
    hover: false,
    dust: true,
    camHeight: 3.7,
    rear: [V(-0.2, 0.05, 0.75), V(0.2, 0.05, 0.75)],
    animate,
  };
  return root;
}

// ---------------------------------------------------------------- barn cats

export type CatState = 'walk' | 'sit' | 'groom';
export interface RiggedCat {
  /** Nose along +x, paws on y = 0 (like the code-built cat it replaces). */
  root: THREE.Group;
  /** Change what it's doing; it eases from one clip to the next. */
  set(state: CatState, walkSpeed?: number): void;
  update(dt: number): void;
}

/**
 * A barn cat from Blender (tools/blender/cat.py), coloured from the model's mask: `coat`
 * overall, `patch` on the chest, muzzle, paws and tail tip, `stripe` for tabby markings (pass
 * the coat colour for none).
 */
export function catRigged(coat: number, patch: number, stripe: number, eyes = 0xb8c23a): RiggedCat {
  const gltf = loaded.get('cat')!;
  const model = cloneSkinned(gltf.scene);
  model.rotation.y = -Math.PI / 2; // the model faces -z; turn its nose to +x
  const root = new THREE.Group();
  root.add(model);
  const C = new THREE.Color(coat),
    P = new THREE.Color(patch),
    S = new THREE.Color(stripe),
    c = new THREE.Color();
  model.traverse((o) => {
    const m = o as THREE.Mesh;
    if (!m.isMesh) return;
    const name = (m.material as THREE.Material).name;
    m.castShadow = true;
    m.frustumCulled = false;
    if (name === 'fur') {
      // This cat's own colours, from the mask: red = patches, green = stripes.
      const g = m.geometry.clone();
      const mask = g.attributes.color!;
      const out = new Float32Array(mask.count * 3);
      for (let i = 0; i < mask.count; i++) {
        c.copy(C).lerp(S, mask.getY(i)).lerp(P, mask.getX(i));
        out.set([c.r, c.g, c.b], i * 3);
      }
      g.setAttribute('color', new THREE.BufferAttribute(out, 3));
      m.geometry = g;
      m.material = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.92 });
    } else if (name === 'eye') m.material = MAT.glow(eyes, 0.6);
    else if (name === 'pupil') m.material = MAT.paint(0x050505, 0.2, 0);
    else if (name === 'nose') m.material = MAT.paint(0xd99a9a, 0.6, 0);
  });
  const mixer = new THREE.AnimationMixer(model);
  const actions = Object.fromEntries(
    (['Walk', 'Sit', 'Groom'] as const).map((n) => [
      n.toLowerCase(),
      mixer.clipAction(THREE.AnimationClip.findByName(gltf.animations, n)!),
    ]),
  ) as Record<CatState, THREE.AnimationAction>;
  for (const a of Object.values(actions)) {
    a.play();
    a.setEffectiveWeight(0);
    a.time = Math.random() * a.getClip().duration;
  }
  let state: CatState = 'sit';
  const weights: Record<CatState, number> = { walk: 0, sit: 1, groom: 0 };
  return {
    root,
    set(s, walkSpeed = 0.35) {
      state = s;
      actions.walk.timeScale = walkSpeed / 0.26; // the clip is one 26 cm stride a second
    },
    update(dt) {
      for (const k of Object.keys(weights) as CatState[]) {
        weights[k] += ((k === state ? 1 : 0) - weights[k]) * Math.min(1, dt * 3.5);
        actions[k].setEffectiveWeight(weights[k]);
      }
      mixer.update(dt);
    },
  };
}
