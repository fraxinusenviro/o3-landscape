# OZONE games

Games played in the worlds of OZONE Landscape (docs/ARCHITECTURE.md, "How a game stands on the layers"). The **landscape editor** (the site root) is where levels are made; each
**game runs as a web app of its own**, and the **game browser** lists them.

```
games/
  index.html                 the game browser: every game in index.json, each opening on its own page
  relief.js                  the browser's background: high ground in mist, one fragment shader
  index.json                 the list of games (id, name, page, blurb, tags, levels)
  levelkit.js                the level format and its loader (OzoneLevel, OzoneLevelUI), shared by every game
  pause.js                   pause and the way out (OzonePause.attach({ pause, resume, restart }) on start, detach() when the round ends)
  games.css                  the pause panel, and one quiet look for every game's cards and banners (loaded after each game's own CSS)
  stick.js                   the touch stick every game moves with (OzoneStick.show(true) on start, show(false) on quit)
  stage.js                   for a game on an island or a city: the few globals the shared scripts expect of a page without Studio
                             (<script src="games/stage.js" data-game="<id>">, loaded first)
  nursery.js                 for the same games: the trees' pictures and models (window.OzoneNursery, a promise)
  botanyblast/
    index.html               the game's own page: GENERATED from ../../index.html by tools/build-game-page.mjs
    manifest.webmanifest     its installable-app manifest (start_url and scope: this folder)
    botany.js, botany.css    the game
    logo.webp                its logo: the page's splash, the level menu, the start card and the game browser
    species.json, SOURCES.md its data and where it came from
    levels/
      index.json             the published levels, in the order they are offered
      level-1.o3level        a level (gzipped JSON)
  acornalley/
    index.html, manifest.webmanifest, acorn.js, acorn.css, logo.webp
    levels/index.json        Level 1 is ../../botanyblast/levels/level-1.o3level, shared rather than copied
  deadfall/                  an island gone to ruin, not a level: its page is NOT generated (as Pigeon City's; see below)
    rules.js                 the dead, weapons, the pack, scoring, standing, the missions' steps (pure; test/deadfall.test.js)
    story.js                 the backstory, the two other groups, the seven missions, the radio
    world.js                 which island a number is, and where everything stands on it (pure)
    actors.js                the dead and the others for a moment; what a shot strikes (pure)
    shapes.js, map.js        what the game builds on the island; the corner chart and the map
    play.js                  the game in the explorer's island (islandflight.js `play` hooks)
    viewmodel.js             the arms and weapons before the eye, and how they move (drawn by ../hands.js)
    viewmodel.html           a bench for them, without the island: poses, actions, light; ?sheet for one still of all
    deadfall.js, deadfall.css   the lobby and the page (on ../stage.js and ../nursery.js)
    sky.js                   the animated sky behind its logo and lobby (standalone WebGL)
    index.html, manifest.webmanifest, logo.webp, levels/index.json, SOURCES.md
  pigeoncity/                generated cities, not a level: its page is NOT generated (see below)
    index.html               written by hand: the splash, the lobby, and the scripts of the city's part of the engine
    (../stage.js, ../nursery.js: what that part expects of app.js, shared with Deadfall since 4.0)
    score.js                 the points (pure; test/pigeoncity.test.js)
    world.js                 the story's one city: its numbers, districts, street names, sites, ways; and what is walked (pure)
    story.js                 all the words: people, missions, things, clues, endings (data only)
    quest.js                 runs missions, talk and puzzles; the random city's jobs (pure)
    models.js                reads art/models.bin, Codex's models as tools/pack-pigeon.py packs them
    shapes.js                shrines, robed figures, the pigeon and the things, as meshes made in code
    atlas.js                 the small map and the large one
    explore.js               in at the doors that open and down below, and out again (rooms: ../../places.js, indoors.js, interiors.js, underworld.js; test/pigeonplaces.test.js)
    wardrobe.js, garage.js   what a character and a vehicle can be made of (pure); workshop.js the two editors, off the lobby
    save.js                  saved games: autosaves, slots, files (pure over a storage)
    chase.js                 the wardens and those who follow: when they come, how they look for you (pure; test/pigeonanswer.test.js)
    strange.js               what happens as resonance goes up, and when (pure)
    answer.js                shows what those two decide
    mayhem.js                one's fists and the six powers (test/pigeonmayhem.test.js)
    elements.js              the weather over the city and fire in it (4.7; ../../weather.js, ../../fire.js; test/weather.test.js, test/fire.test.js)
    pets.js                  the animals that come along, and what each is good for (test/pigeonpets.test.js; their bodies: beastmodels.js in the root)
    extras.js, extras.css    what is in one's pockets (4.7): a paper aeroplane, a rocket, busking, a wave, a dance, a camera, the Evening Coo, nine cats in hats (test/extras.test.js)
    compass.js               the compass along the top: what is on it and how it is drawn (test/pigeoncompass.test.js)
    track.js                 the raceway hidden outside every city: where it goes, its road and what stands there, laps, the pigeons' pace (pure; test/pigeonrace.test.js)
    racing.js                race mode: what the raceway does to the screen and to the rest of the game
    photo.js                 the old photographs, with the player's own figure in them (no GL; made when first looked at)
    art/                     Codex's plates, objects and models, with CREDITS.md
    play.js                  puts all of that into the city: guards, marks, panels, the casebook
    pigeon.js, pigeon.css    the lobby, the random city, and the score on the screen
                             (tests: test/pigeonstory.test.js plays the whole story; what pictures and models are wanted: docs/PIGEON_CITY_ASSETS.md)
    splash.webp, logo.webp   the picture and the logo; rides.webp the vehicles
    icon.svg, icon-*.png     the pigeon in the cone: the tab's icon (svg, 48), the home screen's (180, 192, 512), and with room to be cut round (maskable)
    levels/index.json        empty: its cities are generated
```

