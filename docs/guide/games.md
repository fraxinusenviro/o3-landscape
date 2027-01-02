# Games

Part of the OZONE Landscape guide ([all documents](../../README.md#documents)).

## Games: the game browser, each game's own page, and levels (`games/`)

The landscape editor makes the levels; each game runs as a web app of its own.

- **OZONE Games**, `games/` — the OZONE Games logo (`games/ozone-games-logo.webp`: put another picture in its place and it is
  shown) over high ground in mist, drawn by one fragment shader, `games/relief.js`: seven ridgelines going back into a pale
  haze, mist drifting in the valleys, contour lines on the nearest slopes; nearly without colour, so the logo is what is
  looked at; one still frame for reduced motion, the page's own gradient with no WebGL. Under it every game in
  `games/index.json`, as a plain list: a small mark, a name, a line, each opening on its own page.
- **A game's own page**, e.g. `games/botanyblast/` or `games/acornalley/` — the same engine, nothing copied (the page is generated from
  `index.html` by `tools/build-game-page.mjs`, with a `<base>` back to the site), installable with its own manifest, and
  the game alone: no ribbon, docks, Workspace or editing panels, ever. Its splash, level menu and start card show the
  game's logo; the splash says, in small print at its foot, that it is powered by the OZONE Terrain & Vegetation Engine. It opens on the game's published levels (for now, Level 1 alone); a finished game's
  *Another level* and the *Levels* button come back to them, never to the editor.
- **Pause and the way out.** While a game is played the top bar has a pause button beside *Levels*; **P** or **Esc**
  pause too, and so does switching away from the tab.
  Paused, the clock stops and nothing moves; the panel offers Resume, Restart, Levels (this game's) and All games (the
  game browser). `games/pause.js` is shared by every game.
- **Quiet dialogs.** Every game's start, end and pause card and its banners share one calm look (`games/games.css`):
  a dark, see-through card, small type, muted titles and outlined buttons.
- **Touch movement** in every game is one stick (`games/stick.js`): put a thumb down anywhere in the lower left of
  the view and slide; the further, the faster, and on foot the rim runs. It replaces the four-button pad while a game
  is played (the editor uses the same stick in walk, fly and drive). A drag anywhere else still looks around.
- **Levels** are made here, in the editor: **View ▸ Game ▸ Export as game level…** downloads a `.o3level` holding
  the terrain, layers, design, sky, vegetation and the game's settings; it plays with no service calls. Publish it by
  adding the file to `games/<game>/levels/` and its line to that folder's `index.json`. `games/README.md` has the details.

## Botany Blast: a plant-finding game (`games/botanyblast/`)

**Move ▸ Game ▸ Botany Blast** (Studio: View ▸ Game). Plants of Nova Scotia are placed across the current
landscape, each on ground that suits it. Each shows as a floating badge on a beam of light. Go to one and it is
collected: a species card appears (photo, names, family, rank, origin, habitat, the points and why) and the species
joins your list.

- **Modes.** *Blitz* is 10 minutes. *Survey* has no clock and ends when every plant is found or you press Finish.
- **Where plants go.** Each spot is read from the scene: water and its depth, the shore, channels, wetness, tree cover
  and the conifers' share of it, roads and built ground, the painted biome. That gives the spot habitats (peatland,
  marsh, swamp, shore, floodplain, salt marsh, aquatic, hardwood forest, coniferous forest, disturbed ground). A
  species is drawn for the spot from those whose habitat tags fit, commoner species more often. Between 60 and 260
  plants, by the size of the terrain. A species may stand in more than one place.
- **Reach.** 4 m on foot, 7 m in a vehicle, 9 m flying (and within 14 m of the badge's height, so a high pass does
  not collect).
- **Points.** By how seldom the species is photographed in the province (10 to 60). Conservation concern adds 60
  (S3), 120 (S2) or 200 (S1). The first of a family adds 20, the first from a habitat 30. Introduced plants score
  half. A repeat of a species already listed scores 5. Finds within 25 s of each other build a streak, up to ×1.5.
- **Read-out.** One bar along the foot of the view: score with the clock and any streak, an arrow with the distance to
  the nearest plant still standing and what kind it is, and the counts. Its **^** opens the rest above it: Walk · Drive ·
  Fly, the list, the heat map, **Play again** (the same map, new placements, score back to 0) and Finish.
