# Scenes: templates and the block model

A **scene** is a small project built by hand in the Scene Editor (Home ▸ Scene Editor): a square of ground 100 m to 1 km
a side, with what is placed on it. It is an ordinary project on an empty site, saved as it changes.

## Starting from a template

*Open a scene* offers ten templates. Each card's picture is the template's own terrain, drawn as a small block.

| Template | Ground | Water | Surface | Light |
|---|---|---|---|---|
| Blank site | level (or gentle relief) | none | grass | midday |
| Rolling meadow | swells of about 4 m | none | grass | afternoon |
| Island | a high core falling to a shore all round | sea 1 m below the site's level | grass | midday |
| Mountain range | sharp ridges and valleys | none | stony ground | morning |
| Terraced rock | five stepped benches | none | heath | golden hour |
| Dunes | long ridges and dry hollows | none | sand | golden hour |
| Cliff cove | a cliffed plateau round a bay | sea in the bay | grass | afternoon |
| Wooded islet | a small rise in a wide shallow | shallow water | moss | morning |
| Mountain lake | a hollow ringed by hills | a lake in the hollow | heath | blue hour |
| Valley | a flat floor winding between two sides | none | grass | afternoon |

A template sets nothing that cannot be changed afterwards:

- **Terrain ▸ Landform** picks another landform, takes it away (*None*), or shuffles it (another of the same kind).
  The landform lies under the relief (*The lie of the land*) and under everything sculpted, so sculpting and placed
  objects stay when it changes.
- **Water**: the level is the scene's groundwater, measured from the site's own level; every hollow below it fills.
- **Surface** and **Light** are the scene's usual ones.
- Laying a template is one step of **Undo**.

A landform's heights are shares of the site's side: an island on a 100 m site and on a 1 km site are the same shape.
No plants are placed by a template; the palette, Place and Scatter are how a scene is planted.

## The block model

The cube in the view's corner draws the scene as a **block cut out of the terrain**: its sides show humus, subsoil and
bedded rock, water that reaches the edge is cut in section, the sky and the country round the square give way to a plain
backdrop, the block throws a soft shadow, and there is no haze. It is on for a scene made from a template and is kept
with the scene.

It changes how the edge of the square is drawn in the Scene Editor and nothing else. The terrain, the water, the tools
and the project are the same; *Open in Studio* shows the same scene in its country, under its sky. The sides cast no
shadow and nothing can be placed on them. The soil and rock drawn on them are illustrative: they are not the Geological
Studio's layers.