## A game's own page

`games/<id>/index.html` is the explorer's page with a `<base href="../../">` — so every script, style, texture and the
service worker are the shared ones, nothing is copied — and a flag (`window.OZONE_GAME`, `html[data-kiosk]`) that makes the
engine that game alone. Its loading splash shows the game's logo, with "Powered by OZONE Terrain & Vegetation Engine" in
small print at its foot, and no data-source or company tags; while a level is played the top bar names the level and its
place. The editing surfaces (ribbon, docks, Workspace, Open area, panels, level export) are never shown,
the launcher opens on the game's levels with no Design choice, and a finished or abandoned game comes back to its levels.
It is **generated**: after any change to the root `index.html`, run `node tools/build-game-page.mjs`
(`test/gamePage.test.js` fails until the pages are in step). Levels still render roads, earthworks and painting, so the
whole engine is loaded; only its editing is hidden.

**Pigeon City and Deadfall are the exceptions.** They need the city and none of the editor, so `games/pigeoncity/index.html`
and `games/deadfall/index.html` are kept by hand.
A script the city comes to need must be added there and in `sw.js`; `test/pigeoncity.test.js` and `test/deadfall.test.js` check what they can.
Their `data-version` must be that of `version.js`: a page that finds another engine beside it throws the old copies away and reloads once.

**Updates** (`games/update.js`): a new game's page loads it after `version.js` and puts `<button class="oz-update og" type="button" hidden>Update available</button>`
in its lobby, `OzoneGameUpdate.button(document)` in its menu and the class `oz-due` on what opens the menu. `test/gameupdate.test.js` checks every game for it.

## Levels

A **level** is a designed square: its terrain (the elevation, the canopy heights, mapped water), the GIS layers trimmed
to it, the design (earthworks, roads, paint, grass, pins), the vegetation mode, the sky and time of day, placed models, a
start view, and the game's settings (mode, minutes, plant count, fixed or new placements). It is played with **no
elevation or GIS service calls**. Format: `games/levelkit.js` (`ozone-game-level`, version 1; grids quantised to 16 bits,
about 1.5 MB for a 1 km square).

**To make one:** open the square in the editor, design it, then **Navigate ▸ Game ▸ Export as game level…** (Move ▸ Game
outside the Studio). Choose the game, the name and the settings; *Export level* downloads `<id>.o3level`; *Play it now*
tries it at once.

**To publish it:** put the file in `games/<game>/levels/` and add its line (the dialog shows it, with a Copy button) to
`games/<game>/levels/index.json`:

```json
{ "id": "level-2", "name": "Level 2", "file": "level-2.o3level", "size": 1000, "place": "Halifax, Nova Scotia", "about": "…" }
```

**A published level is public.** The export never puts the project's own details (client, number, location, author,
notes), its named area or its link to an OZONE GIS project in a level. The project's own data layers (an imported file,
an OZONE GIS layer) are left out as well unless the dialog's box is ticked; the line it shows then carries
`"ownData": true`, which is the author saying those layers may be public. `node tools/check-levels.mjs` (run by the
tests and before the site is built) refuses a level file in a `levels/` folder that no `index.json` lists, a level
carrying any of the above, and own data without that word on its line.

A game's own page offers only its published levels. The editor's game menu also offers a **Random square** and
**Open a level file**, which plays a level without publishing it.

**One level, several games.** An entry's `file` is read from the game's own `levels/` folder, so a game can play
another game's level without a second copy: `"file": "../../botanyblast/levels/level-1.o3level"`. The level still
names the game it was made for; each game reads what it needs from it (Acorn Alley needs its roads).

## A new game

1. A folder `games/<id>/` with the game's code, `levels/index.json` and `logo.webp` (its logo, on a transparent
   background; `splash: 'light'` or `'dark'` in `tools/build-game-page.mjs` picks the ground the splash shows it on).
2. A row in `games/index.json` (the browser), in `launch.js` (`GAMES`) and in `tools/build-game-page.mjs` (`GAMES`), then
   `node tools/build-game-page.mjs`.
3. Its page, manifest, code and levels list in `sw.js` (`ASSETS`), so it works offline.
4. Its script and stylesheet in the root `index.html`; its drawing hook called from `draw()` in `app.js` (as
   `drawBotany` and `drawAcorn` are); its start card opened from `started()` in `launch.js` and closed in `leave()`.
