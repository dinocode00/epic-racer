# Epic Racer

A free, home-built couch-multiplayer kart racer. Race movie vehicles (Pod Racer, Batmobile,
Nazgûl rider) through movie scenes on a TV, using iPhones or Xbox controllers as pads.

See [docs/PLAN.md](docs/PLAN.md) for the full design, and [docs/screens](docs/screens) for
renders from the latest build.

## Play it

### At home with phones (the full setup)

**One-time:** get the game folder onto the computer that drives the TV. Either download it
from GitHub (on the `claude/keen-curie-e7kh6o` branch: **Code → Download ZIP**, then unzip),
or clone it so the launcher can fetch updates by itself:

```sh
git clone -b claude/keen-curie-e7kh6o https://github.com/dinocode00/epic-racer.git
```

**Every time:** double-click the launcher in the folder:

- **Mac:** `Start Epic Racer.command` (the first time, right-click it → **Open** → **Open**,
  because macOS asks about files downloaded from the internet)
- **Windows:** `Start Epic Racer.bat` (if SmartScreen warns, choose **More info → Run anyway**)
- **Linux:** `start-epic-racer.sh`

The launcher installs Node.js privately inside the folder if it isn't already on the computer
(no admin rights needed), fetches the latest version (for a cloned folder), installs and
builds only when something changed, starts the game and opens it in your browser. The first
run takes a few minutes; after that it starts in seconds. Keep its window open while you
play (it shows the QR code for phones); close it to stop the game.

**New version while it's running?** In the game on that computer, open **⚙ Settings → Game
updates** and press **Check now**, then **Install**: it downloads the update, rebuilds and
reloads the game (restarting the server by itself if it needs to). No need to close anything.
This works in a cloned folder only, and only from the computer running the game.

Prefer a terminal? `pnpm install` then `pnpm start` does the same with Node 22+ installed.

1. On the computer, open `http://localhost:4000` and go fullscreen (F11). Mirror or cast
   that screen to the TV (HDMI, AirPlay, Chromecast tab cast…).
2. Each player scans the QR code with their iPhone (same Wi-Fi), types a name and picks a
   ride. Xbox controllers join with **A**, the keyboard with **Enter** / **Space**.
   Pad and keyboard players can rename themselves (up to 10 letters): press **Up** (↑ / W /
   stick or D-pad up) or click **✎** by their name, and type on the keyboard that opens in
   their own card, all at the same time if they like. The name is remembered for that
   controller next time.
3. When everyone is **Ready** the race starts. 2 players split the screen top/bottom,
   3-4 players get quarters. Drive near another player and their name flickers faintly over
   their vehicle, so you can tell who's who (the AI racers have none).

If phones can't reach the URL, check they're on the same Wi-Fi and that the computer's
firewall allows Node on port 4000.

### 8-Player Local (two laptops, 8 players)

Two laptops in the same room race **one race together**: up to 4 players on each, 8 in all.
Each laptop shows split screens for its own players, and every racer is on both tracks.

1. Start the game on one laptop as usual. That's the **main laptop**: it picks the track,
   laps, AI racers and tournament.
2. In its lobby open **⚙ Settings** and turn **8-Player Local** on. The lobby then shows the
   address for the second laptop.
3. On the second laptop (same Wi-Fi, or a network cable) open that address in Chrome, Edge or
   Safari, e.g. `https://192.168.1.20:4001`. Nothing to install. Accept the certificate
   warning the first time (the secure address lets the browser use Xbox controllers there).
4. Check the status light, in the lobby under the QR code and on the 8-Player Local row in
   **⚙ Settings**: green **LAPTOP 2 CONNECTED** (on the second laptop, **CONNECTED TO LAPTOP
   1**) means the two are linked and ready for up to 8 players, and it shows how many have
   joined on each and how quick the connection is. Blinking amber **WAITING FOR LAPTOP 2**
   shows the address to open, and says so if the second laptop drops out. Both lobbies then
   show eight places: a row for each laptop.
5. Each laptop has its own QR code: phones join the laptop whose code they scan. Xbox pads
   and keyboards join the laptop they're plugged into.
6. To rearrange the players, click the buttons along the bottom of a player's card (from either
   laptop): **‹** and **›** move them earlier or later (their place in the split screen and on
   the starting grid), and **⇄ TO LAPTOP 2** (or **TO LAPTOP 1**) shows them on the other
   laptop's screen instead. Their phone, pad or keys keep working from where they joined, and
   the card says "controls on laptop N". Any mix works, down to one player on each laptop for
   a quick test. Ready up on both and the race starts on both.

