# Deadfall as a first-person shooter: the plan

Working note for whoever does the work. Delete this file when the last phase lands.

## Where things stand

- The view switches between over-the-shoulder and first person (`T`, `keep 'first'`, `first()` at `play.js:171`).
  First person is a thin layer: one box-built weapon mesh (`shapes.js` `weapon(id)`) placed in front of the eye in
  `carry()` (`play.js:177`, the `own` branch at `:182`), a CSS crosshair, a CSS scope overlay for the rifle
  (`look()` at `:173`, `s.zoom` → the engine's `lensK`).
- There are no arms, no sights to look down, no camera recoil, no sway or bob, no sprint/crouch/lean, and the weapon
  mesh is drawn in the world pass, so it clips into walls and takes the world's fog and ruin.
- Shots are already cast from the camera (`fire()` at `:219` uses `render.view`), with spread, bloom and aim assist.
  That core stays.
- The third-person player is the KayKit figure (`FIGURE` at `:150`, `figures/survivor.glb`, `tools/pack-kaykit.py`,
  engine support: `play.figure`, `poseWalker`, `s.slots`, mover `axes`, `figure.js` `skin(…, over)`). The owner does
  not like its look.

## Decisions (made; change only if the owner says so)

1. **First person only on foot.** Remove the `T` toggle, the touch "View" button and `keep 'first'`. Driving keeps
   its chase camera. `s.seeWalker` is false on foot except in the two places a body is useful: the death fall and the
   lobby/ending card (use a city citizen there, as before the KayKit figure).
2. **Remove the KayKit figure**: `figures/survivor.glb`, `tools/pack-kaykit.py`, `FIGURE`/`pose`/`play1`/`GRIP` in
   `play.js`, the `figure:` hook, its `sw.js` entry, its SOURCES.md and README paragraphs. **Keep the engine
   additions** (`play.figure`, `poseWalker`, `s.slots`, mover `axes`, `skin(…, over)`): they are generic, tested and
   cost nothing unused. `cast: me.who` goes back to being the body that is seen.
3. **Arms and weapons are modelled in code**, not downloaded: sleeves, gloves and four weapons built with the
   `WK.maker()` kit in a new `games/deadfall/viewmodel.js`, at far higher detail than today's boxes (they fill a third
   of the screen). No licence, no style clash, no rigging: each piece (upper sleeve, forearm, hand, each weapon part
   that moves: slide, pump, bolt, magazine) is a rigid mover with its own `axes`, placed each frame from a small pose
   table. This is the same technique as the rifles the guards carry, taken further.
4. **The viewmodel gets its own pass.** A world-pass mover clips into walls and fogs. Add `render.hands` (a list like
   `render.movers`) drawn after the world and before post, with the depth buffer cleared (or depth range 0–0.1), its
   own narrower lens (fixed ~55° regardless of `s.zoom`), no fog, no ruin, lit by the same sun and sky.

## Phases

Each phase ends playable, with `node --test test/*.test.js` green and a headless screenshot check
(Playwright + swiftshader, as before; frames are ~1/s, so drive time-based things by setting state, not waiting).

