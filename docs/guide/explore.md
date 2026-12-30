# Explore: any ground, moved through

OZONE has three renderers. Studio's is for working on a place. The Island's is for moving through one: ground streamed
round you, plants, water, weather, and the walk, drive and fly the games are played with (Pigeon City and Deadfall run on
it). Since 4.3 any flat ground can be handed to it.

## From Studio

Press **Explore this ground** (under Walk · Fly · Orbit · Drive), or **E** while in Orbit.

- You arrive where the Studio camera is: on foot from Walk or Orbit, at the wheel from Drive, in the air from Fly.
- **Back to Studio** (top right) returns. Nothing in the project changes.
- Inside the square the ground is exactly the ground in Studio, earthworks included. Ponds and lakes are there at their
  levels. Forest stands where the canopy is 2 m or taller.
- Beyond the square the country is invented: it carries on from the edge and eases into low hills.

What does not come across yet: the plants and models you placed (trees are planted by cover, so a wood is a wood but not
tree for tree), painted ground, and data layers.

## From the Wind Farm Simulator

Press **Explore on the ground** (beside 3D · Plan). The site opens in a new tab with the machines turning, the access tracks
as roads and the crane pads. Your design stays open in the simulator's tab; close the new tab when done.

The tracks and pads lie on the natural ground: the cut and fill of the design is not shaped into it.

## Getting about

The same everywhere this renderer is used: **1** walk, **2** fly, **4** drive; WASD or the stick; Shift runs; Space jumps;
on a touch screen there are Jump and Run buttons, and a light push of the stick is a small step.

## For developers

`explore.js`. The pure core is `OzoneExploreCore`: `region()` writes a region round a square of ground, `settle()` and
`turn()` set solid models down in it, `pack()` / `unpack()` carry a site between pages. `OzoneExplore.openStudio()` and
`OzoneExplore.openSite(site)` are the two doors. Tests: `test/explore.test.js`.
