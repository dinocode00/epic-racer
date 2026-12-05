import {
  PLAYER_COLORS,
  type PadState,
  VEHICLES,
  type PauseAction,
  howToHtml,
  VEHICLE_ICONS,
  neutralPad,
  vehicleById,
  vehicleStatsHtml,
} from '@epic/shared';
import { type LookName } from './render/look.ts';
import { View } from './render/view.ts';
import { preloadRigged } from './render/rigged.ts';
import {
  GamepadSource,
  type InputSource,
  KeyboardSource,
  PhoneSource,
  connectedGamepads,
  gamepads,
} from './game/input.ts';
import { Net } from './game/net.ts';
import { type PlayerSetup, RaceSession } from './game/session.ts';
import { Showroom } from './game/showroom.ts';
import { MapTour } from './game/tour.ts';
import { POINTS, Tournament } from './game/tournament.ts';
import {
  MAX_RACERS,
  type RaceSettings,
  SETTING_ROWS,
  loadSettings,
  saveSettings,
} from './game/settings.ts';
import { GameUpdates } from './game/updates.ts';
import { BestTimesBoard } from './game/bestTimes.ts';
import { TimesUploadRow } from './game/timesUpload.ts';
import { TRACKS, trackById } from './game/tracks.ts';
import { itemSkin } from './game/itemSkins.ts';
import { AutoQuality, FpsMeter, LEVELS } from './game/quality.ts';
import { LITE, LOW_QUALITY } from './render/lite.ts';
import { Warmup } from './render/warmup.ts';
import { type KartState, SPECIAL_OF } from '@epic/sim';

/**
 * TV host. Flow: lobby (join with phone / Xbox pad / keyboard, pick rides, ready up)
 * -> race -> results -> lobby.
 *
 * URL options (testing and screenshots):
 *   ?quick=1 skip the lobby   ?players=1..4  ?demo=1 (autopilot humans)  ?t=20 (skip ahead)
 *   ?look=retro  ?vehicles=pod,bat,nazgul,mach5  ?laps=3  ?scene=showroom  ?fixed=1
 *   ?fps=1 (frame-rate display)  ?quality=high|low (fixed quality instead of automatic)
 *   ?tour=1 (start the map tour of ?track=...)  ?cup=1 (tournament mode on)
 */
const params = new URLSearchParams(location.search);
const view = new View(document.getElementById('stage')!);
view.setLook((params.get('look') as LookName) ?? 'modern');
// Automatic quality: steps resolution, glow and grass down when frames run slow.
// Light graphics (a Fire TV, see render/lite.ts) start and stay at the bottom of the ladder.
const quality = new AutoQuality(
  !params.has('quality') && !LITE,
  LOW_QUALITY ? LEVELS.length - 1 : 0,
);
const fpsMeter = params.has('fps') && params.get('fps') !== '0' ? new FpsMeter() : null;
function applyQuality(): void {
  view.setQuality(quality.settings);
  session?.world.setGrassDensity(quality.settings.grass);
  showroom?.world.setGrassDensity(quality.settings.grass);
  tour?.world.setGrassDensity(quality.settings.grass);
}
const ui = document.getElementById('ui')!;
const keyboard = new KeyboardSource();
// Two players can share one keyboard: arrows + Enter, and WASD + Space.
const kbArrows = new KeyboardSource('arrows');
const kbWasd = new KeyboardSource('wasd');
const net = new Net();
const MAX_HUMANS = 4;

interface Member {
  key: string;
  name: string;
  color: string;
  vehicle: string;
  ready: boolean;
  kind: 'keyboard' | 'gamepad' | 'phone';
  source: InputSource;
  slot?: number;
  connected: boolean;
}

const members: Member[] = [];
let trackId = trackById(params.get('track') ?? TRACKS[0]!.def.id).def.id;
const track = () => trackById(trackId);
function cycleTrack(dir: number): void {
  const i = TRACKS.findIndex((t) => t.def.id === trackId);
  trackId = TRACKS[(i + dir + TRACKS.length) % TRACKS.length]!.def.id;
  members.forEach((m) => (m.ready = false));
  showroom = null;
  toLobby();
}
let state: 'lobby' | 'race' | 'results' | 'tour' = 'lobby';
let tour: MapTour | null = null;
/** Tournament mode (toggled in the lobby), and the cup being run. */
let cupMode = params.has('cup');
/** Race settings from the lobby (⚙ Settings), remembered between visits. */
const settings: RaceSettings = loadSettings();
/** The 5 fastest times on each track, kept between sessions (see game/bestTimes.ts). */
const bestTimes = new BestTimesBoard(() => {
  if (state === 'lobby') renderLobby();
});
/** Laps for the current track under the settings. */
const lapsFor = () => settings.laps || track().def.laps;
/** Humans in the next race (at least one, for the counts shown before anyone joins). */
const humansNow = () => Math.max(1, members.length);
let cup: Tournament | null = null;
/** The track picked in the lobby, to come back to after a cup. */
let cupHome = '';
let session: RaceSession | null = null;
let showroom: Showroom | null = null;
let startAt = 0; // lobby countdown deadline (ms), 0 = not counting
let resultsAt = 0;
const phones = new Map<number, PhoneSource>();

const freeColor = () =>
  PLAYER_COLORS.find((c) => !members.some((m) => m.color === c)) ?? PLAYER_COLORS[0]!;
const memberBySlot = (slot: number) => members.find((m) => m.kind === 'phone' && m.slot === slot);

