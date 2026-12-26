// End-to-end test of typing names in the lobby: two Xbox pads (made up here) and two players
// sharing the keyboard all have their own keyboard in their own card, and type at the same
// time without covering the lobby or getting in each other's way. Start the server first
// (`pnpm start`). SHOTS=dir saves screenshots.
import { chromium } from 'playwright';

const BASE = process.env.GAME ?? 'http://localhost:4000';
const browser = await chromium.launch({
  executablePath: process.env.CHROME || undefined,
  args: [
    '--use-gl=angle',
    '--use-angle=swiftshader',
    '--enable-unsafe-swiftshader',
    '--ignore-gpu-blocklist',
  ],
});
const fail = (msg) => {
  console.error('FAIL:', msg);
  process.exitCode = 1;
};
const ok = (msg) => console.log('ok  ', msg);

const ctx = await browser.newContext({ viewport: { width: 1280, height: 720 } });
await ctx.addInitScript(() => {
  const pads = [0, 1].map((index) => ({
    index,
    id: `Test pad ${index}`,
    connected: true,
    mapping: 'standard',
    axes: [0, 0, 0, 0],
    buttons: Array.from({ length: 17 }, () => ({ pressed: false, value: 0 })),
  }));
  navigator.getGamepads = () => pads;
  window.__press = (i, b, on) => {
    pads[i].buttons[b] = { pressed: on, value: on ? 1 : 0 };
  };
});
const p = await ctx.newPage();
p.on('pageerror', (e) => fail(`page error ${e.message}`));
await p.goto(`${BASE}/?track=verdigris&quality=low&draw=0`, { timeout: 300000 });
await p.waitForSelector('.lobby .slots', { timeout: 300000 });
const shot = async (n) => {
  if (process.env.SHOTS) await p.screenshot({ path: `${process.env.SHOTS}/${n}.png` });
};

/** Wait for the game to have looked at the buttons (it does once a frame). */
const frames = (count = 2) =>
  p.evaluate(
    (count) =>
      new Promise((done) => {
        let n = count;
        const tick = () => {
          n -= 1;
          if (n < 0) done();
          else requestAnimationFrame(tick);
        };
        tick();
      }),
    count,
  );
