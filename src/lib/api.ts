import type { APIContext } from 'astro';
import { FormError } from './content';

export const json = (data: unknown, status = 200) =>
  new Response(JSON.stringify(data), { status, headers: { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store' } });

/** Lee un cuerpo JSON con tope de tamaño. */
export async function readJson(request: Request, maxBytes = 256 * 1024): Promise<unknown> {
  if (!(request.headers.get('content-type') ?? '').includes('application/json')) throw new FormError({ form: 'Formato no válido.' });
  if (Number(request.headers.get('content-length') ?? 0) > maxBytes) throw new FormError({ form: 'Los datos son demasiado grandes.' });
  try { return await request.json(); } catch { throw new FormError({ form: 'Formato no válido.' }); }
}

/** Id numérico de la ruta o 404. */
export function paramId(ctx: APIContext, name = 'id'): number {
  const n = Number(ctx.params[name]);
  if (!Number.isInteger(n) || n < 1) throw new NotFound();
  return n;
}
export class NotFound extends Error {}

/** Envuelve un handler: errores de validación → 400 con los campos; resto → 500 sin detalles internos. */
export function handle(fn: (ctx: APIContext) => Promise<Response | unknown> | Response | unknown) {
  return async (ctx: APIContext): Promise<Response> => {
    try {
      const r = await fn(ctx);
      return r instanceof Response ? r : json({ ok: true, ...(r && typeof r === 'object' ? r : {}) });
    } catch (e) {
      if (e instanceof FormError) return json({ ok: false, fields: e.fields, message: Object.values(e.fields)[0] ?? 'Revisa los datos.' }, 400);
      if (e instanceof NotFound) return json({ ok: false, message: 'No encontrado.' }, 404);
      console.error('[admin api]', ctx.request.method, ctx.url.pathname, e);
      return json({ ok: false, message: 'Algo salió mal al guardar. Intenta de nuevo.' }, 500);
    }
  };
}
