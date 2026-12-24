import * as THREE from 'three';
import { allTextures } from './textures.ts';

/*
 * The light a scene's paint and chrome pick up from its sky. It's drawn on the GPU once, so
 * unlike everything else three can't send it again if the browser loses the graphics chip:
 * relight() draws it afresh (see View.onRestored).
 */

const lights = new WeakMap<THREE.Scene, { draw(): void; drop(): void }>();

/** Light `scene` from its sky; `sky` builds the little scene (sky and ground) it's drawn from. */
export function setSkyLight(
  renderer: THREE.WebGLRenderer,
  scene: THREE.Scene,
  sky: () => THREE.Scene,
): void {
  let target: THREE.WebGLRenderTarget | null = null;
  const drop = () => {
    target?.dispose();
    target = null;
  };
  const draw = () => {
    drop();
    const pmrem = new THREE.PMREMGenerator(renderer);
    const from = sky();
    target = pmrem.fromScene(from, 0.02);
    scene.environment = target.texture;
    pmrem.dispose();
    from.traverse((o) => (o as THREE.Mesh).geometry?.dispose());
  };
  lights.set(scene, { draw, drop });
  draw();
}

/** Draw the scene's sky light again, after the graphics came back. */
export function relight(scene: THREE.Scene): void {
  lights.get(scene)?.draw();
}

/**
 * Free the graphics memory a finished scene holds: shapes, pictures, shadows and sky light.
 * (Dropping the scene isn't enough: the browser only frees them when it next tidies up, if at
 * all, and a farm race is over 600 MB.) Things shared with the next scene are simply sent to
 * the GPU again. Shaders are kept: they're small, and slow to build.
 */
export function disposeScene(scene: THREE.Scene): void {
  // (Painted pictures by their list: some are only known to a shader.)
  const textures = new Set<THREE.Texture>(allTextures());
  const take = (v: unknown) => {
    if ((v as THREE.Texture | null)?.isTexture) textures.add(v as THREE.Texture);
  };
  scene.traverse((o) => {
    const m = o as THREE.SkinnedMesh & THREE.InstancedMesh & THREE.Light;
    m.geometry?.dispose();
    m.skeleton?.dispose();
    if (m.isInstancedMesh || m.isLight) m.dispose(); // (a light: its shadow map)
    for (const mat of [m.material ?? []].flat()) {
      Object.values(mat).forEach(take);
      for (const u of Object.values((mat as THREE.ShaderMaterial).uniforms ?? {})) take(u.value);
    }
  });
  lights.get(scene)?.drop();
  lights.delete(scene);
  scene.environment = null;
  textures.forEach((t) => t.dispose());
}
