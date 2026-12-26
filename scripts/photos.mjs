// Makes the responsive sizes of the sample photos.
//   pnpm photos
// Reads every JPEG, PNG, or WebP in content/photos, writes WebP files at up to
// 4 widths to public/photos, and lists them in content/photos.json.
import { mkdirSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { extname, join, parse } from 'node:path';
import sharp from 'sharp';

const from = 'content/photos';
const to = 'public/photos';
const widths = [480, 800, 1200, 1800];

rmSync(to, { recursive: true, force: true });
mkdirSync(to, { recursive: true });
const files = readdirSync(from).filter((name) =>
  ['.jpg', '.jpeg', '.png', '.webp'].includes(extname(name).toLowerCase())
);
const list = {};
await Promise.all(
  files.map(async (file) => {
    const { name } = parse(file);
    // `rotate()` applies the camera's rotation; sharp then drops all metadata.
    const image = sharp(join(from, file)).rotate();
    const { width, height } = (
      await image.clone().toBuffer({ resolveWithObject: true })
    ).info;
    const sizes = [
      ...new Set([...widths.filter((w) => w < width), Math.min(width, 1800)])
    ];
    await Promise.all(
      sizes.map((w) =>
        image
          .clone()
          .resize(w)
          .webp({ quality: 78 })
          .toFile(join(to, `${name}-${w}.webp`))
      )
    );
    list[file] = { width, height, sizes };
  })
);
writeFileSync(
  'content/photos.json',
  `${JSON.stringify(Object.fromEntries(Object.entries(list).sort()), null, 2)}\n`
);
console.log(`${files.length} photos ready in ${to}`);
