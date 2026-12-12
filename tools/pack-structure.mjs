// Packs a structure model (structures/, see structures.js) from a glTF binary as an authoring tool exports it, so that it
// reads offline with the app's own small reader: meshopt compression undone, quantised attributes back to floats, KTX2
// (Basis) base-colour textures as WebP, and the normal and occlusion/roughness/metal maps left out (the model shader does
// not use them). Node names, the node tree and the materials' names and factors are kept: structures.js finds the moving
// parts by their nodes.
//
//   npm i @gltf-transform/core @gltf-transform/extensions @gltf-transform/functions meshoptimizer three sharp
//   node tools/pack-structure.mjs in.glb structures/out.glb [texture size, 512 by default]
//
// (Run it from a folder that has those packages; they are not part of the app.)
import { createRequire } from 'node:module';
import fs from 'node:fs';
import { NodeIO } from '@gltf-transform/core';
import { ALL_EXTENSIONS } from '@gltf-transform/extensions';
import { dequantize, prune, unpartition } from '@gltf-transform/functions';
import { MeshoptDecoder } from 'meshoptimizer';
import sharp from 'sharp';

const require = createRequire(import.meta.url), [, , src, dst, sizeArg] = process.argv, SIZE = Number(sizeArg) || 512;
if (!src || !dst) { console.error('usage: node tools/pack-structure.mjs in.glb out.glb [texture size]'); process.exit(1); }
// The Basis transcoder that ships with three.js (a plain script that leaves BASIS behind it).
const basisDir = require.resolve('three').replace(/build[\\/][^\\/]+$/, 'examples/jsm/libs/basis/');
const BASIS = await new Function('require', '__filename', '__dirname', fs.readFileSync(basisDir + 'basis_transcoder.js', 'utf8') + '\nreturn BASIS;')(require, basisDir + 'basis_transcoder.js', basisDir)({ wasmBinary: fs.readFileSync(basisDir + 'basis_transcoder.wasm') });
BASIS.initializeBasis();

await MeshoptDecoder.ready;
const io = new NodeIO().registerExtensions(ALL_EXTENSIONS).registerDependencies({ 'meshopt.decoder': MeshoptDecoder });
const doc = await io.read(src), root = doc.getRoot();

// Only the base colour is drawn: the other maps go.
for (const m of root.listMaterials()) { m.setNormalTexture(null); m.setMetallicRoughnessTexture(null); m.setOcclusionTexture(null); m.setEmissiveTexture(null); }
await doc.transform(prune());
for (const t of root.listTextures()) {
  if (t.getMimeType() !== 'image/ktx2') continue;
  const f = new BASIS.KTX2File(new Uint8Array(t.getImage()));
  if (!f.isValid() || !f.startTranscoding()) throw new Error('texture ' + t.getName() + ' could not be read');
  const w = f.getWidth(), h = f.getHeight(), RGBA32 = 13, out = new Uint8Array(f.getImageTranscodedSizeInBytes(0, 0, 0, RGBA32));
  if (!f.transcodeImage(out, 0, 0, 0, RGBA32, 0, -1, -1)) throw new Error('texture ' + t.getName() + ' could not be transcoded');
  f.close(); f.delete();
  const s = Math.min(SIZE, w), webp = await sharp(Buffer.from(out), { raw: { width: w, height: h, channels: 4 } }).removeAlpha().resize(s, Math.round(s * h / w)).webp({ quality: 82 }).toBuffer();
  t.setImage(new Uint8Array(webp)).setMimeType('image/webp');
  console.log(`  ${t.getName()}: ${w}×${h} KTX2 → ${s} px WebP, ${webp.length} bytes`);
}
for (const e of root.listExtensionsUsed()) if (/meshopt|quantization|basisu/.test(e.extensionName)) e.dispose();
await doc.transform(dequantize(), unpartition());
await io.write(dst, doc);
console.log(`${dst}: ${fs.statSync(dst).size} bytes`);
