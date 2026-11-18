import { FormError, addProjectImages, getProject } from '../../../../../lib/content';
import { handle, paramId, NotFound } from '../../../../../lib/api';

export const prerender = false;
const MAX_UPLOAD = 90 * 1024 * 1024;

/** Sube fotos al proyecto (se guardan al instante). Devuelve las nuevas. */
export const POST = handle(async (ctx) => {
  const id = paramId(ctx);
  if (!getProject(id)) throw new NotFound();
  if (Number(ctx.request.headers.get('content-length') ?? 0) > MAX_UPLOAD) throw new FormError({ fotos: 'Las fotos pesan demasiado. Sube pocas a la vez.' });
  if (!(ctx.request.headers.get('content-type') ?? '').includes('multipart/form-data')) throw new FormError({ fotos: 'Formato no válido.' });
  let fd: FormData;
  try { fd = await ctx.request.formData(); } catch { throw new FormError({ fotos: 'No pude leer las fotos.' }); }
  const images = await addProjectImages(id, fd.getAll('fotos').filter((f): f is File => f instanceof File));
  return { images };
});
