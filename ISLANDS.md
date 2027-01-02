# Procedural Islands

Open the **Island Creator** in the start screen. Choose a mainland diameter from 3 to 40 km. The target area is π × (diameter / 2)². The calculation counts connected mainland cells inside the shoreline, including inland lakes. Offshore islands are extra. A narrow land bridge can change the area abruptly between iterations.

For a repeatable example, use **Glaciated Maritime**, seed **4211**, diameter **12 km**, coast detail **65**, forest tendency **75**, Acadian mix, relief **1.00**, Rural and the initial settlement seed **42**. The expected result is 113.10 km² of mainland, three village centres (one of crofts, one of beach houses, one of thatch) and 195 buildings, 83 of them on farms along the roads and 20 on beaches. *Village buildings* chooses what the villages are built of. Resettle changes the settlement seed independently of relief and drainage. Forest tendency adjusts the likelihood of woodland on suitable sites. It is not a percentage of the island.

## Explore and edit

- **3D overview** opens the regional mesh with threefold vertical exaggeration. Drag to rotate, switch to Pan to move the centre, and use the zoom buttons or cycle through villages. Centre square transfers the centre to the launch map.
- Tap dry land on the map to move the white square. Auto locate selects the first settlement or dry land near the centre.
- **Open Studio square** loads 500 m, 1 km, 2 km or 4 km into the ordinary editor. Vegetation uses streamed communities. The same procedural world project can be reopened through the recent project list. The source key includes regional parameters and the square location. Give separate windows distinctive project names.
- Each Studio square keeps its own paint and edits. Overlapping squares share the original regional model. Studio changes do not propagate to other windows or back into the regional mesh.

## Travel island

Choose **Travel island** from the launcher, or select **Fly** (shortcut **2**) from a loaded island in Studio. Flight from Studio begins at your current map position, then continues across the whole island at true scale. In Island Travel you can switch to **Walk** or **Drive** anywhere you can land. Choose **Back to Studio** to return to the same editing square and camera. You can travel between settlements without loading new Studio projects. Try seed 4211 and select **Road tour** for an automatic drive along a main road from the nearest available route endpoint.

| Control | Action |
| --- | --- |
| Left stick or W/S | Forward and reverse |
| Stick sideways or A/D | Strafe on foot or in flight, steer when driving |
| Drag the scene or use arrow keys | Turn and pitch the camera. Left/right arrows steer in Drive |
| ↑ / ↓ buttons or E / Q | Climb and descend in flight |
| Boost or Shift | Faster walking and flying |
| Brake or Space | Brake in Drive. In Fly, Space brakes and cancels cruise |
| Detail | Toggle grass, grown trees and their shadows, ground relief and distant forest. Off also caps the view at 1100 pixels wide |
| Chase | Show the Studio field pickup from behind in Drive |
| Village | Fly over the next settlement |
| Route | Preview a drive to a numbered village, then start from the nearest point on the main road |
| Local map | Toggle between the full island and a 1.4 km map |
| Tap either map | Fly to that point |
| Set Studio square | Return to the picker with the square centred on your position |

Switching to Walk or Drive lands on clear ground at the current coordinates. Trees, buildings, steep slopes and deep water block travel on the ground. Return to Fly to get around obstacles. Road tour checks for obstructions and stops when blocked. Steer or brake to take over. Ending a tour leaves the camera on the road. Route previews follow shared junctions between main roads and mark the first obstacle found by the drive controller. Blue squares on the local map mark bridges. Route previews use the main roads and exclude driveways and village streets.

Travel uses a separate first-person renderer with a cached quadtree, instanced trees, graded building pads and the existing building meshes. The closest tile is 32 m across with 24 subdivisions. The extra detail comes from procedural sampling. Regional elevation and lake grids retain their original resolution. With Detail enabled, plants, grass, ground and shadows are drawn with the planet's code (`naturekit.js`): grown trees within about 120 m and pictures of them out to 1.75 km, saplings, shrubs and low plants by habitat, blades of grass to 64 m, and the sun's shadows to about 125 m. Until the plants have grown, and with Detail off, simplified crowns stand in. Detail also adds low stones on banks, beaches and outcrops using the Studio rock generator. The same surfaces appear when walking, driving and flying close to the ground. Ground photographs blend with regional colours and the planet ground-cover shader. Shallow water blends the visible bed with sky reflections, animated ripples and foam. Building materials use the Studio mesh classifications for siding, roofing and foundations. Bridge decks have abutments and solid rail profiles. Stream locations still follow the regional drainage model. Travel reads the generated island before local Studio edits.

