/**
 * Epic Racer local server. One process, LAN only, no game logic:
 *  - serves the game page (/) and the phone controller (/c/)
 *  - relays phone input to the game host over a WebSocket
 *  - prints the join URL and a QR code
 *  - updates the game in place (⚙ Settings → Check for updates, on the laptop or the TV
 *    showing its game)
 *  - 8-Player Local: lets a second laptop open the game as another screen, ties each phone to
 *    the screen whose QR code it scanned, and relays race inputs between the screens
 *
 * Phones join over HTTPS (with a certificate this server makes for itself), because iPhones
 * only let a page read the tilt sensors on a secure connection. The laptop's game page stays
 * on plain http://localhost.
 */
import type { Duplex } from 'node:stream';
import { createServer, type IncomingMessage, type ServerResponse } from 'node:http';
import { createServer as createHttpsServer } from 'node:https';
import { mkdir, readFile, rename, stat, writeFile } from 'node:fs/promises';
import { networkInterfaces } from 'node:os';
import { dirname, extname, join, normalize, resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import QRCode from 'qrcode';
import { REPO_TIMES_PATH, TimesUpload, boardFile } from './timesUpload.ts';
import { generate as generateCert } from 'selfsigned';
import { WebSocketServer, type WebSocket, type RawData } from 'ws';
import {
  type BestTimes,
  DEFAULT_PORT,
  type HostToServer,
  LINK_TAG,
  type PadToHost,
  type ServerInfo,
  type ServerToHost,
  WS_PATH,
  mergeBestTimes,
  prefixSlot,
} from '@epic/shared';

const PORT = Number(process.env.PORT ?? DEFAULT_PORT);
const HTTPS_PORT = Number(process.env.HTTPS_PORT ?? PORT + 1);
const ROOT = resolve(fileURLToPath(import.meta.url), '../../../..');
const GAME_DIR = join(ROOT, 'apps/game/dist');
const PAD_DIR = join(ROOT, 'apps/controller/dist');
const MAX_PADS = 8;
const RECONNECT_GRACE_MS = 60_000;

const ROOM = Array.from(
  { length: 4 },
  () => 'ABCDEFGHJKLMNPQRSTUVWXYZ'[Math.floor(Math.random() * 24)],
).join('');

function lanAddresses(): string[] {
  const out: string[] = [];
  for (const list of Object.values(networkInterfaces())) {
    for (const a of list ?? []) if (a.family === 'IPv4' && !a.internal) out.push(a.address);
  }
  // Prefer typical home-network ranges first.
  const rank = (ip: string) =>
    ip.startsWith('192.168.') ? 0 : ip.startsWith('10.') ? 1 : ip.startsWith('172.') ? 2 : 3;
  return out.sort((a, b) => rank(a) - rank(b));
}

const lan = lanAddresses();
const host = process.env.PUBLIC_HOST ?? lan[0] ?? 'localhost';
const plainControllerUrl = `http://${host}:${PORT}/c/`;
let controllerUrl = plainControllerUrl;
let secureUp = false;

// ---------- screens (8-Player Local) ----------
// Screen 0 is the game page on this computer (the main laptop). A game page opened from
// another computer is another screen, numbered by that computer's address so a reload keeps
// its number (and its phones). `?screen=N` on the page picks one by hand (tests, two windows).
const isLocal = (ip: string) => ip === '127.0.0.1' || ip === '::1' || lanAddresses().includes(ip);
const remoteScreens = new Map<string, number>();
const plainAddress = (a: string | undefined) => (a ?? '').replace(/^::ffff:/, '');
function screenOf(req: IncomingMessage, url: URL): number {
  const asked = Number(url.searchParams.get('screen'));
  if (Number.isInteger(asked) && asked >= 0 && asked < 8 && url.searchParams.has('screen'))
    return asked;
  const ip = plainAddress(req.socket.remoteAddress);
  if (isLocal(ip)) return 0;
  let n = remoteScreens.get(ip);
  if (n === undefined) remoteScreens.set(ip, (n = remoteScreens.size + 1));
  return n;
}

// ---------- certificate for the phones' secure connection ----------
const CERT_FILE = join(ROOT, '.tools', 'cert.json');
interface StoredCert {
  hosts: string[];
  notAfter: number;
  key: string;
  cert: string;
}

/**
 * Kept between runs: Safari remembers that a phone accepted this certificate, so the
 * "not private" warning only shows once per phone. A new one is made only when the laptop's
 * address changes or it is close to expiring.
 */
async function loadCert(): Promise<StoredCert> {
  const hosts = [...new Set([host, ...lan, '127.0.0.1'])];
  try {
    const c = JSON.parse(await readFile(CERT_FILE, 'utf8')) as StoredCert;
    const fresh = c.notAfter - Date.now() > 30 * 86_400_000;
    if (fresh && hosts.every((h) => c.hosts.includes(h))) return c;
  } catch {
    /* none yet */
  }
  const notAfter = new Date(Date.now() + 800 * 86_400_000);
  const ip = (h: string) => /^[\d.]+$/.test(h);
  const pems = await generateCert([{ name: 'commonName', value: 'Epic Racer' }], {
    keyType: 'ec',
    algorithm: 'sha256',
    notAfterDate: notAfter,
    extensions: [
      { name: 'basicConstraints', cA: false },
      { name: 'keyUsage', digitalSignature: true, keyEncipherment: true },
      { name: 'extKeyUsage', serverAuth: true },
      {
        name: 'subjectAltName',
        altNames: [
          { type: 2, value: 'localhost' },
          ...hosts.map((h) =>
            ip(h) ? { type: 7 as const, ip: h } : { type: 2 as const, value: h },
          ),
        ],
      },
    ],
  });
  const c: StoredCert = { hosts, notAfter: notAfter.getTime(), key: pems.private, cert: pems.cert };
  await mkdir(dirname(CERT_FILE), { recursive: true });
  await writeFile(CERT_FILE, JSON.stringify(c));
  return c;
}

// ---------- static files ----------
const TYPES: Record<string, string> = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json',
  '.png': 'image/png',
  '.glb': 'model/gltf-binary',
  '.ktx2': 'image/ktx2',
  '.wasm': 'application/wasm',
  '.svg': 'image/svg+xml',
  '.ico': 'image/x-icon',
  '.webmanifest': 'application/manifest+json',
};