// ---------------- phones ----------------
net.onJoin = (slot, playerId, name) => {
  let m = members.find((x) => x.key === `phone:${playerId}`);
  const src = phones.get(slot) ?? new PhoneSource(name);
  phones.set(slot, src);
  if (!m) {
    if (members.length >= MAX_HUMANS || state !== 'lobby') {
      net.send(slot, { t: 'welcome', slot, color: '#666', name });
      return; // spectating until the next lobby
    }
    m = {
      key: `phone:${playerId}`,
      name,
      color: freeColor(),
      vehicle: VEHICLES[members.length % 3]!.id,
      ready: false,
      kind: 'phone',
      source: src,
      slot,
      connected: true,
    };
    members.push(m);
  }
  m.slot = slot;
  m.name = name;
  m.connected = true;
  m.source = src;
  net.send(slot, { t: 'welcome', slot, color: m.color, name: m.name });
  if (state === 'race') net.send(slot, { t: 'race' });
  else syncPhone(m);
  renderLobby();
};
net.onLeave = (slot) => {
  const m = memberBySlot(slot);
  if (!m) return;
  m.connected = false;
  // In the lobby a vanished phone just leaves; mid-race its kart goes on autopilot.
  if (state === 'lobby') members.splice(members.indexOf(m), 1);
  renderLobby();
};
net.onInput = (slot, pad) => {
  const src = phones.get(slot);
  src?.receive(pad);
};
net.onMsg = (slot, msg) => {
  const m = memberBySlot(slot);
  if (!m) return;
  if (msg.t === 'pickVehicle' && state === 'lobby' && VEHICLES.some((v) => v.id === msg.vehicle))
    m.vehicle = msg.vehicle;
  if (msg.t === 'ready' && state === 'lobby') m.ready = msg.ready;
  if (msg.t === 'menu' && msg.action === 'confirm' && state === 'results') afterResults();
  if (msg.t === 'pause') pauseAction(msg.action);
  if (
    msg.t === 'menu' &&
    state === 'lobby' &&
    members[0] === m &&
    (msg.action === 'next' || msg.action === 'prev')
  )
    cycleTrack(msg.action === 'next' ? 1 : -1);
  // Only in the lobby: mid-race (pause menu messages) a lobby update would pull the phone
  // off its controller.
  if (state === 'lobby') syncPhone(m);
  renderLobby();
};
function syncPhone(m: Member): void {
  if (m.kind === 'phone' && m.slot !== undefined)
    net.send(m.slot, {
      t: 'lobby',
      vehicle: m.vehicle,
      ready: m.ready,
      vehicles: VEHICLES.map((v) => v.id),
    });
}

// ---------------- local pads (keyboard, Xbox) ----------------
type LocalPad = PadState & { a: boolean; b: boolean; start: boolean; lb: boolean; rb: boolean };
const prevButtons = new Map<string, LocalPad>();
function edges(key: string, now: LocalPad) {
  const prev = prevButtons.get(key);
  prevButtons.set(key, now);
  const was = (k: keyof typeof now) => !!prev && !!prev[k];
  return {
    a: now.a && !was('a'),
    b: now.b && !was('b'),
    start: now.start && !was('start'),
    lb: now.lb && !was('lb'),
    rb: now.rb && !was('rb'),
    left: now.steer < -0.6 && !(prev && prev.steer < -0.6),
    right: now.steer > 0.6 && !(prev && prev.steer > 0.6),
  };
}

// ---------------- how to play ----------------
// A full-screen guide over the lobby: the button, H or Y opens it; H, Y, B or Esc closes it.
const howTo = document.createElement('div');
howTo.className = 'howto-overlay';
howTo.hidden = true;
howTo.innerHTML = `${howToHtml()}<div class="howto-close">Press H, Y or B to close · or click</div>`;
howTo.addEventListener('click', () => toggleHowTo(false));
document.body.appendChild(howTo);
function toggleHowTo(open = howTo.hidden): void {
  howTo.hidden = !open || !(state === 'lobby' || paused);
}

// ---------------- pause ----------------
// Esc / P, Start on a pad, or the phone's pause button. The race freezes; the menu offers
// resume, restart (same players, rides and track), the guide, and exit to the lobby.
let paused = false;
let lastRace: { players: PlayerSetup[]; laps: number } | null = null;
const PAUSE_ITEMS: [string, () => void][] = [
  ['RESUME', () => setPaused(false)],
  ['RESTART RACE', () => restartRace()],
  ['HOW TO PLAY', () => toggleHowTo(true)],
  ['EXIT TO LOBBY', () => exitRace()],
];
let pauseSel = 0;
const pauseEl = document.createElement('div');
pauseEl.className = 'pause-overlay';
pauseEl.hidden = true;
document.body.appendChild(pauseEl);
function renderPause(): void {
  pauseEl.innerHTML = `<div class="pause-menu"><h2>PAUSED</h2>${PAUSE_ITEMS.map(
    ([label], i) =>
      `<div class="pause-item ${i === pauseSel ? 'sel' : ''}" data-i="${i}">${label}</div>`,
  ).join('')}<div class="pause-hint">↑ ↓ choose · A / Enter select · B / Esc resume</div></div>`;
  pauseEl.querySelectorAll<HTMLElement>('.pause-item').forEach((el) => {
    el.onclick = () => PAUSE_ITEMS[Number(el.dataset.i)]![1]();
  });
}
function setPaused(on: boolean): void {
  if (on && (state !== 'race' || !session)) return;
  paused = on;
  if (session) session.paused = on;
  pauseSel = 0;
  pauseEl.hidden = !on;
  if (on) renderPause();
  else howTo.hidden = true;
  for (const m of members)
    if (m.kind === 'phone' && m.slot !== undefined) net.send(m.slot, { t: 'paused', on });
}
function restartRace(): void {
  if (!lastRace) return;
  setPaused(false);
  session?.dispose();
  session = null;
  startRace(lastRace.players, lastRace.laps);
}
function exitRace(): void {
  setPaused(false);
  endCup();
  toLobby();
}
function pauseAction(a: PauseAction): void {
  if (a === 'toggle') setPaused(!paused);
  else if (a === 'resume') setPaused(false);
  else if (paused && a === 'restart') restartRace();
  else if (paused && a === 'exit') exitRace();
}
function movePause(d: number): void {
  pauseSel = (pauseSel + d + PAUSE_ITEMS.length) % PAUSE_ITEMS.length;
  renderPause();
}

