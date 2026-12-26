// End-to-end smoke test: TV page + two simulated iPhones join, pick rides, ready up,
// hold GAS / steer with real touch events, and the karts on the TV must move.
// Usage: pnpm build && pnpm --filter @epic/server start &   then   node tools/e2e/two-phones.mjs
import { chromium, devices } from 'playwright';

const BASE = process.env.BASE ?? 'http://localhost:4000';
const browser = await chromium.launch({
  // (Set CHROME to a Chromium binary if Playwright's own isn't installed.)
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

const tv = await browser.newPage({ viewport: { width: 640, height: 360 } });
tv.on('pageerror', (e) => fail('TV error ' + e.message));
// Low graphics keep the software renderer from starving the phone pages.
await tv.goto(BASE + '/?track=verdigris&quality=low', { waitUntil: 'domcontentloaded' });
// Wait for the lobby's QR code before the phones join.
await tv.waitForSelector('.lobby .qr svg', { timeout: 300000 });

const phones = [];
for (const [name, ride] of [
  ['Rex', 'nazgul'],
  ['Sam', 'pod'],
]) {
  const ctx = await browser.newContext({ ...devices['iPhone 13 landscape'] });
  const p = await ctx.newPage();
  p.on('pageerror', (e) => fail(name + ' error ' + e.message));
  await p.goto(BASE + '/c/');
  await p.fill('#nm', name);
  await p.tap('#go');
  await p.waitForSelector('.car', { timeout: 120000 });
  await p.tap(`.car[data-id="${ride}"]`);
  // Tap the name to change it: the TV shows the new one, and the ride stays picked.
  const renamed = `${name}2`.toUpperCase();
  await p.tap('#myname');
  await p.fill('#rename', renamed);
  await p.tap('.name-sheet [type="submit"]');
  await tv
    .waitForFunction((n) => window.__epic.members.some((m) => m.name === n), renamed, {
      polling: 500,
      timeout: 60000,
    })
    .catch(() => fail(`${name}: the TV did not get the new name`));
  if (!(await p.textContent('#myname')).includes(renamed)) fail(`${name}: old name on the phone`);
  await p.tap('#ready');
  phones.push({ p, ctx });
}
// (Ready: the race reads no controls until it has been drawn once, behind its cover.)
await tv.waitForFunction(() => window.__epic?.session?.ready, null, {
  polling: 500,
  timeout: 120000,
});
for (const { p, ctx } of phones) {
  // Poll on a timer: with the TV's software-rendered 3D hogging the GPU process, phone pages
  // barely produce frames, so frame-based visibility waits stall.
  await p.waitForFunction(() => !!document.querySelector('.drive'), null, {
    polling: 500,
    timeout: 180000,
  });
  const cdp = await ctx.newCDPSession(p);
  const gas = await p.locator('.drive').boundingBox();
  await cdp.send('Input.dispatchTouchEvent', {
    type: 'touchStart',
    touchPoints: [{ x: gas.x + gas.width / 2, y: gas.y + gas.height / 2, id: 1 }],
  });
}
await tv.waitForTimeout(8000); // the software renderer in CI is slow to drain the socket
// The TV must be receiving GAS from both phones (not autopilot covering for a silent phone).
const held = await tv.evaluate(() =>
  window.__epic.members.map((m) => ({
    name: m.name,
    throttle: m.source.state.throttle,
    quietMs: Math.round(performance.now() - m.source.lastSeen),
  })),
);
console.log(JSON.stringify(held));
held.forEach((h) => h.throttle !== 1 && fail(`${h.name}: TV did not receive GAS`));
const res = await tv.evaluate(() => {
  const e = window.__epic;
  e.session.frame(0.016);
  e.session.fastForward(8);
  return [0, 1].map((i) => ({
    ride: e.session.humanKart(i).vehicle.id,
    speed: e.session.humanKart(i).speed,
    progress: e.session.humanKart(i).progress,
  }));
});
console.log(JSON.stringify(res));
res.forEach((r, i) => r.progress < 20 && fail(`player ${i + 1} (${r.ride}) did not move`));
if (!process.exitCode) console.log('PASS: phones drive karts on the TV');
await browser.close();
