# The application: Home, the picker, versions and deployment

Part of the OZONE Landscape guide ([all documents](../../README.md#documents)).

## Version and updates

The splash and the status bar show the running build's version (`version.js`). When a newer build has been published
— the page asks the server for `version.js`, uncached, at start, every 20 minutes and when the tab is shown again — an
**UPDATE AVAILABLE** button appears at the top; clicking it drops the app's cached files and reloads. Projects, pins, paint and
edits kept in this browser are not touched. The GitHub Pages deploy stamps each build with its date and commit, so every
deploy is a new build; raise the number in `version.js` for a release. The games have the same button (`games/update.js`).

## The start screen (`startscreen.js`)

*Since 1.79 this picker is opened from Home (above), inside an environment: Studio's New Project shows it as described
here; Island and Planet show their own pane alone; its Library tab opens the Asset Library.*

The start screen has a bar across its top: **Start · Projects · Library · Settings**. It opens on **Start**.

- **Start** is where a project begins. Down the left: **＋ NEW PROJECT**, **Open project** (the Projects view) and
  **Import** (an OZONE project file, or an elevation file: a GeoTIFF or an ESRI ASCII grid); then the **recent projects**,
  grouped as real terrain, generated worlds and planet squares, with chips to show one kind (each row's **…** opens,
  renames or removes it); then **templates** (a maritime island, a granite coast, a highland island, a lowland island, a
  dry planet, a wet planet: each sets up its pane with a new seed, to be changed and generated); and the demonstration
  terrain. On the right are the three **sources**, each with a picture: real terrain (the map), the **Island Creator** (an
  island: its type, size, coast, forest and settlement, and **OPEN STUDIO SQUARE**; see `ISLANDS.md`), and a planet (its settings in five tabs,
  **World · Geology · Climate · Hydrology · Ecology**, the Ecology tab with a ring of the land's cover by biome, and
  **GENERATE PLANET**).
- **Projects** lists every project saved in this browser, with its picture and when it was last worked on, and every area
  in the list that has no project yet, as one grid: search it by name, show one kind, open a project, save it as a file,
  rename it or delete it (a project that is open cannot be deleted).
- **Library** shows the scanned models the explorer draws in place of its own plants and stones (`library/index.json`), by role.
- **Settings** holds the switches kept in this browser: terrain detail by distance, the surrounding country, detailed
  plants on planets and high-quality planet drawing (each the same switch as the one in the app's panels), with where
  projects are kept and the version.

## Opening the app, and OZONE Games (`launch.js`, `games/`)

The app opens straight on the map: open a project or start a new one. The games have a site of their own, **OZONE Games**
(`games/`), reached from the editor's **OZONE Games ↗** button (View ▸ Game), which opens
it in a tab of its own so the work in hand stays open.

In the editor, a game can still be played on a **1 km square of Nova Scotia picked at random** (the game's levels card,
reached from a game's Play again or the pause menu's All games): it grows a procedural forest on the square, reads its
mapped water, roads, wetlands and forest stands, puts you on foot and opens the game's start card.

How the square is chosen: a point is drawn, by area, inside coarse outlines of the province's land. A small read of the
elevation data then checks that the square is on LiDAR coverage, is mostly land and is not dead flat; if not, another point
is drawn (up to ten). The load needs a connection and takes up to a minute; *Stop* cancels it. The square opens as an
ordinary project named after the game and its region, so it can be worked on afterwards. `?demo` skips the map loader
and opens the demonstration terrain.

**While playing, the editing tools are put away**: the ribbon, the Contents, Editor and Asset panels, the view tabs, the
tool bar, the phone's bottom bar, the instruments and the workspace buttons, and the tool and view keyboard shortcuts.
What stays is the view, the move pad and the game. The game's read-out carries its own Walk · Drive · Fly switch.
**Leave game** (top right, on the start card, or at the end) closes the game and brings the editing tools back.

The game's read-out is one bar at the foot of the view (full width on a phone), and the move pad and the torch and mute
buttons sit above it, so nothing covers the controls. The species card goes under whatever holds the top of the view
(instruments, a vehicle's chooser and dial), and the list stops above the pad. Finish and Play again ask once more.

## GitHub Pages deployment

Upload the contents of this folder to the root of a repository on its `main` branch, then enable **Settings → Pages → Build and deployment → GitHub Actions**. The included `.github/workflows/deploy.yml` workflow will publish the site when you push.