- **L** opens the list (by plant group; click a row for its card). **H** shows the heat map: for each place, how
  many different plants not yet on your list are near it. It fades as you collect.
- **The end** gives the score, species of how many, families, habitats, best streak, the best find, the plants of
  conservation concern, and your best score on this terrain.

The plant data is an extract of the Fraxinus NS Flora Explorer (`botany/species.json`, 1,482 species with a licensed
photograph; rebuilt by `tools/build-botany.mjs`). Photographs are not stored here: the card loads them from
iNaturalist's open-data store, names the observer and the licence, and links to the observation and to the species'
NS Flora page. See `botany/SOURCES.md` for sources and terms.

**The placements are generated for the game. They are not records**: no real locality of any plant is used, and the
photo-frequency score is not a rarity measure. The rules (suitability, placement, scoring, heat map) are a pure core
tested in `test/botany.test.js`.

## Acorn Alley: a maze chase on the roads (`games/acornalley/`)

Play it at `games/acornalley/`, or choose it from the launcher's games. The level's mapped roads (Nova Scotia Road
Network) are the maze, seen from above. Acorns lie along every road. You are a squirrel gathering them while four
raccoons hunt you along the same roads.

- **Controls.** Arrow keys or WASD point the way, as the screen shows it. On a touch screen, slide a thumb on the lower left of the view. The squirrel
  keeps running and takes your turn at the next junction that has one. Pointing back the way you came turns it round at
  once. Q and E turn the view; the wheel zooms.
- **The raccoons.** *Bandit* goes straight for you. *Sly* heads for where you are going. *Patch* works with Bandit to
  cut you off. *Dozy* chases when far away and wanders off when close. They leave the den one by one, and every so often
  all four break off to their own corners of the maze for a few seconds.
- **Golden acorns** (four, at the far corners) make the raccoons run for a few seconds, a little less each round.
  Catch one then and it goes back to its den: 200, 400, 800, 1,600 points in a row.
- **Points.** 10 an acorn, 50 a golden acorn. Clearing a round scores 1,000 × the round, and every second round gives
  a life back (up to five). You start with three lives. The next round is faster.
- **The maze** is the roads nearest the middle of the square, up to about 3.6 km of them, so a round takes minutes
  rather than an hour. Crossing roads become junctions. A road that connects to nothing, and short stubs left by the
  map, are left out. A faint glow along the roads marks the maze.
- **Levels.** It plays any level with mapped roads. Level 1 is Botany Blast's first level, shared from its folder
  rather than copied.

The rules (the road graph, acorn placement, moving along the graph, how each raccoon chooses its way, points) are a pure
core tested in `test/acorn.test.js`.

## Deadfall: an island two winters after it was cut off (`games/deadfall/`)

**On a made coast** (4.15), a box on the start page, puts the island's town on a Coastal Lab shore with its tide and waves running; it is
kept with the save. Pigeon City has the same box for its new cities, not for the story's. See [coastal.md](coastal.md).

*(A wave shooter in the explorer until 2.13.0, and Zombie Ridge before that; `games/zombieridge/` still sends you on.)*
Deadfall is now an open island on a page of its own, on the same path as Pigeon City: a generated island with a town on
it (`island.js`, `city.js`), which nobody has kept for two winters.

- **The story.** A freighter brought salvage timber ashore with something living in the wood. The town went; the mainland
  cut the cable and scuttled the ferry. What is left has sorted itself into three: the Cannery (yours: forty people and a
  harbourmaster, Ostrander, who keeps a log and talks to you on the radio), **the Cordon** (the quarantine garrison that was
  left behind and still enforces it) and **the Tallymen** (wreckers who count everything they take). Seven missions, one
  after another, end at a boat: a supply drop, food from the market, antibiotics from the Cordon's dispensary, a battery
  and fuel for the truck, the transmitter on the high ground and what walks round it, two minutes of carrier while
  everything on the hill comes, and the long pier.
