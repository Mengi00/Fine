import sharp from 'sharp';

export const MAX_IMAGE_BYTES = 10 * 1024 * 1024;
export const MAX_IMAGES_PER_PROJECT = 16;

/** Quita el margen vacío (transparente o del color de fondo) que rodea a un logo, para que llene su celda. */
export async function trimMargin(input: Uint8Array): Promise<Uint8Array> {
  try {
    return new Uint8Array(await sharp(input, { limitInputPixels: 60_000_000 }).rotate().trim({ threshold: 12 }).png().toBuffer());
  } catch {
    return input; // imagen de un solo color o sin margen: se deja como venía
  }
}

/** Re-codifica a WebP (quita metadatos/EXIF), corrige rotación y limita a 1800 px de ancho. Con trim, recorta antes el margen vacío. */
export async function optimizeImage(input: Uint8Array, maxWidth = 1800, opts: { trim?: boolean } = {}): Promise<{ data: Uint8Array; width: number; height: number }> {
  const src = opts.trim ? await trimMargin(input) : input;
  const out = await sharp(src, { limitInputPixels: 60_000_000 })
    .rotate()
    .resize({ width: maxWidth, withoutEnlargement: true })
    .webp({ quality: 80 })
    .toBuffer({ resolveWithObject: true });
  return { data: new Uint8Array(out.data), width: out.info.width, height: out.info.height };
}

export const MAX_SVG_BYTES = 300 * 1024;
const SVG_BAD = /<script|<foreignObject|<iframe|<embed|<object|<audio|<video|<!ENTITY|<!DOCTYPE[^>]*\[|\son[a-z]+\s*=|javascript:|data:text\/html|(?:xlink:)?href\s*=\s*["'](?!#)/i;

/** Un SVG solo se acepta si es un <svg> sin scripts, eventos ni referencias externas. Devuelve el texto o null. */
export function safeSvg(input: Uint8Array): string | null {
  if (input.length > MAX_SVG_BYTES) return null;
  const text = new TextDecoder('utf-8', { fatal: false }).decode(input).replace(/^\uFEFF/, '');
  if (!/^\s*(<\?xml[^>]*>\s*)?(<!--[\s\S]*?-->\s*)*<svg[\s>]/i.test(text)) return null;
  if (SVG_BAD.test(text)) return null;
  return text;
}