// ---------------- settings ----------------
// ⚙ Settings in the lobby (O, Menu on a pad, or the button): AI racers and their skill, laps,
// tournament length. ↑ ↓ choose, ← → change, Enter / A / Esc / B close.
const settingsEl = document.createElement('div');
settingsEl.className = 'pause-overlay settings-overlay';
settingsEl.hidden = true;
document.body.appendChild(settingsEl);
// A click outside the panel closes it too.
settingsEl.addEventListener('click', (e) => {
  if (e.target === settingsEl) toggleSettings(false);
});
let settingsSel = 0;
/**
 * After the race settings come rows that do something when pressed, on the laptop running the
 * game only: "Game updates" and "Best times on GitHub".
 */
const actionRows = () =>
  [
    { label: 'Game updates', ctl: updates },
    { label: 'Best times on GitHub', ctl: timesUpload },
  ].filter((r) => r.ctl.enabled);
const actionAt = (i: number) => actionRows()[i - SETTING_ROWS.length];
const settingsCount = () => SETTING_ROWS.length + actionRows().length;
function renderSettings(): void {
  const h = humansNow();
  const updRow = actionRows()
    .map((r, j) => {
      const u = r.ctl.view();
      const i = SETTING_ROWS.length + j;
      return `<div class="set-row set-update ${settingsSel === i ? 'sel' : ''} ${u.busy ? 'busy' : ''}" data-i="${i}" data-update="1"><span class="set-label">${r.label}</span><span class="set-val"><span>${u.action}</span></span><div class="set-note">${u.note}</div></div>`;
    })
    .join('');
  settingsEl.innerHTML = `<div class="pause-menu settings-menu"><h2>RACE SETTINGS</h2>${SETTING_ROWS.map(
    (r, i) =>
      `<div class="set-row ${i === settingsSel ? 'sel' : ''}" data-i="${i}"><span class="set-label">${r.label}</span><span class="set-val"><b data-d="-1">◀</b><span>${r.value(settings, h)}</span><b data-d="1">▶</b></span><div class="set-note">${r.note(settings, h)}</div></div>`,
  ).join(
    '',
  )}${updRow}<div class="set-done" id="set-done">DONE</div><div class="pause-hint">↑ ↓ choose · ← → change · Esc / B done · saved for next time</div></div>`;
  document.getElementById('set-done')!.onclick = () => toggleSettings(false);
  settingsEl.querySelectorAll<HTMLElement>('.set-row').forEach((row) => {
    row.onclick = () => {
      settingsSel = Number(row.dataset.i);
      if (row.dataset.update) actionAt(settingsSel)?.ctl.press();
      renderSettings();
    };
    row.querySelectorAll<HTMLElement>('b[data-d]').forEach((b) => {
      b.onclick = (ev) => {
        ev.stopPropagation();
        settingsSel = Number(row.dataset.i);
        changeSetting(Number(b.dataset.d));
      };
    });
  });
}
function changeSetting(dir: number): void {
  if (actionAt(settingsSel)) return;
  SETTING_ROWS[settingsSel]!.step(settings, dir);
  saveSettings(settings);
  renderSettings();
  renderLobby();
}
function toggleSettings(open = settingsEl.hidden): void {
  if (open && state !== 'lobby') return;
  settingsEl.hidden = !open;
  if (open) {
    members.forEach((m) => (m.ready = false));
    timesUpload.refresh();
    renderSettings();
  }
  renderLobby();
}
function moveSettings(d: number): void {
  settingsSel = (settingsSel + d + settingsCount()) % settingsCount();
  renderSettings();
}
/** Enter / A in the settings: on an action row ("Game updates"…) it presses it; else, done. */
function settingsConfirm(): void {
  const a = actionAt(settingsSel);
  if (a) {
    a.ctl.press();
    renderSettings();
  } else toggleSettings(false);
}
const updates = new GameUpdates(() => {
  if (!settingsEl.hidden) renderSettings();
});
const timesUpload = new TimesUploadRow(() => {
  if (!settingsEl.hidden) renderSettings();
});