async function serveFile(res: ServerResponse, dir: string, rel: string): Promise<void> {
  const safe = normalize(rel).replace(/^(\.\.[/\\])+/, '');
  let file = join(dir, safe);
  if (!file.startsWith(dir)) return void res.writeHead(403).end();
  try {
    const s = await stat(file);
    if (s.isDirectory()) file = join(file, 'index.html');
    const body = await readFile(file);
    res.writeHead(200, {
      'content-type': TYPES[extname(file)] ?? 'application/octet-stream',
      'cache-control': 'no-cache',
    });
    res.end(body);
  } catch {
    // SPA fallback to the app's index.html
    try {
      const body = await readFile(join(dir, 'index.html'));
      res.writeHead(200, { 'content-type': TYPES['.html']! });
      res.end(body);
    } catch {
      res.writeHead(404, { 'content-type': 'text/plain' }).end('Not built yet. Run: pnpm build');
    }
  }
}

/** Each screen's phone link (the screen's number rides along) and its QR code. */
const padUrl = (screen: number) => `${controllerUrl}?s=${screen}`;
const qrSvgs = new Map<string, string>();
async function info(screen: number): Promise<ServerInfo> {
  const url = padUrl(screen);
  let qrSvg = qrSvgs.get(url);
  if (!qrSvg) {
    qrSvg = await QRCode.toString(url, {
      type: 'svg',
      margin: 1,
      color: { dark: '#111111', light: '#ffffff' },
    });
    qrSvgs.set(url, qrSvg);
  }
  // Looked up afresh each time: a cable plugged in after the start shows up too.
  const now = lanAddresses();
  return {
    room: ROOM,
    controllerUrl: url,
    qrSvg,
    lanAddresses: now,
    screen,
    screenUrls: now.map((a) => ({
      address: a,
      secure: secureUp ? `https://${a}:${HTTPS_PORT}/` : null,
      plain: `http://${a}:${PORT}/`,
    })),
  };
}

