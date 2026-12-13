[![make.fun](https://make.fun/badge/best-maze-game-20261212-1200.svg)](https://make.fun/bounty/best-maze-game-20261212-1200)
[![rank](https://make.fun/badge/best-maze-game-20261212-1200/3dyulun/maze-game-02/rank.svg)](https://make.fun/bounty/best-maze-game-20261212-1200)
[![reward](https://make.fun/badge/best-maze-game-20261212-1200/3dyulun/maze-game-02/reward.svg)](https://make.fun/bounty/best-maze-game-20261212-1200)

# Lantern Labyrinth — The Gloaming Vault

Guide the lantern keeper through a new procedural maze on every level. Made for the
[best maze game bounty](https://make.fun/bounty/best-maze-game-20261212-1200).

## How it plays

- **The way out is locked.** The glowing EXIT portal is marked from the first second,
  but it needs the **golden key**, hidden on the longest detour in the maze. Key first,
  exit second, and the objective panel always says which. A dotted **lantern trail**
  of light runs from the keeper to the current objective, gold for the key and green
  for the open exit, rerouting around shut moon gates as they turn.
- **Moon gates turn on a cycle.** Portcullis gates guard the shortcut passages and
  slam shut on a nine-second cycle, blocking keeper and hounds alike. The crescent
  medallion counts the state down: teal open, amber warning, red shut. Wait for a
  gate, take the long way round, or slip through in the amber warning to **thread**
  it for +75. A gate never slams on anyone standing in its doorway, and a shut gate
  is a wall a hunting hound has to route around, so timing one can save your life.
  The map marks every gate as a diamond in its state colour.
- **Moon rifts teleport you.** A pair of swirling violet portals sits on opposite
  sides of the vault, off the obvious key route. Step into one and you emerge from
  its twin for +25, briefly untouchable; shadow hounds cannot follow, so a rift
  breaks a chase and shortcuts the long way round, if you dare where it drops you.
  A rift needs a short cooldown and only re-arms once you step clear of the portal,
  so it never bounces you straight back. The map marks both rifts as violet rings.
- **A map that fills as you go.** The sidebar map lights up every corridor your lantern
  has revealed, tracks your explored percentage, and marks the key, the exit and the
  hounds. Unexplored cells stay dark on the map even though the maze itself stays readable.
- **A run that is timed and counted.** Score, countdown clock, level, move counter, map
  percentage and hearts sit in the HUD. Finishing fast, gathering every ember gem and
  exploring more of the map all pay bonuses on the escape report.
- **Shadow hounds hunt by pathfinding.** They chase through the corridors, wraiths lurk
  until you are close, and a wrong turn into a dead end costs a heart. Grab a **star** to
  flare the lantern: hounds flee for 8 seconds and touching one banishes it for +200.
- **Tools change the route.** Ember gems reward detours with combo scoring, time crystals
  add 12 seconds, hearts appear on even levels, and a dash (Space) breaks a chase.
- **Levels deepen.** Each vault is larger, braided with more escape loops, and patrolled
  by more and faster hounds.

## Controls

WASD or arrow keys move, click any cell to walk there along the shortest safe route,
Space dashes, P pauses, R restarts, M mutes. On touch screens, tap a cell to walk
there or swipe to dash that way.

## Run it

Static files, no build step, no network requests. Serve `game/` with any static server
and open `index.html` in desktop Chrome. Sound is synthesised with WebAudio.

## Files

- `main.ts` — hands the entry in: copies `game/` and `screenshots/` and writes
  `dossier.json` with the vendored make.fun library.
- `game/index.html` — the page; `game/src/` is the game, one job per file:
  `main.js` (boot, loop, screen flow), `world.js` (rules and state: levels, key and
  locked exit, moon gates and their cycle, moon rift portals, gems, hounds, flare,
  dash, timer, score),
  `maze.js` (procedural generation, braiding, BFS distances and paths, gate-aware
  passability), `render.js` (maze, keeper, hounds, pickups, exit portal, moon gates and
  rifts, the lantern trail, HUD and the filling sidebar map), `input.js` (keyboard, click-to-walk, touch),
  `particles.js` (sparkles, bursts, floating score), `audio.js` (synth sound),
  `shots.js` (screenshot staging and the autopilot play-test), `config.js` (layout,
  palette, difficulty, gate timing), `random.js` (seeded RNG).
- `screenshots/` — four real renders of the game (cover first).
- `vendor/makefun-game.ts` — the kit's library, unchanged.
