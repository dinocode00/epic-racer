import { LITE, LOW_QUALITY } from './lite.ts';
import * as THREE from 'three';
import { windUniforms } from './foliage.ts';
import type { Track } from '@epic/sim';
import { Effects } from './effects.ts';
import { patchScene } from './look.ts';
import { setSkyLight } from './skyLight.ts';
import {
  Terrain,
  buildClouds,
  buildFoliage,
  buildGrass,
  buildGrandstand,
  buildSky,
  buildTerrain,
} from './scenery.ts';
import { type Atmosphere, PROVING_THEME, type RaceEnvironment, type Theme } from './themes.ts';
import { buildTrackMesh } from './trackMesh.ts';

/** Everything static in a race scene, plus the sun and shared effects. */
export class World {
  readonly scene: THREE.Scene;
  readonly sun: THREE.DirectionalLight;
  readonly fx = new Effects();
  readonly terrain?: Terrain;
  /** A ready-made world (the farm), when the theme brings one. */
  private env?: RaceEnvironment;
  private camera: THREE.Camera | null = null;
  private animate?: (t: number, dt: number) => void;
  private t = 0;
  private sky!: THREE.Mesh;
  private hemi!: THREE.HemisphereLight;
  private track: Track;
  private current?: Atmosphere;

  constructor(
    track: Track,
    renderer: THREE.WebGLRenderer,
    readonly theme: Theme = PROVING_THEME,
  ) {
    this.track = track;
    if (theme.environment) {
      const env = theme.environment(track, renderer);
      this.env = env;
      this.scene = env.scene;
      this.sun = env.sun;
      this.hemi = env.hemi;
      this.scene.add(this.fx.group);
      return;
    }
    const s = (this.scene = new THREE.Scene());
    s.fog = new THREE.Fog(theme.fog.color, theme.fog.near, theme.fog.far);
    const sky = buildSky(theme.sky.top, theme.sky.horizon, theme.sunDir);
    this.sky = sky;
    s.add(sky);

    // Image-based light from the sky, for paint and chrome reflections.
    setSkyLight(renderer, s, () => {
      const envScene = new THREE.Scene();
      envScene.add(buildSky(theme.sky.top, theme.sky.horizon, theme.sunDir));
      const ground = new THREE.Mesh(
        new THREE.CircleGeometry(3000, 16).rotateX(-Math.PI / 2),
        new THREE.MeshBasicMaterial({ color: theme.mirrored ?? 0x4a6b32 }),
      );
      ground.position.y = -20;
      envScene.add(ground);
      return envScene;
    });
    s.environmentIntensity = 0.55;

    this.hemi = new THREE.HemisphereLight(theme.hemi.sky, theme.hemi.ground, theme.hemi.intensity);
    s.add(this.hemi);
    this.sun = new THREE.DirectionalLight(theme.sunColor, theme.sunIntensity);
    this.sun.castShadow = true;
    this.sun.shadow.mapSize.set(LITE ? 1024 : 2048, LITE ? 1024 : 2048);
    const c = this.sun.shadow.camera;
    c.left = -45;
    c.right = 45;
    c.top = 45;
    c.bottom = -45;
    c.near = 1;
    c.far = 400;
    this.sun.shadow.bias = -0.0004;
    this.sun.shadow.normalBias = 0.04;
    s.add(this.sun, this.sun.target);

    this.terrain = new Terrain(track, theme.terrain(track));
    const land = buildTerrain(this.terrain, theme.terrainPaint?.(track) ?? theme.terrainLook);
    // The map tour reads the ground from groundHeight() and flies over the road, not on it.
    land.userData.tourIgnore = true;
    s.add(land);
    const R = theme.regions;
    const road = buildTrackMesh(
      track,
      R
        ? {
            styleAt: (sv) => R.looks[this.regionAt(sv)]!.road,
            boundaries: (track.def.regions ?? []).map((r) => r[1]),
            gaps: track.def.gaps,
            open: track.def.open,
          }
        : theme.road(track),
    );
    road.userData.tourIgnore = true;
    s.add(road);
    s.add(
      buildFoliage(this.terrain, {
        ...theme.foliage,
        keepOut: theme.keepOut?.(track),
        kindAt: theme.foliageAt?.(track, this.terrain),
      }),
    );
    // Roadside grass (skipped on ?quality=low and light graphics, for slower machines).
    if (!LOW_QUALITY && theme.grass !== false) {
      const grass = buildGrass(this.terrain, track, theme.terrainPaint?.(track));
      this.grass = grass;
      s.add(grass);
    }
    if (theme.grandstand) s.add(buildGrandstand(track));
    if (theme.clouds) {
      const clouds = buildClouds(this.terrain);
      clouds.userData.tourIgnore = true;
      clouds.traverse((o) => {
        if ((o as THREE.Mesh).isMesh)
          this.cloudMat = (o as THREE.Mesh).material as THREE.MeshStandardMaterial;
      });
      s.add(clouds);
    }
    if (theme.dress) {
      const props = new THREE.Group();
      this.animate = theme.dress({ scene: props, track, terrain: this.terrain }) ?? undefined;
      s.add(props);
    }
    s.add(this.fx.group);
    patchScene(s);
  }

