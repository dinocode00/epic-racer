import * as THREE from 'three';
import { KTX2Loader } from 'three/examples/jsm/loaders/KTX2Loader.js';
import transcoderJs from 'three/examples/jsm/libs/basis/basis_transcoder.js?url';
import transcoderWasm from 'three/examples/jsm/libs/basis/basis_transcoder.wasm?url';
import { LITE } from '../lite.ts';
import * as tex from '../textures.ts';
import cave from './tex/cave.ktx2?url';
import caveN from './tex/cave_n.ktx2?url';
import cliff from './tex/cliff.ktx2?url';
import cliffN from './tex/cliff_n.ktx2?url';
import deck from './tex/deck.ktx2?url';
import deckN from './tex/deck_n.ktx2?url';
import rust from './tex/rust.ktx2?url';
import rustN from './tex/rust_n.ktx2?url';
import salt from './tex/salt.ktx2?url';
import saltN from './tex/salt_n.ktx2?url';
import sand from './tex/sand.ktx2?url';
import sandN from './tex/sand_n.ktx2?url';

/**
 * Verdigris Run's photoscanned surfaces (Poly Haven, CC0; see docs/verdigris/README.md), each a
 * colour picture and a normal map: the fine bumps the light catches without any extra shape.
 * They stay compressed on the graphics card (KTX2). If one can't be loaded, the game's own
 * painted textures stand in.
 */
export type Surface = 'cliff' | 'sand' | 'salt' | 'cave' | 'deck' | 'rust';

const FILES: Record<Surface, [string, string]> = {
  cliff: [cliff, cliffN],
  sand: [sand, sandN],
  salt: [salt, saltN],
  cave: [cave, caveN],
  deck: [deck, deckN],
  rust: [rust, rustN],
};
const STAND_IN: Record<Surface, () => THREE.Texture> = {
  cliff: () => tex.rock('#b0774e'),
  sand: () => tex.dirt(),
  salt: () => tex.rock('#ded8cc'),
  cave: () => tex.caveRock(),
  deck: () => tex.planks(),
  rust: () => tex.rock('#7a4a34'),
};
const loaded = new Map<string, THREE.Texture>();

/** Load them once, at start-up, so a race can be built in one go. Never throws. */
export async function preloadVerdigris(renderer: THREE.WebGLRenderer): Promise<void> {
  if (loaded.size) return;
  const manager = new THREE.LoadingManager();
  manager.setURLModifier((url) =>
    url.endsWith('basis_transcoder.js')
      ? transcoderJs
      : url.endsWith('basis_transcoder.wasm')
        ? transcoderWasm
        : url,
  );
  const loader = new KTX2Loader(manager).setTranscoderPath('./').detectSupport(renderer);
  await Promise.all(
    Object.entries(FILES).flatMap(([name, urls]) =>
      urls.map(async (url, i) => {
        if (i && LITE) return; // no fine bumps with light graphics
        try {
          const t = await loader.loadAsync(url);
          t.wrapS = t.wrapT = THREE.RepeatWrapping;
          t.anisotropy = 8;
          t.colorSpace = i ? THREE.NoColorSpace : THREE.SRGBColorSpace;
          loaded.set(name + (i ? '_n' : ''), t);
        } catch (e) {
          console.warn(`Texture "${name}" failed to load; using a painted one.`, e);
        }
      }),
    ),
  );
  loader.dispose();
}

const tiled = new Map<string, THREE.Texture>();
function variant(key: string, t: THREE.Texture, u: number, v: number): THREE.Texture {
  if (u === 1 && v === 1) return t;
  const k = `${key}|${u}|${v}`;
  let c = tiled.get(k);
  if (!c) {
    c = t.clone(); // shares the picture on the graphics card
    c.repeat.set(u, v);
    tiled.set(k, c);
  }
  return c;
}

/** A surface's colour picture, repeated u × v times over the UVs. */
export const colourMap = (s: Surface, u = 1, v = 1): THREE.Texture => {
  if (!loaded.has(s)) loaded.set(s, STAND_IN[s]());
  return variant(s, loaded.get(s)!, u, v);
};
/** Its normal map, or null without one. */
export const normalMap = (s: Surface, u = 1, v = 1): THREE.Texture | null => {
  const t = loaded.get(`${s}_n`);
  return t ? variant(`${s}_n`, t, u, v) : null;
};

/** A lit material in one of the surfaces. */
export function surface(
  s: Surface,
  o: THREE.MeshStandardMaterialParameters & { bumps?: number } = {},
): THREE.MeshStandardMaterial {
  const { bumps = 1, ...rest } = o;
  const m = new THREE.MeshStandardMaterial({ map: colourMap(s), roughness: 0.95, ...rest });
  const n = normalMap(s);
  if (n) {
    m.normalMap = n;
    m.normalScale.set(bumps, bumps);
  }
  return m;
}
