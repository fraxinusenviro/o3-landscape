# Procedural Islands

Open **Procedural World → Island** in the start screen. Choose a mainland diameter from 3 to 40 km. The target area is π × (diameter / 2)². The calculation counts connected mainland cells inside the shoreline, including inland lakes. Offshore islands are extra. A narrow land bridge can change the area abruptly between iterations.

For a repeatable example, use **Glaciated Maritime**, seed **4211**, diameter **12 km**, coast detail **65**, forest tendency **75**, Acadian mix, relief **1.00**, Rural and the initial settlement seed **42**. The expected result is 113.10 km² of mainland, three village centres and 83 buildings. Resettle changes the settlement seed independently of relief and drainage. Forest tendency adjusts the likelihood of woodland on suitable sites. It is not a percentage of the island.

## Explore and edit

- **Explore in 3D** opens the regional mesh with threefold vertical exaggeration. Drag to rotate, switch to Pan to move the centre, and use the zoom buttons or cycle through villages. Centre square transfers the centre to the launch map.
- Tap dry land on the map to move the white square. Auto locate selects the first settlement or dry land near the centre.
- **Open Studio square** loads 500 m, 1 km, 2 km or 4 km into the ordinary editor. Vegetation uses streamed communities. The same procedural world project can be reopened through the recent project list. The source key includes regional parameters and the square location. Give separate windows distinctive project names.
- Each Studio square keeps its own paint and edits. Overlapping squares share the original regional model. Studio changes do not propagate to other windows or back into the regional mesh.

## Implementation

The worker runs the same generator as the synchronous fallback. Regional resolution is 513, 769 or 1025 nodes per side over a domain 1.8 times the equivalent diameter. The regional DEM uses a warped spine, aligned relief and four parameter sets. The glacial features and geology are visual approximations. Priority flood establishes inland spill heights and downhill routing. Regional stream lines carry upstream area into the existing Studio hydrology window.

Coast distance, westward exposure, slope, elevation, lake adjacency, flow and patch noise select existing paint brushes. The settlement pass selects dry, gentle sites, lays out local roads, frontage buildings and driveways, then attempts least-cost connections. The Studio adapter grades building pads and passes footprint rings to the existing OSM mesh renderer. Roads and buildings are synthetic and require no map service.

The regional viewer is for inspection. Detailed plants, driving, walking and terrain editing run inside Studio squares. The regional viewer uses the land-cover raster and building meshes. The road solver does not construct bridges, guarantee every connection or perform detailed cut and fill. Crossings, steep lots and coarse shoreline cells merit inspection. There is no dynamic tide, island-wide edit reconciliation or device-specific performance calibration.

## Verification

Run `node --test test/procworld.test.js test/island.test.js test/island-launch.test.js`. The launch test simulates DOM, storage and the terrain handoff. Check real WebGL2 and touch behaviour separately. Test switching between Island, Landscape and Real Terrain, reopening painted projects, zooming the largest island and inspecting buildings and road crossings at ground level.
