import sharp from 'sharp';

export const MAX_IMAGE_BYTES = 10 * 1024 * 1024;
export const MAX_IMAGES_PER_PROJECT = 8;

/** Re-codifica a WebP (quita metadatos/EXIF), corrige rotación y limita a 1800 px de ancho. */
export async function optimizeImage(input: Uint8Array): Promise<{ data: Uint8Array; width: number; height: number }> {
  const out = await sharp(input, { limitInputPixels: 60_000_000 })
    .rotate()
    .resize({ width: 1800, withoutEnlargement: true })
    .webp({ quality: 80 })
    .toBuffer({ resolveWithObject: true });
  return { data: new Uint8Array(out.data), width: out.info.width, height: out.info.height };
}
