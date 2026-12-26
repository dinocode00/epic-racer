/**
 * Compress photo textures to KTX2, which stays compressed on the graphics card (about a
 * quarter of the memory of a .jpg). Verdigris Run's are in apps/game/src/render/verdigris/tex.
 *
 *   npm i --no-save ktx2-encoder@0.6.0 sharp     (in a scratch folder with this script)
 *   node ktx2.mjs <outDir> cliff.jpg cliff_n.jpg ...
 *
 * Files ending in _n are normal maps (OpenGL style, green up) and keep more detail. Pictures
 * are stored upside down because three.js can't flip a compressed texture when it loads it.
 */
import { readFileSync, writeFileSync } from 'node:fs';
import { basename, join } from 'node:path';
import { encodeToKTX2 } from 'ktx2-encoder';
import sharp from 'sharp';

const imageDecoder = async (b) => {
  const { data, info } = await sharp(b).ensureAlpha().raw().toBuffer({ resolveWithObject: true });
  return { data: new Uint8Array(data), width: info.width, height: info.height };
};
const both = { imageDecoder, generateMipmap: true, enableDebug: false, isYFlip: true };
const colour = {
  ...both,
  isUASTC: false,
  qualityLevel: 230,
  compressionLevel: 2,
  isPerceptual: true,
  isSetKTX2SRGBTransferFunc: true,
};
const normal = {
  ...both,
  isUASTC: true,
  uastcLDRQualityLevel: 2,
  needSupercompression: true,
  enableRDO: true,
  rdoQualityLevel: 2,
  isNormalMap: true,
  isPerceptual: false,
  isSetKTX2SRGBTransferFunc: false,
};
const [out, ...files] = process.argv.slice(2);
for (const f of files) {
  const name = basename(f).replace(/\.\w+$/, '');
  const data = await encodeToKTX2(
    new Uint8Array(readFileSync(f)),
    name.endsWith('_n') ? normal : colour,
  );
  writeFileSync(join(out, `${name}.ktx2`), data);
  console.log(name, `${Math.round(data.length / 1024)} KB`);
}
