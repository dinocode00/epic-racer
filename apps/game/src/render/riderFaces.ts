import type * as THREE from 'three';
import * as tex from './textures.ts';

/**
 * Kirk's and Pam's faces, cartoon style, painted onto the fronts of their heads (the heads are
 * modelled in tools/blender/whitehorse.py): big eyes with a shine in them (his blue, hers green), soft brows, rosy
 * cheeks, his big open grin and her gentle smile.
 *
 * The head's front is mapped flat: a point x across and z up from the centre of the skull (in
 * the model's head units, about 0.1 to the edge of the face) lands at u = 0.5 + x / 0.2,
 * v = 0.5 + z / 0.2. The background is the skin colour, matching the rest of the skin.
 */

export const KIRK_SKIN = 0xe9ac8e;
export const PAM_SKIN = 0xf0c3a6;

const S = 512;
const U = S / 0.2; // pixels per head unit
const px = (x: number) => (0.5 + x / 0.2) * S;
const py = (z: number) => (0.5 - z / 0.2) * S;
const BLUE: [string, string, string] = ['#a9d8f5', '#5b97cc', '#2c5d8f'];
const GREEN: [string, string, string] = ['#c4e6a2', '#6fa35a', '#33602f'];
const hex = (c: number) => `#${c.toString(16).padStart(6, '0')}`;

type Ctx = CanvasRenderingContext2D;

function blush(x: Ctx, cx: number, cz: number, r: number, alpha: number): void {
  const g = x.createRadialGradient(px(cx), py(cz), 0, px(cx), py(cz), r * U);
  g.addColorStop(0, `rgba(240,110,120,${alpha})`);
  g.addColorStop(1, 'rgba(240,110,120,0)');
  x.fillStyle = g;
  x.fillRect(0, 0, S, S);
}

interface EyeShape {
  /** Half the eye's width, and how far its top and bottom edges bulge (head units). */
  half: number;
  top: number;
  bottom: number;
  /** Lower lid pushed up by a smile (0..1): the bottom edge flattens into a happy squint. */
  squint: number;
  lashes: boolean;
  /** Iris colours: light (lower middle), mid, and the dark rim. */
  iris: [string, string, string];
}

