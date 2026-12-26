import * as THREE from 'three';
import type { Track } from '@epic/sim';

/**
 * The picture on the big screen at the start: the race as it stands (who's where on the lap,
 * and in what order), the countdown, and the winner. The race hands it the news through
 * showOnScreen(); with no race on (the tour of the map) it shows the lap by itself.
 */

export interface ScreenRacer {
  name: string;
  color: string;
  place: number;
  lap: number;
  finished: boolean;
  x: number;
  z: number;
}
export interface ScreenNews {
  /** Race clock, seconds (below 0: the countdown). */
  time: number;
  laps: number;
  racers: ScreenRacer[];
}

let news: (() => ScreenNews) | null = null;
export const showOnScreen = (f: (() => ScreenNews) | null): void => void (news = f);

const W = 1024,
  H = 420;
const FONT = '"Arial Black", "Helvetica Neue", Arial, sans-serif';

const clock = (t: number): string =>
  `${Math.floor(t / 60)}:${String(Math.floor(t % 60)).padStart(2, '0')}`;

export class BigScreen {
  readonly texture: THREE.CanvasTexture;
  /** Set when it has been drawn lately: off camera, the picture isn't kept up to date. */
  seen = true;
  private x: CanvasRenderingContext2D;
  private lap: HTMLCanvasElement;
  private place: (x: number, z: number) => [number, number];
  private next = 0;

  constructor(track: Track) {
    const c = document.createElement('canvas');
    c.width = W;
    c.height = H;
    this.x = c.getContext('2d')!;
    this.texture = new THREE.CanvasTexture(c);
    this.texture.colorSpace = THREE.SRGBColorSpace;
    this.texture.anisotropy = 4;

    // The map of the lap, drawn once: north up, in the left of the screen.
    const pts = Array.from({ length: 420 }, (_, i) => track.frameAtS((i / 420) * track.length).pos);
    const x0 = Math.min(...pts.map((p) => p.x)),
      x1 = Math.max(...pts.map((p) => p.x)),
      z0 = Math.min(...pts.map((p) => p.z)),
      z1 = Math.max(...pts.map((p) => p.z));
    const k = Math.min(330 / (x1 - x0), 296 / (z1 - z0));
    const ox = 215 - ((x0 + x1) / 2) * k,
      oy = 252 - ((z0 + z1) / 2) * k;
    this.place = (x, z) => [ox + x * k, oy + z * k];
    this.lap = document.createElement('canvas');
    this.lap.width = W;
    this.lap.height = H;
    const m = this.lap.getContext('2d')!;
    const bg = m.createLinearGradient(0, 0, W, H);
    bg.addColorStop(0, '#2a0f24');
    bg.addColorStop(0.55, '#3d1226');
    bg.addColorStop(1, '#5a2413');
    m.fillStyle = bg;
    m.fillRect(0, 0, W, H);
    m.fillStyle = '#ffb347';
    m.fillRect(0, 0, W, 74);
    m.fillStyle = '#2a0f24';
    for (let i = 0; i < 12; i++)
      for (let j = 0; j < 4; j++)
        if ((i + j) % 2) m.fillRect(W - 222 + i * 18.5, j * 18.5, 18.5, 18.5);
    m.font = `46px ${FONT}`;
    m.textBaseline = 'middle';
    m.fillText('VERDIGRIS RUN', 26, 40);
    m.lineJoin = m.lineCap = 'round';
    for (const [w, colour] of [
      [16, '#1a0815'],
      [8, '#ff8fa6'],
    ] as const) {
      m.lineWidth = w;
      m.strokeStyle = colour;
      m.beginPath();
      pts.forEach((p) => m.lineTo(...this.place(p.x, p.z)));
      m.closePath();
      m.stroke();
    }
    const [sx, sy] = this.place(pts[0]!.x, pts[0]!.z);
    m.fillStyle = '#ffffff';
    m.fillRect(sx - 13, sy - 3, 26, 6);
    this.draw(0);
  }

  update(t: number): void {
    if (!this.seen || (t < this.next && this.next - t < 1)) return;
    this.seen = false;
    this.next = t + 0.2;
    this.draw(t);
  }

  private draw(t: number): void {
    const { x } = this;
    const n = news?.() ?? null;
    x.drawImage(this.lap, 0, 0);
    x.textBaseline = 'middle';
    x.textAlign = 'left';
    const racers = [...(n?.racers ?? [])].sort((a, b) => a.place - b.place);
    // Last first, so the leader's dot is on top.
    for (const r of [...racers].reverse()) {
      const [px, py] = this.place(r.x, r.z);
      x.beginPath();
      x.arc(px, py, r.place === 1 ? 12 : 9, 0, Math.PI * 2);
      x.fillStyle = r.color;
      x.fill();
      x.lineWidth = 3;
      x.strokeStyle = '#ffffff';
      x.stroke();
    }
    const big = (text: string, size: number, y: number, colour = '#ffe2a8') => {
      x.font = `${size}px ${FONT}`;
      x.textAlign = 'center';
      x.fillStyle = colour;
      x.fillText(text, 712, y, 560);
      x.textAlign = 'left';
    };
    const winner = racers.find((r) => r.place === 1 && r.finished);
    if (!n || !racers.length) {
      big('WELCOME', 76, 170);
      big('TO THE CANYON', 52, 252, '#ff8fa6');
      big(Math.floor(t) % 2 ? '▸ ▸ ▸' : '  ▸ ▸', 48, 340);
    } else if (n.time < 0) {
      big('GET READY', 60, 140);
      big(String(Math.min(9, Math.ceil(-n.time))), 200, 288, '#ffffff');
    } else if (n.time < 2.5) big('GO!', 210, 250, Math.floor(t * 5) % 2 ? '#ffffff' : '#ffb347');
    else if (winner) {
      big('WINNER', 62, 150, '#ff8fa6');
      big(winner.name.toUpperCase(), 104, 262, '#ffffff');
      big('★ ★ ★', 54, 366, '#ffb347');
    } else {
      const lap = Math.min(n.laps, Math.max(1, racers[0]!.lap));
      x.font = `26px ${FONT}`;
      x.fillStyle = '#ffb347';
      x.fillText(`LAP ${lap} / ${n.laps}`, 440, 104);
      x.textAlign = 'right';
      x.fillText(clock(n.time), 992, 104);
      x.textAlign = 'left';
      racers.slice(0, 6).forEach((r, i) => {
        const y = 146 + i * 46;
        x.fillStyle = i ? 'rgba(0,0,0,0.3)' : 'rgba(255,179,71,0.35)';
        x.fillRect(430, y - 20, 566, 41);
        x.fillStyle = r.color;
        x.fillRect(430, y - 20, 10, 41);
        x.fillStyle = '#ffffff';
        x.font = `30px ${FONT}`;
        x.fillText(String(r.place), 456, y + 2);
        x.fillText(r.name.toUpperCase(), 506, y + 2, 400);
        if (r.finished) x.fillText('🏁', 940, y + 2);
      });
    }
    this.texture.needsUpdate = true;
  }
}