// Menu buttons on the Xbox pads: the guide and the pause menu take them first.
const padWas = new Map<number, Record<string, boolean>>();
function pollMenuButtons(): void {
  for (const gp of connectedGamepads()) {
    const raw = gamepads()[gp.index];
    if (!raw) continue;
    const y0 = raw.axes[1] ?? 0,
      x0 = raw.axes[0] ?? 0;
    const now: Record<string, boolean> = {
      left: !!raw.buttons[14]?.pressed || x0 < -0.6,
      right: !!raw.buttons[15]?.pressed || x0 > 0.6,
      a: !!raw.buttons[0]?.pressed,
      b: !!raw.buttons[1]?.pressed,
      x: !!raw.buttons[2]?.pressed,
      view: !!raw.buttons[8]?.pressed,
      y: !!raw.buttons[3]?.pressed,
      start: !!raw.buttons[9]?.pressed,
      up: !!raw.buttons[12]?.pressed || y0 < -0.6,
      down: !!raw.buttons[13]?.pressed || y0 > 0.6,
    };
    const was = padWas.get(gp.index) ?? now;
    padWas.set(gp.index, now);
    const hit = (k: string) => now[k] && !was[k];
    if (!howTo.hidden) {
      if (hit('y') || hit('b') || hit('start')) toggleHowTo(false);
      continue;
    }
    if (!settingsEl.hidden) {
      if (hit('up')) moveSettings(-1);
      if (hit('down')) moveSettings(1);
      if (hit('left')) changeSetting(-1);
      if (hit('right')) changeSetting(1);
      if (hit('a')) settingsConfirm();
      else if (hit('b') || hit('start')) toggleSettings(false);
      continue;
    }
    if (state === 'lobby' && hit('start')) toggleSettings(true);
    if (state === 'lobby' && hit('y')) toggleHowTo(true);
    if (state === 'lobby' && hit('x')) startTour();
    if (state === 'lobby' && hit('view')) toggleCup();
    if (state === 'tour' && (hit('b') || hit('start') || hit('x'))) endTour();
    if (state !== 'race') continue;
    if (hit('start')) setPaused(!paused);
    else if (paused) {
      if (hit('up')) movePause(-1);
      if (hit('down')) movePause(1);
      if (hit('a')) PAUSE_ITEMS[pauseSel]![1]();
      else if (hit('b')) setPaused(false);
    }
  }
}

function pollLocal(): void {
  const menuUp = !howTo.hidden || paused || !settingsEl.hidden;
  pollMenuButtons();
  // While the guide, settings or pause menu is up (and on the press that closes it) lobby buttons
  // don't join, ready or leave behind it; their states are still tracked, so the key that
  // closed the menu doesn't count as a fresh press afterwards.
  const act = !menuUp && !(!howTo.hidden || paused || !settingsEl.hidden);
  // Keyboard player 1: Enter joins / readies, arrows change ride, Backspace leaves.
  const kb = {
    ...kbArrows.poll(),
    a: keyboard.has('Enter', 'NumpadEnter'),
    b: keyboard.has('Backspace'),
    start: keyboard.has('Enter'),
    lb: false,
    rb: keyboard.has('KeyT'),
  };
  handleLocal('keyboard', 'keyboard', kb, () => keyboard, act);
  // Keyboard player 2 on the same keyboard: Space joins / readies, A D change ride, Q leaves.
  const kb2 = {
    ...kbWasd.poll(),
    a: keyboard.has('Space'),
    b: keyboard.has('KeyQ'),
    start: false,
    lb: false,
    rb: false,
  };
  handleLocal('keyboard2', 'keyboard', kb2, () => kbWasd, act);
  for (const gp of connectedGamepads()) {
    const raw = gamepads()[gp.index];
    if (!raw) continue;
    const src = new GamepadSource(gp.index, gp.id);
    const p = {
      ...src.poll(),
      a: !!raw.buttons[0]?.pressed,
      b: !!raw.buttons[1]?.pressed,
      start: !!raw.buttons[9]?.pressed,
      lb: !!raw.buttons[4]?.pressed,
      rb: !!raw.buttons[5]?.pressed,
    };
    handleLocal(`gamepad:${gp.index}`, 'gamepad', p, () => src, act);
  }
}

function handleLocal(
  key: string,
  kind: 'keyboard' | 'gamepad',
  p: LocalPad,
  make: () => InputSource,
  act = true,
): void {
  const e = edges(key, p);
  if (!act) return;
  // A short grace period so a drift button held over the line doesn't skip the results.
  if (state === 'results' && (e.a || e.start) && performance.now() - resultsAt > 2500)
    return afterResults();
  if (state !== 'lobby') return;
  if (e.lb || e.rb) return cycleTrack(e.rb ? 1 : -1);
  const m = members.find((x) => x.key === key);
  if (!m) {
    if (e.a && members.length < MAX_HUMANS) {
      members.push({
        key,
        name: kind === 'keyboard' ? 'P' + (members.length + 1) : 'PAD' + (members.length + 1),
        color: freeColor(),
        vehicle: VEHICLES[members.length % 3]!.id,
        ready: false,
        kind,
        source: make(),
        connected: true,
      });
      renderLobby();
    }
    return;
  }
  const ids = VEHICLES.map((v) => v.id);
  if (!m.ready && (e.left || e.right)) {
    m.vehicle = ids[(ids.indexOf(m.vehicle) + (e.right ? 1 : ids.length - 1)) % ids.length]!;
    renderLobby();
  }
  if (e.a) {
    m.ready = !m.ready;
    renderLobby();
  }
  if (e.b) {
    if (m.ready) m.ready = false;
    else members.splice(members.indexOf(m), 1);
    renderLobby();
  }
}

