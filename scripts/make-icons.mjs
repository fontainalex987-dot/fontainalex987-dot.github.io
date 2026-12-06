// Génère les icônes de l'appli à partir de l'hibiscus (design/assets/fleur-seule.png).
// Usage : node scripts/make-icons.mjs
import sharp from 'sharp';

const SRC = 'design/assets/fleur-seule.png';
const BG = { r: 0x14, g: 0x04, b: 0x0a, alpha: 1 };
const OUT = 'public/icons';

async function icon(size, flowerRatio, file) {
  const flower = await sharp(SRC)
    .resize(Math.round(size * flowerRatio), Math.round(size * flowerRatio), { fit: 'contain', background: { r: 0, g: 0, b: 0, alpha: 0 } })
    .toBuffer();
  const ring = Buffer.from(
    `<svg width="${size}" height="${size}" xmlns="http://www.w3.org/2000/svg">
       <circle cx="${size / 2}" cy="${size / 2}" r="${size * 0.46}" fill="none" stroke="#C99A45" stroke-width="${Math.max(2, size * 0.025)}"/>
     </svg>`,
  );
  await sharp({ create: { width: size, height: size, channels: 4, background: BG } })
    .composite([{ input: ring }, { input: flower, gravity: 'center' }])
    .png()
    .toFile(`${OUT}/${file}`);
  console.log(`${OUT}/${file}`);
}

await icon(192, 0.78, 'icon-192.png');
await icon(512, 0.78, 'icon-512.png');
await icon(512, 0.62, 'maskable-512.png'); // zone de sécurité pour les icônes rognées (Android)
await icon(180, 0.78, 'apple-touch-icon.png');
await icon(64, 0.86, 'favicon-64.png');
