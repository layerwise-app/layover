import { config } from '~/config';
import { Friendly } from '~/lib/friendly';

const WIDTHS = [480, 960, 1600, 2200];

/**
 * Gets a photo ready in the browser: checks it, turns it upright, and draws it
 * again at a few sizes. Drawing it again leaves the camera's data behind, and
 * with it the place it was taken.
 */
export async function preparePhoto(file: Blob): Promise<{
  width: number;
  height: number;
  files: { width: number; blob: Blob }[];
}> {
  if (!['image/jpeg', 'image/png', 'image/webp'].includes(file.type))
    throw new Friendly('Use a JPEG, PNG, or WebP photo.');
  if (file.size > config.limits.photoMegabytes * 1024 * 1024)
    throw new Friendly(
      `That photo is ${(file.size / 1024 / 1024).toFixed(1)} MB. Photos can be up to ${config.limits.photoMegabytes} MB.`
    );
  let image: ImageBitmap;
  try {
    image = await createImageBitmap(file, { imageOrientation: 'from-image' });
  } catch {
    throw new Friendly('That file isn’t a photo this browser can read.');
  }
  const full = Math.min(image.width, WIDTHS.at(-1)!);
  const widths = [...WIDTHS.filter((w) => w < full), full];
  const files: { width: number; blob: Blob }[] = [];
  for (const width of widths) {
    const canvas = document.createElement('canvas');
    canvas.width = width;
    canvas.height = Math.max(1, Math.round((image.height / image.width) * width));
    const context = canvas.getContext('2d')!;
    context.imageSmoothingQuality = 'high';
    context.drawImage(image, 0, 0, canvas.width, canvas.height);
    const save = (type: string) =>
      new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, type, 0.82));
    let blob = await save('image/webp');
    // Browsers that can't write WebP hand back a PNG; JPEG is far smaller.
    if (blob?.type !== 'image/webp') blob = await save('image/jpeg');
    if (!blob) throw new Friendly('This browser couldn’t resize the photo.');
    files.push({ width, blob });
  }
  const height = Math.round((image.height / image.width) * full);
  image.close();
  return { width: full, height, files };
}