// ---------------- map tour ----------------
// From the lobby (M, X on a pad, or the button): a drone fly-by of the selected track's map.
function startTour(): void {
  if (state !== 'lobby' || tour) return;
  startAt = 0;
  members.forEach((m) => (m.ready = false));
  members.forEach(syncPhone);
  state = 'tour';
  howTo.hidden = true;
  ui.innerHTML = `<div class="tour-hud">
    <div class="tour-title">MAP TOUR · <b>${track().def.name}</b></div>
    <div class="tour-caption" id="tour-caption"></div>
    <div class="tour-foot"><div class="tour-bar"><i id="tour-bar"></i></div>
    <span class="tour-exit" id="tour-exit">B / Esc to return to the lobby</span></div>
  </div>`;
  document.getElementById('tour-exit')!.onclick = () => endTour();
  // Fly through the lobby's own world of this track (it's already built).
  tour = new MapTour(view, track(), showroom?.world);
  applyQuality();
  (window as unknown as { __epic: unknown }).__epic = { tour, view };
}
let tourCaption = '';
function tourHud(): void {
  if (!tour) return;
  const bar = document.getElementById('tour-bar');
  if (bar) bar.style.width = `${(tour.progress * 100).toFixed(1)}%`;
  if (tour.caption !== tourCaption) {
    tourCaption = tour.caption;
    const el = document.getElementById('tour-caption');
    if (el) {
      el.classList.remove('show');
      el.textContent = tourCaption;
      // Restart the fade-in for the new name.
      void el.offsetWidth;
      if (tourCaption) el.classList.add('show');
    }
  }
}
function endTour(): void {
  if (!tour) return;
  tour.dispose();
  tour = null;
  tourCaption = '';
  toLobby();
}

// ---------------- tournament ----------------
function toggleCup(): void {
  if (state !== 'lobby') return;
  cupMode = !cupMode;
  members.forEach((m) => (m.ready = false));
  renderLobby();
}
/** Leave the cup (finished or abandoned): back to the track picked in the lobby. */
function endCup(): void {
  if (!cup) return;
  cup = null;
  trackId = cupHome;
}
/** On from the results: the cup's next race, or back to the lobby. */
function afterResults(): void {
  if (state !== 'results') return;
  if (cup && !cup.last && lastRace) {
    cup.next();
    trackId = cup.trackId;
    session?.dispose();
    session = null;
    startRace(lastRace.players);
    return;
  }
  endCup();
  toLobby();
}

// ---------------- lobby ----------------
function toLobby(): void {
  state = 'lobby';
  session?.dispose();
  session = null;
  startAt = 0;
  members.forEach((m) => (m.ready = false));
  for (let i = members.length - 1; i >= 0; i--) if (!members[i]!.connected) members.splice(i, 1);
  showroom ??= new Showroom(
    view,
    ['pod', 'bat', 'nazgul'],
    [PLAYER_COLORS[0]!, PLAYER_COLORS[1]!, PLAYER_COLORS[2]!],
    0.6,
    18,
    trackId,
  );
  document.getElementById('hud')!.innerHTML = '';
  members.forEach(syncPhone);
  renderLobby();
}

const joinHint = () =>
  net.standalone
    ? 'Press <b>Enter</b> or <b>Space</b><br>or <b>A</b> on a pad'
    : 'Scan the QR code<br>or press <b>A</b> on a pad';

/** What the stat bars on each ride mean, under the join panel. */
const STAT_GUIDE = `<div class="statguide">
  <h3>What the stats mean</h3>
  <p><b>SPEED</b> Top speed: how fast it goes flat out on the straights.</p>
  <p><b>HANDLING</b> How sharply it turns: tight corners and hairpins get easier, and it picks up speed a little quicker too.</p>
  <p><b>WEIGHT</b> Heavy rides win bumps (they shove light ones aside) but are slower off the line and after a spin. Light rides get going fastest but get knocked around.</p>
</div>`;

