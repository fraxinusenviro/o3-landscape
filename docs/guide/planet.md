# Planet: a whole generated world

Part of the OZONE Landscape guide ([all documents](../../README.md#documents)).

## A small planet (`planet.js`, `planetview.js`)

The third source on the start screen is a whole world: a sphere generated from a seed, with continents and seas, mountain
belts, a climate, biomes and air. It needs no connection. The pane shows it from space as the settings change (drag the
globe to turn it); **GENERATE PLANET** opens it. The settings are in five tabs (World, Geology, Climate, Hydrology, Ecology); the
Ecology tab shows a ring of the land's cover, the share of the land in each biome.

| Setting | What it does |
| --- | --- |
| **Seed** | The number the planet is grown from. The same seed and settings always give the same planet. |
| **Radius** | 2, 5, 10, 25, 50 or 100 km, or any radius from 1.5 to 120 km. |
| **Sea** | How much of the planet is under water: from about 60% land to scattered islands. |
| **Relief** | How high the mountains stand. Their height also grows with the root of the radius: about 320 m on a 10 km planet, about 1,000 m on a 100 km one. |
| **Mountains** | **Natural** (crested mountains in places, as every planet had before this setting), **Ranges** (long winding belts of sharp ridges, as where plates meet, over more of the land) or **Rolling** (smooth, rounded uplands). |
| **Sharpness** | 0.5× to 2×. Higher: the peaks keep their height while their lower slopes and the hills between them fall away, so ridges stand out from orbit. Lower: fuller, rounder mountains. At Natural and 1× a planet is exactly what it was; squares landed and edits made before keep their names and places. |
| **Climate** | Colder (larger ice caps, tundra, boreal forest) to warmer (desert, savanna, tropical forest). |
| **Openness** | 0 to 1: how much of the forest opens into clearings. The trees go in whole stands (a field of patches some hundreds of metres across), not one by one, so a planet at 0.5 is woods and open country in about equal parts. 0 is the forest as it grows. |
| **Forest density** | 0.25× to 1.75×: how close the trees stand where there is forest. Thinning takes trees away in a fixed order, so the trees left at 0.5× are some of the trees at 1×, not new ones. |
| **Forest** | **On**; **Off** (forests become the open country of their climate: boreal forest becomes **boreal heath**, temperate and tropical forest become grassland, cloud forest becomes alpine meadow; the biome beneath, and with it the climate and the map, stays; the scattered trees of savanna and steppe stay); or **No trees** (not one tree anywhere; shrubs and grass stay). |
| **Roads** | A road network, made with the rivers when the planet opens (see *Roads* below). Off: no roads, and the planet is exactly what it was. |

**How large can it be?** Nothing in the drawing limits the radius: the terrain is made in tiles as you approach and
everything is drawn relative to the eye, so a walker is as steady on a 100 km planet as on a 2 km one. The bounds are
where it stays a *small* planet. On a 2 km world the horizon is 82 m from a walker's eye and the terrain visibly curves
away; on a 10 km world it is 184 m and a run round the equator takes three hours; a 100 km world has 126,000 km² of
surface and its horizon is 583 m off.

**Travel.** Four ways, on the buttons at the top (or keys 1, 2, 3, 4):

| | Mouse / touch | Keys |
| --- | --- | --- |
| **Orbit** — hang over a point | drag turns the globe under you; wheel or pinch comes down and goes up; right-drag or Shift-drag (two fingers) tilts and turns the view; double-click goes to a spot | W A S D move over the terrain, E / Q up and down, ← → turn |
| **Fly** — free flight, "up" always away from the planet | drag looks; wheel or pinch moves forward and back | W A S D, E / Q climb and sink, Shift for speed (speed grows with height) |
| **Walk** — on the terrain, eye at 1.7 m | drag looks; the ▲ button walks on a touch screen | W A S D, Shift runs |
| **Drive** — a vehicle on the terrain and the roads | drag looks round (the view swings back behind the vehicle as it goes); on a touch screen, ▲ throttle, ▼ brake and reverse, ◀ ▶ steer | W / ↑ throttle, S / ↓ brake then reverse, A D / ← → steer, Space handbrake, V cab or behind, R back onto the nearest road |

**Changing the way of travelling carries on from where you are.** On the terrain or in the air, "where you are" is the
point under the eye (in Drive, the vehicle), and your heading is kept: Walk comes down to the terrain there, Fly lifts
off from it (to at least 12 m), Drive puts a vehicle there facing your way (on a road only if one is within 30 m), and
Orbit climbs straight up over it. From orbit, where you are is the marked spot, or else the middle of the view (Drive then
looks for a road within 300 m). A vehicle left more than 25 m away is not gone back to: a new one is put where you are. Walking from Drive steps out beside
the vehicle, facing its way.

**The map** (**MAP** in the bar down the left, or M). The whole planet flat, longitude across and latitude up
(equirectangular), coloured as from orbit (the biomes and land cover, the sea by its depth, rivers and lakes) and shaded
from the north-west, with a grid of latitude and longitude, the roads and towns, where you are and which way you face,
the vehicle and the marked spot. It is drawn a few rows a frame, coarse first and then finer, at half the screen's
pixels; the globe is not drawn while it is open. Drag moves it, pinch or the wheel zooms (down to about 4 m a pixel), and
the picture is drawn again for the new view when the gesture ends. A tap puts a pin, with its latitude and longitude,
what is there and how far it is; **GO** travels there, arriving in orbit over it, flying 60 m over it, on foot or in a
vehicle (the way you travel now, to begin with); a double tap goes at once. The hop takes 1.4 to 4.6 s, by distance.
**WHOLE PLANET** and **WHERE I AM** reset the view; M or Esc closes it.

**The menus and the quick bar.** The globe's settings are in a **ribbon**, not a side panel: a row of menus under the
top bar — **LIGHT & WEATHER** (sun, sky, night light and filmic light), **EDIT** (the tools, the biome and brush, undo),
**PLANTS & GROUND** (trees and forest, land cover, rocks, the terrain's quality and debug), **GEOLOGY** (the experimental
diagnostics and the planet's geology and water settings), **TRAVEL & TRACK** (the figure and vehicle, the track log and the mini map) and **LAND HERE** (the working square).
A menu opens a band across the view with its controls in captioned groups; one is open at a time, and its menu again,
the ✕, Esc or P closes it (P, or **MENU** in the bar, opens the last one again; which is kept in this browser). On a
narrow screen the menus scroll sideways and the band stacks its groups. The bar down the left holds the map, the tools
that work on the terrain (Look, Paint, Raise, Lower, Level; taking up Paint opens EDIT, where its biome and brush are)
and Undo; while driving it shows only the map, Look and the menu. **UPDATE AVAILABLE** shows in the globe's top bar,
on the start screen and in a project's top bar as soon as a newer build is published.

**A pin on the globe.** In orbit or flying, a tap on the planet puts a pin there, as the map does: a bar at the bottom
says where it is (latitude, longitude, what grows there, how far), with the way to arrive (**ORBIT · FLY · WALK ·
DRIVE**, the last kept) and **GO**; ✕ or Esc takes the pin away. A tap on the sky does nothing.

**The mini map** (TRAVEL & TRACK ▸ Mini map, or ▴ at the top right when it is folded) is a small north-up map of the
terrain round you, drawn from the planet itself with the track over it, at four scales (− and +). ▾ folds it to a
button; a tap on it opens the full map with a pin where you tapped. Whether it is shown and its scale are kept.

**The track log** (`planettrack.js`). While **Log my track** is ticked, where you go is recorded — a point every few
metres on foot, every 10 m driving and every 25 m flying (fewer on straight going), in pieces by the way you travelled,
and a new piece after a hop (GO, the map, LAND HERE). Walked is drawn in orange dots, driven in solid pink, flown in
blue dashes: on the full map and the mini map always (**On the map**), and over the globe itself (**On the globe**,
off at first). The log is kept per planet in this browser (`ozone.planetTrack.<planet>`, the last 40 000 points),
with its length by way of travel; **SAVE GEOJSON** writes it as a file of lines, **CLEAR** starts again.

**Driving** (`planetdrive.js`). The **Vehicle** (TRAVEL & TRACK) is the Raptor 4×4, the ATV, the **AT-ST walker** or the classic pickup, from the
engine's own model files, coloured as the Studio's driving colours them (a part coloured by a picture in the file
takes the picture's colour: the tyres, the trim and the bumpers; the glass and lamps their finish's), with their own sizes, power, grip and climbing. Choosing Drive puts it where you are (see above), on a road if
one is close, facing along it; it stays parked where it was left. It drives on the sphere itself: each wheel finds the terrain under it (a bridge's deck over the
water), the body pitches and rolls to them, the slope pulls it back or on, and over a crest faster than it falls it
leaves the terrain and lands. The going depends on the terrain: a road grips and is fast (to about 135 km/h); grass and soil
less; rock and tundra, sand, and wet forest floor slower and looser; ice slides. Water drags it, and water deeper than its
wheels stops it (R puts it back on a road). **Drive view** is from behind it or from the driver's seat (V); the speed is
shown at the top. The **ATV** is ridden by the figure chosen under **Figure** (the Trail rider when that is None), seated
on its saddle as in the explorer (see Drive, below). The **AT-ST walker** (`vehicles/at_st.glb`, 8.6 m tall) walks
rather than rolls: its own walk, paced by the ground covered, blended from its standing pose by its speed; slow and
sure-footed, it wades water to 4 m where a car stalls.

**Roads.** A planet made with **Roads** ticked has towns joined by roads, worked out with the rivers, on the same grid:
towns stand on flat, dry ground above the sea, more often by water and where the land is green, one to about every 45 km²
of land (2 to 70); the shortest links that join them all are paved **main roads** (7 m wide, a dashed line down the
middle and a line at each edge), and a few short links more are gravel **lanes** (4.5 m, with two ruts). Each road is the
cheapest way over the terrain: dearer the steeper the slope (and barred past 30 %), round lakes rather than through them,
along a river rather than across it, crossing where it is narrow; the sea is barred; roads share their corridors and meet
in junctions. The route is smoothed, and given a height: the terrain's own, averaged along the way, lifted over rivers,
lakes and arms of the sea onto **bridges** (a deck on piers, ramps no steeper than 8 %), and onto viaducts where it would
stand more than 6 m over the terrain. The terrain is graded to the road — level across it and its shoulders, cut or filled
beside it no steeper than 0.75 — so it runs in cuttings and on embankments, and nothing grows on it. From orbit the roads
are fine lines across the land.

**Into the water.** Walking into a lake, a river or the sea, you wade while it is shallow and swim once it is deeper,
with your eyes just above the water; **Q** or **C** (or the ⤓ button on a touch screen) dives, **E** or **Space** (⤒)
comes back up, down to just over the bed. Flying, you can go straight down under the water, to a metre and a half over
the bed. Under the water there is no sky: the world is seen through the water's own light, bluer and clearer in the
sea, greener in a lake, browner and closer in a river, fading with depth; the surface overhead is the sky in a bright
window straight up (Snell's window) and the water's dark reflection round it. The readout says how far down you are.

**The air.** One scattering model draws the sky from the terrain, the blue limb from space, the haze over distant
country and the colour of sunlight where it lands: a shell of thinning air, Rayleigh and Mie scattering marched along each
view ray, with the sun's own path through the air — or the planet's shadow — marched toward the sun. The **Sun** slider
moves the day round the planet; **Let the day pass** turns it once in eight minutes. Noon is blue, the terminator is
red, the night side is dark under stars. The air's depth is scaled to the planet so that the sky at sea level looks the
same on any radius.

**The atmosphere.** **Atmosphere** (LIGHT & WEATHER) brings the Atmosphere studio's looks to the globe: Clear day, Hazy
summer, Broken cumulus, Overcast, Golden hour, Winter clear, Storm front, Fundy fog bank, Wildfire smoke, Blue hour,
Starry night, Aurora, Noctilucent clouds, Aurora and meteors, Total eclipse, Twin suns, Impressionist and Synthwave.
Choosing one turns the sun to its hour over where you are, adds its cloud and haze to the weather's, and colours the
light as the studio does: the sun's colour and strength, the sky's light in the shade, the haze, the sky at the zenith
and the horizon (the imagined worlds' fixed palettes), the clouds, and the exposure. **Natural** leaves it all to the
sun. The studio's special layers (the aurora's curtains, a black sun's corona, stars by day, the synthwave grid) are
the studio's own and are not drawn on the globe. **Weather** still adds its cloud, haze, fog, rain or snow on top.

**The light.** As in the explorer, the globe is drawn into a high-dynamic-range target and finished with a filmic
tone curve, bloom round what is brighter than white (the sun, its glint on water), ambient occlusion in the creases
near the eye (the foot of a stem, the terrain under a crown) and a slight vignette. The shaders' own soft curve is
undone exactly first, so nothing is lost. **Filmic light** in the panel turns it off; where the browser cannot draw to
a half-float target the picture is drawn as before, and the finished picture is given a little more colour (saturation
× 1.12).

Everything near the eye is lit by three lights, not two: the sun, the sky, and the **light thrown back up from the sunlit
ground**, warm and greenish, into whatever faces down or away from the sun (a stone's shaded side, the underside of a
crown, the figure), so a shaded side is never black. Under a **cloud's shadow** the sun is cut by up to 70 % and the
sky's light rises a little (a cloud lights what is under it), so a cloudy moment is soft, not murky. **Leaves** let the
sun through: a leaf turned away from the sun glows yellow-green with it, a crown is lit further into its depth, glossy
leaves catch a faint glint, and no two crowns are quite the same green (each a little lighter, darker or yellower).
**Grass** is lighter at its foot and its tips, varies more from blade to blade, goes golden in broad dry patches, lets
the sun through its blades and shines faintly where the sun glances off them; about one blade in a hundred near you is
a **flower** (white, yellow, violet or red), a short stem with a small head among the grass.

**Desert.** **Sand** near the eye carries **wind ripples** in irregular patches a few metres across, with smoother sand
between them: two sets, from two winds, each in its own patches, a third to half a metre apart, their crests wandering,
forking and dying out (bent by noise at three scales), so no line of them runs on across a beach or a dune; a gentle
windward slope and a steep lee that the low sun picks out. Also a warm mottling
a few metres across, and scattered small dark pebbles; each fades as it grows too fine to see, so the far sand does
not shimmer. **Stones in dry country** (desert, badlands, gold, chaparral, savanna, steppe) are warm, weathered rock,
not grey, with a dark **desert varnish** in patches on their tops; they carry no moss. The desert grows more than
grass: **dry tussocks** (straw-coloured), low scrub and a few **saltbush-like shrubs**, dusty olive; badlands a few
tussocks and scrub. **The figure casts its shadow** on the terrain, as stones and plants do. **Clouds** have finer
billows and sharper edges: heaps with outlines, not smears.

**Snow and ice.** **Snow does not lie on steep rock:** faces steeper than about 35°, cliffs and the wind-scoured crests
of ridges show their dark rock through the snow, in patches at the edge, from near and far. Near the eye the snow is
**wind-cut**: low drifts some metres long lying along the wind, with **sastrugi** in them (sharp ridges a few decimetres
across), the hollows a little bluer; a grain here and there **sparkles** in the sun, changing as you move. **Lakes and
rivers as cold as the ice biome are frozen**: blue ice at the water's level, cracked in long lines and crossed by
drifts of snow, a river's ice rougher and pressed into ridges across its flow. **Stones in ice country** are fewer, set
deeper, with a **cap of snow** on their tops and the snow drifted up round their feet. The **sun's shadows** keep
further off a surface the sun only grazes, so a low sun no longer draws stripes of false shadow over flat ground.

**Tundra and heath.** Near the eye the terrain of the tundra and the heath is a **mosaic** of what grows a hand high,
in patches a metre or two across: russet dwarf shrubs, dark green crowberry, golden sedge and pale grey **lichen**,
over low **hummocks**, with **frost boils** (round patches of bare gravel a metre or so across) here and there. Its
**dwarf shrubs** are russet or dark green, not bright green, and denser and lower; its sedge and grass are golden.
Where a boreal forest is opened up, the open ground grows the **heath's plants**, not the forest floor's. There are
more stones on the tundra and the heath.

**The mid-ground (`midground.js`).** Between where the blades of grass stop being drawn (64 m) and where the land is only
its broad colour (a kilometre or more), open ground used to be one flat colour with hard-edged patches of soil and gravel
on it. It is now a **mosaic of ground cover**, a few metres across: drifts of drier and greener growth, dark clumps of
low shrubs each with a shaded edge, russet patches of heath and pale ones of lichen and dead sedge, over tussocks and
tufts, in the shares of what grows there (grass, heath, lichen, forest floor; rock, sand and snow are left alone). Its
grain is that of real growth: the grass and heath photographs laid on 8 and 20 times their size. Every layer is filtered
by the terrain a pixel covers and fades to its own mean, so the country is the same colour near and far. Beyond the
photographs the patches of soil and gravel have soft edges and are no longer bare: thin growth over the soil, plants
between the stones. **The studio draws the same mosaic from the same shader chunk** (`app.js` takes it from
`midground.js`, with shares from the land model: fields, brush and marsh are herb, barrens and bog shrub, lichen, and
the forest floors), so a landed square keeps the look it had on the globe. **Lakes reflect what stands over them**: with
Filmic light on, the water follows each reflected ray across the picture drawn so far (ground, trees, far slopes) and
shows what it meets in place of the sky, stretched down the waves; the wind touches a lake in patches, ruffled here and
glassy there. Trees near the eye already shade the water (the sun's shadows reach 140 m). Without Filmic light the water
reflects the sky alone, as before. **The studio's water reflects in the same way** (`water.js` follows the same ray,
`mgMirror` in `midground.js`, across the picture `post.js` copies for it mid-frame), so a flooded valley or a landed lake
mirrors its shore. **Slopes are shaded by their gullies** (`mgGully`, shared by both views; the gullies are `gullies.js`'s, carried on the
terrain's vertices): darker beds between lighter ribs, running down the slope; on the planet snow lies in the beds below the snow line and is blown off the ribs above it,
and far rock faces keep their relief with fainter banding. **Trees beyond the near ones** (the simple shapes, out to
1.5 km) have rounder crowns with lighter and darker clumps, each tree its own shade and hue, and darker undersides.
**Their shadows reach past 140 m**: beyond the sun's shadow map each simple tree is laid flat at its foot along the sun
and darkens the terrain or shallow water just under it, once a pixel (it needs Filmic light, for the picture's depth).
The grass drifts are a darker olive than they were. Not measured: the frame rate on a tablet. The terrain's developer
switches leave out the mid-ground cover (512), the reflections (1024), and the gullies and far shadows (2048). `tools/check-midground.js` is the headless check of both views; `test/midground.test.js` the unit tests.

**The weather.** **Weather** (LIGHT & WEATHER) sets the conditions over the whole planet: Clear, Fair, Cloudy, Overcast, Hazy,
Fog, Rain or Snow. Clouds are five drifting shells round the planet, one over the other, each with less cloud in it
than the one below, so they have flat bases and heaped tops, and move against each other as you fly past; they shade
the terrain and the plants beneath them. Their noise is bent by a slower noise, and a slower one still gathers them into
fields of cloud with clearer sky between, so they are not one even pattern of like blobs; the shells over the lowest rise
and fall a little, each a little offset from the one under it and with its own uneven top, so a heap's sides lean and
its tops are not all at one height. Seen from above they have form: their edges billow, the side of each heap away
from the sun is in its own shade (more so as the sun gets low), and their thin sunward edges are lit through. They are still shells, not a volume: inside the layer you see sheets. Haze and
fog are the same air with more dust and damp in it, lit from every side the thicker it is, so the sky, the distance,
the colour of sunlight and the plants all change together. Fog lies on the terrain where you are, at any height, and
you can fly up out of it. Plants are hazed with distance as the terrain is. Rain darkens the terrain and falls as
streaks over the picture; snow whitens ground that is not steep and the tops of plants, and falls as flakes. Both are
drawn on the screen, not in the world: nothing lands, pools or drifts, and they fall everywhere under the cloud at once.

**Rivers and lakes.** A planet drains: its rivers and lakes are worked out from the terrain itself, as hydrology
programs do it, on a grid of cells about 60 m across over the whole sphere (a worker, `planetworker.js`, does it in a
second or so when the planet opens; the terrain is drawn without them until then). The pits are filled from the sea
inward (priority flood), each cell drains to its lowest neighbour, and the area flowing through each cell is summed
downstream. Where it passes about a third of a square kilometre, a stream begins; its **width grows with the root of
the area it drains** (0.6 m plus 2.2 m per square kilometre's root, so a stream of a few km² is about 4 m wide and a
river draining 100 km² about 22 m) and its depth with its width. Its course is a smooth curve through the cells' middles,
**meandering** where the land is flat (pushed a quarter of a cell to either side of its line) and straight where it falls
steeply, tributaries join their river, and the river runs into a lake or widens into an **estuary** at the sea. Each
river knows which way it flows and how fast (Manning's formula, from its depth and the fall of its bed: a lazy lowland
river under 1 m/s, a mountain stream several), and where it falls steeply it runs in **rapids and falls** of white water. **Lakes** fill the basins: wherever the
filled level stands more than 15 cm over the terrain, the water lies at the basin's spill level, out to its rim; a pit of
a few cells is not a lake (the river runs through it), and how full a lake stands depends on its water (below). Rivers are cut
into the terrain (their bed under the water, their banks a hand above it, the valley sides no steeper than 0.3 down to
them) and a lake's rim is kept above its water. **A lake's outline** is a smooth curve over its cells (a quadratic
B-spline of which cells are lake: not the cells' stair, nor a step that falls between a tile's points), and its bed
shelves down from that line, gently and then steeper, so the water deepens from nothing at the shore; outside the line
the rim rises from the water's level to a hand above it over a few metres. Shaping the terrain (Raise, Lower, Level, Undo, Clear all) drains it again.
**Where a river meets standing water** it comes down to that water's level: over the last 0.6 m of ground above the sea
(or above the lake it runs into) the river's own level is eased down to the sea's, so it arrives at the shore level with
it and is the sea from there on, its bed's cut dying out as the water deepens over the next metre and a half; its low
banks stop at the shore and are not built out into the water. A lake's rim is not built across a river running into it;
where a river runs out, the rim is the lake's sill and the water spills over it in the river's bed, a hand deep. The
water's colour passes from the river's to the sea's or the lake's between the mesh's vertices, with no line where they
meet. Near the eye the shore of a river is found from the distance to its bank as well as the height above its water
(so the edge of a lowland river, whose banks are nearly level with it, does not follow the mesh in steps), the bed is
lit as level ground (not by the few facets that cross it), and a river's vertices next to dry land take much of that
land's colour and ground (darkened, as wet ground is), so the bank is mostly the land's own down to the water.
**Valleys worn by the water.** The terrain is not only drained but **eroded** along its drainage, as water and time
would have worn it. Wherever more than a fiftieth of a square kilometre drains through a cell (gullies, well before a
stream begins), the terrain is cut down by **stream-power incision**: deeper the more area drains there (to its 0.4
power) and the steeper the fall, at most 60 m, and never deeper than the terrain round it stands, so a plain gets
shallow swales and the mountains deep valleys. The floors are worked out downstream first, so **a valley's floor never
rises downstream**: it runs down to the sea or its lake without a pit. Each valley has a **floor**, wider where a large
river wanders over gentle ground (a **floodplain**: on level ground about eight times the river's width, so it grows
with the river; up to half a cell), and **sides** up to the terrain, steep and
V-shaped in the hills, gentle in the lowlands. Rivers run on these floors. Where a stream's floor runs out to the
sea within half a metre of its level, its last stretch is **drowned**: cut below the sea (by up to a metre or more at
the coast, less upstream, none past four to ten cells inland or within a few cells of a lake's outlet), so the sea comes
in over the floor as an estuary as wide as the floor. A lake whose bed dips below the sea's level keeps its own water
there (the sea is only where the terrain is below 0 m and no lake stands over it). Where a steep stream or gully comes out on
gentle ground (falling more than 12 % above, under 4 % below), it lays down an **alluvial fan**: a low cone up to 6 m
high. The valleys show from closer than about six cells (fading out beyond, as the rivers' cuts do), and everything
that sits on the terrain (plants, stones, roads, the vehicle) follows them.

Each cell's area is its true area on the sphere (a cube face's cells near its corners are smaller than those at its
middle, by up to a factor of about five), so a stream starts at the same drained area anywhere. A basin in a dry climate is a
salt pan only if little water reaches it: one fed by a large river stays a lake.

**A lake stands where its water balances (1.71).** Each lake is reckoned as a ledger: what its basin gathers (the rain
on it, by how wet the climate is, and what its rivers bring from lakes above) against what the sun takes from its
surface (more in a dry climate, none in a wet one). A lake that gathers more than it loses fills to its sill and spills
over it: an **open** lake, its river running on. One that loses more stands below its sill, at the level where the two
are equal: a **closed** lake, with no outlet, its water salt. A closed lake that holds little against what it could hold
is **seasonal** (wet in the wet season), and one that holds almost nothing is a **salt pan**, its basin a white floor. A
closed lake sends nothing downstream; the basin's ground below the spill is drained into it, and the order the water
is worked out in is kept downstream-first however the basins change. Each lake's ledger (`lakeLedger`: what comes in,
what is held, what is lost to the sun, what goes on) is in the planet's water; the Geology and environment panel names a
lake's kind. A wet planet has almost no closed lakes; a dry one has many, and salt pans.

**The rivers' finished profiles.** After the valleys and fans are made, every river is checked against the terrain it
ends up on: **no water climbs** (each piece's level falls or holds downstream, a tributary meets its river at or above
the river's level), no valley is cut below a lake's water beside it, and no lake's rim is built across a river passing
well below the lake. A fan or flat is raised at most 6 m. Inside a lake the bed is held below the water at every level of
detail, so the same islands show near and far.

**Reach character (1.71).** Each river's reach is classed by its fall and its wetness: **bedrock** where it falls
steeply (over 4 %: steps and rapids, large stones in its bed), **gravel** on moderate falls, **meandering** on gentle
ones (a wider valley floor, small stones), and **wetland** where it is gentle and the terrain wet and its drained area
small (reedy, nearly stoneless). The River Rock Lab's bed and bank stones follow it. Streams begin by **slope and area
together**: on steep ground a smaller drained area makes a channel (up to half the area on flat ground), so steep
hillsides carry their heads higher.

**The terrain beside the water (1.71).** On gentle ground beside a meandering or gravel river, within a few of its widths
and a couple of metres above its water, the land is **floodplain** (grass and scattered floodplain trees); along a
wetland channel, and on the wet low shores of a lake, it is **marsh**. Both are new biomes of their own, laid out as such
in a landed square.

**Mountain surfaces.** High ground is bedded: where a mountain rises, its slopes break into **terraces** of harder
strata (steps a few metres to tens of metres high, by the planet's relief, level and a little wavy), with steep risers
between flatter treads, so ridges stand in tiers. Each point of the terrain knows how steep it is, and the globe draws it
so: past about 40° a **cliff** of bare rock, banded by its beds, cut by joints and broken into blocks (lit by its own
bumps; near, the rock photograph laid over it from all three sides); between about 25° and 35° on high or bare ground a
**scree slope** of grey stones lying at their angle; and in patches across the rocky high ground, below the cliffs,
**boulder fields**, each stone lit by its own rounded top and spotted with lichen.

**The water** is drawn in two passes near you — the bed under the water first, the surface over it once all that stands
in it is drawn — and in one farther off. Its colour is what the water scatters and what comes up from the bed through
it, by how far the light goes in the water, with the sky reflected on it by the angle (Fresnel) and the sun's glint.
**Fresh and salt water differ**: the sea is clear and blue, with long swell; a lake is darker and browner, with short
wind ripples; a river is the most turbid, with quick small ripples. The waves are several trains with a drifting chop
over them, fading as they get finer than a pixel; the sea foams on the shore, and **surf** runs in lines toward the
beach, steepening and breaking as the water shoals; a **river's ripples are carried downstream** at the river's own speed
(glassy where it is slow, choppy where it is fast) with streaks of foam on its rapids; under shallow water the bed shows the
light rippled by the waves over it (caustics): thin lines bent by slow noise, in patches, fading in over the first
hand of depth and gone where a pixel is wider than the lines (from the air they would only shimmer). The water **bends the light**: the bed is drawn where it is seen to be,
raised to about three quarters of its depth straight down and shallower still at a slant (as it truly lies only from
under the water), and it wavers as the surface over it moves. The shoreline is exact from orbit and from the beach. Polar seas freeze.

**The sea bed** has its own biomes: **kelp forest** on rock in cool water down to about 25 m, its olive fronds rising
as tall as the water is deep (to 15 m) and swaying, and **eelgrass beds** on sheltered sand a few metres down, long
ribbons in meadows; both are drawn as the grass is, near you. **Mangroves** stand on hot, wet, flat coasts, from about a
metre under the sea to a couple of metres above it (a red mangrove, *Rhizophora mangle*, many-stemmed on stilt roots,
in `veg/trees.js`); they can be painted, and they grow in the streamed forest as well. Lakes, rivers, kelp and eelgrass
come from the terrain and cannot be painted.

**The plants** are grown round the viewer and nowhere else: below about 500 m, the terrain within 300 m is planted in
tiles about 48 m across from the biome there, a few thousand to twenty thousand plants at a time, and the tiles left
behind are dropped. There is no budget for the planet, only for what is near. Within 130 m they are the engine's own
plants: the trees and shrubs of `veg/trees.js` with the foliage atlas, at three levels of detail by distance, and
within 42 m the terrain between them carries grass, sedge, forbs, heath and stones. Each biome has its list (boreal:
red and black spruce, balsam fir, tamarack, white birch; temperate: sugar and red maple, yellow birch, hemlock, white
pine; tundra and steppe: stunted spruce or jack pine over heath shrubs; and so on). One model of each kind is grown
when a planet is first opened, over a second or two; every plant of that kind is a copy of it, turned, sized and
tinted. Farther off, and until the models are grown, the same plants stand as simple shapes in the species' colours.
**Detailed plants near you** in the panel turns the engine's plants off, for a lighter picture.

**Tree variants.** As in the Studio's forest, no two neighbouring trees need be the same model: each kind of plant on the
globe (the near plants and the streamed forest alike) is drawn as three models, with the Studio's own seeds and growth
forms for that species and stage (app.js `VEG_FOREST`: the first of its variants, then ones of other forms, such as open,
spire, slender, forked or crooked; a kind given a form here, open or stunted, keeps it). A tree's variant is a draw of its
own (the forest's cells file their trees by archetype and variant, `forestlayer.js` `VARIANTS`). The first model of
each kind is grown at the start; the other two only once a plant of that kind stands near, one at a time, in the
Studio's plant worker (`veg/worker.js`, off the page, the same trees bit for bit), the first model standing in until
they come. Far off, every variant of a kind is drawn by the same picture.

**Grass** grows by itself wherever the biome has it (meadow grass on grassland and savanna, hair-grass under open
forest and on steppe, sedge on tundra and in wet forest, marram on beaches): the blades of `grass.js`, the explorer's
own, made in small tiles round the eye in three rings (every blade to 8 m, thinner and wider out to 64 m), bending in
the wind, drying where the climate is dry, and absent from steep ground. It is drawn below 45 m and only with
**Detailed plants near you** on. **Close to**, the shrubs are the engine's species models at their finest two levels
(the round stand-in bushes are gone), the understory of a streamed forest is planted from the same lists, trunks
carry the engine's bark photographs with their relief, and the terrain, leaf and bark pictures are filtered so they
stay sharp at a low angle.

**The biomes.** Beside the northern ones (ice, tundra, boreal and temperate forest, steppe, grassland, desert,
savanna, tropical forest) a planet has **alpine meadow** (cold because it is high, not because it is far north), **dry
scrub**, **cloud forest** on wet tropical mountains, **red badlands**, **salt pans** and **lava fields**; and, in a
few regions of each planet, **strange country**: a **crimson forest**, a **violet veldt**, an **azure wood**, a
**golden steppe** and **glass barrens**. The **cactus desert** is the hot desert with a little summer rain (between
the bare desert and the red badlands, and the warmest of the temperate deserts): **saguaros** standing apart, young
columns and old ones with up to five arms that leave the stem near level and turn up beside it, **barrel cacti** and
**creosote** bushes between them, over gravel and sand. The cacti are not grown from a branching skeleton: each is a
ribbed column with a rounded top (`veg/trees.js` cactusSkeleton, meshCactus), and far off a saguaro stands as a simple
column with two arms. It is the last biome in the list, so saved paint and edits keep their biomes. Strange country is grown from the engine's own plants, with leaves and grass
in its colour, near and far; nothing about its plants is modelled beyond that. All of them can be painted with the
brush. A planet made before this version keeps its shape and seas, but some of its land is now one of the new biomes.

**Farmland, desert and the biome mix.** The paint brush (in the Studio, on islands and on planets) has an
**Agriculture** group — **hayfield**, **row crops**, **corn**, **grain**, **plowed field**, **fallow field**,
**orchard** (apple trees on a 6 m grid) and **vineyard** — and a **Desert** group — **desert**, **sand sea (erg)**,
**stony desert (reg)** and **desert scrub**. Crops grow from the grass layer in drills (grain in close rows, corn and
row crops 0.76 m apart, vines 2.6 m apart); plowed ground shows furrows. They are the last biomes in each list, so
saved paint keeps its biomes. On the Ecology tab, under the ring, the planet's biome shares can be edited the same way
as an island's: change a share, remove a biome or add one, then **Apply**. Seas, lakes, rivers and sea ice keep their
place; the land is shared out by niche (wet, dry, high, steep, coastal, warm), in patches, with farmland in fields.

**A walking figure.** Walking the globe, **Figure** (FIGURE & VEHICLE) puts one of the explorer's rigged characters in your
place (`figure.js` reads and poses it; the globe draws it): the **Trail rider**, **Tung Tung Tung Sahur**
(`figures/tung_sahur.glb`, a carved wooden log with a beater: 19 joints, about 36,000 triangles, drawn 2.2 m
tall), the **Stormtrooper** (`figures/stormtrooper.glb`, 1.83 m tall), **Obi-Wan** (`figures/obi_wan.glb`, 1.82 m),
**K-2SO** (`figures/k2so.glb`, 2.16 m) the **Hooded character** (`figures/hooded.glb`, 1.8 m), the **Woman in denim** (`figures/denim_woman.glb`, 1.68 m), the **Man in a T-shirt** (`figures/adult_male.glb`, 1.8 m) or the **Skeleton** (`figures/skeleton.glb`, 1.75 m; see the explorer's Figure, below). The view is then from behind and above the figure, turning about its head, and is kept out of the terrain behind
it; where you are — the terrain loaded, the grass, the working square — is where the figure stands. It turns to face the
way it moves, and its walk is paced by the ground covered. Its materials are flat colours (a textured one is the mean
of its texture), as in the explorer. **None** is the view from your own eyes. **Figure view** chooses how far
behind it the view stands: **Far** shows the figure whole with the terrain round it, **Near** brings it into the
foreground, seen over its shoulder. The explorer's Move tab has the same choice for its walking figure.

**The terrain** near the eye is photographed. There are ten materials: the biome's own (grass, heath, leaf litter,
needles, rock, sand, lichen) and three the land itself calls for: **soil** (wet hollows, stream banks, the sediment
along rivers), **gravel and scree** (below cliffs) and **bedrock** (steep and convex rock, with its strata). Each has its own
scale in metres, a height map and a normal and roughness map, all made from its photograph when the globe opens (its
lighting taken out first, so a photograph's shadows do not lie across the sun's). Where two meet, the higher wins (stones
stand out of sand, grass grows through litter), with a ragged edge. The biome's colour tints the organic materials
and hardly touches rock or sand, so stone looks like stone in any biome. The photographs fade out where a pixel
covers more than about a third of a metre of ground (see *Materials across distance*, below), into their own average
colour, so the terrain's colour does not change as it goes.

**The lie of the land.** Every tile vertex carries four masks, made with the tile: **convexity** (shoulders and
hollows, measured at a fixed 16 m, so it does not change as the tiles do), **wetness** (hollows, stream banks, rainfall),
**talus** (rock fallen from a cliff, carried downhill from it and gathering at the foot of the slope) and **sediment**
(along rivers). They choose the materials, darken and gloss wet ground, and take roughness from the material under
them. Under forest the terrain is in the canopy's shade, with sun flecks, by how closed the canopy is.

**Land cover.** One query, `world.cover(direction, biome)`, answers for every layer: the trees grown near you, the
streamed forest, the colour of the canopy from orbit, the forest floor, its shade and the grass. Openness, Forest
density and Forest (above) change it, and can be changed in the globe's **PLANTS & GROUND** menu without remaking
the planet: the terrain, the rivers and the roads stay; only the cover is drawn again. Far away, a forest's colour
darkens with how dense it is. **Trees and forest**, in the globe's **PLANTS & GROUND** menu, is a
master switch: off, not a tree anywhere (Forest at *No trees*; shrubs, cacti and grass stay); on again, the forest
comes back as it was set (*On* or *Off*).

**Detail, near and far.** The terrain's detail is continuous: each finer octave of its noise fades in as you come
down, rather than switching on at a height; a tile that replaces its parent starts at the parent's shape and eases into
its own (geomorphing), so the terrain does not jump; a tile once split stays split a little further out (hysteresis), so
it does not flicker between levels as you hover; the level of detail allows for the size of the screen. River beds and
road grading fade in with the detail instead of appearing at once.

**Materials across distance.** Each material is drawn at three scales that last at every distance:

| Scale | Size | What it is |
| --- | --- | --- |
| Micro | 0.02–0.5 m | the photographs' grain, laminae, cracks |
| Intermediate | 2–20 m | beds, slabs, joints, pockets of soil, the breakup of the edges between materials |
| Macro | 30–200 m | formations, weathered zones, broad changes of colour |

Each piece of detail fades by its **footprint**, the terrain one pixel covers (from the screen-space change of the position,
so a slope seen edge-on counts as far): a feature of size λ is drawn in full where λ / footprint is over 6 and not at all
under 2. A faded feature becomes its own average, not black or white: noise goes to its mean, a threshold to the share of
ground it would have covered, a crack to the darkening it would have made on the whole, and its bumps go with it, so far
terrain is the average of near ground, and nothing shimmers as it moves. The photographs fade between 0.25 and 0.42 m a
pixel, into their linear averages; the material shares, the biome's tint and the colour's large changes do not depend on
distance at all. The tiles' rock shares allow for the steep ground finer than their mesh (`subSteep` in `planet.js`,
fitted to three planets), so far mountains are as rocky as they are close to; the share bytes are blurred once over 3 × 3
vertices (keeping their mean), so a material's edge is not the shape of a triangle.

**Rock** (`rockFace`). A regional geology, the same on every tile: beds follow height, bent by noise of 1.7 km and 430 m,
at four sizes (formations of 22 m, ±12% at 7 m, beds of about 2.6 m, uneven, laminae of 0.45 m), with thin partings and
a few harder beds standing out; two sets of joints, 9 m and 13 m apart, each a family of great circles about an axis
chosen from the seed (so they run the same way over a whole mountain), open in groups (patches of 230 m), the blocks
between them a little lighter or darker; weathering in zones of 40 m and streaks down the face; gullies and hollows
darker; ledges (rock that faces up) holding soil and green. The colours stay close to the rock's own grey.

**Edges between materials.** The shares from the tiles are broken up by noise at 24 m, 6 m and 1.3 m, each share drawn as
patches whose area is the share (so the average is kept), sharp where they can be seen and blending into the share where
they cannot; then renormalised, and blended by the photographs' height maps near the eye. Water, roads and paint still
decide. The tiles' detail does not change any of it.

**Sun shadows near the eye.** Within about 140 m of a point ahead of you, the terrain, the trees and the engine's plants
cast shadows from the sun (a depth map from the sun's direction, 1536 pixels square, 2048 at Enhanced quality, about
18 cm a pixel, moved in whole pixels with the eye, softened with four filtered samples). They fade out toward the map's
edge, from 150 m above the terrain to 250 m, and at sunrise and sunset. Under the trees' shadows the terrain's own
painted canopy shade gives way to them.

**Quality.** *Standard* (the default, for the iPad) draws all of the above. *Enhanced* also samples the photographs with
random rotation and offset across the terrain (three samples blended), so they do not repeat, and draws a larger shadow map.

**Ground debug** (in the panel, folded): a view of the **albedo** alone, the **normals**, the material **shares** in false
colour, the **tile levels** or the **sun shadows** (white lit, black in shadow, blue-tinted where the map reaches); and switches to turn off the photographs, the normal detail, the strata and joints, the
macro colour, the edge breakup, the intermediate colour, the shadows or every plant. **Benchmark ▸ Run** flies a fixed
route and gives the frame times (median and 95th percentile), the time on the main thread, the canvas size and the GPU.

| Constant | Value | Where |
| --- | --- | --- |
| feature visible | λ / footprint from 2 (none) to 6 (all) | `vis` in TER_FS |
| photographs | full under 0.25 m a pixel, gone over 0.42 m | `texK` |
| strata | 22 m, 7 m, 2.6 m, 0.45 m; partings 0.05 m | `rockFace` |
| joints | 9 m and 13 m apart, open in 230 m patches, 0.12–0.42 m wide | `joints` |
| edge breakup | 24 m, 6 m, 1.3 m | `groundMat` |
| steep below the mesh | at most 0.3 of level ground, 0.6 in all | `subSteep` |
| shadow map | 140 m either side, 1536 / 2048 px; up to 250 m above ground | `SH` |
| river grid | about 60 m cells; 96 to 384 to a face's side | `hydrology` |

**Rock formations (`planetgeology.js`, made by `lithos.js`).** A planet's geology is part of the world as it is made: it
follows from the planet's seed alone, so the same planet has the same rock in the same places, with nothing stored.
The planet is divided into broad **provinces** — granite shield, metamorphic belt, red sandstone, sedimentary basin,
limestone platform, slate and schist, volcanic ground, quartzite — by low-frequency noise over the sphere, leaned by the
land (lava fields are volcanic, red badlands red sandstone, glass barrens quartzite, cold mountains granite or gneiss).
**Where rock shows** is decided per ~200 m tile: crags on steep slopes, outcrops and tors on knolls and shoulders, far
more in bare country (rock, badlands, lava, alpine, tundra, desert) than under forest, and never in water, on a beach,
on ice or on a road. Each is one of the Geological Studio's LITHOS recipes chosen for its province and its place — a
columnar basalt escarpment, ledged or faulted sandstone, a jointed granite tor or a roche moutonnée, a limestone
pavement, frost-shattered slate, folded gneiss — sized to what the terrain shows (a crag stands 2–6 m out of the slope,
a tor 1.5–5 m), with its own seed. A crag is made in a frame tilted toward the slope's normal, so it breaks out of the
hillside rather than standing on it as an upright block; it is set into the planet's true ground (a heightfield sampled
along that frame's up, the sphere's fall included). They are made within about 650 m of the eye (420 m on a phone) by a
worker (`lithos-worker.js`), drawn in three levels of detail in their own colours (toned to the planet's ground), lit
and shadowed with the rest; walking, a low ledge is stepped onto and stood on and a face higher than a step stops you.
**Rock formations** in the panel switches them off. Not modelled: a vehicle drives through them, trees are not kept off
them, and the terrain's own colour does not yet follow the province's rock.

**Geology and environment (experimental, `planetenv.js`; Panel ▸ Geology and environment).** Off by default; with it off
the planet is exactly as it was. A **Diagnostic** colours the terrain by one attribute (province, bedrock lithology, bedding
dip, fracture, erodibility, regolith, surficial material, exposure, drained area, height above drainage, depth to water,
wetland potential, soil drainage), with a legend and a **point inspector** for the middle of the view. **Structural
geology** makes the rock formations follow a structural framework (provinces from the relief, not the biome; each formation
the bed it stands in). **Hybrid D∞ routing** splits hillslope flow between two neighbours on the sphere's own cells. **Geology shapes the valleys** cuts weak rock deeper and resistant rock less; **Landscape evolution** wears the
terrain down for a few steps (stream power by rock, hillslope creep, a prescribed ice proxy, sediment into basins, with a
volume ledger); **Biomes follow the geology** keeps lava fields to volcanic ground. The point inspector follows a marked
spot; the map draws the chosen diagnostic and saves it as a PNG; a square landed with the environment on carries it, so a
new rock exposure there is the planet's bed. The
water and soil attributes are proxies from the planet's own terrain, climate and drainage, not measurements. Adapted from
STRATA v4; see `docs/STRATA-INTEGRATION.md`.

**Geology and water on the start screen.** The planet chooser's **Geology**, **Climate** and **Hydrology** tabs hold
province size, folding, volcanism, rainfall, permeability and landscape evolution as sliders, and the four switches above
(structural geology, hybrid routing, rock shapes the valleys, biomes follow the rock). They are the planet's own settings:
kept with it, carried into any square landed on it, and the same switches as the globe's menus. **Preview** draws the disc
as the planet, the planet with its rivers, or any diagnostic layer, so the settings can be judged before the planet is
opened; water layers work the rivers (and, with evolution on, the wearing down) out coarsely first. At their defaults the
planet is made exactly as before.

**Watercourse classes** makes streams begin from small drained areas (weighted by how wet the climate is, as all the
planet's thresholds are), in three kinds, each from an area set beside it: an **ephemeral** drainage from 1 ha (a channel
cut in a valley of its own, its bed dry: it runs only after rain), an **intermittent** watercourse from 5 ha (shallow water
down the middle of its bed, half its depth below the bank-full level) and a **permanent** watercourse from 10 ha (a river,
water across its whole bed). All three can be changed (half hectares, 1–500; ephemeral ≤ intermittent ≤ permanent, and 0
leaves out an ephemeral or intermittent class). **Widths ease** from cell to cell: a stream's width at each end of a
piece is the mean of its own and its neighbour's on the main stem, so a river widens over a cell where a tributary comes
in; a valley floor's width is eased along the flow over four cells and held at both ends of a piece; and both vary along
the way by a slow noise some 150 m across (±15 % the stream, ±25 % the floodplain). A dry bed keeps its stones: the
River Rock Lab's bed stones lie dry across an ephemeral bed and the outer bed of an intermittent one, its bank stones
reckoned from the bed's bank-full level. Off, a stream begins at a third of a km² and is always permanent. No
threshold is under two of the hydrology's cells: on a planet of 10 km a cell is about 60 m, so 1 ha holds; on the largest
planets the floor is higher. A landed square takes in the intermittent and permanent streams, not the dry beds. **Dendritic drainage**
makes the streams join into branching trees. Steepest descent alone sends the paths down an even slope side by side to the
sea; with this on, (1) each cell drains to one of its lower neighbours chosen with some chance, weighted by the fall (so
the paths wander and meet, as random walks down a slope do), and (2) three times over, each channel's valley (deeper and
wider the more it drains) is taken into account, so a larger channel takes in the smaller ones running beside it as
tributaries. On a 10 km planet with streams from 1 ha, about a fifth fewer streams reach the sea or a lake on their
own, and each has half again as many tributaries. Roads still bridge only the streams as made.

**Clouds from orbit.** Seen from high orbit the cloud cover fades away (between two and four cloud heights above the
terrain), so the whole planet shows; **Clouds seen from orbit** in the weather settings keeps them.

**Stones and boulders (`rockgen.js`).** Within 110 m of the eye the terrain carries real stones, each a mesh made by
`OzoneRockGen` (the technique follows the MIT-licensed Rock Generator, bamyazi.github.io/RockGenerator; its notice is in
the file's header). A stone starts as a superellipsoid on an icosphere, is cut by fracture planes and chips (a soft
minimum, so the edges are rounded by the kind's roundness), then given lumps, ridged cracks, pits and, for layered
kinds, bedding grooves. Each comes at three levels of detail (1280, 320 and 80 triangles), one unit across, set partly
into the terrain, with ambient occlusion in its hollows and underside. Kinds: **boulder**, **block**, **slab**,
**rubble**, **cobble** (water-worn, no cuts), **shelf** (a bedded ledge) and **spire**.

Where they lie is decided by `site()`, from the terrain tile's own masks (cliff, scree, talus, boulder field), slope,
convexity, the height above the nearest water and the depth under it:

| Site | Where | Kinds | Size |
| --- | --- | --- | --- |
| talus | at the foot of cliffs | block, rubble, boulder | 0.25–3.2 m |
| ledge | on cliff edges (mask 0.3–0.75) | shelf, slab, block | 0.6–3 m |
| scree | scree slopes | rubble, block, slab | 0.15–1.2 m, dense |
| outcrop | convex ridges over 12° | shelf, slab, block | 1.2–5 m |
| riverbed, bank | in and beside rivers | cobble, boulder | 0.12–1.6 m, wet, algae below the water |
| beach | sea shores | cobble, boulder | 0.12–1.4 m, wet |
| underwater | to 6 m deep | cobble, boulder, block | 0.2–2.2 m, algae |
| scatter | open ground everywhere else | by biome (below) | by biome; in fields |

**Open country.** On open ground the stones are those of the biome, and they lie in **fields**: a slow patchiness over a
few hundred metres, so most of the land has a few and some of it a great many (up to one stone in 30 m², and the
fields' stones are larger too). Open biomes carry far more than forests:

| Biome | How many (× forest) | What lies there |
| --- | --- | --- |
| tundra, alpine | 4–5 | glacial erratics: large rounded boulders up to 3.4 m, frost-shattered blocks and rubble |
| savanna | 3 | granite tors: rounded boulders up to 3.8 m, half of them heaped together (kopjes) |
| steppe, chaparral | 2.5–3.5 | slabs and blocks of layered rock, some boulders |
| desert, badlands, gold, glass | 3 | angular blocks, slabs, rubble and a few wind-cut spires |
| volcanic | 4 | rough rubble and blocks |
| grassland, heath, violet | 1.8–2.4 | a few low boulders, half buried |
| forests and the rest | 1 | a few boulders, mossed |

No two stones are the same: each is stretched, squashed or flattened along its own axes, tipped a little, and the large
ones are **set into the terrain** (up to a third of their height in grassland, less in the desert). Many lie in
**clusters**: a large stone with two to seven smaller ones of the same rock round it, its fragments or its pile. Their
tint follows a slow **lithology** field (one district's rock is paler or redder than the next), and moss varies from
stone to stone. **Rocks and boulders**, in the **PLANTS & GROUND** menu, turns them all off
(none drawn, none stood on; kept between visits). Stones are laid again wherever the terrain changes (when the rivers and valleys arrive after the planet opens, or where you reshape it), so none is left in the air.

None lie on cliff faces (over 50°, or cliff mask over 0.75) or deeper than 6 m. Stones are drawn instanced (four
variants of each kind, in tiles of about 64 m), with the terrain's rock photographs projected three ways, moss on
their tops in damp biomes, algae and a wet sheen at the water line, snow, and the sun's shadows (they cast them too).
Near the ring's edge they sink away rather than pop. In Walk you can stand on any stone over half a metre. The old
small rocks in the plant cover of badlands, glass and rock biomes are replaced by them. **Ground debug ▸ stones**
turns them off; `OzonePlanetView.stones(n)` lists up to n of them (latitude, longitude, size, kind).

The Studio's own *Rock* species now uses the same generator (boulder, block, rubble and slab, three levels of detail).

*Limits:* the car drives through stones; the meshes are made on the main thread, a few each frame, not in a worker.

**Work on the planet.** The panel's tools act on the globe itself, in any way of travelling, from orbit or on foot:

| Tool | What a drag does |
| --- | --- |
| **Paint** | Lays the chosen biome on the land under the brush: its terrain, its plants, its colour from orbit. The brush's edge is ragged, like the planet's own. |
| **Raise / Lower** | Lifts or sinks the terrain under the brush, most at its middle. Ground sunk below the sea floods. |
| **Level** | Draws the terrain toward the height where the stroke began. |

The brush is 3 m to 3 km across (no more than a quarter of the radius); its outline follows the pointer on the terrain.
While a tool is chosen a drag works the terrain, and right-drag or Shift-drag turns the view. **Undo** takes back the
last stroke, **Clear all** everything. The strokes are kept in this browser, by planet (seed and settings), up to
6,000 of them; the planet opened again is as it was left, and a square landed on worked ground has the new terrain and
biomes.

**Streamed forest (experimental, off by default)** — `forestlayer.js`, `forestworker.js`. Tick **Streamed forest** in
the planet's panel (or open the page with `?forest=1`) and the plants above are replaced by a forest built the way
large open worlds do it, so that a tree is the same tree from the terrain to orbit:

- **Forest tiles** describe patches of ground, not trees: four linear bytes a texel (R density as the chance a candidate
  is kept; G and B together the two kinds of tree, five bits each, and the chance of the second kind in six; A a size factor, where a tree's height
  is its kind's nominal height × (0.35 + 0.9 × A/255) × (1 ± 0.14)), with a separate byte saying whether there is data
  at all. Species pairs are read exactly, never filtered or averaged. Coarser tiles are sampled at their own scale.
- **Seed cells** are fixed on the terrain (about 192 m; 245 m on a 10 km planet, whose cube faces divide by powers of
  two), each 64 × 64 candidate *lanes*. A lane's whole-number address and the planet's seed are hashed, separately,
  for its place in the lane, whether it is kept, its kind, height, turn and tint. Tile level, eye position and loading
  order never enter, so zooming, reloading or revisiting cannot move a tree. Density is corrected for the terrain a
  lane covers, so the cube's stretch does not thin the forest. Trunks stand along the planet's "up".
- **Tiers** are chosen by a tree's height on the screen in canvas pixels, `height / (2 · distance · tan(fov/2)) ×
  canvas height`: 500 px and over the full model, 200–500 the light model, 3–200 one picture on a quad, under 3 the
  terrain's colour only. Each kind has three views, taken here from its light model: from the side, from 45° up and
  from overhead (each tree changing over at a slightly different angle). Each view is kept as colour and as facing, so
  a far tree is lit by the planet's sun at its hour and under its weather, as a near one is. One side view serves
  every compass direction: a far tree does not show a different side as you go round it.
- **Where it runs.** WebGL 2 has no compute shaders, so cells are made in a worker (on the page if a worker cannot
  start) and drawn instanced, 32 bytes a tree, a far cell in one draw (each tree kept or left out by its own size on
  the screen, in the shader), under fixed caps (cells in reach, trees drawn, cells being made, uploads a
  frame). Past a cap the terrain's canopy colour stays. Cells left behind are freed; nothing is kept for the planet.
- **DEBUG** beside the tick shows seed-cell outlines, the texel under the eye, counts by tier, and colours by tier or
  by placement. `OzonePlanetView.route()` in the console flies a fixed ground-to-orbit journey and returns frame times.

The trees are **modelled placements, not surveyed trees**. On the planet their density and kinds come from its biomes
(painted ones included), which is also what colours the terrain, so the three views agree. `forestlayer.js` also holds an
offline, formula-made Acadian fixture (stands in tenths, a lake, an open bog, a treed bog, a brook swamp, a cut, a
strip with no data) used by `test/forestlayer.test.js` to hold the rules for water, wetlands and missing data. The
planet is invented, so its forest is not meant to match any real place: it reuses the engine's existing species as
stand-ins. Grass, forbs, heath, shrubs and stones grow between the trees near you, as without it. With the streamed
forest on, the terrain's canopy colour follows the same stands the trees come from (darker where conifers lead, lighter
under hardwoods), so the forest too far to draw as trees shows the stands it would have.

**Landing.** The outline on the terrain is the **working square**: where the view is centred in orbit, where you are
when flying or walking, or the spot you marked by clicking the globe (Esc clears the mark). **LAND HERE** cuts that
square (250 m to 4 km a side, and no more than 0.8 of the radius) out of the planet, laid out flat with distances and
bearings from its centre kept true, and opens it as an ordinary project: hydrology and channels are modelled on it, the
sea (where the square or its surroundings reach it) is water at 0 m, and its biomes are the globe's own, laid out to
be repainted: every cell of the square's paint is the planet's biome at that spot — the climate's, or what was painted
there on the globe — as the land cover has it (`planet.js`: `patch().layout()`, with `LANDED` saying which of the
engine's biomes each of the planet's is laid out as). The terrain beyond the square is the planet's own, drawn to the horizon. The square is
listed in the recent areas as *Square of a planet*; a project keeps only the planet's settings and the point, and the
square is generated again when it is opened. The **◍ GLOBE** button in the top bar goes back to the planet, over the
square.

**The same rivers and lakes in the square (1.71).** A landed square's rivers are the globe's: each keeps its reach id
(so the river named on the globe is the one in the square), its lakes keep their ids and levels, and a river that comes
into the square brings what it drains beyond it — the square's own hydrology is given that drained area where the river
enters, and carries it down. Without that, a river entering a 1 km square would drain only the square and its halo. The
hydrology panel says how many of the planet's rivers were kept by id and how many bring their area in.

Limits, plainly: what is done to a square (earthworks, paint, placed objects) is not drawn back onto the globe, and
work on the globe is kept in the browser it was done in, not in a project file. A square landed before the globe was
worked on keeps its stored biome paint until it is repainted. Nothing can be placed on the globe (objects, roads,
buildings: land a square for those). A square
landed before 1.53 keeps the northern biomes it was given then, for the same reason. The
engine has a **Desert**, a **Tundra** and a **Dry grassland** (steppe, savanna) of its own for the planet's, in the
brush's list like any other; its other biomes are the northern ones of Atlantic Canada, so the rest of a square takes
the nearest of them — spruce–fir where the planet is boreal, mixedwood for temperate forest, hardwood for the tropical
and cloud forests, meadow for grassland and alpine meadow, heath barren for dry scrub, rock outcrop for bare rock and
lava, bare ground for the ice cap (the engine has no snow to lay on a square), and the strange forests as the forests
they most resemble, in ordinary colours. From 1.54 a landed square brings the globe's
**lakes and rivers** with it: each lake stands as water at the planet's own level, and each river is traced as a mapped
stream and cut as a channel, beside the valley streams the explorer's hydrology works out for itself (a square landed
before 1.54 keeps the water it was given then until it is landed again). Its plants are the engine's northern species, which stand in for
the tropics' and the desert's as well: a tropical forest here is tall maple and birch, not palms. Colours on the
globe are per tile vertex, so biome edges are soft from orbit and sharpen as you come down.

**From orbit**, a far tile's colour at each point is the mean of five places round it, so a biome's edge is a gradient,
not a staircase of cells; and the terrain carries detail at every scale down to what a pixel covers (kilometre mottling,
drier and greener country, bare rock on steep slopes, then fields and stands, then grain), each scale fading to its mean
as it gets finer than a pixel, so nothing sparkles. High up, the land is lit per pixel by relief finer than its mesh
(made of the same noise as its mottling, so ridges and their colour agree, and stronger in mountains), and its biomes'
colours are a little stronger. The sea's waves are too small to see from there, but they still roughen it: the sun's glint
spreads into a broad soft sheen, as on photographs of the Earth from space (lakes and rivers stay smoother). Seen from
space, the air round the planet's edge glows: blue on the day side, warm along the terminator, nothing at night, tinted by
the chosen atmosphere, fading in as you climb and gone near the terrain. Behind it are two layers of stars, each star with
its own colour, and a faint nebula of two colours lying along a band of the sky, with dark lanes of dust in it; its colours
and the band's direction come from the planet's seed, so each planet has its own sky.

How it is made: `planet.js` is the planet as numbers (pure, tested in `test/planet.test.js`): `elev(direction, detail)`
from seeded 3D noise sampled on the sphere itself, so there is no seam or pole pinch; a climate from latitude, height and
moisture belts; the quadtree of tiles over a cube blown into a ball, with `lodTiles()` choosing them for a viewpoint and
`buildTile()` making one; and `patch()`, the flat square. `planetview.js` draws it in its own canvas and WebGL context
over the engine's, which rests meanwhile. From the console: `OzonePlanetView.open({ seed, radius, sea, relief, temp, ridge, sharp, open, dens, cover })` (ridge −1 rolling, 0 natural, 1 ranges; cover 0 forest, 1 no forest, 2 no trees),
`OzonePlanetUI.land(settings, lat, lon, size)`.