There's no input delay on either laptop: each one runs the whole race itself, and only button
presses travel between them. The other laptop's karts are predicted and put right the moment
their real presses arrive (a few milliseconds over a cable, a few hundredths of a second over
Wi-Fi). Twice a second the laptops compare a fingerprint of the race, and the main laptop
repairs the other if they ever disagree. Pausing, results, best times and tournaments are
shared. The Fire TV app's **Play with phones** is always the main screen, so it can't be the
second laptop.

**Cable (optional, smoothest):** a regular Ethernet patch cable (Cat 5e or Cat 6, RJ45
plugs), plus a USB-C to Ethernet adapter for a laptop without a network port. Either plug
both laptops into the router, or run one cable straight between them (no crossover cable
needed) and open the main laptop's `169.254…` address on the second one, keeping the main
laptop on Wi-Fi for the phones. **Settings → How 8-Player Local works** (I, or Y on a pad)
has the full guide with this laptop's own addresses.

### Couch mode (no server)

Any static copy of `apps/game/dist` (e.g. the hosted build) runs without the server: the
lobby switches to **couch mode** for the keyboard (up to two players) and Xbox controllers.
Phones need the home setup above.

### On a Fire TV (or any Android TV)

The Fire TV app (`firetv/`) opens on a menu with two ways to play:

- **Play**: the copy of the game GitHub publishes online, rebuilt on every push, so it's
  always the newest version. No computer needed. Xbox controllers paired to the Fire TV (up to 4) or the remote (arrows drive, middle button = Enter).
- **Play with phones**: finds Epic Racer running on a computer on the same Wi-Fi and shows its
  game on the TV. Phones join the computer as usual. The computer keeps the game up to date,
  and **⚙ Settings → Game updates** works from the TV too.

On the remote, **Back** returns to the menu (Back again closes the app) and **≡** pauses.

The menu's **Graphics** choice is **Light** to start with: smaller textures, no shadows, glow or
roadside grass, and a new scene gets its graphics ready a little per frame instead of all in
one go (the lobby's scenery appears over its first moments; a race shows **Getting the race
ready… %** before its countdown), because a Fire TV has far less memory and graphics power than
a computer (computers keep full graphics). **Full** looks sharper but may be too much for the TV. The loading screen
shows what the game is doing; if it ever closes, the app says why on the menu next time.

**One-time GitHub setup** (the repo owner): in the repo's **Settings → Pages → Build and
deployment**, set **Source** to **GitHub Actions**. Every push to the default branch then
publishes the game at `https://dinocode00.github.io/epic-racer/` and the app at
`https://dinocode00.github.io/epic-racer/tv.apk` (`.github/workflows/fire-tv.yml`).

**Install on the Fire TV** (one time; it isn't in Amazon's store, so it's sideloaded):

1. Search for and install **Downloader** (by AFTVnews) from the Fire TV's app store.
2. **Settings → My Fire TV → Developer options → Install unknown apps → Downloader: ON.**
   No **Developer options**? Go to **Settings → My Fire TV → About**, click the device name 7
   times, then go back.
3. Open Downloader, type `dinocode00.github.io/epic-racer/tv.apk`, **Go**, then **Install**.
   Afterwards, delete the downloaded file when it offers.
4. Pair controllers in **Settings → Controllers & Bluetooth Devices → Game Controllers**.

Epic Racer then appears under **Your Apps & Channels** (move it to the home row if you like).

**Updates:** the game itself is always the newest (it loads from GitHub each time). When the
app around it changes, its menu shows **⬆ Update the app**: press it, then **Install** on the
screen Android shows. The first time, Android asks to allow Epic Racer to install apps (turn it
on, press Back, and it carries on). No Downloader and no uninstalling; your settings stay. (An
app from before version 1.1 has no update button: install 1.1 over it once with step 3.)

## Controls

| Action                     | Keyboard (solo) | Keyboard P1 / P2 (shared) | Xbox controller    | Phone                 |
| -------------------------- | --------------- | ------------------------- | ------------------ | --------------------- |
| Join / ready               | Enter           | Enter / Space             | A                  | READY                 |
| Change ride (lobby)        | ← →             | ← → / A D                 | Stick / D-pad      | Tap a ride            |
| Rename (lobby)             | ↑               | ↑ / W                     | Stick / D-pad up   | Tap your name (✎)     |
| Change track (lobby)       | T               | T                         | LB / RB            | ◀ ▶                   |
| Map tour (lobby)           | M               | M                         | X                  | —                     |
| Tournament on/off (lobby)  | G               | G                         | View               | —                     |
| Race settings (lobby)      | O               | O                         | Menu               | —                     |
| Steer                      | ← → or A D      | ← → / A D                 | Left stick / D-pad | Drag on the left half |
| Accelerate                 | ↑ or W          | ↑ / W                     | RT                 | GAS                   |
| Brake / reverse            | ↓ or S          | ↓ / S                     | LT                 | BRAKE                 |
| Drift (hold while turning) | Space / Shift   | Right Shift / Left Shift  | A / RB             | DRIFT                 |
| Use item (hold to trail)   | E / Ctrl        | . or Right Ctrl / E       | X or LB            | ITEM                  |
| Look back                  | C               | , / C                     | Y                  | —                     |
| Leave (lobby)              | Backspace       | Backspace / Q             | B                  | —                     |
| Toggle Retro look          | F2              | F2                        | —                  | —                     |

Racing tips:

- **Drift**: hold drift through a corner; the sparks go blue → orange → purple, and letting
  go fires a mini-turbo. At full speed the tightest corners need a drift or a lift.
- **Slipstream**: tuck in close behind another racer; the SLIPSTREAM meter fills and fires
  a boost.
- **Bump**: ram someone from behind and they wobble and slide sideways with barely any
  steering for a moment.
- **Hazards** that spin you (riders, falling rock, boulders) cost you speed and control for
  about a second, but you come out still facing the right way.
- **Start boost**: press GAS when the countdown shows **1** (not earlier).
- **Items**: drive through the glowing boxes. Tap ITEM to use what you get. Hold ITEM with
  arrows, a firework or caltrops to trail it behind you as a shield, then let go to fire;
  hold BRAKE (or look back) as you let go to fire backwards.
- **Specials**: often a box gives your vehicle's own ability: the Nazgûl's Morgul
  Charge (a blade that cuts racers alongside), the Pod Racer's Flame Vent (scorches anyone
  behind), the Batmissile (ram straight through), the Mach 5's Auto-Jacks + robot bird,
  Kirk & Pam's Love Burst (pinky-red sparks and hearts that stop every racer close by), and
  the '60s VW Drift Bug's Monster Bug (4 times the size and faster, flattening anyone it
  drives over).