  /** Ground height under a point, for keeping cameras out of the hills. */
  groundHeight(x: number, z: number): number {
    return this.env ? this.env.groundHeight(x, z) : this.terrain!.height(x, z);
  }

  /** The camera the next frame is mostly seen from (worlds that follow the view use it). */
  setCamera(c: THREE.Camera | null): void {
    this.camera = c;
  }

  regionAt(sv: number): string {
    const regions = this.track.def.regions ?? [];
    let r = regions[0]?.[0] ?? '';
    for (const [id, rs] of regions) if (sv >= rs) r = id;
    return r;
  }

  /** The blended atmosphere at an arc length (multi-land tracks only). */
  atmosphereAt(sv: number, outdoors = false): Atmosphere | null {
    if (this.env && outdoors) return this.env.day;
    if (this.env) {
      // Fade into the dark over 30 m either side of the barn doors.
      const d = this.env.dark;
      if (!d) return this.env.day;
      let k = 0;
      for (const [a, b] of d.ranges)
        k = Math.max(k, Math.min(1, Math.min(sv - a, b - sv) / 30 + 0.5));
      return k <= 0
        ? this.env.day
        : k >= 1
          ? d.atmosphere
          : mixAtmos(this.env.day, d.atmosphere, k);
    }
    const R = this.theme.regions;
    if (!R) return null;
    const regions = this.track.def.regions ?? [];
    const L = this.track.length;
    const W = 70;
    let a = R.looks[this.regionAt(sv)]!.atmosphere;
    for (let i = 0; i < regions.length; i++) {
      let d = sv - regions[i]![1];
      if (d > L / 2) d -= L;
      if (d < -L / 2) d += L;
      if (Math.abs(d) < W) {
        const prev = R.looks[regions[(i - 1 + regions.length) % regions.length]![0]]!.atmosphere;
        const next = R.looks[regions[i]![0]]!.atmosphere;
        a = mixAtmos(prev, next, (d + W) / (2 * W));
      }
    }
    // Fade to darkness underground (unless looking from up above).
    if (!outdoors)
      for (const [t0, t1] of this.track.def.tunnels ?? []) {
        const inside = Math.min(sv - t0, t1 - sv);
        if (inside > -10) a = mixAtmos(a, R.underground, Math.min(1, (inside + 10) / 40));
      }
    return a;
  }

  /** Apply sky, fog and light for the camera about to render. */
  private cloudMat?: THREE.MeshStandardMaterial;

  applyAtmosphere(a: Atmosphere | null): void {
    if (!a || a === this.current) return;
    this.current = a;
    const fog = this.scene.fog as THREE.Fog;
    fog.color.setHex(a.fog);
    fog.near = a.fogNear;
    fog.far = a.fogFar;
    if (this.sky) {
      const u = (this.sky.material as THREE.ShaderMaterial).uniforms;
      u.top!.value.setHex(a.skyTop);
      u.horizon!.value.setHex(a.skyHorizon);
    }
    this.sun.color.setHex(a.sun);
    this.sun.intensity = a.sunIntensity;
    this.hemi.color.setHex(a.hemiSky);
    this.hemi.groundColor.setHex(a.hemiGround);
    this.hemi.intensity = a.hemiIntensity;
    this.scene.environmentIntensity = a.env;
    // Clouds take on the sky's mood: white over the Shire, ash-red over Mordor.
    if (this.cloudMat) {
      const h = new THREE.Color(a.skyHorizon);
      this.cloudMat.color.setHex(0xffffff).lerp(h, 0.45);
      this.cloudMat.emissive.setHex(0xc9d6e6).lerp(h, 0.7);
    }
  }