function renderLobby(): void {
  if (state !== 'lobby') return;
  const info = net.info;
  const slots = Array.from({ length: MAX_HUMANS }, (_, i) => {
    const m = members[i];
    if (!m)
      return `<div class="slot empty"><div>${i === members.length ? joinHint() : ''}</div></div>`;
    const v = vehicleById(m.vehicle);
    const tag =
      m.kind === 'phone'
        ? 'PHONE'
        : m.kind === 'gamepad'
          ? 'XBOX'
          : m.key === 'keyboard2'
            ? 'KEYS · WASD'
            : 'KEYS · ARROWS';
    const pick =
      m.kind === 'gamepad'
        ? '◀ ▶ ride · A ready'
        : m.key === 'keyboard2'
          ? 'A / D ride · Space ready'
          : '← → ride · Enter ready';
    return `<div class="slot on ${m.connected ? '' : 'off'} ${m.ready ? 'is-ready' : ''}" style="--c:${m.color}">
      <div class="who"><span>${m.name}</span><span class="tag">${tag}</span></div>
      <div class="veh">${VEHICLE_ICONS[v.id] ?? ''}<div class="vn">${m.ready ? '' : '◀ '}${v.name}${m.ready ? '' : ' ▶'}<small>${VEHICLES.indexOf(v) + 1} / ${VEHICLES.length}</small></div>${m.ready ? '<div class="ready-banner">✔ READY</div>' : ''}</div>
      ${vehicleStatsHtml(v.id)}
      <div class="state ${m.ready ? 'ready' : ''}">${m.ready ? 'READY!' : m.kind === 'phone' ? 'choosing on phone…' : pick}</div>
    </div>`;
  }).join('');
  const allReady = members.length > 0 && members.every((m) => m.ready);
  if (allReady && !startAt) startAt = performance.now() + 3000;
  if (!allReady) startAt = 0;
  ui.innerHTML = `<div class="lobby">
    <div class="top"><h1>EPIC RACER</h1><div class="actions"><span class="lb-btn" id="set-btn">⚙ SETTINGS <i class="hint">O / Menu</i></span><span class="lb-btn cup-btn ${cupMode ? 'on' : ''}" id="cup-btn">🏆 TOURNAMENT ${cupMode ? 'ON' : 'OFF'} <i class="hint">G / View</i></span><span class="lb-btn" id="tour-btn">🎥 MAP TOUR <i class="hint">M / X</i></span><span class="lb-btn" id="howto-btn">? HOW TO PLAY <i class="hint">H / Y</i></span></div></div>
    <div class="side">${
      net.standalone
        ? `<div class="join couch">
      <div class="room">COUCH MODE</div>
      <div class="alt"><b>Keyboard P1:</b> press Enter · arrows drive · Right Shift drift<br>
      <b>Keyboard P2:</b> press Space · WASD drive · Left Shift drift<br>
      <b>Xbox pads:</b> press A · RT gas · LT brake · RB drift<br><br>
      Phone controllers need the home server (see README).</div>
    </div>`
        : `<div class="join">
      <div class="qr">${info?.qrSvg ?? ''}</div>
      <div class="url">${info ? info.controllerUrl.replace('http://', '') : 'starting server…'}</div>
      <div class="room">ROOM ${info?.room ?? '----'}</div>
      <div class="alt">Phones: scan to get a controller<br>Xbox pads: press A · Keyboard: Enter (arrows) or Space (WASD)</div>
    </div>`
    }${STAT_GUIDE}</div>
    <div class="slots">${slots}</div>
    ${modeInfo()}
    <div class="foot"><span class="track">${
      cupMode
        ? `First track: <b>${track().def.name}</b> <i class="hint">(LB/RB or T to change)</i>`
        : `Track: <b>${track().def.name}</b> · ${track().blurb}${recordNote()} <i class="hint">(LB/RB or T to change)</i>`
    }</span><span class="go" id="go">${allReady ? 'Starting…' : members.length ? 'Waiting for everyone to be ready' : ''}</span></div>
  </div>`;
  document.getElementById('howto-btn')!.onclick = () => toggleHowTo(true);
  document.getElementById('tour-btn')!.onclick = () => startTour();
  document.getElementById('cup-btn')!.onclick = () => toggleCup();
  document.getElementById('set-btn')!.onclick = () => toggleSettings(true);
}

/** The line (or, in a tournament, the card) saying what the next start will be. */
function modeInfo(): string {
  const h = humansNow();
  const ai = Math.min(settings.ai, MAX_RACERS - h);
  const skill = SETTING_ROWS.find((r) => r.key === 'level')!.value(settings, h);
  const field = ai ? `${ai} AI racer${ai > 1 ? 's' : ''} (${skill})` : 'no AI racers';
  if (!cupMode)
    return `<div class="mode-info single"><b>Single race</b> · ${lapsFor()} laps · ${field} <i>· change in ⚙ Settings (O / Menu) · or turn on 🏆 Tournament (G / View) to race every track for points</i></div>`;
  const C = new Tournament(trackId, settings.cupRaces);
  const pts = POINTS.slice(0, h + ai)
    .map((p, i) => `${i + 1}${['st', 'nd', 'rd'][i] ?? 'th'} ${p}`)
    .join(' · ');
  return `<div class="mode-info cup-card">
    <div class="cup-head">🏆 <b>TOURNAMENT</b> · ${C.tracks.length} races in a row, the same racers in each · ${lapsText()} · ${field}</div>
    <div class="cup-route">${C.tracks.map((id, i) => `<span>${i + 1}. ${trackById(id).def.name}</span>`).join('<i>›</i>')}</div>
    <div class="cup-rules">Points each race: ${pts}. Standings after every race; most points after the last race wins the cup (ties: most wins). Exit in the pause menu ends it.</div>
    <div class="cup-change">⚙ Settings: number of races, laps, AI racers and skill · LB/RB or T: first track · G / View: tournament off</div>
  </div>`;
}

/** " · ⏱ Record 92.31s · Rex" for the picked track and laps, if anyone has set one. */
function recordNote(): string {
  const line = bestTimes.recordLine(trackId, lapsFor());
  return line ? ` · <span class="record">${line}</span>` : '';
}

/** Laps for the line under the slots: one number, or "each track's own". */
function lapsText(): string {
  return settings.laps ? `${settings.laps} laps a race` : "each track's own laps";
}
net.onInfo = () => renderLobby();