// ---------- updates ----------
// The game's ⚙ Settings → "Check for updates" asks here: GET /api/update checks GitHub for a
// newer version; POST /api/update downloads it, installs and rebuilds (tools/update.mjs), and
// GET /api/update/status follows along. Only the laptop itself, or the screen the game is
// showing on (the Fire TV app, while it's connected as the game host), may do this (never a phone on
// the Wi-Fi). If the update changed this server, it stops afterwards and the launcher starts it
// again on the new version.
interface UpdateJob {
  state: 'idle' | 'running' | 'done' | 'failed';
  step: string;
  error?: string;
  restart?: boolean;
  /** Restarting by itself: only when the launcher started us (it brings us back). */
  autoRestart?: boolean;
  changed?: boolean;
  commit?: string;
}
let job: UpdateJob = { state: 'idle', step: '' };
const updater = () =>
  import(pathToFileURL(join(ROOT, 'tools/update.mjs')).href) as Promise<{
    checkForUpdates(): Promise<unknown>;
    applyUpdate(step: (s: string) => void): Promise<{
      ok: boolean;
      error?: string;
      restart?: boolean;
      changed?: boolean;
      commit?: string;
    }>;
    RESTART_FLAG: string;
  }>;
const fromThisComputer = (req: IncomingMessage) =>
  ['127.0.0.1', '::1', '::ffff:127.0.0.1'].includes(req.socket.remoteAddress ?? '');
/** The laptop, or the device the game window is open on right now (e.g. the Fire TV app). */
const fromGameScreen = (req: IncomingMessage) =>
  fromThisComputer(req) || (!!hostAddress && req.socket.remoteAddress === hostAddress);
const json = (res: ServerResponse, code: number, body: unknown) =>
  void res
    .writeHead(code, { 'content-type': 'application/json', 'cache-control': 'no-store' })
    .end(JSON.stringify(body));

async function handleUpdate(
  req: IncomingMessage,
  res: ServerResponse,
  path: string,
): Promise<void> {
  if (!fromGameScreen(req))
    return json(res, 403, { error: 'Only on the screen showing the game.' });
  if (path === '/api/update/status') return json(res, 200, job);
  if (req.method === 'GET') {
    if (job.state === 'running') return json(res, 200, { git: true, busy: true });
    try {
      return json(res, 200, await (await updater()).checkForUpdates());
    } catch (e) {
      return json(res, 200, { git: false, error: (e as Error).message });
    }
  }
  if (req.method !== 'POST') return json(res, 405, {});
  if (job.state === 'running') return json(res, 200, job);
  job = { state: 'running', step: 'Starting…' };
  json(res, 200, job);
  try {
    const u = await updater();
    const r = await u.applyUpdate((step) => {
      job.step = step;
      console.log(`  [update] ${step}`);
    });
    if (!r.ok) {
      job = { state: 'failed', step: '', error: r.error };
      console.log(`  [update] failed: ${r.error}`);
      return;
    }
    const autoRestart = !!r.restart && process.env.EPIC_LAUNCHER === '1';
    job = {
      state: 'done',
      step: '',
      restart: r.restart,
      autoRestart,
      changed: r.changed,
      commit: r.commit,
    };
    console.log(`  [update] done${r.commit ? `: ${r.commit}` : ''}`);
    if (autoRestart) {
      // Give the game a moment to hear it's done, then hand over to the new version.
      await writeFile(u.RESTART_FLAG, String(Date.now()));
      setTimeout(() => process.exit(0), 1500);
    }
  } catch (e) {
    job = { state: 'failed', step: '', error: (e as Error).message };
  }
}