- **The island gone to ruin.** A game's `ruin` (0 to 1) in `IslandFlight.open`'s `play` hooks: grass and low plants take the
  streets from the kerb inward and up through their cracks (`islandtravel.js` `wild`), moss lies on paving and on whatever
  is flat, rain has streaked the walls and ivy holds them, the cars are rust without shine, and no lamp is lit. City wear
  is at its most (`citywear.js`: shut and ruined buildings, litter, graffiti); nobody walks or drives; wrecks stand in the
  road where they stopped. Camps, the Cannery's door, the transmitter and the pier's signal are built in `shapes.js`.
- **The dead** are the town's own citizens (`citizens.js`), drawn with their arms out and their heads gone to one side,
  greyer and stained: the fallen, runners, callers (who bring the rest) and the Foreman, who is large. They stand about
  until they know of you, go to noise and to light, are quicker and more numerous after dark and as the days go, and gather
  in nests. `actors.js` moves them; `render.led` draws them with the street's people.
- **The other two groups** keep camps with a gate. Wary, they warn anyone past the gate and then turn on them; hostile,
  they shoot on sight; friendly, they let you in. Both trade at the gate for rations, take presents, remember theft and
  shooting, and put down the dead who come near. Parties of either go about the town.
- **What you carry.** A pry bar (quiet), then a pistol, a shotgun and a rifle as the missions hand them over; ammunition
  apart from the pack; eight pockets (more with rank) of bandages, kits, rations, cloth, spirits, scrap, flares, firebombs
  and fuel; two things can be made (a bandage, a firebomb). A flare draws the dead to it; a gun is heard a long way.
- **Scoring.** Points for the dead (more for a head, for the bar, for an unbroken run), for nests, salvage, survivors sent
  home, days lived and missions; a difficulty scales the score; dying costs an eighth of it and some of the pack. Ranks
  bring pockets, health, a steadier hand. The journal keeps the count and the end gives a grade.
- **Day and night** pass (an hour is 55 s); you can sleep at the Cannery after seven. The truck needs a battery and fuel,
  drinks, and runs the dead down. **M** is the map of the whole island; the corner chart shows what is close.
- **From one's own eyes.** Arms and weapons are rigid parts built in `viewmodel.js` and drawn by `hands.js` after the world, so they
  neither go through a wall nor swell with the rifle's glass. Each frame's pose is a hold (at the hip, at the eye, running,
  lowered at a wall or at a friend), what is being done, and springs for weight and kick. The right button (or **X**) aims: a pistol
  or shotgun along its own sights; the rifle through its glass, at 2.5 to 8 times (the wheel, `s.zoom`), which moves with the
  breath until **Shift** holds it. A shot kicks the view, and most of it comes back; it lights what is near, throws its case, and
  chips brick, ground or car. The shotgun is loaded a shell at a time and can be fired between two. **V** strikes with what is held.
- **On foot.** **Shift** runs (one cannot fire, and the dead notice sooner); **C** crouches (steadier, quieter, harder to hit).
- **What one is told.** The mark says struck, head or killed; a red arc shows where harm came from, a pale one where one of the
  dead comes on out of sight; the edges close in and the heart is heard when little is left. The dead gather themselves for a
  moment before they lunge. What is under the cross is named, red for what is hostile and blue for those who have not turned.
- **The picture.** Each day has its sky, most with a sun in them (`play.js` `WX`). The menu's **Picture** chooses Sharp, Balanced
  or Fast (`play.quality`: the width drawn, the rate held and the floor under it), and says what is being drawn, how fast, on what.
- **Controls.** WASD, the mouse to look (click takes the pointer; the menu sets its speed) and to fire, or **F**; **R** reload, **Q**, the
  wheel or **1–4** the weapon, **E** use, **H** bind a wound, **G** a flare, **B** a firebomb, **Tab** the pack, **J** the
  journal, **Esc** the menu; on a touch screen, buttons, and the stick pushed right forward runs. A gamepad: triggers aim and fire, X
  reload, Y weapon, RB strike, LB flare, right stick crouch, A use, the cross bind, pack and firebomb. The game saves itself; the lobby offers to continue.
- **The same number is always the same island** (`world.js` `params`, `plan`): who you are, how hard, and which island
  are chosen in the lobby.

The rules (`rules.js`), the island's plan (`world.js`) and those who move (`actors.js`) are pure and tested in
`test/deadfall.test.js`; the words are `story.js`; the island itself is `play.js`, and the page `deadfall.js`.