// ---------------- race ----------------
function startRace(players: PlayerSetup[], laps = lapsFor()): void {
  showroom = null;
  state = 'race';
  howTo.hidden = true;
  lastRace = { players, laps };
  ui.innerHTML = '';
  const total = players.length + Math.min(settings.ai, Math.max(0, MAX_RACERS - players.length));
  session = new RaceSession(view, track().def, players, laps, total, track().theme, settings.level);
  applyQuality();
  session.onFinished = (order) => {
    setPaused(false);
    state = 'results';
    resultsAt = performance.now();
    const fresh = bestTimes.record(
      trackId,
      laps,
      // Real players only: never the AI racers, nor a player's kart the computer drove.
      order
        .filter((r) => r.human && !r.assisted)
        .map((r) => ({ name: r.name, vehicle: r.vehicle, time: r.time })),
    );
    const board = bestTimes.html(trackId, track().def.name, laps, fresh);
    if (cup) {
      cup.score(order);
      ui.innerHTML = cup.html(
        order,
        (id) => trackById(id).def.name,
        cup.last
          ? 'Press A / Enter, or tap Continue on your phone, to return to the lobby'
          : `Next race: <b>${trackById(cup.tracks[cup.race + 1]!).def.name}</b> · press A / Enter, or tap Continue on your phone`,
        board,
      );
    } else
      ui.innerHTML = `<div class="results wide"><h2>RESULTS</h2><div class="res-cols"><div class="res-col">${order
        .map(
          (r, i) =>
            `<div class="row ${r.human ? 'human' : ''}"><span>${i + 1}</span><span><i class="sw" style="background:${r.color}"></i>${r.name} · ${r.vehicle}</span><span>${Number.isNaN(r.time) ? '--' : r.time.toFixed(2) + 's'}</span></div>`,
        )
        .join(
          '',
        )}</div>${board}</div><div class="hint">Press A / Enter, or tap Continue on your phone</div></div>`;
    order.forEach((r, i) => {
      const m = members.find((x) => x.name === r.name && r.human);
      if (m?.kind === 'phone' && m.slot !== undefined)
        net.send(m.slot, { t: 'results', place: i + 1 });
    });
  };
  for (const m of members)
    if (m.kind === 'phone' && m.slot !== undefined) net.send(m.slot, { t: 'race' });
  (window as unknown as { __epic: unknown }).__epic = {
    session,
    view,
    members,
    net,
    cup,
    afterResults,
  };
}

function startFromLobby(): void {
  if (cupMode) {
    cup = new Tournament(trackId, settings.cupRaces);
    cupHome = trackId;
    trackId = cup.trackId;
  }
  // A lone keyboard player gets every key; two share the keyboard half each.
  const kbPlayers = members.filter((m) => m.kind === 'keyboard').length;
  startRace(
    members.map((m) => ({
      name: m.name,
      color: m.color,
      vehicle: m.vehicle,
      source:
        m.kind === 'keyboard'
          ? new KeyboardSource(kbPlayers > 1 ? (m.key === 'keyboard' ? 'arrows' : 'wasd') : 'all')
          : m.source,
      away:
        m.kind === 'phone'
          ? () => !m.connected || performance.now() - (m.source as PhoneSource).lastSeen > 10000
          : undefined,
    })),
  );
}

let hudTimer = 0;
/** "icon|name" for the phone's ITEM button (a spinning roulette while it rolls). */
function phoneItem(k: KartState): string | null {
  if (k.rollTime > 0) return '🎲|…';
  if (!k.item) return null;
  const skin = itemSkin(track().def.id, k.item, SPECIAL_OF[k.vehicle.id], k.vehicle.id);
  const n = k.item === 'boost3' && k.itemCount > 1 ? ` ×${k.itemCount}` : '';
  return `${skin.icon}|${skin.name}${n}`;
}

function sendPhoneHud(dt: number): void {
  hudTimer += dt;
  if (hudTimer < 0.1 || !session) return;
  hudTimer = 0;
  members.forEach((m, i) => {
    if (m.kind !== 'phone' || m.slot === undefined) return;
    const k = session!.humanKart(i);
    if (!k) return;
    net.send(m.slot, {
      t: 'hud',
      place: k.place,
      lap: session!.race.lapOf(k),
      laps: session!.race.laps,
      item: phoneItem(k),
      boost: k.boostTime,
    });
  });
}

// ---------------- boot ----------------
/** In the Fire TV app (firetv/): what start-up is busy with, shown on its loading screen. */
const tvStep = (text: string) =>
  (window as { EpicTV?: { step?(text: string): void } }).EpicTV?.step?.(text);
tvStep('Loading the cars');
await preloadRigged();
tvStep(`Building ${trackById(trackId).def.name}`);
if (params.get('scene') === 'showroom') {
  const ids = (params.get('vehicles') ?? 'pod,bat,nazgul').split(',');
  showroom = new Showroom(
    view,
    ids,
    ids.map((_, i) => PLAYER_COLORS[i]!),
    Number(params.get('angle') ?? 0.6),
    Number(params.get('speed') ?? 0),
    trackId,
  );
  showroom.hazardTime = Number(params.get('ht') ?? 0);
  applyQuality();
  (window as unknown as { __epic: unknown }).__epic = { showroom, view };
  if (params.has('s'))
    showroom.spot = {
      s: Number(params.get('s')),
      lat: Number(params.get('lat') ?? 0),
      h: Number(params.get('h') ?? 6),
      look: Number(params.get('ahead') ?? 40),
      lookLat: Number(params.get('lookLat') ?? 0),
    };
  state = 'results'; // inert
} else if (params.has('quick') || params.has('demo')) {
  const pads = connectedGamepads();
  const n = Math.min(4, Math.max(1, Number(params.get('players') ?? 1 + pads.length)));
  const vehicles = (params.get('vehicles') ?? 'pod,bat,nazgul,mach5').split(',');
  const nobody: InputSource = { kind: 'auto', label: 'Autopilot', poll: neutralPad };
  const names = ['REX', 'SAM', 'JO', 'KAI'];
  if (cupMode) {
    cup = new Tournament(trackId, settings.cupRaces);
    cupHome = trackId;
    trackId = cup.trackId;
  }
  startRace(
    Array.from({ length: n }, (_, i) => {
      const source: InputSource =
        i === 0
          ? keyboard
          : pads[i - 1]
            ? new GamepadSource(pads[i - 1]!.index, pads[i - 1]!.id)
            : nobody;
      return {
        name: names[i]!,
        color: PLAYER_COLORS[i]!,
        vehicle: vehicles[i % vehicles.length]!,
        source,
        autopilot: params.has('demo') || source === nobody,
      };
    }),
    Number(params.get('laps') ?? lapsFor()),
  );
  const t = Number(params.get('t') ?? 0);
  if (t > 0) session!.fastForward(t);
} else {
  toLobby();
  if (params.has('tour')) startTour();
}
net.start();
tvStep('Drawing the first frame'); // the first frame also builds the shaders for the GPU