/** One eye, centred on (cx, cz); `side` is -1 or 1 (which way the outer corner lies). */
function eye(x: Ctx, cx: number, cz: number, side: number, e: EyeShape): void {
  const l = px(cx - e.half),
    r = px(cx + e.half),
    m = px(cx),
    y = py(cz);
  const top = e.top * U,
    bottom = e.bottom * U * (1 - 0.55 * e.squint);
  const outline = () => {
    x.beginPath();
    x.moveTo(l, y);
    x.bezierCurveTo(l + (m - l) * 0.3, y - top * 1.3, r - (r - m) * 0.3, y - top * 1.3, r, y);
    x.bezierCurveTo(
      r - (r - m) * 0.35,
      y + bottom * 1.3,
      l + (m - l) * 0.35,
      y + bottom * 1.3,
      l,
      y,
    );
    x.closePath();
  };
  // White, then the iris and pupil clipped to the eye.
  outline();
  x.fillStyle = '#fbfaf6';
  x.fill();
  x.save();
  outline();
  x.clip();
  const ir = e.half * 0.68 * U;
  const iy = y - top * 0.15;
  const g = x.createRadialGradient(m, iy + ir * 0.35, ir * 0.1, m, iy, ir);
  g.addColorStop(0, e.iris[0]);
  g.addColorStop(0.55, e.iris[1]);
  g.addColorStop(1, e.iris[2]);
  x.fillStyle = g;
  x.beginPath();
  x.arc(m, iy, ir, 0, Math.PI * 2);
  x.fill();
  x.strokeStyle = 'rgba(20,35,40,0.8)';
  x.lineWidth = ir * 0.12;
  x.stroke();
  x.fillStyle = '#14171c';
  x.beginPath();
  x.arc(m, iy, ir * 0.45, 0, Math.PI * 2);
  x.fill();
  // The lid's shadow across the top of the eye.
  x.fillStyle = 'rgba(90,50,40,0.18)';
  x.fillRect(l, y - top * 1.4, r - l, top * 0.55);
  x.restore();
  // Shine.
  x.fillStyle = '#ffffff';
  x.beginPath();
  x.arc(m - ir * 0.35, iy - ir * 0.38, ir * 0.27, 0, Math.PI * 2);
  x.fill();
  x.beginPath();
  x.arc(m + ir * 0.35, iy + ir * 0.3, ir * 0.12, 0, Math.PI * 2);
  x.fill();
  // Upper lid line (with lashes for Pam), and a faint lower one.
  x.strokeStyle = '#2b1a14';
  x.lineCap = 'round';
  x.lineWidth = 0.0034 * U;
  x.beginPath();
  x.moveTo(l - side * 0.001 * U, y + 0.0015 * U);
  x.bezierCurveTo(l + (m - l) * 0.3, y - top * 1.3, r - (r - m) * 0.3, y - top * 1.3, r, y);
  x.stroke();
  if (e.lashes) {
    const outer = side > 0 ? r : l;
    x.lineWidth = 0.0022 * U;
    for (let k = 0; k < 3; k++) {
      const bx = outer - side * (k * 0.004 + 0.001) * U;
      const by = y - top * (0.55 + k * 0.28);
      x.beginPath();
      x.moveTo(bx, by);
      x.lineTo(bx + side * (0.006 - k * 0.001) * U, by - (0.004 + k * 0.0015) * U);
      x.stroke();
    }
  }
  x.strokeStyle = 'rgba(80,45,35,0.35)';
  x.lineWidth = 0.0016 * U;
  x.beginPath();
  x.moveTo(l + (m - l) * 0.25, y + bottom * 0.75);
  x.quadraticCurveTo(m, y + bottom * 1.25, r - (r - m) * 0.25, y + bottom * 0.75);
  x.stroke();
  if (e.squint > 0.5) {
    // Smile creases at the outer corner.
    x.strokeStyle = 'rgba(150,80,60,0.35)';
    x.lineWidth = 0.0014 * U;
    const ox = side > 0 ? r : l;
    x.beginPath();
    x.moveTo(ox + side * 0.002 * U, y + 0.002 * U);
    x.quadraticCurveTo(ox + side * 0.007 * U, y + 0.004 * U, ox + side * 0.008 * U, y + 0.009 * U);
    x.stroke();
  }
}

function brow(
  x: Ctx,
  side: number,
  inner: [number, number],
  peak: [number, number],
  outer: [number, number],
  width: number,
  color: string,
): void {
  x.strokeStyle = color;
  x.lineCap = 'round';
  x.lineWidth = width * U;
  x.beginPath();
  x.moveTo(px(side * inner[0]), py(inner[1]));
  x.quadraticCurveTo(px(side * peak[0]), py(peak[1]), px(side * outer[0]), py(outer[1]));
  x.stroke();
}

