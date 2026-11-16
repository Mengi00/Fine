import { randomUUID } from 'node:crypto';
import { eq, lt } from 'drizzle-orm';
import { getDb, schema } from '../db';
import { env, RETENTION_DAYS } from './env';
import { MAX_FILES, MAX_FILE_BYTES, safeName, sniff } from './files';
import { getMailer } from './mail';
import { buildQuoteMail, type AttachmentLink } from './quote-email';
import type { QuoteInput } from './quote-schema';
import { getStorage } from './storage';
import { signFileToken } from './token';

export type StoredFile = { key: string; name: string; mime: string; size: number };
export class FileError extends Error {}

/** Valida y lee los adjuntos del formulario. Lanza FileError con un mensaje para el usuario. */
export async function readAttachments(fd: FormData): Promise<{ file: StoredFile; data: Uint8Array }[]> {
  const files = fd.getAll('adjuntos').filter((f): f is File => f instanceof File && f.size > 0);
  if (files.length > MAX_FILES) throw new FileError(`Adjunta como máximo ${MAX_FILES} archivos.`);
  const out: { file: StoredFile; data: Uint8Array }[] = [];
  for (const f of files) {
    if (f.size > MAX_FILE_BYTES) throw new FileError(`“${safeName(f.name)}” pesa más de 5 MB.`);
    const data = new Uint8Array(await f.arrayBuffer());
    const kind = sniff(data);
    if (!kind) throw new FileError(`“${safeName(f.name)}” no es una imagen (JPG, PNG, WebP, GIF) ni un PDF.`);
    out.push({ file: { key: '', name: safeName(f.name), mime: kind.mime, size: data.length }, data: Object.assign(data, { ext: kind.ext }) as Uint8Array });
  }
  return out;
}

const extOf = (d: Uint8Array) => (d as Uint8Array & { ext?: string }).ext ?? 'bin';

/** Guarda la solicitud, sube adjuntos y envía el correo. */
export async function processQuote(q: QuoteInput, atts: { file: StoredFile; data: Uint8Array }[], now = Date.now()) {
  const db = getDb();
  const storage = getStorage();
  const expiresAt = now + RETENTION_DAYS * 86400_000;
  const row = db.insert(schema.quoteLog).values({
    type: q.tipo, payloadJson: JSON.stringify(q), budget: q.presupuesto ?? null, attachmentsJson: '[]',
    emailStatus: 'pending', createdAt: now, expiresAt,
  }).returning({ id: schema.quoteLog.id }).get();

  const stored: StoredFile[] = [];
  const links: AttachmentLink[] = [];
  try {
    for (const { file, data } of atts) {
      const key = `quotes/${row.id}/${randomUUID()}.${extOf(data)}`;
      await storage.put(key, data, file.mime);
      stored.push({ ...file, key });
      links.push({ name: file.name, size: file.size, url: `${env.siteUrl}/api/files/${signFileToken({ k: key, n: file.name, e: Math.floor(expiresAt / 1000) })}` });
    }
    db.update(schema.quoteLog).set({ attachmentsJson: JSON.stringify(stored) }).where(eq(schema.quoteLog.id, row.id)).run();

    const to = env.quoteTo;
    if (!to.length) throw new Error('QUOTE_TO_EMAIL no está configurado');
    await getMailer().send(buildQuoteMail(q, links, to));
    db.update(schema.quoteLog).set({ emailStatus: 'sent' }).where(eq(schema.quoteLog.id, row.id)).run();
    return { id: row.id, emailed: true as const };
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    db.update(schema.quoteLog).set({ emailStatus: 'failed', emailError: message.slice(0, 500), attachmentsJson: JSON.stringify(stored) }).where(eq(schema.quoteLog.id, row.id)).run();
    return { id: row.id, emailed: false as const, error: message };
  }
}

/** Borra cotizaciones vencidas y sus adjuntos. Devuelve cuántas filas borró. */
export async function purgeExpired(now = Date.now()): Promise<number> {
  const db = getDb();
  const old = db.select().from(schema.quoteLog).where(lt(schema.quoteLog.expiresAt, now)).all();
  for (const r of old) {
    const files = JSON.parse(r.attachmentsJson) as StoredFile[];
    for (const f of files) {
      try { await getStorage().delete(f.key); } catch (e) { console.error('[purga] no se pudo borrar', f.key, e); }
    }
    db.delete(schema.quoteLog).where(eq(schema.quoteLog.id, r.id)).run();
  }
  return old.length;
}

let scheduled = false;
/** Purga al arrancar y luego cada 24 h. Idempotente. */
export function schedulePurge() {
  if (scheduled) return;
  scheduled = true;
  const run = () => purgeExpired().then((n) => n && console.log(`[purga] ${n} cotización(es) vencida(s) eliminada(s)`)).catch((e) => console.error('[purga] error', e));
  setTimeout(run, 5_000).unref();
  setInterval(run, 24 * 3600_000).unref();
}