let last = performance.now();
function loop(now: number): void {
  const real = (now - last) / 1000;
  // ?fixed=1 steps exactly one 60 Hz frame per render (deterministic screenshots on slow machines).
  const dt = params.has('fixed') ? 1 / 60 : Math.min(0.1, real);
  last = now;
  // Light graphics: a new lobby or tour scene appears a batch per frame (render/warmup.ts). A
  // race does its own, before the countdown (RaceSession).
  const scene = session ? undefined : (tour?.world ?? showroom?.world)?.scene;
  if (LITE && scene && scene !== warmup?.scene && scene !== warmed) {
    warmup = new Warmup(scene);
    warmed = scene;
  }
  if (warmup) {
    warmup.step(real);
    if (warmup.done || warmup.scene !== scene) warmup = null;
  }
  if (quality.frame(real)) applyQuality();
  fpsMeter?.frame(real, quality, () => view.bufferSize);
  pollLocal();
  if (tour) {
    tour.frame(dt);
    tourHud();
    if (tour.done) endTour();
  } else if (session) {
    session.frame(dt);
    sendPhoneHud(dt);
    if (state === 'results' && now - resultsAt > (cup ? 45000 : 20000)) afterResults();
  } else if (showroom) {
    showroom.frame(dt, !params.has('fixed'));
    if (state === 'lobby' && startAt && now >= startAt) startFromLobby();
    else if (state === 'lobby' && startAt) {
      const go = document.getElementById('go');
      if (go) go.textContent = `Starting in ${Math.ceil((startAt - now) / 1000)}…`;
    }
  }
  requestAnimationFrame(loop);
  if (!shown && !warmup) {
    shown = true;
    // In the Fire TV app (firetv/): the first frame is up, so it takes its loading screen down.
    (window as { EpicTV?: { ready?(): void } }).EpicTV?.ready?.();
  }
}
let shown = false;
let warmup: Warmup | null = null;
let warmed: Warmup['scene'] | null = null;
requestAnimationFrame(loop);

window.addEventListener('keydown', (e) => {
  if (e.code === 'F2') view.setLook(view.look === 'modern' ? 'retro' : 'modern');
  if (!howTo.hidden) {
    if (e.code === 'KeyH' || e.code === 'Escape') toggleHowTo(false);
    return;
  }
  if (!settingsEl.hidden) {
    if (e.code === 'ArrowUp' || e.code === 'KeyW') moveSettings(-1);
    else if (e.code === 'ArrowDown' || e.code === 'KeyS') moveSettings(1);
    else if (e.code === 'ArrowLeft' || e.code === 'KeyA') changeSetting(-1);
    else if (e.code === 'ArrowRight' || e.code === 'KeyD') changeSetting(1);
    else if (['Enter', 'NumpadEnter', 'Space'].includes(e.code)) settingsConfirm();
    else if (['Escape', 'KeyO', 'Backspace'].includes(e.code)) toggleSettings(false);
    return;
  }
  if (state === 'lobby' && e.code === 'KeyO') {
    toggleSettings(true);
    return;
  }
  if (state === 'lobby' && e.code === 'KeyH') toggleHowTo(true);
  if (state === 'lobby' && e.code === 'KeyM') startTour();
  if (state === 'lobby' && e.code === 'KeyG') toggleCup();
  else if (state === 'tour' && ['Escape', 'Backspace', 'KeyM', 'KeyB'].includes(e.code)) endTour();
  if (state !== 'race') return;
  if (!paused) {
    if (e.code === 'Escape' || e.code === 'KeyP') setPaused(true);
    return;
  }
  if (e.code === 'ArrowUp' || e.code === 'KeyW') movePause(-1);
  else if (e.code === 'ArrowDown' || e.code === 'KeyS') movePause(1);
  else if (e.code === 'Enter' || e.code === 'NumpadEnter' || e.code === 'Space')
    PAUSE_ITEMS[pauseSel]![1]();
  else if (e.code === 'Escape' || e.code === 'KeyP' || e.code === 'Backspace') setPaused(false);
  else if (e.code === 'KeyH') toggleHowTo(true);
});

// Keys only reach the page once it has focus (e.g. when embedded): say so until it does.
const focusHint = document.createElement('div');
focusHint.className = 'focus-hint';
focusHint.textContent = 'Click the game to use the keyboard';
document.body.appendChild(focusHint);
const syncFocus = () => (focusHint.hidden = document.hasFocus());
window.addEventListener('focus', syncFocus);
window.addEventListener('blur', syncFocus);
window.addEventListener('pointerdown', () => {
  window.focus();
  setTimeout(syncFocus, 0);
});
syncFocus();
