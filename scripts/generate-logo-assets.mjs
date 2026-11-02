// Generates PNG/ICO assets from apps/web/public/logo.svg.
// Outputs:
//   apps/web/public/logo-{16,32,48,192,512}.png
//   apps/web/public/favicon.ico   (16+32+48)
//   installer/logo.ico            (16+32+48+256)
import fs from 'node:fs';
import path from 'node:path';
import pngToIco from 'png-to-ico';
import sharp from 'sharp';

const root = path.resolve(import.meta.dirname, '..');
const svgPath = path.join(root, 'apps/web/public/logo.svg');
const webOut = path.join(root, 'apps/web/public');
const installerOut = path.join(root, 'installer');
const svg = fs.readFileSync(svgPath);

const pngSizes = [16, 32, 48, 192, 512];
for (const size of pngSizes) {
  const file = path.join(webOut, `logo-${size}.png`);
  await sharp(svg, { density: 384 }).resize(size, size).png().toFile(file);
  console.log('wrote', path.relative(root, file));
}

async function renderPng(size) {
  return sharp(svg, { density: 384 }).resize(size, size).png().toBuffer();
}

const faviconBuffers = await Promise.all([16, 32, 48].map(renderPng));
const faviconIco = await pngToIco(faviconBuffers);
fs.writeFileSync(path.join(webOut, 'favicon.ico'), faviconIco);
console.log('wrote apps/web/public/favicon.ico');

const installerBuffers = await Promise.all([16, 32, 48, 256].map(renderPng));
const installerIco = await pngToIco(installerBuffers);
fs.writeFileSync(path.join(installerOut, 'logo.ico'), installerIco);
console.log('wrote installer/logo.ico');