/** Each player's own controls: up, down, left, right, press the lit key, delete. */
const pad = (i) => {
  const press = async (b) => {
    await p.evaluate(([i, b]) => window.__press(i, b, true), [i, b]);
    await frames();
    await p.evaluate(([i, b]) => window.__press(i, b, false), [i, b]);
    await frames();
  };
  return { key: `gamepad:${i}`, press, u: 12, d: 13, l: 14, r: 15, a: 0, del: 1, start: 9 };
};
const board = (key, u, d, l, r, a, del) => {
  const press = async (code) => {
    await p.keyboard.down(code);
    await frames();
    await p.keyboard.up(code);
    await frames();
  };
  return { key, press, u, d, l, r, a, del };
};
const players = [
  pad(0),
  pad(1),
  board('keyboard', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Enter', 'Backspace'),
  board('keyboard2', 'KeyW', 'KeyS', 'KeyA', 'KeyD', 'Space', 'KeyQ'),
];
const card = (pl) => `[data-naming="${pl.key}"]`;
const typing = () => p.$$eval('[data-naming] .name-keys', (els) => els.length);
const nameOf = (pl) =>
  p.evaluate((k) => window.__epic.members.find((m) => m.key === k)?.name, pl.key);

/** One press towards the wanted key; true once it's pressed. */
async function step(pl, want) {
  const [[r, c], [wr, wc]] = await p.evaluate(
    ([sel, want]) => {
      const rows = [...document.querySelectorAll(`${sel} .nk-row`)].map((r) => [...r.children]);
      const find = (f) => {
        const row = rows.findIndex((keys) => keys.some(f));
        return [row, rows[row].findIndex(f)];
      };
      return [find((b) => b.classList.contains('sel')), find((b) => b.dataset.k === want)];
    },
    [card(pl), want],
  );
  if (r !== wr) await pl.press(wr > r ? pl.d : pl.u);
  else if (c !== wc) await pl.press(wc > c ? pl.r : pl.l);
  else {
    await pl.press(pl.a);
    return true;
  }
  return false;
}

// (The lobby shows a moment before it listens to buttons.)
await p.waitForTimeout(4000);
for (const pl of players) await pl.press(pl.a);
if ((await p.$$('.slot.on')).length !== 4) fail('four players did not join');
for (const pl of players) await pl.press(pl.u);
if ((await typing()) === 4) ok('all four players have a keyboard open at once');
else fail(`${await typing()} keyboards open, wanted 4`);

// Each keyboard stays inside its own card, and every key can be seen whole.
for (const [width, height] of [
  [1280, 720],
  [1440, 900],
  [1024, 768],
  [1920, 960],
]) {
  await p.setViewportSize({ width, height });
  await frames(3);
  const spill = await p.evaluate(() => {
    const bad = [];
    for (const c of document.querySelectorAll('[data-naming]')) {
      const b = c.getBoundingClientRect();
      for (const el of c.querySelectorAll('.name-field, .nk-row b, .name-hint')) {
        const e = el.getBoundingClientRect();
        const out = e.left < b.left || e.right > b.right || e.top < b.top || e.bottom > b.bottom;
        if (out || el.scrollWidth > el.clientWidth + 1) bad.push(el.textContent);
      }
    }
    return bad;
  });
  if (spill.length) fail(`${width}x${height}: cut off: ${spill.join(', ')}`);
  else ok(`${width}x${height}: every keyboard fits in its card`);
  await shot(`names-${width}x${height}`);
}
await p.setViewportSize({ width: 1280, height: 720 });

// Clear the old names, then everyone types theirs, taking turns press by press.
const NAMES = ['HANK', 'MOG', 'TY', 'DAWS'];
for (let i = 0; i < 4; i++) for (const pl of players) await pl.press(pl.del);
const left = NAMES.map((n) => [...n]);
for (let turn = 0; turn < 120 && left.some((l) => l.length); turn++)
  for (const [i, pl] of players.entries())
    if (left[i].length && (await step(pl, left[i][0]))) left[i].shift();
const shown = await Promise.all(
  players.map((pl) => p.textContent(`${card(pl)} .name-field span`, { timeout: 5000 })),
);
if (shown.join() === NAMES.join()) ok(`typed at the same time: ${shown.join(', ')}`);
else fail(`typed ${shown.join(', ')}, wanted ${NAMES.join(', ')}`);
await shot('names-typed');

// One finishes: only theirs closes, and they can pick a ride while the others still type.
await players[0].press(players[0].start);
await p.waitForTimeout(400);
await frames();
if ((await typing()) === 3 && (await nameOf(players[0])) === 'HANK')
  ok('a finished name closes only its own keyboard');
else fail(`after one finished: ${await typing()} open, named ${await nameOf(players[0])}`);
const ride = () => p.evaluate(() => window.__epic.members[0].vehicle);
const before = await ride();
await players[0].press(players[0].r);
if ((await ride()) !== before) ok('they change ride while the others type');
else fail('the finished player could not change ride');
// Start, Y or X would open a page over everyone else's typing.
for (const b of [9, 3, 2]) await players[0].press(b);
if ((await p.$$('.pause-overlay:not([hidden]), .howto-overlay:not([hidden])')).length)
  fail('a page opened over the names being typed');
else if ((await typing()) !== 3) fail('the names being typed went away');
else ok("other players' buttons don't cover the names being typed");
await shot('names-one-done');

// The rest pick DONE; its press must not also ready them.
for (const pl of players.slice(1)) {
  let done = false;
  for (let i = 0; i < 30 && !done; i++) done = await step(pl, 'DONE');
}
await p.waitForTimeout(400);
await frames();
const end = await p.evaluate(() => window.__epic.members.map((m) => [m.name, m.ready]));
if (end.map((e) => e[0]).join() === NAMES.join() && !end.some((e) => e[1]) && !(await typing()))
  ok('everyone has their new name, and nobody was readied by it');
else fail(`ended with ${JSON.stringify(end)}`);

await browser.close();
console.log(process.exitCode ? 'FAILED' : 'PASS');