Drive uses each vehicle's own wheelbase, steering that is tight at street speed and gentle at high speed, surface-dependent acceleration and braking (B, Space or the Brake pedal), and a damped view that follows the grade. The road tour looks ahead for bends. Wheels leave tracks off the pavement (`tiretracks.js`). Chase mode uses the Studio field pickup geometry and the island controller. Wheel animation and the Studio suspension simulation are outside this model.

## Flight controls

Fly behaves like a stabilized survey drone. WASD and the left touch stick move relative to the heading, and dragging the scene or using the arrows aims the camera. The left stick has a centre dead zone. Touch climb and descent buttons can be held while moving.

| Flight control | Action |
| --- | --- |
| Survey / Travel / Transit or V | Cycle speed limits of 43, 223 and 468 km/h |
| Boost or Shift | Temporarily raise the flight speed limit |
| Cruise or C | Maintain forward movement at the selected speed. Reverse, Space, Hover or leaving the page cancels cruise |
| Q / E or ↓ / ↑ | Descend or climb. Release to capture the current altitude |
| Page Down / Page Up or mouse wheel | Adjust the target in 10 m steps. Hold Shift for 50 m steps |
| Numeric altitude field | Enter a target in metres, referenced to the selected altitude mode |
| Hold ASL / Follow AGL or H | Hold height above sea level or clearance above the local surface. Switching captures the current height in the new reference |
| Hover | Stop horizontal movement and capture the current altitude |

The flight readout shows speed, heading, vertical rate, and altitude in both references. Clearance assist can override the selected target temporarily over terrain, roofs and tree crowns. It samples the path ahead, then returns to the selected target when clear. The controller uses conservative height estimates for vegetation and buildings. It does not simulate aircraft aerodynamics.

## Implementation

The worker runs the same generator as the synchronous fallback. Regional resolution is 513, 769 or 1025 nodes per side over a domain 1.8 times the equivalent diameter. The regional DEM uses a warped spine, aligned relief and four parameter sets. The glacial features and geology are visual approximations. Priority flood establishes inland spill heights and downhill routing. Regional stream lines carry upstream area into the existing Studio hydrology window.

Coast distance, westward exposure, slope, elevation, lake adjacency, flow and patch noise select existing paint brushes. The settlement pass selects dry, gentle sites, lays out local roads, frontage buildings and driveways, then attempts least-cost connections. The buildings come from the rural generator (`ruralgen.js`), one style to a village; farmsteads follow along the connecting roads and a few huts on the nearest beach. The Studio adapter grades building pads and passes footprint rings to the existing OSM mesh renderer. Roads and buildings are synthetic and require no map service.

The regional viewer is for inspection. Studio squares provide the detailed plant models, vehicle simulation and editing tools. The regional viewer uses the land-cover raster and building meshes. Travel places short bridge decks at stream intersections where the crossing and approaches fit a straight stretch of road, including stretches spanning multiple collinear grid segments. The bridge geometry and driving surface share the same grade profile. Acute crossings, intersections near segment ends and large water bodies can remain at grade or disconnected. Bridge decks are generated for Travel and are absent from Studio squares. Crossings, steep lots and coarse shoreline cells merit inspection. There is no dynamic tide, island-wide edit reconciliation or device-specific performance calibration.

## Verification

Run `node --test test/procworld.test.js test/island.test.js test/island-launch.test.js test/islandtravel.test.js`. The launch test simulates DOM, storage and the terrain handoff. Check real WebGL2 and touch behaviour separately. Test switching between Island, Landscape and Real Terrain, reopening painted projects, zooming the largest island and inspecting buildings and road crossings at ground level.