- **Great Eagle / Angel Wings** (the back of the field gets it): carried up the road, safe from
  everything, and set down just in front of the racer ahead of you. From 2nd it only takes
  you up right behind the leader.

## Best times

The 10 fastest race times on each track (for each number of laps) are kept between sessions.
Only real players count: never the AI racers, nor a player's kart the computer drove for part
of the race (a phone that dropped out, demo mode). They show on the results screen after every
race (new ones marked **NEW!**), and the lobby shows the track's record. The laptop's server
saves them in `saves/best-times.json` in the game folder; a copy is kept in the browser too.

### Uploading them to GitHub

The laptop can also upload the board to this repository (`records/best-times.json`) after
every race. Set it up once:

1. On GitHub: your picture → **Settings** → **Developer settings** → **Personal access tokens**
   → **Fine-grained tokens** → **Generate new token**.
2. Name it (say "Epic Racer laptop") and pick the longest expiration offered.
3. **Repository access**: **Only select repositories** → `dinocode00/epic-racer`.
4. **Permissions** → **Repository permissions** → **Contents**: **Read and write**.
5. **Generate token** and copy it.
6. In the game on the laptop: **⚙ Settings → Best times on GitHub** → **Set up**, paste it, OK.

The token is saved on the laptop only (`.tools/github-token`, never uploaded). From then on
the row shows when the board was last uploaded, and **Upload now** sends it straight away.
Offline? It tries again every few minutes. When the token expires, the row says so: press it,
remove the old token, and set up a new one. Times already on GitHub (say, from another
computer) are merged in, and uploaded times don't count as game updates.

## Developer URL options

`?players=1..4` · `?demo=1` (autopilot) · `?t=20` (skip ahead) · `?look=retro` ·
`?vehicles=pod,bat,nazgul,mach5` · `?scene=showroom` · `?fixed=1` (deterministic frames) ·
`?screen=1` (open as the second 8-Player Local screen, e.g. a second window on one computer) ·
`?draw=0` (draw nothing, for tests without a GPU)

End-to-end tests (with `pnpm start` running): `pnpm e2e` (phones drive karts),
`pnpm e2e:link` (two screens race one 8-Player Local race and must agree step for step),
`pnpm e2e:names` (four players type their names at once), and
`pnpm e2e:graphics` (the picture must come back after the browser loses the graphics chip).

## Layout

```
apps/game        Three.js host: renders to the TV, runs the race
apps/controller  Phone controller page
apps/server      Local server: serves pages, relays phone input, QR code
packages/sim     Pure, deterministic race simulation (unit tested)
packages/shared  Protocol and data types
firetv           Fire TV / Android TV app (Java, Gradle): the game in a full-screen web view
```
