# Botany Blast: where the plant data comes from

`species.json` is an extract of the **Fraxinus NS Flora Explorer** (`fraxinusenviro/NSFLORA`), written by
`tools/build-botany.mjs` from that project's built data. Re-run the tool against a built checkout to refresh it;
do not edit the file by hand.

    node tools/build-botany.mjs /path/to/nsflora     # after `npm ci && npm run pipeline` there

It holds the 1,482 species that have a licensed photograph, each with: names and family, the Explorer's functional
group and habitat tags, wetland class, origin, subnational conservation rank, how often the species is photographed
in Nova Scotia (a fifth, 1 to 5), a short habitat text, and the photograph's identifier, observer and licence.

| What | Source | Terms |
|---|---|---|
| Photographs | iNaturalist observers, served from the iNaturalist open-data bucket. **Not stored in this repository**: the game links to them. | Each photo's own licence (CC BY-NC, CC BY or CC0). The card names the observer and the licence and links to the observation. CC BY-NC photos are non-commercial. |
| Conservation ranks (S-ranks) | Atlantic Canada Conservation Data Centre, as carried by the NS Flora Explorer | Shown with acknowledgement. The Explorer's own audit records that a courtesy confirmation from AC CDC was still outstanding. |
| Habitat text | Nova Scotia Plants (Munro, Newell & Hill; Nova Scotia Museum), as carried by the Explorer | Crown copyright; non-commercial use with credit. |
| Functional groups, habitat tags, photo frequency | Derived by the NS Flora Explorer (its Labs quiz); not reviewed by a botanist | — |

**The placements are generated.** The game scatters plants over the scene by matching each species' habitat tags
to the ground (wetness, water, tree cover, roads). No real locality of any plant is read, stored or shown, and
nothing on screen is a record of where a plant grows. The photo-frequency fifth is not a rarity measure.