  /** Per-frame animation of props (mill wheels, water...). */
  /** `raceTime`: the race clock (things that run to a timetable keep to it). */
  update(dt: number, raceTime = this.t): void {
    this.t += dt;
    if (this.env) {
      this.env.update(dt, this.camera, raceTime);
      return;
    }
    windUniforms.uTime.value = this.t;
    this.animate?.(this.t, dt);
  }

  /** Draw only part of the roadside grass (automatic quality): 1 = all of it. */
  setGrassDensity(f: number): void {
    if (!this.grass) return;
    const full = this.grass.userData.fullCount as number;
    this.grass.count = Math.round(full * f);
    this.grass.visible = this.grass.count > 0;
  }

  /** Centre the shadow frustum on a point, covering `half` metres around it. */
  focusSun(p: THREE.Vector3, half = SHADOW_HALF): void {
    if (this.env) {
      this.env.focusSun(p, half);
      return;
    }
    this.sun.target.position.copy(p);
    this.sun.position.copy(p).addScaledVector(this.theme.sunDir, 200);
    this.sun.target.updateMatrixWorld();
    const c = this.sun.shadow.camera;
    if (c.right !== half) {
      c.left = c.bottom = -half;
      c.right = c.top = half;
      c.far = 400 + half * 2;
      c.updateProjectionMatrix();
    }
  }

  /**
   * Shadows are drawn once per frame for all viewports when the players are close enough
   * together for one shadow map to cover them all (the usual case in split screen); returns
   * false when they're too far apart and each view needs its own.
   */
  focusSunOn(points: THREE.Vector3[]): boolean {
    let x0 = Infinity,
      x1 = -Infinity,
      z0 = Infinity,
      z1 = -Infinity,
      y = 0;
    for (const p of points) {
      x0 = Math.min(x0, p.x);
      x1 = Math.max(x1, p.x);
      z0 = Math.min(z0, p.z);
      z1 = Math.max(z1, p.z);
      y += p.y / points.length;
    }
    // Room around each player plus the spread between them; the sun's slant stretches it.
    const half = SHADOW_HALF + Math.max(x1 - x0, z1 - z0) * 0.6;
    if (half > SHADOW_SHARED_MAX) return false;
    this.focusSun(this.sunAim.set((x0 + x1) / 2, y, (z0 + z1) / 2), Math.max(SHADOW_HALF, half));
    return true;
  }
  private sunAim = new THREE.Vector3();
  private grass?: THREE.InstancedMesh;

  /** A sharper shadow map when several players share it (if the GPU allows). */
  setShadowSharing(players: number, maxTexture: number): void {
    const size = LITE ? 1024 : players > 1 && maxTexture >= 4096 ? 4096 : 2048;
    const sh = this.sun.shadow;
    if (sh.mapSize.x === size) return;
    sh.mapSize.set(size, size);
    sh.map?.dispose();
    sh.map = null;
  }
}

/** Shadow coverage around one player (metres each way). */
const SHADOW_HALF = 45;
/** Beyond this the shared shadow map gets too blurry, so each view draws its own. */
const SHADOW_SHARED_MAX = 110;

const mixC = (a: number, b: number, t: number) =>
  new THREE.Color(a).lerp(new THREE.Color(b), t).getHex();
const mixN = (a: number, b: number, t: number) => a + (b - a) * t;
function mixAtmos(a: Atmosphere, b: Atmosphere, t: number): Atmosphere {
  const k = Math.min(1, Math.max(0, t));
  return {
    skyTop: mixC(a.skyTop, b.skyTop, k),
    skyHorizon: mixC(a.skyHorizon, b.skyHorizon, k),
    fog: mixC(a.fog, b.fog, k),
    fogNear: mixN(a.fogNear, b.fogNear, k),
    fogFar: mixN(a.fogFar, b.fogFar, k),
    sun: mixC(a.sun, b.sun, k),
    sunIntensity: mixN(a.sunIntensity, b.sunIntensity, k),
    hemiSky: mixC(a.hemiSky, b.hemiSky, k),
    hemiGround: mixC(a.hemiGround, b.hemiGround, k),
    hemiIntensity: mixN(a.hemiIntensity, b.hemiIntensity, k),
    env: mixN(a.env, b.env, k),
  };
}
