# Close-range land cover

The most useful places for extra geometry are surfaces with small objects that have distinct edges at walking height. A gravel chip, curled leaf or cut twig changes silhouette as the camera moves. Broad, continuous surfaces such as mud and asphalt benefit more from lighting, drainage patterns and wear.

## Coverage review

| Surface | Current treatment and recommendation |
| --- | --- |
| Gravel roads and loose gravel | This pass adds clusters of seven faceted stones over the ground texture. Studio uses the mapped gravel weight and samples designed roads directly on their sloped surfaces. Island and City use dry unpaved lanes. Planet uses graded gravel lanes with the rock layer enabled. |
| Cobble, rock and exposed banks | This pass increases the stone size on mapped cobble in Studio and scatters chips over mapped rock. Island travel adds loose fragments on exposed rock and dry stream margins. Keep existing boulders, ledges and Planet river stones for larger forms. |
| Beaches and dunes | This pass uses small, sparse chips on sand in Studio and Island travel. Keep continuous sand ripples in the surface shading. Denser geometry would make sand read as shingle. |
| Woodland and harvested areas | Island travel now uses the Studio leaf, needle and twig meshes. Studio also adds twigs to mapped slash. Larger cut branches and stumps are good candidates for additional geometry near logging tracks. |
| Grass, meadow and crops | Grass blades, seed heads and crop rows already have geometry in Studio. Preserve the distance fade. The most useful next addition would be row-aligned furrows on bare ploughed ground. |
| Heath, peat and wetland | Island travel now adds occasional twigs in heath. Existing moss, sedge and rush meshes provide relief in wet areas. Keep open mud, peat pools and standing water clear. Wetness and shallow rut shading would help mudflats. |
| Pavement and urban ground | Keep the existing kerbs, sidewalk slabs and road markings. Loose stones are unsuitable on intact asphalt. Localized broken edges and recessed drains would give more useful depth. |

## Rendering and limits

- The surface photos remain beneath the meshes and carry the detail beyond close range. The new stones are visual. They do not change tyre grip, collisions, drainage or the source elevation model.
- Studio uses the forest floor detail control. Mapped materials follow the land texture setting. Designed road samples come from the final travelled-way triangles, after junction cuts.
- Island and City use the full detail setting. Patches follow the nearest terrain triangles and fade between 8 and 12 metres. The generator excludes flooded points, decks, buildings and kerbs.
- Planet uses the rocks setting. A small batch follows the vehicle or walker along gravel lanes. Bridges and paved links are excluded. Natural Planet scree and river banks continue to use their existing stone generator.
- Lighting on City and Island roads uses a projected vehicle footprint and two headlight beams. These are approximate and do not account for occlusion by other traffic.
