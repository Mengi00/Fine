import type { APIRoute } from 'astro';
import { MAX_BODY_BYTES } from '../../lib/files';
import { rateLimit } from '../../lib/ratelimit';
import { formToObject, quoteSchema } from '../../lib/quote-schema';
import { FileError, processQuote, readAttachments, schedulePurge } from '../../lib/quotes';

export const prerender = false;

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store' } });

export const POST: APIRoute = async ({ request, clientAddress }) => {
  schedulePurge();

  // Mismo origen: bloquea envíos desde otros sitios.
  const origin = request.headers.get('origin');
  if (origin) {
    const host = request.headers.get('x-forwarded-host') ?? request.headers.get('host');
    if (!host || new URL(origin).host !== host) return json({ ok: false, error: 'forbidden' }, 403);
  }

  const len = Number(request.headers.get('content-length') ?? 0);
  if (len > MAX_BODY_BYTES) return json({ ok: false, error: 'too_large', message: 'Los archivos pesan demasiado. Máximo 3 archivos de 5 MB.' }, 413);
  if (!(request.headers.get('content-type') ?? '').includes('multipart/form-data')) return json({ ok: false, error: 'bad_request' }, 400);

  const ip = request.headers.get('x-forwarded-for')?.split(',')[0].trim() || clientAddress || 'desconocida';
  if (!rateLimit(ip)) return json({ ok: false, error: 'rate_limited', message: 'Enviaste varias solicitudes seguidas. Intenta de nuevo en unos minutos.' }, 429);

  let fd: FormData;
  try { fd = await request.formData(); } catch { return json({ ok: false, error: 'bad_request' }, 400); }

  // Honeypot: un bot rellena este campo. Respondemos "ok" sin hacer nada.
  if (String(fd.get('web') ?? '').trim()) return json({ ok: true });

  const parsed = quoteSchema.safeParse(formToObject(fd));
  if (!parsed.success) {
    const fields: Record<string, string> = {};
    for (const i of parsed.error.issues) fields[String(i.path[0] ?? 'form')] ??= i.message;
    return json({ ok: false, error: 'validation', fields }, 400);
  }

  let atts;
  try { atts = await readAttachments(fd); }
  catch (e) {
    if (e instanceof FileError) return json({ ok: false, error: 'validation', fields: { adjuntos: e.message } }, 400);
    throw e;
  }

  try {
    const r = await processQuote(parsed.data, atts);
    if (!r.emailed) {
      console.error(`[cotizacion ${r.id}] correo no enviado: ${r.error}`);
      return json({ ok: false, error: 'email_failed', message: 'No pudimos enviar tu solicitud. Intenta de nuevo en unos minutos.' }, 502);
    }
    return json({ ok: true });
  } catch (e) {
    console.error('[cotizacion] error', e);
    return json({ ok: false, error: 'server', message: 'No pudimos enviar tu solicitud. Intenta de nuevo en unos minutos.' }, 500);
  }
};
