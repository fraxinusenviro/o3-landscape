# City art: picture brief for Codex

The cities of OZONE and Pigeon City are getting public art and advertising (3.2). Every picture can be painted in
code by `cityart.js`, so nothing here is missing: each file below is one more picture for the cities to choose from. **All of the first set is
in and hanging** (`docs/cityart/codex.webp`): eight paintings, eight advertisements and eight shop signs to a city, the rest painted. More
may be added: a new painting's name goes in `PAINTED` in `cityart.js`. **The sections are in order
of how much they would improve the game; each picture stands alone, so stop anywhere.**

**Where the work is:** repository `fraxinusenviro/o3-landscape`, branch `claude/peaceful-clarke-5cayfy`.

| Look at | What it is |
|---|---|
| [`docs/cityart/pictures.webp`](cityart/pictures.webp) | What the code paints today: paintings, advertisements, shop signs, at their true proportions |
| [`docs/cityart/sculptures.webp`](cityart/sculptures.webp) | The fourteen families of sculpture (3D, for the look only: none are asked for) |
| [`docs/cityart/street-pieces.webp`](cityart/street-pieces.webp) | What the pictures hang on, and the giant goods on roofs (the pale areas are where a picture goes) |
| [`cityart.js`](../cityart.js) | The palettes (`PALETTES`), the goods and their slogans (`GOODS`), the trades (`TRADES`) |

**Deliver:** only new files under `textures/cityart/` (sections 1 to 4) and `games/pigeoncity/art/` (section 5), on a branch of their own named
`codex/city-art`, started from the branch above. Please change no code, and do not touch `sw.js`, `version.js` or any `.js` file: **a new file is not loaded
until its name is added there**, which is done separately. Add `textures/cityart/CREDITS.md` with, for each file, how it was made and its licence.
Everything must be original, or CC0 / CC-BY with the author named.

## For all of them

- WebP, sRGB, quality about 85, exactly the size given. Flat and square-on: no frame, wall, perspective, reflections, shadow of a board, or mock-up.
- They are seen from 5 to 80 m, in sun, rain and dark, and are shrunk to half their size or less. **Large shapes, strong contrast, few details.**
  Check each at 128 px wide: if it no longer reads, it is too fine.
- Keep what matters 6% away from every edge. Avoid pure white and pure black over large areas (about `#fbf7ee` and `#1c1b1f` instead).
- No real brands, logos, people or places, no copies of a known painting or of a living artist's manner, no politics or religion, nothing gory.
- Variety counts more than polish: no two of a set should share a colour scheme and a layout.

## 1. Advertisements, wide

`textures/cityart/ad-wide-<good>-<n>.webp`, **1024 × 512**. For boards by the main roads and the freeway. Two or more of each good, if possible.

Goods: `fizz` `sauce` `jam` `coffee` `boots` `paste` (toothpaste) `radio` `lamp` `chair` `flakes` (breakfast cereal) `soap` `socks` `cheese` `clock`.
Others are welcome; name them the same way.

A made-up maker, what it is, a short dry slogan, and one big picture of the thing. Makers sound like *Old Barnacle*, *Moth & Wren*, *Button & Puddle*,
*Kelp Bros.* Slogans are deadpan and slightly wrong: “Holes at no charge.” “Right twice a day.” “Left and right included.” “Grandmother’s, legally.”
At most 12 words in all, the smallest letters at least 40 px high, **every word spelled correctly**. If lettering cannot be made to come out right,
leave the words out, keep the left or right 55% plain, and end the name in `-blank`: the words are then set in code.

A mix of styles: mid-century poster, screen print, painted sign, bold cartoon, seventies catalogue photograph.

## 2. Advertisements, tall

`textures/cityart/ad-tall-<good>-<n>.webp`, **512 × 1024**. The same, for lit panels and pillars on the pavement and for walls. The maker above, the thing
in the middle, the slogan below; with `-blank`, the top 25% and the bottom 20% are left plain.

## 3. Paintings

`textures/cityart/art-wide-<name>.webp`, **1024 × 512**, and `textures/cityart/art-tall-<name>.webp`, **512 × 1024**. Twelve or more of each. No words.

For boards in parks and squares, and murals several storeys high. The code already does flat geometry (stripes, circles, grids, waves, shards), so what is
most wanted is **what code does badly**: thick brush and palette knife, washes and drips, torn-paper collage, linocut, aerosol and stencil, textile and
mosaic, half-abstract harbours, rooftops, birds, fish, hands, plants, weather, night streets. Pigeons may turn up in a few.

## 4. Shop signs

`textures/cityart/sign-<trade>.webp`, **512 × 512**, transparent outside the sign's own shape (disc, shield, oval or square, filling 94% of the height).

Trades: `cafe` `keys` `books` `fish` `hair` `optic` `bread` `shoes` `teeth` `bikes` `pets` `time` `music` `plants` `tools` `art`.
One bold emblem, as painted, enamelled or carved, and the one word below it in capitals (CAFÉ, KEYS …). It must read from 20 m.

## 5. Plates for the old stones (Pigeon City)

The other part of 3.2: great stones out in the country round the city, older than the Order of the Returning Wing, to be found on foot. What the code
builds: [`docs/cityart/old-stones.webp`](cityart/old-stones.webp), and, as they stand in the game, [`docs/cityart/old-stones-in-place.webp`](cityart/old-stones-in-place.webp). `games/pigeoncity/art/plate-wild-<name>.webp`, **1200 × 800**,
under 180 kB, in the manner of the other plates there (`plate-eye.webp`, `plate-nest.webp`): hand-coloured etching on old paper, one source of light, quiet lower
third, no words.

| Name | What |
|---|---|
| `seven` | A ring of seven great leaning stones on open grass, each with a sign cut in it |
| `eight` | A ring of eight; seven are ancient, the eighth is white and new |
| `table` | A dolmen: a vast flat stone on five uprights, laid for somebody much larger |
| `avenue` | Two long rows of standing stones leading across the fields to nothing |
| `head` | An enormous stone pigeon's head, half buried in turf, its amber eye open |
| `needle` | One tapering stone, fourteen metres high, seven signs one above the other |
| `doorway` | Three stone doorways one inside another, the sky in the last one a different colour |
| `stair` | A spiral of kerbstones that grows taller toward the middle |
| `cairns` | Five cairns in a row, each a small stepped city, each larger than the last |
| `ring` | A great ring of stone standing on its edge, a ball hung in the middle: an eye |
| `egg` | A stone egg as large as a house in a nest of boulders, cracked, with light in the crack |
| `wings` | Two fans of seven tall slabs, spread like wings |
| `claw` | Three stone toes, taller than a person, coming up out of the ground |
| `sleeper` | A pigeon the size of a church lying under the grass; from above one sees what the hill is |

The look of it all, the seven signs and the colours: `docs/PIGEON_CITY_ASSETS.md` (“The look”), and `SIGNS` in `games/pigeoncity/shapes.js`.

## Checks before handing over

- Names and sizes exactly as above; lower case, no spaces.
- `textures/cityart/` is under 8 MB in all, no one file there over 200 kB.
- Every word on every picture has been read back, letter by letter.
- One contact sheet of all of them, `docs/cityart/codex.webp`.