### 1. First person only, and clean up
- Decisions 1 and 2. `look()`: `s.seeWalker = false` on foot. Remove the third-person branches of `carry()` and the
  legacy `hand()` helper. Keep `manGuns` (the guards' rifles).
- Menu text, `tips`, README controls: drop "T view".
- Done when: no figure on foot, no dead code referencing `FIGURE`, tests green, sw cache suffix bumped.

### 2. The hands pass (engine)
- `islandflight.js`: `render.hands` drawn in `render()` after the scene, before bloom/post. Uniforms: its own
  projection (`HANDS_K`, fixed), view = identity (meshes are given in eye space: +z forward, +y up, +x right; convert
  in the draw so `play.js` never touches world coordinates for the viewmodel). Reuse the mover shader path with
  `U.ruin = 0`, fog off, and a small ambient lift so the gun is readable at night.
- Shadows: hands do not cast; they do receive the sun term (use the world sun direction rotated into eye space).
- Done when: a test box drawn through `render.hands` stays in the same screen place while turning, never clips into a
  wall when the player stands against it, and is unchanged by the rifle's zoom.

### 3. Viewmodels
- `viewmodel.js`: `arms()` (two sleeves, two gloved hands with separate thumb and finger block), `pistol`, `shotgun`,
  `rifle`, `bar`, each returning named parts with a pivot (`slide`, `pump`, `bolt`, `mag`, `body`).
  Budget: ~1,500–3,000 triangles a weapon. Worn steel, wood, tape, cloth: the island's look, not showroom.
- A pose is `{ gun: [x,y,z, yaw,pitch,roll], right: …, left: …, parts: { slide: z, … } }` in eye space.
  Pose tables per weapon: `hip`, `ads`, `sprint`, `lowered` (near a wall or a friendly), `reload` as keyframes
  (time → pose), `fire` as an impulse, `draw`/`holster`. Interpolate with one spring per channel.
- Done when: all four weapons read clearly at hip and ADS in screenshots at 1280×720 and 800×600.

### 4. Feel
- **ADS for real**: right button/C moves the gun so its sights sit on screen centre; pistol and shotgun use iron
  sights (front post, rear notch modelled so they line up); lens to 1.25× / 1.15×. The CSS crosshair fades out in
  ADS and returns at hip. The rifle keeps the scope overlay above 1.6× (already built); below that it shows the scope
  body coming to the eye.
- **Recoil**: per weapon `{ kickPitch, kickYaw, recover }` applied to `s.pitch`/`s.yaw` (camera actually climbs and
  mostly returns), plus viewmodel kick-back and a slide/pump/bolt part animation. Replace the flat `kick` scalar.
- **Sway and bob**: viewmodel lags mouse movement (spring), bobs with `s.speed`, drops and tilts when sprinting,
  settles on landing. Breath sway in the scope, held steady with Shift for 3 s.
- **Movement**: Shift sprint (no fire while sprinting, 0.2 s to come back up), Ctrl/C-hold crouch (eye 1.05 m, spread
  ×0.6, quieter steps → feeds `A.noise`), optional lean Q/E only if keys allow (Q is weapon swap now: move swap to
  wheel/1–4 only if lean is added; otherwise skip lean). Check what the engine's walk controller already offers
  (`s.eyeY`, jump on Space) before adding; crouch probably needs an engine hook `s.crouch` → eye height and collision
  radius unchanged.
- **Melee**: bar swing as a keyframed arc across the screen with a hit-stop of 60 ms on contact; `V` is a rifle-butt
  jab with whatever is held.
- **Reload you can read**: magazine out/in, shells thumbed one at a time for the shotgun (reload becomes per shell and
  interruptible by firing: change `R.reload`/`R.tick` in `rules.js` and its tests), bolt cycle on the rifle between
  shots (already `every: 1`).
- Done when: each of the above is visible in a scripted screenshot sequence and `rules.js` tests cover the per-shell
  reload.

### 5. Feedback
- Hit marker (crosshair tick, distinct for head and kill), directional damage arc on the HUD, low-health vignette
  that pulses, muzzle flash as a hands-pass sprite plus a one-frame world light, shell casings ejected as short-lived
  movers, bullet impacts by surface (brick dust, car sparks, flesh), near-miss tracers from guards.
- Sound (all synthesised in `play.js` today): separate tail and mechanical layers per weapon, dry-fire click,
  footsteps by surface and stance, a heartbeat under 25 health.
- Enemies react: stagger direction from the shot, headshot drop, the dead reach and lunge inside 2 m so melee range
  is legible from the eye.

### 6. Tune for first person
- The dead were tuned for a camera 2 m behind the player. From the eye, anything behind is invisible: add a threat
  indicator (sound first, then a faint edge arc) and lower flank spawn rates; re-tune grab range, guard accuracy at
  range, and the rifle's hip penalty.
- Touch: fire, aim, reload, swap, crouch, sprint laid out for thumbs; gamepad triggers (`gamepad.js`).
- Picture presets (`GFX`): the hands pass is cheap, but confirm the "fast" preset still holds its frame target.
- Docs: README Deadfall section, SOURCES.md, version bump, sw cache suffix.

## Order and size

1 and 2 are small and unblock everything (half a day together). 3 is the bulk of the visible quality (a day or more;
it is modelling by code and iterating on screenshots). 4 is where it starts to feel like a shooter. 5 and 6 are
polish and can be cut per item.

## Risks

- **Code-built arms may look blocky.** Mitigation: gloves and sleeves hide anatomy; spend triangles on silhouette
  (rounded forearm via `M.turned`, chamfered receiver). If it still disappoints after phase 3, the fallback is a
  CC0 first-person arms model drawn through the same hands pass with `figure.js` skinning; the pass and pose tables
  carry over unchanged.
- **Headless frames are slow**, so feel (recoil, sway, timing) cannot be judged here. The owner must play phase 4 and
  report; expect one tuning round.
- **Engine edits are pinned by source tests** (`test/bench.test.js`, `controls.test.js`, `gamepad.test.js`): update
  the pinned strings when the touched lines change.

## Standing rules for the work

Branch `claude/affectionate-heisenberg-pqavi8`; push to `main` only when the owner says so; no pull request unless
asked; never skip a test to get green; bump the `sw.js` cache suffix with any shipped asset change.
