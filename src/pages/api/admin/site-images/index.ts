import { FormError, setSiteImage } from '../../../../lib/content';
import { handle } from '../../../../lib/api';

export const prerender = false;

/** Sube una foto a una casilla del sitio: multipart con `slot` y `foto`. Se guarda al instante. */
export const POST = handle(async (ctx) => {
  if (Number(ctx.request.headers.get('content-length') ?? 0) > 14 * 1024 * 1024) throw new FormError({ fotos: 'El archivo pesa demasiado (máximo 10 MB).' });
  if (!(ctx.request.headers.get('content-type') ?? '').includes('multipart/form-data')) throw new FormError({ fotos: 'Formato no válido.' });
  let fd: FormData;
  try { fd = await ctx.request.formData(); } catch { throw new FormError({ fotos: 'No pude leer el archivo.' }); }
  const f = fd.get('foto');
  const image = await setSiteImage(fd.get('slot'), f instanceof File ? f : null);
  return { image };
});