// ---- Best times: the 5 fastest race times on each track, kept in a file between sessions ----
const TIMES_FILE = join(ROOT, 'saves', 'best-times.json');
let times: BestTimes | null = null;
let saving: Promise<void> = Promise.resolve();
async function loadTimes(): Promise<BestTimes> {
  if (!times) {
    let board: BestTimes = {};
    // This computer's own file, and the copy in the repository (uploaded from here or elsewhere).
    for (const f of [TIMES_FILE, join(ROOT, REPO_TIMES_PATH)]) {
      try {
        board = mergeBestTimes(board, JSON.parse(await readFile(f, 'utf8')));
      } catch {
        // Not there yet.
      }
    }
    times = board;
  }
  return times;
}
/** Write the board to this computer's file (one write at a time, never half a file). */
function saveTimes(): Promise<void> {
  const snapshot = JSON.stringify(times, null, 2);
  saving = saving.then(async () => {
    try {
      await mkdir(dirname(TIMES_FILE), { recursive: true });
      await writeFile(TIMES_FILE + '.tmp', snapshot);
      await rename(TIMES_FILE + '.tmp', TIMES_FILE);
    } catch (e) {
      console.log(`  Couldn't save the best times: ${(e as Error).message}`);
    }
  });
  return saving;
}
const upload = new TimesUpload(
  ROOT,
  () => times ?? {},
  (remote) => {
    const before = boardFile(times ?? {});
    times = mergeBestTimes(times ?? {}, remote);
    if (boardFile(times) !== before) void saveTimes();
  },
);
void loadTimes().then(() => upload.start());
function readBody(req: IncomingMessage, max = 64_000): Promise<string> {
  return new Promise((ok, fail) => {
    let body = '';
    req.on('data', (c: Buffer) => {
      body += c.toString();
      if (body.length > max) (req.destroy(), fail(new Error('too big')));
    });
    req.on('end', () => ok(body));
    req.on('error', fail);
  });
}
/** ⚙ Settings → Best times on GitHub: status, set or remove the token, upload now. */
async function handleUpload(req: IncomingMessage, res: ServerResponse): Promise<void> {
  if (!fromThisComputer(req))
    return json(res, 403, { error: 'Only on the laptop running the game.' });
  if (req.method === 'GET') return json(res, 200, upload.view());
  if (req.method !== 'POST') return json(res, 405, {});
  let body: { token?: string; remove?: boolean; sync?: boolean };
  try {
    body = JSON.parse(await readBody(req, 4000));
  } catch {
    return json(res, 400, { error: 'Bad request.' });
  }
  if (body.remove) return json(res, 200, await upload.removeToken());
  if (typeof body.token === 'string') return json(res, 200, await upload.setToken(body.token));
  await upload.sync();
  return json(res, 200, upload.view());
}

async function handleTimes(req: IncomingMessage, res: ServerResponse): Promise<void> {
  const board = await loadTimes();
  if (req.method === 'GET') return json(res, 200, board);
  if (req.method !== 'POST') return json(res, 405, {});
  const before = boardFile(board);
  try {
    times = mergeBestTimes(board, JSON.parse(await readBody(req)));
  } catch {
    return json(res, 400, { error: 'Bad times.' });
  }
  if (boardFile(times) !== before) {
    await saveTimes();
    upload.changed();
  }
  return json(res, 200, times);
}

async function handle(req: IncomingMessage, res: ServerResponse): Promise<void> {
  const url = new URL(req.url ?? '/', 'http://x');
  if (url.pathname === '/api/times') return handleTimes(req, res);
  if (url.pathname === '/api/times/github') return handleUpload(req, res);
  if (url.pathname === '/api/update' || url.pathname === '/api/update/status')
    return handleUpdate(req, res, url.pathname);
  if (url.pathname === '/api/info') {
    res.writeHead(200, { 'content-type': 'application/json' });
    return void res.end(JSON.stringify(await info(screenOf(req, url))));
  }
  if (url.pathname === '/c') return void res.writeHead(302, { location: '/c/' }).end();
  if (url.pathname.startsWith('/c/')) return serveFile(res, PAD_DIR, url.pathname.slice(3));
  return serveFile(res, GAME_DIR, url.pathname.slice(1));
}
const server = createServer(handle);

