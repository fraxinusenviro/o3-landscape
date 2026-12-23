# Deadfall: sources

- `logo.webp` — the Deadfall logo. Supplied by the project owner (transparent background); resized and re-encoded here.
- `figures/survivor.glb` (in the repository's `figures/`) — the player: the hooded rogue of **KayKit: Adventurers Character Pack 1.0**
  by Kay Lousberg (kaylousberg.com), CC0 1.0. `tools/pack-kaykit.py` kept its skeleton and 20 of its 76 clips (walk, run, aim,
  shoot and reload with one hand and with two, strike, kick, throw, flinch, use), left out its own props, and sorted its
  triangles into 30 flat colours from its palette picture.
- `sky.js` — the animated sky behind the logo and the lobby: written for this game (a fragment shader; no images).
- Everything else is the engine's: the island and its town are generated (`island.js`, `city.js`), the dead and the two other
  groups are the city's own modelled citizens (`citizens.js`, `library/people.bin`) drawn with a different pose and tint, the
  wrecks are its cars (`library/cars.bin`), and the props (crates, sandbags, the transmitter) are built in `shapes.js`.
- The sounds are synthesised in `play.js` (WebAudio; no samples).
- The story, the names and the text are written for this game (`story.js`).