function kirk(x: Ctx): void {
  x.fillStyle = hex(KIRK_SKIN);
  x.fillRect(0, 0, S, S);
  for (const s of [-1, 1]) blush(x, s * 0.052, -0.026, 0.024, 0.3);
  for (const s of [-1, 1]) {
    eye(x, s * 0.035, 0.014, s, {
      half: 0.015,
      top: 0.012,
      bottom: 0.01,
      squint: 0.8,
      lashes: false,
      iris: BLUE,
    });
    brow(x, s, [0.017, 0.043], [0.036, 0.053], [0.055, 0.044], 0.0058, '#5b3a22');
  }
  // A big open grin: teeth along the top, a glimpse of tongue.
  const l = px(-0.033),
    r = px(0.033),
    top = py(-0.042),
    bottom = py(-0.071);
  const mouth = () => {
    x.beginPath();
    x.moveTo(l, top - 0.003 * U);
    x.quadraticCurveTo(px(0), top + 0.007 * U, r, top - 0.003 * U);
    x.quadraticCurveTo(px(0.022), bottom, px(0), bottom);
    x.quadraticCurveTo(px(-0.022), bottom, l, top - 0.003 * U);
    x.closePath();
  };
  mouth();
  x.fillStyle = '#6a2025';
  x.fill();
  x.save();
  mouth();
  x.clip();
  x.fillStyle = '#ffffff';
  x.beginPath();
  x.moveTo(l, top - 0.01 * U);
  x.lineTo(r, top - 0.01 * U);
  x.lineTo(r, top - 0.002 * U);
  x.quadraticCurveTo(px(0), top + 0.016 * U, l, top - 0.002 * U);
  x.fill();
  x.fillStyle = '#e07a84';
  x.beginPath();
  x.ellipse(px(0), bottom - 0.002 * U, 0.016 * U, 0.009 * U, 0, 0, Math.PI * 2);
  x.fill();
  x.restore();
  mouth();
  x.strokeStyle = '#5a1f22';
  x.lineWidth = 0.0018 * U;
  x.stroke();
  // Dimples at the corners.
  x.strokeStyle = 'rgba(150,70,55,0.45)';
  x.lineWidth = 0.0016 * U;
  for (const s of [-1, 1]) {
    x.beginPath();
    x.moveTo(px(s * 0.035), py(-0.038));
    x.quadraticCurveTo(px(s * 0.04), py(-0.044), px(s * 0.037), py(-0.05));
    x.stroke();
  }
}

function pam(x: Ctx): void {
  x.fillStyle = hex(PAM_SKIN);
  x.fillRect(0, 0, S, S);
  for (const s of [-1, 1]) blush(x, s * 0.045, -0.025, 0.02, 0.32);
  // A few faint freckles across the cheeks.
  x.fillStyle = 'rgba(170,100,70,0.28)';
  for (const [fx, fz] of [
    [0.022, -0.012],
    [0.03, -0.018],
    [0.026, -0.024],
    [0.038, -0.014],
    [0.017, -0.02],
  ] as const) {
    for (const s of [-1, 1]) {
      x.beginPath();
      x.arc(px(s * fx), py(fz), 0.0011 * U, 0, Math.PI * 2);
      x.fill();
    }
  }
  for (const s of [-1, 1]) {
    eye(x, s * 0.032, 0.016, s, {
      half: 0.0145,
      top: 0.013,
      bottom: 0.009,
      squint: 0.3,
      lashes: true,
      iris: GREEN,
    });
    brow(x, s, [0.015, 0.044], [0.033, 0.054], [0.05, 0.047], 0.0036, '#7a5a3e');
  }
  // A gentle closed-mouth smile: a soft lower lip under a curved line.
  x.fillStyle = '#da8a90';
  x.beginPath();
  x.moveTo(px(-0.02), py(-0.046));
  x.quadraticCurveTo(px(0), py(-0.056), px(0.02), py(-0.046));
  x.quadraticCurveTo(px(0), py(-0.066), px(-0.02), py(-0.046));
  x.fill();
  x.strokeStyle = '#9c4650';
  x.lineCap = 'round';
  x.lineWidth = 0.0026 * U;
  x.beginPath();
  x.moveTo(px(-0.023), py(-0.043));
  x.quadraticCurveTo(px(0), py(-0.057), px(0.023), py(-0.043));
  x.stroke();
}

const cache = new Map<string, THREE.CanvasTexture>();
/** The painted face for Kirk or Pam (one texture each, shared by every copy of the ride). */
export function riderFace(who: 'kirk' | 'pam'): THREE.CanvasTexture {
  let t = cache.get(who);
  if (!t) {
    t = tex.decal(who === 'kirk' ? kirk : pam, S, S);
    // glTF UVs run top-down, so the canvas is used as drawn.
    t.flipY = false;
    cache.set(who, t);
  }
  return t;
}