// ---------- websocket relay ----------
interface PadConn {
  slot: number;
  playerId: string;
  name: string;
  /** The screen (laptop) whose QR code the phone scanned. */
  screen: number;
  ws: WebSocket | null;
  lostAt: number;
}

/** The game page of each screen (0 = this computer's, or the TV showing its game). */
const hosts = new Map<number, WebSocket>();
/** Where the main screen's game window is connected from (the laptop itself, or a TV). */
let hostAddress: string | null = null;
const pads = new Map<number, PadConn>();

function sendHost(screen: number, m: ServerToHost): void {
  const ws = hosts.get(screen);
  if (ws?.readyState === 1) ws.send(JSON.stringify(m));
}
/** Tell every screen which screens are connected. */
function announceScreens(): void {
  const screens = [...hosts.keys()].sort((a, b) => a - b);
  for (const you of screens) sendHost(you, { t: 'screens', you, screens });
}

function freeSlot(playerId: string): number {
  for (const [slot, p] of pads) if (p.playerId === playerId) return slot; // reconnect
  const now = Date.now();
  for (const [slot, p] of pads) if (!p.ws && now - p.lostAt > RECONNECT_GRACE_MS) pads.delete(slot);
  for (let s = 0; s < MAX_PADS; s++) if (!pads.has(s)) return s;
  return -1;
}

// One relay shared by the plain server (the laptop's game page) and the secure one (phones).
const wss = new WebSocketServer({ noServer: true });
function onUpgrade(req: IncomingMessage, socket: Duplex, head: Buffer): void {
  if (new URL(req.url ?? '', 'http://x').pathname !== WS_PATH) return void socket.destroy();
  wss.handleUpgrade(req, socket, head, (ws) => wss.emit('connection', ws, req));
}
server.on('upgrade', onUpgrade);
wss.on('connection', (ws, req) => {
  const url = new URL(req.url ?? '', 'http://x');
  const role = url.searchParams.get('role');
  if (role === 'host') {
    const screen = screenOf(req, url);
    hosts.get(screen)?.close(4000, 'replaced by a new game window');
    hosts.set(screen, ws);
    if (screen === 0) hostAddress = req.socket.remoteAddress ?? null;
    const where = screen ? `screen ${screen + 1} (${plainAddress(req.socket.remoteAddress)})` : '';
    console.log(`[host] game window connected ${where}`);
    for (const p of pads.values())
      if (p.ws && p.screen === screen)
        sendHost(screen, { t: 'padJoined', slot: p.slot, playerId: p.playerId, name: p.name });
    announceScreens();
    ws.on('message', (data: RawData, isBinary) => {
      if (isBinary) {
        // A race input frame for the other screens: pass it on as it is.
        const bytes = data instanceof Buffer ? data : Buffer.from(data as ArrayBuffer);
        if (bytes[0] !== LINK_TAG) return;
        for (const [s, other] of hosts)
          if (s !== screen && other.readyState === 1) other.send(bytes, { binary: true });
        return;
      }
      try {
        const m = JSON.parse(String(data)) as HostToServer;
        if (m.t === 'toPad') {
          const p = pads.get(m.slot);
          if (p?.ws?.readyState === 1) p.ws.send(JSON.stringify(m.msg));
        } else if (m.t === 'link') {
          for (const s of hosts.keys())
            if (s !== screen && (m.to === undefined || m.to === s))
              sendHost(s, { t: 'link', from: screen, msg: m.msg });
        }
      } catch {
        /* ignore malformed */
      }
    });
    ws.on('close', () => {
      if (hosts.get(screen) !== ws) return;
      hosts.delete(screen);
      if (screen === 0) hostAddress = null;
      console.log(`[host] game window disconnected ${where}`);
      announceScreens();
    });
    return;
  }
  const padScreen = Math.max(0, Math.min(7, Number(url.searchParams.get('screen')) || 0));

  // Phone controller.
  let me: PadConn | null = null;
  ws.on('message', (data: RawData, isBinary) => {
    if (isBinary) {
      const hostWs = me && hosts.get(me.screen);
      if (!me || !hostWs || hostWs.readyState !== 1) return;
      const frame =
        data instanceof Buffer ? new Uint8Array(data) : new Uint8Array(data as ArrayBuffer);
      hostWs.send(prefixSlot(me.slot, frame));
      return;
    }
    let m: PadToHost;
    try {
      m = JSON.parse(String(data)) as PadToHost;
    } catch {
      return;
    }
    if (m.t === 'hello') {
      const slot = freeSlot(m.playerId);
      if (slot < 0) return void ws.close(4001, 'room full');
      const name = String(m.name).slice(0, 12) || 'Player';
      const prev = pads.get(slot);
      if (prev?.ws && prev.ws !== ws) prev.ws.close(4002, 'opened elsewhere');
      // A phone that scanned the other laptop's code this time leaves the old one.
      if (prev && prev.screen !== padScreen) sendHost(prev.screen, { t: 'padLeft', slot });
      me = { slot, playerId: m.playerId, name, screen: padScreen, ws, lostAt: 0 };
      pads.set(slot, me);
      const on = padScreen ? ` on screen ${padScreen + 1}` : '';
      console.log(`[pad] ${name} joined in slot ${slot}${on}`);
      sendHost(padScreen, { t: 'padJoined', slot, playerId: m.playerId, name });
      return;
    }
    if (me) sendHost(me.screen, { t: 'padMsg', slot: me.slot, msg: m });
  });
  ws.on('close', () => {
    if (!me || pads.get(me.slot) !== me) return;
    me.ws = null;
    me.lostAt = Date.now();
    console.log(`[pad] ${me.name} disconnected`);
    sendHost(me.screen, { t: 'padLeft', slot: me.slot });
  });
});

