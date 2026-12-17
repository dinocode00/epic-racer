/**
 * Racer names: an on-screen QWERTY keyboard to rename a player in the lobby (a pad player has
 * no keyboard of their own), and the names remembered for each controller between visits.
 *
 * One player renames at a time. On a pad: stick or D-pad moves, A types the lit key, B deletes,
 * X types a space, Start is done, View cancels. On the laptop's keyboard just type: Backspace
 * deletes, Enter is done, Esc cancels; or move over the keys with the arrows and press them
 * with Enter (a Fire TV remote). Any key can also be clicked.
 */

/** Longest name: a phone's name box takes as many. */
export const NAME_MAX = 10;

const ROWS: string[][] = [
  ['1', '2', '3', '4', '5', '6', '7', '8', '9', '0'],
  ['Q', 'W', 'E', 'R', 'T', 'Y', 'U', 'I', 'O', 'P'],
  ['A', 'S', 'D', 'F', 'G', 'H', 'J', 'K', 'L', '-'],
  ['Z', 'X', 'C', 'V', 'B', 'N', 'M', '.', '!', '?'],
  ['SPACE', 'DELETE', 'CANCEL', 'DONE'],
];
const LABEL: Record<string, string> = { DELETE: '⌫ DELETE', DONE: '✔ DONE' };
const TYPED = new Set(ROWS.slice(0, 4).flat());

/** A name as it's shown and stored: capitals, letters, digits and a little punctuation. */
export function cleanName(s: string): string {
  return [...s.toUpperCase()]
    .filter((c) => c === ' ' || TYPED.has(c))
    .join('')
    .replace(/\s+/g, ' ')
    .trimStart()
    .slice(0, NAME_MAX);
}

