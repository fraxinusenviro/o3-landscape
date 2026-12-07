# Deadfall: sources

- `zombie.glb` — the rigged zombie. Supplied by the project owner as "Rigged zombie – procedural character prototype":
  original procedural geometry, skeletal rig and motion, with no external mesh or image assets (its build script generated
  every vertex, texture and clip). This is the package's reduced version (`zombie_lod1.glb`): 4,846 vertices, 8,222
  triangles, 23 joints, clips Idle, Shamble, Walk, Run, Attack, HitReaction, Stumble, Death, Crawl, Rise. Y up, +Z forward,
  metres, about 1.79 m tall.
- `rifle.webp` — the first-person rifle and hands. Supplied by the project owner as a picture with a transparent
  background; trimmed and re-encoded here.
- `logo.webp` — the Deadfall logo. Supplied by the project owner (transparent background); resized and re-encoded here.
- `sky.js` — the animated sky behind the logo: written for this game (a fragment shader; no images).