async function startSecure(): Promise<void> {
  try {
    const { key, cert } = await loadCert();
    const secure = createHttpsServer({ key, cert }, handle);
    secure.on('upgrade', onUpgrade);
    await new Promise<void>((ok, fail) => {
      secure.once('error', fail);
      secure.listen(HTTPS_PORT, '0.0.0.0', ok);
    });
    controllerUrl = `https://${host}:${HTTPS_PORT}/c/`;
    secureUp = true;
  } catch (e) {
    console.log(`  (Secure phone link unavailable, tilt steering is off: ${(e as Error).message})`);
  }
}

await startSecure(); // before the plain server, so the QR code never shows the old link
server.listen(PORT, '0.0.0.0', async () => {
  const term = await QRCode.toString(controllerUrl, { type: 'terminal', small: true });
  console.log(`\n  EPIC RACER is running.\n`);
  console.log(`  1. On the laptop connected to the TV, open:  http://localhost:${PORT}/`);
  console.log(`  2. Phones join at:                           ${controllerUrl}   (room ${ROOM})\n`);
  console.log(term);
  if (controllerUrl !== plainControllerUrl) {
    console.log(
      `  The first time a phone opens the link, Safari says "This Connection Is Not Private".`,
    );
    console.log(
      `  That's this game's own certificate: tap Show Details, then "visit this website".`,
    );
    console.log(
      `  (Without the warning: ${plainControllerUrl}, but tilt steering needs the secure link.)\n`,
    );
  }
  if (lan.length > 1) console.log(`  Other addresses: ${lan.slice(1).join(', ')}\n`);
  const second = secureUp ? `https://${host}:${HTTPS_PORT}/` : `http://${host}:${PORT}/`;
  console.log(`  8-Player Local: turn it on in the game's Settings, then on the second laptop`);
  console.log(`  open ${second} in Chrome (same Wi-Fi, or a network cable).\n`);
});
