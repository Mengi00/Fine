export const MAX_FILES = 3;
export const MAX_FILE_BYTES = 5 * 1024 * 1024;
/** Tope del cuerpo completo del formulario. */
export const MAX_BODY_BYTES = MAX_FILES * MAX_FILE_BYTES + 256 * 1024;

export type FileKind = { mime: string; ext: string };

/** Detecta el tipo real por los primeros bytes (no confía en el nombre ni en el Content-Type). */
export function sniff(buf: Uint8Array): FileKind | null {
  const b = buf;
  const at = (i: number, ...v: number[]) => v.every((x, j) => b[i + j] === x);
  if (at(0, 0xff, 0xd8, 0xff)) return { mime: 'image/jpeg', ext: 'jpg' };
  if (at(0, 0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a)) return { mime: 'image/png', ext: 'png' };
  if (at(0, 0x52, 0x49, 0x46, 0x46) && at(8, 0x57, 0x45, 0x42, 0x50)) return { mime: 'image/webp', ext: 'webp' };
  if (at(0, 0x47, 0x49, 0x46, 0x38)) return { mime: 'image/gif', ext: 'gif' };
  if (at(0, 0x25, 0x50, 0x44, 0x46, 0x2d)) return { mime: 'application/pdf', ext: 'pdf' };
  return null;
}

/** Nombre seguro para mostrar y para el encabezado de descarga. */
export function safeName(name: string): string {
  const base = name.split(/[\\/]/).pop() ?? 'archivo';
  const clean = base.replace(/[^\p{L}\p{N}._ -]/gu, '_').slice(0, 80).trim();
  return clean || 'archivo';
}
