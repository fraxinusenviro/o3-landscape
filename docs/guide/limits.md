# Present limits

Part of the OZONE Landscape guide ([all documents](../../README.md#documents)).

## Present limits

This is a working prototype, not a photorealistic landscape reconstruction. Trees are procedural GPU instances (eleven species, each in several growth forms, with near/mid/far detail levels) from the vegetation engine; species are inferred (from crown shape and wetness with a DSM, otherwise a simple elevation rule) unless the NS forest inventory is loaded, which gives each stand's composition, crown closure and height — a photo-interpreted stand average, so individual trees within a stand are still drawn from it, not mapped. GIS layers are Nova Scotia only for now. The FEC soil-type layer was left out because its codes could not be checked against a source here; roof forms are chosen from the footprint, not mapped; tile-cut OSM buildings are drawn in pieces. We have not yet included orthophoto or VR; the terrain beyond the loaded square is streamed as coarse relief to look at, not as terrain to work on (no vegetation, hydrology or layers there, and the square itself is still loaded whole); dense ground vegetation is only the painted grass (visual, by
hand), not grown from the site. Only elevation from imported DTM is geographically constrained. Very large or high-resolution areas require chunked terrain loading beyond this proof of concept. Channels: the hydraulic-geometry constants are regional-curve approximations, not fitted to Nova Scotia gauges; reconstructed geometry is not marked as such on the map (each station records it, so it could be); channels do not braid, and junctions are cut independently and simply overlap.

Layout sheet fonts: Lato and Oswald, SIL Open Font License 1.1 (`brand/fonts/`). PDF export uses jsPDF and svg2pdf.js (MIT), fetched when first used.

Credits: public HRDEM source information — Natural Resources Canada, CanElevation. GIS layers © Province of Nova Scotia (GeoNOVA). Buildings © OpenStreetMap contributors (ODbL), tiles by OpenFreeMap. Bark and ground textures, and the scanned plants and stones in `library/`, from Poly Haven and ambientCG (CC0; each model's source in `library/index.json`). Simulated sky by @takustaqu/atmosphere (MIT). Shrub and snag branching adapted from ez-tree by Daniel Greenheck (MIT License; notice in `trees.js`). The OZONE brand is Fraxinus Environmental's. Code and scene generation created for this prototype. Stormtrooper walking figure: "Star Wars Rigged StormTrooper Model" by Martin Fauré; Obi-Wan: "Obi Wan rig" by
luigielgamerprotasoepiclol; K-2SO: "K-2SO fanart from Star Wars: Rouge One" by mikmlonek; Hooded character: "Male Hooded Character - IDLE [MESHY]" by Ethan Cox; AT-ST walker: "Star Wars AT-ST
[Rigged]" by smithson17 — all CC BY 4.0 (Sketchfab), modified (see Figure and Drive, above); the Star Wars designs belong to Lucasfilm.
Every model's credit is listed in the app under **About OZONE and model credits**, from `credits.js`: a new model with a
licence that asks for credit is added there (`test/credits.test.js` checks each CC BY model file is listed).
