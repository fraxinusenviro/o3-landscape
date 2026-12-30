# OZONE Landscape: vision

**Status: a draft, written at 4.0 from what the code does.** It states the product as it stands and the direction the
last hundred releases point in. The owner's to correct: where this and the owner disagree, the owner is right and this
file changes.

## What it is

OZONE Landscape is a platform for building, exploring and playing in landscapes, real and generated, from a surveyed
site up to a whole planet.

One sentence each for the things that make that true:

- **A landscape is a world, not a picture.** It has ground, water that runs over it, plants that grow where they would,
  rock under it, roads on it, and where there are people, a town with streets, traffic, interiors and a life of its own.
- **Real and made-up ground are the same kind of thing.** A square of LiDAR terrain, an island grown from a seed and a
  patch of a planet are all worlds, and what works on one works on the others.
- **Scale is continuous.** The same project can be a 500 m study square, the island it sits on, or the planet that
  island is part of.
- **It runs where a browser runs.** No install, no account, no server of its own. A phone, a tablet and a desk.

## How it got here

It began (1.0) as a viewer: NRCan HRDEM terrain of Atlantic Canada in 3D, with modelled hydrology, watercourses cut into
the ground, and procedural vegetation communities. It was named for that: the OZONE Terrain & Vegetation Engine.

Since then it has grown four ways, and the name stopped describing it:

1. **From looking to authoring.** Earthworks, the Watercourse, Road, Waterbody, Geological and Atmosphere studios, the
   Scene Editor, projects, layout sheets.
2. **From one square to whole worlds.** The Island Creator, the City Creator, the planet, the Terrain Lab.
3. **From terrain to life.** Cities with traffic, people who talk and hit back, animals, vehicles, interiors, sewers and
   subways, sound.
4. **From tool to play.** Four games, each a web app of its own, on the same worlds.

4.0 renames the product **OZONE Landscape** and describes it as it is.

## Who it is for

- **People who work with land**: ecologists, planners, engineers and their clients, who need to see a site, change it,
  and show somebody else what the change means. The Wind Farm Simulator and the design studios are for them.
- **People who make worlds**: for a game, a lesson, a story or their own pleasure.
- **People who play**: who never open Studio, and meet OZONE Landscape as a game.

The first group is where it came from and is not being left behind: every number the design studios report is still a
real one, and a generated landscape is never passed off as a surveyed one.

## Principles

These are already how the code is written; they are stated so they stay that way.

1. **Five layers.** Worlds, Simulation, Exchange, Presentation, Experiences
   ([ARCHITECTURE.md](ARCHITECTURE.md)). A layer uses only itself and what is below it.
2. **Experiences are peers.** Studio, Island, Planet, the labs and each game stand on the same lower layers. None of
   them is the thing the others are carved out of, and none may be needed in order to run another.
3. **A world is numbers first.** What a place is and what happens in it are worked out without a screen, so they can be
   tested, run in a worker, saved, sent and drawn three different ways.
4. **The same seed makes the same world.** A saved game or a shared island is a handful of numbers, not a copy.
5. **Honest about what is real.** Surveyed and synthetic are never confused. A source that cannot be read is refused
   and named, not guessed at.
6. **No build, no framework.** Plain files a person can open, read and serve from anywhere.
7. **Works in the field.** Offline where it can be, on a phone where it can be.

## Where it is going

In rough order of how settled each is:

- **One nature, one city, one way of moving, everywhere.** The three renderers still differ where they need not (see
  "What is not yet shared" in ARCHITECTURE.md). The direction since 1.79 has been to share by modules rather than to
  merge the renderers, and that stands.
- **Games that can leave home.** A game should be able to live in a repository of its own, pinned to a version of
  OZONE Landscape, and take only the layers it needs. 4.0 writes down what the lower layers are and takes the first
  shared pieces out of the games; ARCHITECTURE.md lists what is left to do.
- **OZONE GIS as its home for project work.** OZONE GIS (Fraxinus OZONE) holds the field data and the map of record;
  OZONE Landscape shows what a place is like and what a design would do to it. The two stay separate programs, and
  OZONE GIS serves OZONE Landscape beside itself, behind the same sign-in: a place on the map opens in 3D, the
  project's layers are read live for its square, and the 3D project is kept with the mapping project it belongs to.
  Still owed: designs handed back as layers from every studio. The Exchange layer is where that lives.
- **A public site that is the games.** What this repository publishes itself is for playing. A level made from a
  real job carries none of the job's details, and nothing is on the public site that nobody listed.
- **More of the world.** Elevation worldwide since 1.98; vegetation, land cover and roads that are as true outside
  Atlantic Canada as inside it are the work still owed.

## What it is not

- Not a GIS. It reads GIS data and hands results back; the record lives in OZONE GIS.
- Not a general game engine. It makes landscapes and what lives in them, and games that happen there.
- Not a survey. Nothing it generates is evidence of what is on the ground.
