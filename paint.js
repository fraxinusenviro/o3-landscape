/* OZONE — painting biomes (classic script after layers.js; shares the explorer's globals).
 *
 * A brush for the land model. Pick a biome, drag on the ground (or on the plan view), and the square is repainted with it:
 * the ground surface changes at once, and the vegetation — in every source: the procedural forest, the forest on DSM canopy
 * heights and the plant communities — is regrown to match when the stroke ends.
 *
 * HOW IT WORKS   A painted biome is a STAND in the same land model the GIS layers fill (gis.js, layers.js): a land class
 *                (which sets the ground surface), a species composition, a crown closure and a stand height, plus what a
 *                photo-interpreted inventory stand does not carry — how wet the ground is and the biome's own palette of
 *                shrubs and ground plants. Paint is kept on its own 256² raster and laid over whatever the layers say, so
 *                erasing gives the mapped stand back, and reloading the layers keeps the paint. The vegetation passes need
 *                no special case: they already read stands.
 *  THE BRUSH     Size 2–80 m; SHAPE (round, square or diamond); HARDNESS (100% paints the whole shape; lower, the outer part
 *                thins out toward the edge, cell by cell, so the biome feathers into what is there); density (crown closure
 *                for a forest, cover for the rest); stand age for forest biomes
 *                (regenerating, young, mature, old: the stand height); natural edges (the outline is roughened, and the
 *                vegetation reads the land model a few metres off the point, so two biomes interfinger rather than meet
 *                on a line). Undo and redo by stroke, fill the square, clear.
 *  WHAT IS KEPT  The paint, per terrain, in this browser (localStorage `ozone.paint.<terrain>`, run-length encoded).
 *
 *  SCATTERING    The same brush, with its size, shape and hardness, also scatters MODELS (the build toolbar's SCATTER tool):
 *                drag, and the chosen model — or a mix of its group — is dropped under the brush at the chosen amount per
 *                100 m², thinner toward a soft edge. A stroke is one step of Undo.
 *  GRASS         The same brush paints dense grass (the build toolbar's GRASS tool, T): its strokes, undo and the plan view's
 *                shapes go to grass.js while that tool is in hand.
 *  THE CONTROLS  A compact bar (the build toolbar, builder.js, shows it): the biome is a dropdown, not a list.
 *
 * The biomes are plausible assemblages for Atlantic Canada, written as rules — not habitat models, and not observations. */
const PAINT = { active: false, tool: 'biome', biome: 'sprucefir', radius: 14, shape: 'round', hard: 1, amount: 3, density: 0.8, age: 'mature', natural: true, overlay: true, erasing: false, over: 'all', n: 256, drops: [],
  grid: null, brushes: [], stands: [], cells: 0, undo: [], redo: [], cursor: null, stroke: null, composeAt: 0, pending: false };