/** Text for innerHTML (phone names can hold anything). */
export const escapeHtml = (s: string) =>
  s.replace(
    /[&<>"']/g,
    (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]!,
  );

const STORE = 'epic-racer-names';
function stored(): Record<string, string> {
  try {
    const v = JSON.parse(localStorage.getItem(STORE) ?? '{}') as unknown;
    return v && typeof v === 'object' ? (v as Record<string, string>) : {};
  } catch {
    return {};
  }
}
/** The name last given to this controller (keyboard, keyboard2, gamepad:N) here, if any. */
export function savedName(key: string): string | undefined {
  const n = stored()[key];
  return typeof n === 'string' && cleanName(n) ? cleanName(n) : undefined;
}
function saveName(key: string, name: string): void {
  try {
    localStorage.setItem(STORE, JSON.stringify({ ...stored(), [key]: name }));
  } catch {
    // Private browsing: the name just isn't remembered.
  }
}

/** Directions held on a pad repeat after a moment, like a held key. */
const REPEAT_DELAY = 380,
  REPEAT_EVERY = 110;

export class NameEditor {
  readonly el: HTMLDivElement;
  /** Whose name it is (a lobby member's key), while open. */
  key: string | null = null;
  private text = '';
  private row = 1;
  private col = 0;
  private color = '#fff';
  private dir = '';
  private repeatAt = 0;
  /**
   * Arrow keys were used to move over the keys on screen (a Fire TV remote has nothing else):
   * Enter then presses the lit key. After typing on a real keyboard, Enter is done.
   */
  private arrows = false;
  /** When it last closed: the key that closed it mustn't also act in the lobby. */
  closedAt = 0;

  constructor(
    /** Done: the new name (already cleaned, never empty). */
    private onDone: (key: string, name: string) => void,
    private onClose: () => void,
  ) {
    this.el = document.createElement('div');
    this.el.className = 'pause-overlay name-overlay';
    this.el.hidden = true;
    this.el.addEventListener('click', (e) => {
      const k = (e.target as HTMLElement).closest<HTMLElement>('[data-k]')?.dataset.k;
      if (k) this.press(k);
    });
    document.body.appendChild(this.el);
  }

  get open(): boolean {
    return this.key !== null;
  }
  /** Open, or just closed (so the closing press is ignored behind it). */
  get busy(): boolean {
    return this.open || performance.now() - this.closedAt < 250;
  }

  start(key: string, name: string, color: string): void {
    this.key = key;
    this.text = cleanName(name);
    this.color = color;
    this.row = 1;
    this.col = 0;
    // The Up that opened it may still be held: don't let it move the lit key straight away.
    this.dir = 'u';
    this.repeatAt = performance.now() + 2 * REPEAT_DELAY;
    this.arrows = false;
    this.el.hidden = false;
    this.render();
  }

  close(): void {
    if (!this.open) return;
    this.key = null;
    this.el.hidden = true;
    this.closedAt = performance.now();
    this.onClose();
  }

  private done(): void {
    const key = this.key!;
    const name = this.text.trim();
    if (name) {
      saveName(key, name);
      this.onDone(key, name);
    }
    this.close();
  }

  private type(c: string): void {
    this.text = cleanName(this.text + c);
    this.render();
  }

  /** A key on the on-screen keyboard. */
  press(k: string): void {
    if (!this.open) return;
    if (k === 'DONE') return this.done();
    if (k === 'CANCEL') return this.close();
    if (k === 'DELETE') this.text = this.text.slice(0, -1);
    else if (k === 'SPACE') this.text = cleanName(this.text + ' ');
    else this.text = cleanName(this.text + k);
    this.render();
  }

  /** Move the lit key. Between rows of different lengths it keeps to the same spot across. */
  move(dx: number, dy: number): void {
    const len = ROWS[this.row]!.length;
    if (dy) {
      const x = (this.col + 0.5) / len;
      this.row = (this.row + dy + ROWS.length) % ROWS.length;
      this.col = Math.min(ROWS[this.row]!.length - 1, Math.floor(x * ROWS[this.row]!.length));
    } else this.col = (this.col + dx + len) % len;
    this.render();
  }

  /** The renaming player's pad, each frame (its buttons as pressed this frame, `hit`). */
  pad(
    held: { up: boolean; down: boolean; left: boolean; right: boolean },
    hit: (b: string) => boolean,
  ): void {
    const dir = held.up ? 'u' : held.down ? 'd' : held.left ? 'l' : held.right ? 'r' : '';
    const now = performance.now();
    if (dir !== this.dir || (dir && now >= this.repeatAt)) {
      this.repeatAt = now + (dir !== this.dir ? REPEAT_DELAY : REPEAT_EVERY);
      this.dir = dir;
      if (dir === 'u') this.move(0, -1);
      else if (dir === 'd') this.move(0, 1);
      else if (dir === 'l') this.move(-1, 0);
      else if (dir === 'r') this.move(1, 0);
    }
    if (hit('a')) this.press(ROWS[this.row]![this.col]!);
    else if (hit('b')) this.press('DELETE');
    else if (hit('x')) this.press('SPACE');
    else if (hit('start')) this.done();
    else if (hit('view')) this.close();
  }

  /** The laptop's keyboard. True if it used the key. */
  keydown(e: KeyboardEvent): boolean {
    if (!this.open) return false;
    const arrow = { ArrowUp: [0, -1], ArrowDown: [0, 1], ArrowLeft: [-1, 0], ArrowRight: [1, 0] }[
      e.code
    ];
    if (e.code === 'Enter' || e.code === 'NumpadEnter') {
      if (this.arrows) this.press(ROWS[this.row]![this.col]!);
      else this.done();
    } else if (e.code === 'Escape') this.close();
    else if (e.code === 'Backspace') this.press('DELETE');
    else if (arrow) {
      this.arrows = true;
      this.move(arrow[0]!, arrow[1]!);
    } else if (e.key.length === 1 && (e.key === ' ' || TYPED.has(e.key.toUpperCase()))) {
      this.arrows = false;
      this.type(e.key);
    } else return false;
    e.preventDefault();
    return true;
  }

  private render(): void {
    const keys = ROWS.map(
      (r, ri) =>
        `<div class="nk-row">${r
          .map(
            (k, ci) =>
              `<b data-k="${k}" class="${k.length > 1 ? `wide ${k.toLowerCase()}` : ''} ${
                ri === this.row && ci === this.col ? 'sel' : ''
              }">${escapeHtml(LABEL[k] ?? k)}</b>`,
          )
          .join('')}</div>`,
    ).join('');
    this.el.innerHTML = `<div class="pause-menu name-menu" style="--c:${this.color}">
      <h2>RACER NAME</h2>
      <div class="name-field"><span>${escapeHtml(this.text).replace(/ /g, '&nbsp;')}</span><i class="caret"></i><small>${this.text.length} / ${NAME_MAX}</small></div>
      <div class="name-keys">${keys}</div>
      <div class="pause-hint"><b>Pad:</b> stick or D-pad to move · A type · B delete · X space · Start done · View cancel<br><b>Keyboard:</b> type, then Enter · or arrows and Enter to pick keys · Backspace delete · Esc cancel · or click the keys</div>
    </div>`;
  }
}
