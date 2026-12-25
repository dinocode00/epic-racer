/**
 * Racer names: a small QWERTY keyboard inside a player's own lobby card to rename them (a pad
 * player has no keyboard of their own), and the names remembered for each controller between
 * visits. Each player has their own, so several can type at once while others pick rides.
 *
 * On a pad: stick or D-pad moves, A types the lit key, B deletes, X types a space, Start is
 * done, View cancels. A lone keyboard player just types: Backspace deletes, Enter is done, Esc
 * cancels; or moves over the keys with the arrows and presses them with Enter (a Fire TV
 * remote). Two players sharing the keyboard each keep to their own half (arrows + Enter, WASD +
 * Space), so both can type at once. Any key can also be clicked.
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

/** Which half of a shared keyboard moves over the keys, presses the lit one and deletes. */
const HALVES: Record<string, Record<string, [number, number] | 'press' | 'DELETE'>> = {
  keyboard: {
    ArrowUp: [0, -1],
    ArrowDown: [0, 1],
    ArrowLeft: [-1, 0],
    ArrowRight: [1, 0],
    Enter: 'press',
    NumpadEnter: 'press',
    Backspace: 'DELETE',
  },
  keyboard2: {
    KeyW: [0, -1],
    KeyS: [0, 1],
    KeyA: [-1, 0],
    KeyD: [1, 0],
    Space: 'press',
    KeyQ: 'DELETE',
  },
};
const isBoard = (key: string) => key in HALVES;

/** One player's keyboard, in their lobby card. */
class NameEditor {
  readonly el = document.createElement('div');
  /** How to use it, under the keys. */
  hint = '';
  private text: string;
  private row = 1;
  private col = 0;
  // The Up that opened it may still be held: don't let it move the lit key straight away.
  private dir = 'u';
  private repeatAt = performance.now() + 2 * REPEAT_DELAY;
  private fresh = true;
  /**
   * Arrow keys were used to move over the keys on screen (a Fire TV remote has nothing else):
   * Enter then presses the lit key. After typing on a real keyboard, Enter is done.
   */
  private arrows = false;

  constructor(
    readonly key: string,
    name: string,
    /** Closed, with the new name (already cleaned) or null to keep the old one. */
    private onClose: (name: string | null) => void,
  ) {
    this.text = cleanName(name);
    this.el.className = 'name-pad';
    this.el.addEventListener('click', (e) => {
      const k = (e.target as HTMLElement).closest<HTMLElement>('[data-k]')?.dataset.k;
      if (k) this.press(k);
    });
  }

  private done(): void {
    this.onClose(this.text.trim() || null);
  }

  /** A key on the on-screen keyboard. */
  press(k: string): void {
    if (k === 'DONE') return this.done();
    if (k === 'CANCEL') return this.onClose(null);
    if (k === 'DELETE') this.text = this.text.slice(0, -1);
    else this.text = cleanName(this.text + (k === 'SPACE' ? ' ' : k));
    this.render();
  }
  private pressLit(): void {
    this.press(ROWS[this.row]![this.col]!);
  }

  /** Move the lit key. Between rows of different lengths it keeps to the same spot across. */
  private move(dx: number, dy: number): void {
    const len = ROWS[this.row]!.length;
    if (dy) {
      const x = (this.col + 0.5) / len;
      this.row = (this.row + dy + ROWS.length) % ROWS.length;
      this.col = Math.min(ROWS[this.row]!.length - 1, Math.floor(x * ROWS[this.row]!.length));
    } else this.col = (this.col + dx + len) % len;
    this.render();
  }

  /** Its player's pad, each frame (its buttons as pressed this frame, `hit`). */
  pad(held: Record<string, boolean>, hit: (b: string) => boolean): void {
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
    if (hit('a')) this.pressLit();
    else if (hit('b')) this.press('DELETE');
    else if (hit('x')) this.press('SPACE');
    else if (hit('start')) this.done();
    else if (hit('view')) this.onClose(null);
  }

  /** The key that opened it, still held and repeating, isn't meant for it. */
  private stale(e: KeyboardEvent): boolean {
    if (!e.repeat) this.fresh = false;
    return this.fresh;
  }

  /** The laptop's whole keyboard is this player's: just type. */
  typed(e: KeyboardEvent): void {
    if (this.stale(e)) return;
    const arrow = HALVES.keyboard![e.code];
    if (arrow === 'press') {
      if (this.arrows) this.pressLit();
      else this.done();
    } else if (arrow === 'DELETE') this.press('DELETE');
    else if (arrow) {
      this.arrows = true;
      this.move(arrow[0], arrow[1]);
    } else if (e.code === 'Escape') this.onClose(null);
    else if (e.key === ' ' || TYPED.has(e.key.toUpperCase())) {
      this.arrows = false;
      this.press(e.key === ' ' ? 'SPACE' : e.key);
    }
  }