(function () {
  const BIOMES = {
    sprucefir: { group: 'Forest', label: 'Spruce–fir forest', color: [0.10, 0.48, 0.38], cls: 'forest', forest: true, height: 18, comp: { rspruce: 0.5, bfir: 0.35, wbirch: 0.1, wspruce: 0.05 },
      plants: { grass: 0.2, forb: 0.8, fern: 0.7, heath: 0.7 }, note: 'Red spruce and balsam fir, a little birch; needle litter, sparse ferns.' },
    mixedwood: { group: 'Forest', label: 'Acadian mixedwood', color: [0.33, 0.60, 0.28], cls: 'forest', forest: true, height: 20, comp: { rspruce: 0.25, bfir: 0.1, hemlock: 0.1, smaple: 0.2, ybirch: 0.2, rmaple: 0.1, wbirch: 0.05 },
      note: 'Spruce, hemlock and fir with sugar maple and yellow birch.' },
    hardwood: { group: 'Forest', label: 'Tolerant hardwood', color: [0.87, 0.50, 0.12], cls: 'forest', forest: true, height: 21, comp: { smaple: 0.5, ybirch: 0.3, rmaple: 0.1, wbirch: 0.1 },
      plants: { fern: 1.5, forb: 1.3, grass: 0.3 }, note: 'Sugar maple and yellow birch on leaf litter, ferns beneath.' },
    hemlock: { group: 'Forest', label: 'Hemlock grove', color: [0.20, 0.62, 0.74], cls: 'forest', forest: true, height: 23, comp: { hemlock: 0.72, rspruce: 0.14, ybirch: 0.14 }, shrubs: 0.3, ground: 0.45,
      plants: { _: 0.4, fern: 0.5 }, note: 'Deep shade under hemlock: little grows beneath.' },
    pine: { group: 'Forest', label: 'White pine stand', color: [0.62, 0.44, 0.16], cls: 'forest', forest: true, height: 24, comp: { wpine: 0.65, rspruce: 0.15, rmaple: 0.1, wbirch: 0.1 }, shrubs: 0.8,
      plants: { heath: 2.2, grass: 0.6, fern: 0.6 }, note: 'Tall white pine over heath and bracken on dry ground.' },
    redpine: { group: 'Forest', label: 'Red pine stand', color: [0.78, 0.30, 0.16], cls: 'forest', forest: true, height: 22, comp: { rpine: 0.75, wpine: 0.15, rmaple: 0.05, wbirch: 0.05 }, shrubs: 0.5,
      plants: { heath: 1.2, grass: 0.5, fern: 0.5, _: 0.3 }, note: 'Red pine (often planted, in rows) with clean, orange-barked stems over a needle floor and bracken.' },
    jackpine: { group: 'Forest', label: 'Jack pine stand', color: [0.58, 0.60, 0.18], cls: 'forest', forest: true, height: 13, comp: { jpine: 0.7, bspruce: 0.15, wbirch: 0.1, rmaple: 0.05 }, shrubs: 1,
      plants: { heath: 2.6, grass: 0.4, fern: 0.4, forb: 0.3, cladonia: 0.8 }, note: 'Open, crooked jack pine on the driest sandy, rocky or burnt ground, over blueberry heath and lichen.' },
    birch: { group: 'Forest', label: 'Birch and maple (young)', color: [0.94, 0.87, 0.36], cls: 'forest', forest: true, height: 14, comp: { wbirch: 0.55, rmaple: 0.25, bfir: 0.2 }, shrubs: 1.3,
      plants: { fern: 1.4, grass: 0.8, shrub: 1.3 }, note: 'Early-successional white birch and red maple with fir coming up beneath.' },
    swamp: { group: 'Water and wetland', label: 'Treed swamp', color: [0.30, 0.40, 0.66], cls: 'forest', forest: true, height: 13, comp: { bspruce: 0.4, tamarack: 0.25, rmaple: 0.25, bfir: 0.1 }, wet: true, wetness: 0.72,
      tex: { peat: 0.55, floor: 0.45 }, plants: { tallfern: 2.6, sedge: 1.5, fern: 0.6, alder: 1.6, grass: 0.2, sphagnum: 1.4, tussock: 0.5, cottongrass: 0, crowberry: 0, cladonia: 0 }, note: 'Black spruce, tamarack and red maple on wet peat; cinnamon fern and sedge.' },
    bog: { group: 'Water and wetland', label: 'Open bog', color: [0.58, 0.36, 0.58], cls: 'bog', height: 5.5, trees: 0.1, comp: { bspruce: 0.7, tamarack: 0.3 }, wet: true, wetness: 0.85, shrubs: 0.9, ground: 0.9,
      plants: { sedge: 0.45, rush: 0.35, heath: 2.6, cattail: 0.25, fern: 0.1, tallfern: 0.2, grass: 0.08, forb: 0.2, shrub: 0.3, alder: 0.3, sphagnum: 3, cottongrass: 1.8, crowberry: 1.4, tussock: 0.3, cladonia: 0.6 }, note: 'Sphagnum and peat, heath shrubs and sedge, stunted black spruce and tamarack.' },
    marsh: { group: 'Water and wetland', label: 'Marsh', color: [0.36, 0.78, 0.82], cls: 'meadow', trees: 0, wet: true, wetness: 0.97, shrubs: 0.15, ground: 1.6, tex: { peat: 0.55, field: 0.45 },
      plants: { cattail: 4, sedge: 2.6, rush: 2.6, grass: 0.4, fern: 0, tallfern: 0.2, forb: 0.1, heath: 0, shrub: 0.2, alder: 1, tussock: 1.2, sphagnum: 0, cottongrass: 0, crowberry: 0, cladonia: 0 }, note: 'Cattail stands, sedges and rushes on saturated ground; no trees.' },
    thicket: { group: 'Open and barren', label: 'Alder thicket', color: [0.62, 0.72, 0.30], cls: 'brush', height: 7, trees: 0.16, comp: { rmaple: 0.4, wbirch: 0.3, bfir: 0.3 }, shrubs: 2.4, ground: 1.1,
      plants: { alder: 3.2, shrub: 1.2, heath: 0.2, sapling: 1.2, fern: 1.2 }, note: 'Dense alder and willow clumps with a few young trees.' },
    regen: { group: 'Disturbed', label: 'Regenerating cut', color: [0.82, 0.63, 0.44], cls: 'harvest', height: 4.5, trees: 1.1, comp: { bfir: 0.4, rspruce: 0.25, wbirch: 0.25, rmaple: 0.1 }, shrubs: 1.6, ground: 1.3,
      plants: { grass: 1.2, fern: 1.3, shrub: 1.3, heath: 0.6, sapling: 2 }, note: 'A harvest coming back: dense young fir, spruce and birch over slash.' },
    meadow: { group: 'Open and barren', label: 'Meadow, old field', color: [0.82, 0.90, 0.46], cls: 'oldfield', height: 8, trees: 0.05, comp: { wspruce: 0.4, wbirch: 0.3, tamarack: 0.3 }, shrubs: 0.5, ground: 1.5,
      plants: { grass: 3, forb: 2, fern: 0.3, sedge: 0.5, heath: 0.3, alder: 0.3 }, note: 'Tall grass and forbs, a scatter of shrubs and young white spruce.' },
    pasture: { group: 'Open and barren', label: 'Pasture, lawn', color: [0.52, 0.86, 0.40], cls: 'agri', trees: 0, shrubs: 0, ground: 0.5, plants: { grass: 2.4, forb: 0.5, _: 0 }, note: 'Short grass; nothing else.' },
    barren: { group: 'Open and barren', label: 'Heath barren', color: [0.76, 0.46, 0.44], cls: 'barren', height: 6, trees: 0.05, comp: { bspruce: 0.45, jpine: 0.25, wpine: 0.15, wbirch: 0.15 }, shrubs: 1.5, ground: 0.6,
      plants: { heath: 3, shrub: 0.3, alder: 0, grass: 0.5, fern: 0.6, forb: 0.3, crowberry: 1.6, cladonia: 1 }, note: 'Blueberry and huckleberry heath over rock, a few stunted conifers.' },
    bare: { group: 'Open and barren', label: 'Bare ground, gravel', color: [0.66, 0.64, 0.62], cls: 'coastal', trees: 0, shrubs: 0, ground: 0, tex: { gravel: 0.75, rock: 0.25 }, plants: { _: 0 }, note: 'Nothing grows: gravel and stony ground.' },
    // Water. Painting it digs the ground into a basin (water.js) and fills it: open water about 1.8 m deep in the middle,
    // shallow water about 0.4 m, both shelving to the shore. Shallow water grows emergent plants; open water nothing.
    openwater: { group: 'Water and wetland', label: 'Open water', color: [0.12, 0.34, 0.62], cls: 'water', trees: 0, shrubs: 0, ground: 0, water: 1.8, tex: { sand: 0.45, mud: 0.55 }, plants: { _: 0 },
      note: 'A pond or lake: the terrain is dug into a basin about 1.8 m deep and filled.' },
    shallows: { group: 'Water and wetland', label: 'Shallow vegetated water', color: [0.25, 0.55, 0.55], cls: 'bog', trees: 0, shrubs: 0.1, ground: 1.8, water: 0.4, wet: true, wetness: 1, tex: { mud: 0.7, peat: 0.3 },
      plants: { cattail: 5, sedge: 2.4, rush: 3, grass: 0.4, tussock: 0.8, _: 0 }, note: 'Shallow water, about 0.4 m, thick with cattails, sedges and rushes.' },
    saltmarsh: { group: 'Water and wetland', label: 'Salt marsh', color: [0.62, 0.66, 0.40], cls: 'meadow', trees: 0, shrubs: 0, ground: 1.6, wet: true, wetness: 0.8, tex: { saltmarsh: 0.8, mud: 0.2 },
      plants: { grass: 3.2, sedge: 1.2, rush: 0.8, _: 0 }, note: 'Cordgrass and salt hay on tidal mud; no trees or shrubs.' },
    mudflat: { group: 'Water and wetland', label: 'Mudflat', color: [0.42, 0.38, 0.34], cls: 'coastal', trees: 0, shrubs: 0, ground: 0.08, wet: true, wetness: 0.9, tex: { mud: 1 }, plants: { sedge: 0.4, _: 0 },
      note: 'Bare tidal or drawdown mud, a few sedges at most.' },
    // Shores
    sandbeach: { group: 'Shore', label: 'Sand beach', color: [0.90, 0.80, 0.56], cls: 'coastal', trees: 0, shrubs: 0, ground: 0.2, tex: { sand: 1 }, plants: { grass: 1.2, _: 0 },
      note: 'Sand, with a little beach grass (marram) toward its back.' },
    gravelbeach: { group: 'Shore', label: 'Gravel beach', color: [0.62, 0.60, 0.56], cls: 'coastal', trees: 0, shrubs: 0, ground: 0.1, tex: { gravel: 0.75, sand: 0.25 }, rocks: { density: 0.15, size: [0.06, 0.2] }, plants: { grass: 0.6, _: 0 },
      note: 'Shingle: gravel and pea stone with a little sand.' },
    wavecut: { group: 'Shore', label: 'Wave-cut shore', color: [0.38, 0.39, 0.38], cls: 'coastal', trees: 0, shrubs: 0, ground: 0, tex: { rock: 0.78, cobble: 0.22 }, rocks: { density: 0.77, size: [0.22, 2.8] }, plants: { _: 0 },
      note: 'Exposed marine ledges, fractured blocks and storm cobbles with a dark splash zone.' },
    cobblebeach: { group: 'Shore', label: 'Cobble beach', color: [0.55, 0.50, 0.44], cls: 'coastal', trees: 0, shrubs: 0, ground: 0.05, tex: { cobble: 1 }, rocks: { density: 0.55, size: [0.12, 0.45] }, plants: { _: 0 },
      note: 'Rounded cobbles and boulders, as on a storm beach or a river bar.' },
    // Rock and lichen
    lichen: { group: 'Open and barren', label: 'Lichen barren (Cladonia)', color: [0.78, 0.80, 0.70], cls: 'barren', height: 4, trees: 0.03, comp: { bspruce: 0.5, jpine: 0.3, wpine: 0.2 }, shrubs: 0.5, ground: 0.4,
      tex: { lichen: 0.85, rock: 0.15 }, rocks: { density: 0.05, size: [0.3, 1.4] }, plants: { heath: 1.4, grass: 0.3, fern: 0.1, forb: 0.2, crowberry: 1.2, cladonia: 3, _: 0 }, note: 'Reindeer lichen (Cladonia) mats over thin soil and rock, low heath, a few stunted conifers.' },
    outcrop: { group: 'Open and barren', label: 'Rock outcrop', color: [0.50, 0.50, 0.50], cls: 'barren', height: 5, trees: 0.02, comp: { wpine: 0.35, jpine: 0.3, bspruce: 0.35 }, shrubs: 0.3, ground: 0.2,
      tex: { rock: 0.7, lichen: 0.3 }, rocks: { density: 0.35, size: [0.5, 3.2] }, plants: { heath: 0.8, grass: 0.3, cladonia: 0.8, _: 0.1 }, note: 'Bedrock and boulders, lichen on the rock, heath in the cracks.' },
    wildflower: { group: 'Open and barren', label: 'Wildflower meadow', color: [0.86, 0.62, 0.78], cls: 'meadow', trees: 0, shrubs: 0.2, ground: 1.6, tex: { field: 0.8, flowers: 1 },
      plants: { forb: 4, grass: 2, fern: 0.2, _: 0.3 }, note: 'Grasses thick with flowers — goldenrod, asters, fireweed, daisies.' },
    // Added in 1.23: dune, fen, krummholz, blueberry field, floodplain forest, sedge meadow.
    dune: { group: 'Shore', label: 'Sand dune', color: [0.96, 0.88, 0.62], cls: 'coastal', height: 3, trees: 0.01, comp: { wspruce: 0.6, jpine: 0.4 }, shrubs: 0.35, ground: 1.6, dune: 1.6,
      tex: { sand: 1 }, plants: { grass: 3.4, forb: 0.3, shrub: 0.35, heath: 0.2, _: 0.4 },
      note: 'Drifted sand heaped by the wind into ridges and blowouts (the terrain is raised up to about 1.6 m), bound by dune grass (marram), with beach pea, rugosa rose and bayberry.' },
    fen: { group: 'Water and wetland', label: 'Fen', color: [0.46, 0.66, 0.50], cls: 'bog', height: 7, trees: 0.07, comp: { tamarack: 0.88, bspruce: 0.12 }, wet: true, wetness: 1, shrubs: 0.35, ground: 2.2, water: 0.15,
      tex: { peat: 0.5, saltmarsh: 0.3, mud: 0.2 }, plants: { sedge: 2.4, rush: 1.6, grass: 0.8, cattail: 0.25, heath: 0.25, alder: 0.35, forb: 0.3, tussock: 2.2, cottongrass: 1.2, sphagnum: 0.7, _: 0 },
      note: 'Groundwater-fed peatland: shallow water (about 0.15 m) among sedges, rushes and grasses, with scattered tamarack (larch) on the drier hummocks.' },
    sedgemeadow: { group: 'Water and wetland', label: 'Sedge meadow (beaver meadow)', color: [0.70, 0.76, 0.42], cls: 'meadow', height: 6, trees: 0.02, comp: { tamarack: 0.4, bspruce: 0.3, rmaple: 0.3 }, wet: true, wetness: 0.82, shrubs: 0.3, ground: 1.9,
      tex: { peat: 0.45, saltmarsh: 0.35, field: 0.2 }, plants: { sedge: 3.4, grass: 2, rush: 1, forb: 0.6, alder: 0.5, tussock: 3.2, _: 0 },
      note: 'A drained beaver flowage or wet meadow: tussock sedge and bluejoint grass on saturated muck, alder at the edges, the odd tree.' },
    krummholz: { group: 'Shore', label: 'Coastal krummholz (tuckamore)', color: [0.20, 0.38, 0.30], cls: 'forest', forest: true, height: 3.2, comp: { wspruce: 0.5, bfir: 0.4, bspruce: 0.1 }, shrubs: 1.2, ground: 0.6,
      tex: { heath: 0.4, floor: 0.6 }, plants: { heath: 1.6, grass: 0.5, fern: 0.2, crowberry: 0.8, cladonia: 0.4, _: 0.3 },
      note: 'Wind-clipped white spruce and balsam fir in a dense mat a man\'s height or less, as on exposed headlands.' },
    blueberry: { group: 'Open and barren', label: 'Blueberry field (managed)', color: [0.56, 0.30, 0.52], cls: 'barren', trees: 0, shrubs: 0.1, ground: 0.6,
      tex: { heath: 1 }, plants: { heath: 4.2, grass: 0.4, forb: 0.2, _: 0 },
      note: 'Lowbush blueberry, kept by burning or mowing: an even carpet of heath with no trees.' },
    floodplain: { group: 'Forest', label: 'Floodplain forest (intervale)', color: [0.45, 0.72, 0.55], cls: 'forest', forest: true, height: 22, comp: { rmaple: 0.45, smaple: 0.2, wbirch: 0.1, wspruce: 0.15, bfir: 0.1 }, wet: true, wetness: 0.55, shrubs: 0.5,
      tex: { floor: 0.7, field: 0.3 }, plants: { tallfern: 3.6, forb: 1.2, grass: 0.6, fern: 0.4 },
      note: 'Silver and red maple (silver maple is drawn with the sugar maple model), elm and ash stand-ins, over a carpet of ostrich fern on silty river terraces.' },
    // Added in 1.53: the planet's own open country, so a square landed from the globe (planet.js's LANDED) is what the globe shows.
    desert: { group: 'Desert', label: 'Desert', color: [0.86, 0.72, 0.48], cls: 'coastal', trees: 0, shrubs: 0.12, ground: 0.1, tex: { sand: 0.85, rock: 0.15 }, rocks: { density: 0.06, size: [0.15, 0.9] },
      plants: { grass: 0.5, shrub: 0.6, _: 0 }, note: 'Sand and stony ground, a few stones, dry scrub and a tuft of grass here and there; no trees.' },
    drygrass: { group: 'Open and barren', label: 'Dry grassland (steppe, savanna)', color: [0.72, 0.66, 0.36], cls: 'meadow', height: 8, trees: 0.04, comp: { rmaple: 0.6, wbirch: 0.4 }, shrubs: 0.3, ground: 1.1, tex: { field: 0.6, sand: 0.4 },
      plants: { grass: 2.6, forb: 0.5, shrub: 0.5, _: 0 }, note: 'Dry grass on sandy ground, low scrub and a tree here and there.' },
    tundra: { group: 'Open and barren', label: 'Tundra', color: [0.56, 0.54, 0.40], cls: 'barren', trees: 0, shrubs: 0.6, ground: 0.7, tex: { heath: 0.6, lichen: 0.4 }, rocks: { density: 0.05, size: [0.2, 1] },
      plants: { heath: 2.2, crowberry: 1.8, cladonia: 2, sedge: 0.8, cottongrass: 0.6, grass: 0.3, _: 0 }, note: 'Dwarf shrubs, crowberry, sedge and reindeer lichen over frost-heaved ground; no trees.' },
    // Added in 1.88: farmland. Crops stand in rows (grass.js's crop grasses and the terrain shader's drills and furrows run
    // north–south); an orchard's trees are set out on a grid (`rows`, m) by the procedural forest and by Island Travel.
    // tex.soil: tilled soil with furrows; tex.crop: green drills (under 0.7 close rows, 76 cm; 0.7 and over, wide rows, 2.6 m).
    hayfield: { group: 'Agriculture', label: 'Hayfield', color: [0.66, 0.86, 0.34], cls: 'agri', trees: 0, shrubs: 0, ground: 1.2, tex: { field: 1 },
      plants: { grass: 2.8, forb: 1.1, _: 0 }, note: 'Timothy, clover and orchard grass grown for hay: a thick, even sward knee-high before the cut.' },
    rowcrop: { group: 'Agriculture', label: 'Row crops (potato, soybean)', color: [0.40, 0.62, 0.20], cls: 'agri', trees: 0, shrubs: 0, ground: 0.12, tex: { soil: 0.85, crop: 0.5 },
      plants: { forb: 0.6, _: 0 }, note: 'Potatoes or soybeans on ridges 76 cm apart: green rows over brown, tilled soil.' },
    corn: { group: 'Agriculture', label: 'Corn (maize)', color: [0.24, 0.50, 0.14], cls: 'agri', trees: 0, shrubs: 0, ground: 0.05, tex: { soil: 0.7, crop: 0.45 },
      plants: { _: 0 }, note: 'Field corn in rows 76 cm apart, head-high and more by late summer, tasselled at the top.' },
    grain: { group: 'Agriculture', label: 'Grain (wheat, barley, oats)', color: [0.88, 0.76, 0.36], cls: 'agri', trees: 0, shrubs: 0, ground: 0.1, tex: { soil: 0.4, field: 0.35, sand: 0.25 },
      plants: { _: 0 }, note: 'A cereal sown in close drills, ripening from green to gold.' },
    plowed: { group: 'Agriculture', label: 'Plowed field', color: [0.48, 0.34, 0.22], cls: 'agri', trees: 0, shrubs: 0, ground: 0, tex: { soil: 1 },
      plants: { _: 0 }, note: 'Turned soil in furrows, nothing growing yet.' },
    fallow: { group: 'Agriculture', label: 'Fallow field', color: [0.66, 0.60, 0.36], cls: 'agri', trees: 0, shrubs: 0.05, ground: 0.9, tex: { soil: 0.5, field: 0.5 },
      plants: { grass: 1.4, forb: 1.8, _: 0 }, note: 'Cropland rested for a season: old furrows grown over with weeds and volunteer grass.' },
    orchard: { group: 'Agriculture', label: 'Orchard (apple)', color: [0.56, 0.74, 0.30], cls: 'agri', forest: true, height: 5, rows: 6, comp: { apple_tree: 1 }, shrubs: 0, ground: 0.6,
      tex: { field: 1 }, plants: { grass: 1.6, forb: 0.4, _: 0 }, note: 'Apple trees about 5 m tall set out on a 6 m grid over mown grass alleys.' },
    vineyard: { group: 'Agriculture', label: 'Vineyard', color: [0.42, 0.50, 0.26], cls: 'agri', trees: 0, shrubs: 0, ground: 0.4, tex: { field: 0.55, soil: 0.45, crop: 1 },
      plants: { grass: 1, _: 0 }, note: 'Grapevines trained along wires in rows 2.6 m apart, grass alleys between.' },
    // Added in 1.88: more desert.
    erg: { group: 'Desert', label: 'Sand sea (erg)', color: [0.96, 0.80, 0.50], cls: 'coastal', trees: 0, shrubs: 0, ground: 0, dune: 3, tex: { sand: 1 }, plants: { _: 0 },
      note: 'Bare drifting sand heaped into dunes (the terrain is raised up to about 3 m); nothing grows.' },
    reg: { group: 'Desert', label: 'Stony desert (reg)', color: [0.62, 0.50, 0.38], cls: 'coastal', trees: 0, shrubs: 0.02, ground: 0.02, tex: { gravel: 0.55, sand: 0.3, rock: 0.15 },
      rocks: { density: 0.3, size: [0.05, 0.45] }, plants: { shrub: 0.3, _: 0 }, note: 'Desert pavement: wind-sorted gravel and stones packed over sand, almost bare.' },
    desertscrub: { group: 'Desert', label: 'Desert scrub (sagebrush, creosote)', color: [0.68, 0.64, 0.46], cls: 'coastal', height: 2, trees: 0, shrubs: 1, ground: 0.6, tex: { sand: 0.6, field: 0.15, rock: 0.25 },
      rocks: { density: 0.05, size: [0.1, 0.6] }, plants: { shrub: 2.4, heath: 1, grass: 0.5, _: 0 }, note: 'Grey-green shrubs a metre or so high standing apart on sand and gravel, bunch grass between.' },
    // Disturbance
    burnt: { group: 'Disturbed', label: 'Burnt forest', color: [0.26, 0.22, 0.20], cls: 'dead', forest: true, height: 15, burnt: 0.85, comp: { bspruce: 0.4, rspruce: 0.3, wbirch: 0.3 }, shrubs: 0.6, ground: 0.9,
      tex: { burnt: 0.85, slash: 0.15 }, plants: { forb: 2.2, grass: 1.2, fern: 0.6, heath: 0.4, _: 0.5 }, note: 'After fire: standing charred snags over burnt ground, fireweed and grasses coming in.' },
  };
  const AGES = { regen: ['Regenerating', 0.24], young: ['Young', 0.58], mature: ['Mature', 1], old: ['Old growth', 1.24] };
  const ERASE = 'erase', N = PAINT.n;

  /* ---------------------------------------------------------------- brushes → stands */
  function makeStand(br) {
    const B = BIOMES[br.b], C = HRDEMGis.CLASSES[B.cls], age = AGES[br.a] || AGES.mature, mul = br.d / 0.8;
    const st = { painted: true, biome: br.b, cls: B.cls, color: B.color, comp: B.comp || null, codes: '', kind: null, wet: !!B.wet, wetness: B.wetness, plants: B.plants || null, tex: B.tex || null, water: B.water || 0, dune: B.dune || 0, rocks: B.rocks || null, burnt: B.burnt || 0, rows: B.rows || 0,
      crown: B.forest ? br.d : null, height: B.height ? Math.round(B.height * (B.forest ? age[1] : 1) * 10) / 10 : null,
      label: 'Painted · ' + B.label + (B.forest ? ' · ' + age[0].toLowerCase() : '') };
    // A regenerating forest stand is short and dense; an old one tall and a little more open beneath.
    const trees = B.forest ? clamp(0.25 + br.d * 1.05, 0.25, 1.3) * (br.a === 'regen' ? 1.25 : 1) : (B.trees ?? C.trees) * mul;
    st.f = { canopy: trees, understorey: (B.shrubs ?? C.shrubs) * (B.forest ? (br.a === 'regen' ? 1.5 : br.a === 'old' ? 0.8 : 1) : mul), ground: (B.ground ?? C.ground) * (B.forest ? 1 : Math.min(1.4, mul)) };
    return st;
  }
  function brushIndex() {
    const b = PAINT.biome, forest = BIOMES[b].forest, key = { b, d: Math.round(PAINT.density * 20) / 20, a: forest ? PAINT.age : 'mature' };
    let i = PAINT.brushes.findIndex((q) => q.b === key.b && q.d === key.d && q.a === key.a);
    if (i < 0) {
      if (PAINT.brushes.length >= 250) { i = PAINT.brushes.findIndex((q) => q.b === key.b); if (i < 0) i = 0; showToast('That is a great many different brush settings: the nearest one already used is painted'); return i + 1; }
      PAINT.brushes.push(key); PAINT.stands.push(makeStand(key)); i = PAINT.brushes.length - 1;
    }
    return i + 1;
  }

  /* ---------------------------------------------------------------- the land model with the paint laid over it */
  window.paintCompose = function () {
    const base = (window.wetlandLand ? window.wetlandLand(LAYERS.baseLand || null) : LAYERS.baseLand) || null; // a Wetland Scene's own cover (wetlandscene.js) lies under the paint
    if (!PAINT.grid || !PAINT.cells) { LAYERS.land = base; if (base) uploadLandTextures(); return; }
    const L = base || HRDEMGis.buildLand({}, { n: N, width: S.width, depth: S.depth, lat: S.origin[0], lon: S.origin[1] });
    if (L.n !== N) { LAYERS.land = base; return; }
    const stand = new Int32Array(L.stand), wet = new Uint8Array(L.wet), stands = L.stands.concat(PAINT.stands), off = L.stands.length, g = PAINT.grid, w = L.width, d = L.depth;
    for (let k = 0; k < N * N; k++) if (g[k]) { stand[k] = off + g[k] - 1; wet[k] = PAINT.stands[g[k] - 1].wet ? 255 : 0; }
    const at = (x, z) => { const i = Math.floor((x + w / 2) / w * N), j = Math.floor((z + d / 2) / d * N); if (i < 0 || j < 0 || i >= N || j >= N) return null; const k = j * N + i, s = stand[k];
      return { stand: s >= 0 ? stands[s] : null, wet: wet[k] / 255, road: L.road[k] / 255, hard: L.hard[k] / 255, built: L.built[k] / 255 }; };
    const counts = {}; for (const s of stand) if (s >= 0) counts[stands[s].cls] = (counts[stands[s].cls] || 0) + 1;
    const share = {}; for (const k in counts) share[k] = counts[k] / (N * N);
    LAYERS.land = Object.assign({}, L, { stand, wet, stands, at, share, painted: true });
    uploadLandTextures();
  };
  // The ground follows the brush at once (throttled); the vegetation is regrown when the brush rests.
  let vegTimer = null;
  function recompose(now) {
    if (now || performance.now() - PAINT.composeAt > 45) { PAINT.composeAt = performance.now(); PAINT.pending = false; paintCompose(); }
    else if (!PAINT.pending) { PAINT.pending = true; setTimeout(() => { if (PAINT.pending) recompose(true); }, 50); }
  }
  // A signature of where water and dunes are painted (which cells, which depth or height), to tell whether the ground must be re-dug.
  function waterSig() { const g = PAINT.grid; if (!g || !PAINT.cells) return ''; let h = 0, n = 0; for (let k = 0; k < g.length; k++) { const v = g[k]; if (v && (PAINT.stands[v - 1].water || PAINT.stands[v - 1].dune)) { h = (Math.imul(h, 31) + k * 7 + Math.round((PAINT.stands[v - 1].water || 0) * 10) + Math.round((PAINT.stands[v - 1].dune || 0) * 1000)) | 0; n++; } } return n + ':' + h; }
  window.paintWaterSig = waterSig;
  function regrow(delay = 260) {
    clearTimeout(vegTimer); vegTimer = setTimeout(() => {
      if (PAINT.pending) recompose(true);
      // Painted water changed: dig (or fill back) the basins and refill them before the vegetation is regrown round them.
      const ws = waterSig(); if (ws !== PAINT.waterSig) { PAINT.waterSig = ws; if (typeof rebuildPonds === 'function') { rebuildPonds(); createTerrainMesh(); updateCameraToGround(); } }
      buildForest(); if (window.VegApp && VegApp.invalidate) VegApp.invalidate(); buildMiniBackground(); SHADOW.dirty = true; if (typeof updateLayersPanel === 'function') updateLayersPanel(); renderStats();
    }, delay);
  }

  /* ---------------------------------------------------------------- stamping */
  function ensureGrid() { if (!PAINT.grid) PAINT.grid = new Uint8Array(N * N); }
  // The brush: how far a point is from its centre in the brush's own shape (its edge is at the radius), how much of the
  // brush reaches there (1 inside the hard core, falling to 0 at the edge), and a number fixed to each cell for thinning.
  const SHAPES = ['round', 'square', 'diamond'];
  const reach = (dx, dz) => (PAINT.shape === 'square' ? Math.max(Math.abs(dx), Math.abs(dz)) : PAINT.shape === 'diamond' ? Math.abs(dx) + Math.abs(dz) : Math.hypot(dx, dz));
  const cover = (d, r) => { const h = PAINT.hard; return d <= r * h ? 1 : d >= r ? 0 : 1 - (d - r * h) / (r * (1 - h)); };
  const cellHash = (i, j) => { const q = Math.sin(i * 12.9898 + j * 78.233) * 43758.5453; return q - Math.floor(q); };
  // 'Paint over': which cells a stroke or a fill may change — all, the unpainted, the painted, or one biome's.
  const overOK = (v) => { const o = PAINT.over; return o === 'all' ? true : o === 'empty' ? !v : o === 'painted' ? !!v : !!v && PAINT.brushes[v - 1].b === o; };
  function stamp(x, z, val) {
    const g = PAINT.grid, cw = S.width / N, cd = S.depth / N, r = PAINT.radius, R = r * (PAINT.natural ? 1.2 : 1) + Math.max(cw, cd);
    const i0 = Math.max(0, Math.floor((x - R + S.width / 2) / cw)), i1 = Math.min(N - 1, Math.floor((x + R + S.width / 2) / cw)), j0 = Math.max(0, Math.floor((z - R + S.depth / 2) / cd)), j1 = Math.min(N - 1, Math.floor((z + R + S.depth / 2) / cd));
    let changed = 0;
    for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) {
      const cx = (i + 0.5) * cw - S.width / 2, cz = (j + 0.5) * cd - S.depth / 2, dd = reach(cx - x, cz - z);
      // Natural edges: the outline is roughened by a field fixed to the ground, so overlapping dabs agree where their edges meet.
      const rr = PAINT.natural ? Math.max(Math.min(r, cw * 0.75), r * (1 + 0.24 * fbm(cx * 0.16 + 5.1, cz * 0.16 - 8.3))) : Math.max(r, cw * 0.75);
      if (dd > rr || (PAINT.hard < 1 && cover(dd, rr) <= cellHash(i, j))) continue; const k = j * N + i; if (g[k] === val || !overOK(g[k])) continue;
      if (!g[k] && val) PAINT.cells++; else if (g[k] && !val) PAINT.cells--; g[k] = val; changed++;
    }
    return changed;
  }
  // Scattering: models dropped under the brush as it moves, `amount` per 100 m² of ground newly covered.
  function sprinkle(st, x, z, area) {
    const r = PAINT.radius, want = PAINT.amount * area / 100 + st.carry, n = Math.floor(want); st.carry = want - n; let made = 0;
    // The Scene Designer's rules (sceneobjects.js): minimum spacing, slope and elevation limits, a size and a turn range and a
    // weighted palette decide whether a point takes a model and which; without it, the chosen model goes down as before.
    const SC = window.OzoneScene && OzoneScene.scatterDrop ? OzoneScene : null;
    for (let k = 0; k < n && S.placed.length < 8000; k++) for (let tries = 0; tries < 10; tries++) {
      const dx = (Math.random() * 2 - 1) * r, dz = (Math.random() * 2 - 1) * r, d = reach(dx, dz); if (d > r || cover(d, r) < Math.random()) continue;
      const px = x + dx, pz = z + dz; if (Math.abs(px) > S.width * 0.49 || Math.abs(pz) > S.depth * 0.49) continue;
      if (SC) { if (!SC.scatterDrop(px, pz)) continue; } else placeItem(px, pz, true, typeof builderScatterItem === 'function' ? builderScatterItem() : undefined);
      made++; break; }
    return made;
  }
  const grassTool = () => PAINT.tool === 'grass' && !!window.GrassPaint;
  function strokeTo(x, z) {
    const st = PAINT.stroke; if (!st) return; let changed = 0;
    if (st.grass) { GrassPaint.to(x, z); return; }
    // The erase brush (sceneobjects.js) is the scatter brush taking models away: every placed item under it goes.
    if (st.scatter && st.erase) { const n = OzoneScene.eraseAt(x, z, PAINT.radius, st.last); st.last = [x, z]; if (n) { st.changed += n; afterPlacing(); } return; }
    if (st.scatter) { const r = PAINT.radius, wide = PAINT.shape === 'diamond' ? 1.4 * r : 2 * r;
      if (st.last) { const l = Math.hypot(x - st.last[0], z - st.last[1]); if (l < Math.max(0.5, r * 0.2)) return; changed = sprinkle(st, x, z, l * wide); }
      else changed = sprinkle(st, x, z, PAINT.shape === 'round' ? Math.PI * r * r : PAINT.shape === 'square' ? 4 * r * r : 2 * r * r);
      st.last = [x, z]; if (changed) { st.changed += changed; afterPlacing(); } return; }
    if (st.last) { const dx = x - st.last[0], dz = z - st.last[1], l = Math.hypot(dx, dz), n = Math.max(1, Math.ceil(l / Math.max(0.6, PAINT.radius * 0.35))); for (let q = 1; q <= n; q++) changed += stamp(st.last[0] + dx * q / n, st.last[1] + dz * q / n, st.val); }
    else changed = stamp(x, z, st.val);
    st.last = [x, z]; if (changed) { st.changed += changed; recompose(false); }
  }
  function beginStroke() {
    if (PAINT.tool === 'scatter') { const SC = window.OzoneScene && OzoneScene.begin ? OzoneScene : null; if (SC) SC.begin(); PAINT.stroke = { scatter: true, erase: !!(SC && SC.erasing()), from: S.placed.length, last: null, changed: 0, carry: Math.random() }; return; } // one undo step per stroke
    if (grassTool()) { PAINT.stroke = { grass: true }; GrassPaint.begin(); return; }
    ensureGrid();
    // Paint is drawn through the land model's two switches; a stroke turns them on.
    if (!LAYERS.useVeg || !LAYERS.useTex) { LAYERS.useVeg = LAYERS.useTex = true; for (const id of ['gisVegToggle', 'gisTexToggle']) { const el = document.getElementById(id); if (el) el.checked = true; } }
    PAINT.stroke = { before: PAINT.grid.slice(), brushes: PAINT.brushes.length, cells: PAINT.cells, val: PAINT.biome === ERASE || PAINT.erasing ? 0 : brushIndex(), last: null, changed: 0 };
  }
  function endStroke() {
    const st = PAINT.stroke; PAINT.stroke = null; if (!st) return;
    if (st.grass) { GrassPaint.end(); return; }
    if (st.scatter) { const SC = window.OzoneScene && OzoneScene.commit ? OzoneScene : null; if (SC) SC.commit(st.erase ? 'Erase stroke' : 'Scatter stroke'); if (st.changed) { if (!SC) { PAINT.drops.push({ from: st.from, to: S.placed.length }); if (PAINT.drops.length > 60) PAINT.drops.shift(); } afterPlacing(); window.dispatchEvent(new Event('ozone-placed')); } return; }
    if (!st.changed) { if (PAINT.brushes.length > st.brushes) { PAINT.brushes.length = st.brushes; PAINT.stands.length = st.brushes; } return; }
    PAINT.undo.push({ grid: st.before, cells: st.cells }); if (PAINT.undo.length > 24) PAINT.undo.shift(); PAINT.redo.length = 0;
    recompose(true); regrow(120); save(); syncButtons();
  }
  // A second finger arrived: the stroke the first one began was the start of a pinch, not paint. Put the land back as it was.
  window.paintCancelStroke = function () { const st = PAINT.stroke; if (!st) return; PAINT.stroke = null; if (st.grass) { GrassPaint.cancel(); return; } if (st.scatter) { if (window.OzoneScene && OzoneScene.cancel) OzoneScene.cancel(); else S.placed.length = Math.min(S.placed.length, st.from); afterPlacing(); return; } PAINT.grid = st.before; PAINT.cells = st.cells; if (PAINT.brushes.length > st.brushes) { PAINT.brushes.length = st.brushes; PAINT.stands.length = st.brushes; } if (st.changed) { recompose(true); buildMiniBackground(); } };
  function swapHistory(from, to) {
    const h = from.pop(); if (!h) return; ensureGrid(); to.push({ grid: PAINT.grid.slice(), cells: PAINT.cells }); PAINT.grid = h.grid; PAINT.cells = h.cells;
    recompose(true); regrow(60); save(); syncButtons();
  }
  function whole(val) {
    ensureGrid(); PAINT.undo.push({ grid: PAINT.grid.slice(), cells: PAINT.cells }); if (PAINT.undo.length > 24) PAINT.undo.shift(); PAINT.redo.length = 0;
    PAINT.grid.fill(val); PAINT.cells = val ? N * N : 0; recompose(true); regrow(60); save(); syncButtons();
  }

  /* ---------------------------------------------------------------- kept per terrain */
  const key = () => 'ozone.paint.' + `${S.source}|${S.origin.map((v) => (+v).toFixed(5)).join(',')}|${Math.round(S.width)}x${Math.round(S.depth)}`;
  let saveTimer = null;
  function save() {
    clearTimeout(saveTimer); saveTimer = setTimeout(() => {
      try {
        if (!PAINT.cells) { localStorage.removeItem(key()); return; }
        const g = PAINT.grid, runs = []; let v = g[0], c = 1; for (let k = 1; k < g.length; k++) { if (g[k] === v) c++; else { runs.push(v.toString(36) + '.' + c.toString(36)); v = g[k]; c = 1; } } runs.push(v.toString(36) + '.' + c.toString(36));
        localStorage.setItem(key(), JSON.stringify({ v: 1, n: N, brushes: PAINT.brushes, rle: runs.join(',') }));
      } catch (e) { console.warn('[paint] not saved', e.message); }
    }, 300);
  }
  function load() {
    PAINT.grid = null; PAINT.brushes = []; PAINT.stands = []; PAINT.cells = 0; PAINT.undo = []; PAINT.redo = []; PAINT.stroke = null;
    // Paint that comes with the terrain (a generated world's biomes, procworld.js): { grid, brushes }, taken once and kept as paint.
    const inc = PAINT.incoming; PAINT.incoming = null;
    if (inc && inc.grid && inc.grid.length === N * N && inc.brushes.length <= 250 && inc.brushes.every((b) => BIOMES[b.b])) {
      PAINT.grid = Uint8Array.from(inc.grid); PAINT.brushes = inc.brushes.map((b) => ({ b: b.b, d: clamp(+b.d || 0.8, 0.05, 1), a: AGES[b.a] ? b.a : 'mature' })); PAINT.stands = PAINT.brushes.map(makeStand);
      let cells = 0; for (const v of PAINT.grid) if (v) cells++; PAINT.cells = cells; landOn(); save(); return;
    }
    try {
      const o = JSON.parse(localStorage.getItem(key()) || 'null'); if (!o || o.n !== N || !Array.isArray(o.brushes)) return;
      const brushes = o.brushes.filter((b) => BIOMES[b.b]); if (brushes.length !== o.brushes.length) return;
      const g = new Uint8Array(N * N); let k = 0, cells = 0;
      for (const run of String(o.rle).split(',')) { const [a, b] = run.split('.'), v = parseInt(a, 36), c = parseInt(b, 36); if (!(v >= 0 && v <= brushes.length) || !(c > 0) || k + c > g.length) return; if (v) { g.fill(v, k, k + c); cells += c; } k += c; }
      if (k !== g.length) return;
      PAINT.grid = g; PAINT.cells = cells; PAINT.brushes = brushes.map((b) => ({ b: b.b, d: clamp(+b.d || 0.8, 0.05, 1), a: AGES[b.a] ? b.a : 'mature' })); PAINT.stands = PAINT.brushes.map(makeStand);
    } catch (e) { console.warn('[paint] stored paint not read', e.message); }
  }
  // New terrain (layers.js calls this after clearing the land model): its own paint, if it has any.
  window.paintNewTerrain = function () { load(); PAINT.waterSig = waterSig(); paintCompose(); syncButtons(); renderStats(); };

  /* ---------------------------------------------------------------- pointer: the brush on the ground and on the plan view */
  const pointGround = (e) => { const r = canvas.getBoundingClientRect(); return groundAt((e.clientX - r.left) / r.width * 2 - 1, 1 - (e.clientY - r.top) / r.height * 2); };
  window.paintClick = () => PAINT.active;
  window.paintPointerDown = function (e) {
    if (!PAINT.active) return false;
    S.clicked = true; document.getElementById('centerPrompt')?.classList.add('hidden');
    if (e.button === 2 || e.button === 1 || e.altKey) { S.dragging = true; return true; }       // right-drag or Alt-drag looks around
    if (e.button !== 0) return true;
    try { canvas.setPointerCapture(e.pointerId); } catch (err) { /* synthetic events have no capture */ }
    beginStroke(); const g = pointGround(e); PAINT.cursor = g; if (g) strokeTo(g[0], g[1]); e.preventDefault(); return true;
  };
  canvas.addEventListener('pointermove', (e) => { if (!PAINT.active || S.dragging) return; const g = pointGround(e); PAINT.cursor = g; if (PAINT.stroke) { if (g) strokeTo(g[0], g[1]); else PAINT.stroke.last = null; } });
  canvas.addEventListener('pointerleave', () => { if (!PAINT.stroke) PAINT.cursor = null; });
  for (const ev of ['pointerup', 'pointercancel']) window.addEventListener(ev, () => { if (PAINT.stroke) endStroke(); });
  canvas.addEventListener('contextmenu', (e) => { if (PAINT.active) e.preventDefault(); });
  canvas.addEventListener('wheel', (e) => { if (PAINT.active && e.shiftKey) { e.preventDefault(); e.stopImmediatePropagation(); setRadius(PAINT.radius * Math.exp(-(e.deltaY || e.deltaX) * 0.0015)); } }, { passive: false, capture: true });
  { const mapXZ = (e) => { const r = mapCanvas.getBoundingClientRect(); return [clamp((e.clientX - r.left) / r.width - 0.5, -0.5, 0.5) * S.width, clamp((e.clientY - r.top) / r.height - 0.5, -0.5, 0.5) * S.depth]; };
    mapCanvas.addEventListener('pointerdown', (e) => { if (!PAINT.active || e.button !== 0) return; try { mapCanvas.setPointerCapture(e.pointerId); } catch (err) { /* */ } beginStroke(); PAINT.stroke.map = true; const p = mapXZ(e); PAINT.cursor = p; strokeTo(p[0], p[1]); drawMinimap(); e.preventDefault(); });
    mapCanvas.addEventListener('pointermove', (e) => { if (!PAINT.active) return; const p = mapXZ(e); PAINT.cursor = p; if (PAINT.stroke && PAINT.stroke.map) { strokeTo(p[0], p[1]); buildMiniBackground(); drawMinimap(); } }); }
  window.paintUniforms = function (program) {
    const c = PAINT.active ? PAINT.cursor : null, col = PAINT.tool === 'scatter' ? (window.OzoneScene && OzoneScene.erasing && OzoneScene.erasing() ? [1, 0.35, 0.3] : [0.79, 0.93, 0.62]) : grassTool() ? GrassPaint.color() : PAINT.biome === ERASE || PAINT.erasing ? [1, 0.35, 0.3] : BIOMES[PAINT.biome].color;
    gl.uniform2f(gl.getUniformLocation(program, 'uBrushShape'), SHAPES.indexOf(PAINT.shape), PAINT.hard);
    gl.uniform4f(gl.getUniformLocation(program, 'uBrush'), c ? c[0] : 0, c ? c[1] : 0, PAINT.radius, c && !S.bare ? 1 : 0); gl.uniform3f(gl.getUniformLocation(program, 'uBrushCol'), col[0], col[1], col[2]);
  };
  // The plan view shows the paint (always: it is part of the land now) and, while the brush is out, where it is.
  const mini = document.createElement('canvas'); mini.width = mini.height = N;
  window.paintMiniOverlay = function (ctx, size) {
    if (!PAINT.grid || !PAINT.cells) return; const mctx = mini.getContext('2d'), im = mctx.createImageData(N, N), g = PAINT.grid;
    for (let k = 0; k < N * N; k++) if (g[k]) { const c = PAINT.stands[g[k] - 1].color; im.data[k * 4] = c[0] * 255; im.data[k * 4 + 1] = c[1] * 255; im.data[k * 4 + 2] = c[2] * 255; im.data[k * 4 + 3] = 150; }
    mctx.putImageData(im, 0, 0); ctx.drawImage(mini, 0, 0, size, size);
  };

  /* ---------------------------------------------------------------- the brush bar
   * Two strips of compact controls, kept in one holder that the build toolbar (builder.js) takes into its dock:
   *   #brushBar       the brush itself — size, hardness, shape — for painting biomes and for scattering models alike
   *   #biomePalette   what a biome stroke paints — the biome (a dropdown), density, stand age, edges — and its history */
  const el = (id) => document.getElementById(id), rgb = (c) => `rgb(${c.map((v) => Math.round(v * 255)).join(',')})`;
  const GROUPS = ['Forest', 'Water and wetland', 'Shore', 'Open and barren', 'Agriculture', 'Desert', 'Disturbed'];
  const SHAPE_ICON = { round: '<circle cx="12" cy="12" r="8"/>', square: '<rect x="4.5" y="4.5" width="15" height="15" rx="1"/>', diamond: '<path d="M12 3l9 9-9 9-9-9z"/>' };
  const holder = document.createElement('div'); holder.id = 'brushTools'; holder.className = 'brush-tools'; holder.hidden = true;
  holder.innerHTML = `<div class="bb-bar" id="brushBar" role="group" aria-label="Brush">
      <label class="bb-f" title="How wide the brush is: its radius, 2 to 80 m (Shift + wheel, or the [ and ] keys)"><span>SIZE</span><input id="bpSize" class="range" type="range" min="2" max="80" step="1" /><output id="bpSizeValue"></output></label>
      <label class="bb-f" title="100%: the whole shape is covered. Lower: the outer part of the brush thins out toward its edge, so a biome feathers into its surroundings and scattered models grow sparse"><span>HARDNESS</span><input id="bpHard" class="range" type="range" min="0" max="100" step="5" /><output id="bpHardValue"></output></label>
      <div class="bb-f" title="The shape of the brush on the terrain"><span>SHAPE</span><div class="bb-shapes" id="bpShapes" role="radiogroup" aria-label="Brush shape">${SHAPES.map((k) => `<button type="button" class="bb-shape" data-shape="${k}" role="radio" title="${k[0].toUpperCase() + k.slice(1)}" aria-label="${k} brush"><svg viewBox="0 0 24 24" width="15" height="15" fill="currentColor" stroke="none" aria-hidden="true">${SHAPE_ICON[k]}</svg></button>`).join('')}</div></div>
    </div>
    <div class="bb-bar" id="biomePalette" role="group" aria-label="Biome">
      <div class="bb-f bb-biome"><span>BIOME</span><div class="bb-pick"><i id="bpSwatch"></i><select id="bpBiome" aria-label="Biome to paint">${GROUPS.map((g) => `<optgroup label="${g}">${Object.entries(BIOMES).filter(([, B]) => B.group === g).map(([id, B]) => `<option value="${id}">${B.label}</option>`).join('')}</optgroup>`).join('')}${Object.entries(BIOMES).filter(([, B]) => !GROUPS.includes(B.group)).map(([id, B]) => `<option value="${id}">${B.label}</option>`).join('')}<option value="${ERASE}">Eraser (remove paint)</option></select></div></div>
      <label class="bb-f" title="Crown closure of a forest biome; how much cover the others carry"><span>DENSITY</span><input id="bpDensity" class="range" type="range" min="10" max="100" step="5" /><output id="bpDensityValue"></output></label>
      <label class="bb-f bb-age" id="bpAgeRow" title="A forest biome's stand height: regenerating, young, mature or old"><span>STAND AGE</span><select id="bpAge">${Object.entries(AGES).map(([k, a]) => `<option value="${k}">${a[0]}</option>`).join('')}</select></label>
      <label class="bb-f" title="Which cells a stroke or fill may change: everything, only unpainted ground, only painted ground, or one biome (so Erase can lift one biome and leave the rest)"><span>PAINT OVER</span><select id="bpOver"><option value="all">Everything</option><option value="empty">Unpainted only</option><option value="painted">Painted only</option><optgroup label="Only this biome">${Object.entries(BIOMES).map(([id, B]) => `<option value="${id}">${B.label}</option>`).join('')}</optgroup></select></label>
      <div class="bb-f bb-checks"><label title="Roughens the brush outline and lets neighbouring biomes interfinger"><input id="bpNatural" type="checkbox" checked /> Natural edges</label><label title="Tints the terrain by biome and stand while the brush is out"><input id="bpOverlay" type="checkbox" checked /> Biome colours</label></div>
      <div class="bb-acts"><button type="button" class="hstyle-button" id="bpUndo" title="Undo the last stroke (Ctrl+Z)">UNDO</button><button type="button" class="hstyle-button" id="bpRedo" title="Redo (Ctrl+Y)">REDO</button><button type="button" class="hstyle-button" id="bpFill" title="Paint the whole square with this biome">FILL</button><button type="button" class="hstyle-button" id="bpClear" title="Remove all paint: the land goes back to what the layers and the site say">CLEAR</button></div>
      <small class="bb-stats" id="bpStats"></small>
    </div>`;
  document.getElementById('app').append(holder);
  const pal = el('biomePalette');
  function setBiome(id) {
    if (id !== ERASE && !BIOMES[id]) return; PAINT.biome = id; const B = BIOMES[id], note = B ? B.note : 'Removes paint: the land goes back to what the layers and the site say.';
    el('bpBiome').value = id; el('bpBiome').title = note; const sw = el('bpSwatch'); sw.style.background = B ? rgb(B.color) : ''; sw.classList.toggle('bp-erase', !B);
    el('bpAgeRow').style.display = B && B.forest ? '' : 'none'; el('bpDensity').disabled = !B;
  }
  function setRadius(r) { PAINT.radius = clamp(Math.round(r * 2) / 2, 2, 80); const s = el('bpSize'); s.value = PAINT.radius; setRangeBackground(s); el('bpSizeValue').textContent = PAINT.radius + ' m'; }
  function setHard(h) { PAINT.hard = clamp(Math.round(h * 20) / 20, 0, 1); const s = el('bpHard'); s.value = PAINT.hard * 100; setRangeBackground(s); el('bpHardValue').textContent = Math.round(PAINT.hard * 100) + '%'; }
  function setShape(k) { if (!SHAPES.includes(k)) return; PAINT.shape = k; for (const b of el('bpShapes').children) { const on = b.dataset.shape === k; b.classList.toggle('on', on); b.setAttribute('aria-checked', on ? 'true' : 'false'); } }
  function syncButtons() { el('bpUndo').disabled = !PAINT.undo.length; el('bpRedo').disabled = !PAINT.redo.length; el('bpClear').disabled = !PAINT.cells; }
  // What is painted, in a line: the areas by biome, largest first (all of them in the tooltip).
  function renderStats() {
    const box = el('bpStats'); if (!PAINT.cells || !PAINT.grid) { box.textContent = 'Nothing painted here yet'; box.title = ''; return; }
    const by = {}, cell = S.width * S.depth / (N * N); for (const v of PAINT.grid) if (v) by[PAINT.brushes[v - 1].b] = (by[PAINT.brushes[v - 1].b] || 0) + 1;
    const rows = Object.entries(by).sort((a, c) => c[1] - a[1]).map(([b, n]) => { const ha = n * cell / 10000; return BIOMES[b].label + ' ' + (ha >= 0.1 ? ha.toFixed(2) + ' ha' : Math.round(n * cell) + ' m²'); });
    box.textContent = rows.slice(0, 2).join(' · ') + (rows.length > 2 ? ' · +' + (rows.length - 2) + ' more' : ''); box.title = 'Painted on this terrain:\n' + rows.join('\n');
  }
  // Scattered models are undone a stroke at a time; a model placed by a click, one at a time.
  function undoDrop() {
    if (window.OzoneScene && OzoneScene.undo) { OzoneScene.undo(); return; } // the Scene Designer's history: placing, strokes, moves, hiding, deleting
    const d = PAINT.drops[PAINT.drops.length - 1];
    if (d && d.to === S.placed.length) { PAINT.drops.pop(); S.placed.length = d.from; } else S.placed.pop();
    while (PAINT.drops.length && PAINT.drops[PAINT.drops.length - 1].to > S.placed.length) PAINT.drops.pop();
    afterPlacing(); window.dispatchEvent(new Event('ozone-placed'));
  }
  const closeBrush = () => (window.TerrainExplorer && TerrainExplorer.setTool ? TerrainExplorer.setTool(PAINT.tool === 'scatter' ? 'scatter' : PAINT.tool === 'grass' ? 'grass' : 'paint') : paintSetActive(false));
  el('bpBiome').addEventListener('change', (e) => { setBiome(e.target.value); e.target.blur(); });
  el('bpSize').addEventListener('input', (e) => setRadius(+e.target.value));
  el('bpHard').addEventListener('input', (e) => setHard(+e.target.value / 100));
  for (const b of el('bpShapes').children) b.addEventListener('click', () => { setShape(b.dataset.shape); b.blur(); });
  el('bpDensity').addEventListener('input', (e) => { PAINT.density = +e.target.value / 100; setRangeBackground(e.target); el('bpDensityValue').textContent = e.target.value + '%'; });
  el('bpAge').addEventListener('change', (e) => { PAINT.age = e.target.value; e.target.blur(); });
  el('bpOver').addEventListener('change', (e) => { PAINT.over = e.target.value; e.target.blur(); });
  el('bpNatural').addEventListener('change', (e) => { PAINT.natural = e.target.checked; });
  el('bpOverlay').addEventListener('change', (e) => { PAINT.overlay = e.target.checked; });
  el('bpUndo').addEventListener('click', () => swapHistory(PAINT.undo, PAINT.redo)); el('bpRedo').addEventListener('click', () => swapHistory(PAINT.redo, PAINT.undo));
  el('bpFill').addEventListener('click', () => { if (PAINT.biome === ERASE) whole(0); else { ensureGrid(); whole(brushIndex()); } });
  el('bpClear').addEventListener('click', () => whole(0));
  holder.addEventListener('pointerdown', (e) => e.stopPropagation());
  // The brush comes out as one of three tools: 'biome' paints the land model, 'scatter' drops models, 'grass' paints grass (grass.js).
  window.paintSetActive = function (on, tool) {
    on = !!on; tool = tool === 'scatter' || tool === 'grass' ? tool : 'biome'; if (PAINT.active === on && (!on || PAINT.tool === tool)) return;
    if (PAINT.stroke) endStroke(); PAINT.active = on; if (on) PAINT.tool = tool; else PAINT.cursor = null;
    holder.hidden = !on; pal.hidden = !on || PAINT.tool !== 'biome'; canvas.classList.toggle('painting', on);
    if (on) { document.exitPointerLock?.(); syncButtons(); renderStats(); showToast((PAINT.tool === 'scatter' ? 'Scatter models: drag on the terrain' : PAINT.tool === 'grass' ? 'Paint grass: drag on the terrain or the plan view' : 'Paint biomes: drag on the terrain') + ' · right-drag looks around' + (S.mode === 'walk' ? ' · Fly (2) or Orbit (3) gives a better view' : '')); }
    window.dispatchEvent(new Event('ozone-brush'));
  };
  document.addEventListener('keydown', (e) => {
    if (!PAINT.active || document.body.dataset.play) return; const tag = (document.activeElement?.tagName || '').toLowerCase(); if (tag === 'input' && document.activeElement.type !== 'range' && document.activeElement.type !== 'checkbox' || tag === 'textarea' || tag === 'select') return;
    const k = e.key.toLowerCase(), scatter = PAINT.tool === 'scatter';
    if (k === '[') setRadius(PAINT.radius / 1.25 - 0.5); else if (k === ']') setRadius(PAINT.radius * 1.25 + 0.5);
    else if (grassTool() && (e.ctrlKey || e.metaKey) && (k === 'z' || k === 'y')) { e.preventDefault(); if (k === 'y' || e.shiftKey) GrassPaint.redo(); else GrassPaint.undo(); }
    else if ((e.ctrlKey || e.metaKey) && k === 'z') { e.preventDefault(); if (scatter && e.shiftKey && window.OzoneScene && OzoneScene.redo) OzoneScene.redo(); else if (scatter) undoDrop(); else swapHistory(e.shiftKey ? PAINT.redo : PAINT.undo, e.shiftKey ? PAINT.undo : PAINT.redo); }
    else if ((e.ctrlKey || e.metaKey) && k === 'y' && !scatter) { e.preventDefault(); swapHistory(PAINT.redo, PAINT.undo); }
    else if (k === 'escape') closeBrush();
  });
  setBiome(PAINT.biome); setRadius(PAINT.radius); setHard(PAINT.hard); setShape(PAINT.shape); { const d = el('bpDensity'); d.value = PAINT.density * 100; setRangeBackground(d); el('bpDensityValue').textContent = Math.round(PAINT.density * 100) + '%'; } el('bpAge').value = PAINT.age;
  document.getElementById('paintOpen')?.addEventListener('click', () => { if (!PAINT.active && window.TerrainExplorer && TerrainExplorer.setTool) TerrainExplorer.setTool('paint'); });
  // The paint this terrain already carries (the page's first terrain was built before this script ran).
  load(); if (PAINT.cells) { paintCompose(); regrow(0); } syncButtons(); renderStats();
  const dab = (tool, x, z) => { const was = PAINT.tool; PAINT.tool = tool; beginStroke(); strokeTo(x, z); endStroke(); PAINT.tool = was; };
  /* ---------------------------------------------------------------- region tools (the plan view's shapes, fill and picker)
   * region(inside, box): one undoable step that paints (or, with PAINT.erasing, erases) every cell whose centre is inside,
   * within the box [x0, z0, x1, z1] in metres; with natural edges the test is made a few metres off, so the outline is ragged. */
  function landOn() { if (!LAYERS.useVeg || !LAYERS.useTex) { LAYERS.useVeg = LAYERS.useTex = true; for (const id of ['gisVegToggle', 'gisTexToggle']) { const e = document.getElementById(id); if (e) e.checked = true; } } }
  function commit(before, cells, nb, changed) {
    if (!changed) { if (PAINT.brushes.length > nb) { PAINT.brushes.length = nb; PAINT.stands.length = nb; } return 0; }
    PAINT.undo.push({ grid: before, cells }); if (PAINT.undo.length > 24) PAINT.undo.shift(); PAINT.redo.length = 0;
    recompose(true); regrow(120); save(); syncButtons(); return changed;
  }
  function region(inside, box) {
    ensureGrid(); landOn(); const g = PAINT.grid, before = g.slice(), cells = PAINT.cells, nb = PAINT.brushes.length, val = PAINT.biome === ERASE || PAINT.erasing ? 0 : brushIndex(), cw = S.width / N, cd = S.depth / N;
    const i0 = clamp(Math.floor((box[0] - 6 + S.width / 2) / cw), 0, N - 1), i1 = clamp(Math.floor((box[2] + 6 + S.width / 2) / cw), 0, N - 1), j0 = clamp(Math.floor((box[1] - 6 + S.depth / 2) / cd), 0, N - 1), j1 = clamp(Math.floor((box[3] + 6 + S.depth / 2) / cd), 0, N - 1);
    let changed = 0;
    for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) {
      let cx = (i + 0.5) * cw - S.width / 2, cz = (j + 0.5) * cd - S.depth / 2;
      if (PAINT.natural) { cx += 3.2 * fbm(cx * 0.11 + 3.7, cz * 0.11 - 1.9); cz += 3.2 * fbm(cx * 0.11 - 7.3, cz * 0.11 + 4.4); }
      if (!inside(cx, cz)) continue; const k = j * N + i; if (g[k] === val || !overOK(g[k])) continue;
      if (!g[k] && val) PAINT.cells++; else if (g[k] && !val) PAINT.cells--; g[k] = val; changed++;
    }
    return commit(before, cells, nb, changed);
  }
  const cellOf = (x, z) => [clamp(Math.floor((x + S.width / 2) / S.width * N), 0, N - 1), clamp(Math.floor((z + S.depth / 2) / S.depth * N), 0, N - 1)];
  // Fill: the connected patch of cells painted alike (or unpainted alike) that the point is in.
  function flood(x, z) {
    ensureGrid(); landOn(); const g = PAINT.grid, [si, sj] = cellOf(x, z), seed = g[sj * N + si], val = PAINT.biome === ERASE || PAINT.erasing ? 0 : null;
    const mask = new Uint8Array(N * N), stack = [sj * N + si]; mask[stack[0]] = 1;
    while (stack.length) { const k = stack.pop(), i = k % N, j = (k / N) | 0; for (const [a, b] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) { const ii = i + a, jj = j + b; if (ii < 0 || jj < 0 || ii >= N || jj >= N) continue; const q = jj * N + ii; if (!mask[q] && g[q] === seed) { mask[q] = 1; stack.push(q); } } }
    const before = g.slice(), cells = PAINT.cells, nb = PAINT.brushes.length, v = val === 0 ? 0 : brushIndex(); let changed = 0;
    if (!overOK(seed)) return commit(before, cells, nb, 0);
    for (let k = 0; k < N * N; k++) if (mask[k] && g[k] !== v) { if (!g[k] && v) PAINT.cells++; else if (g[k] && !v) PAINT.cells--; g[k] = v; changed++; }
    return commit(before, cells, nb, changed);
  }
  // Picker: the biome, density and stand age painted at a point become the brush's.
  function pick(x, z) {
    const [i, j] = cellOf(x, z), v = PAINT.grid ? PAINT.grid[j * N + i] : 0; if (!v) return null; const b = PAINT.brushes[v - 1];
    setBiome(b.b); PAINT.density = b.d; const d = el('bpDensity'); d.value = b.d * 100; setRangeBackground(d); el('bpDensityValue').textContent = Math.round(b.d * 100) + '%'; PAINT.age = b.a; el('bpAge').value = b.a; return b;
  }
  const valueAt = (x, z) => { const [i, j] = cellOf(x, z), v = PAINT.grid ? PAINT.grid[j * N + i] : 0; return v ? PAINT.brushes[v - 1] : null; };
  // While the grass tool is in hand, the plan view's shapes, fill and picker paint grass (grass.js).
  window.PaintBiomes = { BIOMES, AGES, SHAPES, state: PAINT, makeStand, setBiome, setRadius, setHard, setShape, undoDrop, stamp: (x, z, biome) => { ensureGrid(); if (biome) setBiome(biome); dab('biome', x, z); }, scatter: (x, z) => dab('scatter', x, z), clear: () => whole(0),
    region: (inside, box) => (grassTool() ? GrassPaint.region(inside, box) : region(inside, box)), flood: (x, z) => (grassTool() ? GrassPaint.flood(x, z) : flood(x, z)),
    pick: (x, z) => (grassTool() ? GrassPaint.pick(x, z) : pick(x, z)), valueAt: (x, z) => (grassTool() ? GrassPaint.valueAt(x, z) : valueAt(x, z)), overOK, beginStroke, strokeTo, endStroke, undo: () => swapHistory(PAINT.undo, PAINT.redo), redo: () => swapHistory(PAINT.redo, PAINT.undo), colorOf: (v) => PAINT.stands[v - 1]?.color, ERASE };
})();
