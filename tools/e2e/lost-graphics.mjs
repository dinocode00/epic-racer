// End-to-end test: the browser loses the graphics chip in the middle of a race (as it can on a
// laptop short of graphics memory). The race must keep running behind a message instead of a
// white screen, and the picture must come back when the graphics do.
// Usage: pnpm build && pnpm --filter @epic/server start &   then   node tools/e2e/lost-graphics.mjs
import { chromium } from 'playwright';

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
const p = await browser.newPage({ viewport: { width: 320, height: 180 } });
p.on('pageerror', (e) => fail('page error ' + e.message));
await p.goto(BASE + '/?track=verdigris&quick&demo&players=2&ai=0', { waitUntil: 'domcontentloaded' });
const until = (check) => p.waitForFunction(check, null, { polling: 300, timeout: 120000 });
const state = () =>
  p.evaluate(() => {
    const { session, view } = window.__epic;
    const cover = document.querySelector('.gfx-lost');
    return {
      time: session.race.time,
      lost: view.lost,
      light: view.light,
      cover: cover.hidden ? null : cover.textContent,
      drawn: view.renderer.info.render.frame,
    };
  });

await until(() => window.__epic?.session?.race.time > 0);
await p.evaluate(() => {
  window.gfx = window.__epic.view.renderer.getContext().getExtension('WEBGL_lose_context');
  window.gfx.loseContext();
});
await until(() => window.__epic.view.lost);
const gone = await state();
if (!gone.cover) fail('no message while the graphics are gone');
await p.waitForTimeout(1500);
const later = await state();
if (!(later.time > gone.time)) fail('the race stopped while the graphics were gone');

await p.evaluate(() => window.gfx.restoreContext());
await until(() => !window.__epic.view.lost);
const back = await state();
await until(`window.__epic.view.renderer.info.render.frame > ${back.drawn + 5}`);
if (back.cover) fail('the message stayed after the graphics came back');
if (!back.light) fail('not drawing lighter after the graphics came back');
// A picture, not one flat colour.
const colours = await p.evaluate(async () => {
  const c = document.createElement('canvas');
  [c.width, c.height] = [32, 18];
  await new Promise((r) => requestAnimationFrame(r)); // (right after the game has drawn)
  const x = c.getContext('2d');
  x.drawImage(window.__epic.view.renderer.domElement, 0, 0, 32, 18);
  const d = x.getImageData(0, 0, 32, 18).data;
  return new Set(Array.from({ length: 576 }, (_, i) => d.slice(i * 4, i * 4 + 3).join())).size;
});
if (colours < 50) fail(`only ${colours} colours on screen after the graphics came back`);
await browser.close();
if (!process.exitCode) console.log(`PASS: the picture came back mid-race (${colours} colours)`);