  /** The keyboard is shared: this player's half of it moves over the keys and presses them. */
  half(e: KeyboardEvent): void {
    const act = HALVES[this.key]?.[e.code];
    if (!act || this.stale(e)) return;
    if (act === 'press') this.pressLit();
    else if (act === 'DELETE') this.press('DELETE');
    else this.move(act[0], act[1]);
  }

  render(): void {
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
    this.el.innerHTML = `<div class="name-field"><span>${escapeHtml(this.text).replace(/ /g, '&nbsp;')}</span><i class="caret"></i><small>${this.text.length} / ${NAME_MAX}</small></div>
      <div class="name-keys">${keys}</div>
      <div class="name-hint">${this.hint}</div>`;
  }
}

/** Every name being typed in the lobby, and who the laptop's keyboard belongs to meanwhile. */
export class NameEditors {
  private editors = new Map<string, NameEditor>();
  /** Closed lately: the press that closed it mustn't also act in the lobby (see `busy`). */
  private closed = new Map<string, number>();
  /** Opened with the mouse: whoever is at the laptop types it there, even for a pad player. */
  private clicked = '';

  constructor(
    /** Is this keyboard player (keyboard, keyboard2) in the lobby? */
    private joined: (key: string) => boolean,
    /** Done: the new name (already cleaned, never empty). */
    private onDone: (key: string, name: string) => void,
    /** One opened or closed: draw the lobby again. */
    private onChange: () => void,
  ) {}

  /** Someone is typing a name. */
  get any(): boolean {
    return this.editors.size > 0;
  }
  /** A keyboard player is typing one. */
  get onBoard(): boolean {
    return [...this.editors.keys()].some(isBoard);
  }
  get(key: string): NameEditor | undefined {
    return this.editors.get(key);
  }

  start(key: string, name: string, byMouse: boolean): void {
    if (this.editors.has(key)) return;
    if (byMouse) this.clicked = key;
    this.editors.set(
      key,
      new NameEditor(key, name, (done) => {
        if (done) {
          saveName(key, done);
          this.onDone(key, done);
        }
        this.close(key);
        this.onChange();
      }),
    );
    this.onChange();
  }

  private close(key: string): void {
    const now = performance.now();
    // Whoever had the whole keyboard: its closing Enter is for neither keyboard player.
    if (this.typist()?.key === key) for (const k in HALVES) this.closed.set(k, now);
    this.closed.set(key, now);
    this.editors.delete(key);
    if (this.clicked === key) this.clicked = '';
  }
  closeAll(): void {
    for (const key of [...this.editors.keys()]) this.close(key);
  }

  /** The one player the laptop's whole keyboard types for, if it isn't shared just now. */
  private typist(): NameEditor | undefined {
    const board = [...this.editors.values()].filter((e) => isBoard(e.key));
    if (board.length > 1) return undefined;
    const one = board[0];
    if (!one) return this.editors.get(this.clicked);
    const shared = Object.keys(HALVES).every(this.joined);
    return !shared || this.clicked === one.key ? one : undefined;
  }

  /**
   * This player's buttons are for a name, not the lobby: theirs is open or has only just
   * closed, or the keyboard they share is typing someone else's. Ask once a frame.
   */
  busy(key: string): boolean {
    if (this.editors.has(key) || (isBoard(key) && this.typist())) return true;
    const at = this.closed.get(key);
    if (at === undefined) return false;
    if (performance.now() - at > 250) this.closed.delete(key);
    return true;
  }

  /** The laptop's keyboard. True if the key was for a name (or could be meant for one). */
  keydown(e: KeyboardEvent): boolean {
    const one = this.typist();
    if (!one && !this.onBoard) return false;
    if (!e.ctrlKey && !e.metaKey && !e.altKey) {
      if (one) one.typed(e);
      else for (const ed of [...this.editors.values()]) ed.half(e);
      if (e.key.length === 1 || e.code === 'Backspace') e.preventDefault();
    }
    return true;
  }

  /** The lobby was drawn again: put each open keyboard in its player's card (data-naming). */
  mount(root: HTMLElement): void {
    const one = this.typist();
    for (const el of root.querySelectorAll<HTMLElement>('[data-naming]')) {
      const ed = this.editors.get(el.dataset.naming!);
      if (!ed) continue;
      ed.hint =
        ed === one
          ? '<b>Type</b> your name · <b>Enter</b> done · <b>Esc</b> cancel'
          : ed.key === 'keyboard'
            ? '<b>Arrows</b> move · <b>Enter</b> type · <b>Backspace</b> delete'
            : ed.key === 'keyboard2'
              ? '<b>W A S D</b> move · <b>Space</b> type · <b>Q</b> delete'
              : '<b>A</b> type · <b>B</b> delete · <b>X</b> space · <b>Start</b> done';
      ed.render();
      el.appendChild(ed.el);
    }
  }
}
