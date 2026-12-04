import { beforeEach, describe, expect, it } from 'vitest';
import { mkdtempSync, existsSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

process.env.DATABASE_PATH = ':memory:';
process.env.QUOTE_TO_EMAIL = 'ventas@fine.test';
process.env.SITE_URL = 'https://fine.test';
process.env.UPLOAD_DIR = mkdtempSync(join(tmpdir(), 'fine-up-'));
process.env.OUTBOX_DIR = mkdtempSync(join(tmpdir(), 'fine-out-'));
delete process.env.RESEND_API_KEY;
delete process.env.S3_ENDPOINT;

const { getDb, schema } = await import('../src/db');
const { processQuote, purgeExpired, readAttachments, FileError } = await import('../src/lib/quotes');
const { setMailer } = await import('../src/lib/mail');
const { getStorage } = await import('../src/lib/storage');
const { verifyFileToken } = await import('../src/lib/token');
const { quoteSchema } = await import('../src/lib/quote-schema');

const q = quoteSchema.parse({ nombre: 'Ana <b>Pérez</b>', email: 'ana@correo.cl', empresa: 'Fine', msg: 'Una banca' });
const pdf = () => ({ file: { key: '', name: 'plano.pdf', mime: 'application/pdf', size: 8 }, data: Object.assign(new TextEncoder().encode('%PDF-1.7'), { ext: 'pdf' }) as Uint8Array });
let sent: any[] = [];

beforeEach(() => {
  sent = [];
  getDb().delete(schema.quoteLog).run();
  setMailer({ kind: 'outbox', send: async (m) => { sent.push(m); } });
});

describe('processQuote', () => {
  it('guarda, sube adjunto y envía el correo con enlace firmado', async () => {
    const r = await processQuote(q, [pdf()], 1_000_000);
    expect(r.emailed).toBe(true);
    const row = getDb().select().from(schema.quoteLog).all()[0];
    expect(row.emailStatus).toBe('sent');
    expect(row.expiresAt).toBe(1_000_000 + 180 * 86400_000);
    const files = JSON.parse(row.attachmentsJson);
    expect(files).toHaveLength(1);
    expect(await getStorage().get(files[0].key)).not.toBeNull();
    expect(sent).toHaveLength(1);
    expect(sent[0].replyTo).toBe('ana@correo.cl');
    expect(sent[0].to).toEqual(['ventas@fine.test']);
    const url = sent[0].text.match(/https:\/\/fine\.test\/api\/files\/(\S+)/)![1];
    expect(verifyFileToken(url, 1_000_000)?.k).toBe(files[0].key);
    expect(sent[0].html).not.toContain('<b>Pérez</b>'); // escapado
    expect(sent[0].html).toContain('&lt;b&gt;');
  });

  it('sin correo (solo teléfono) no pone reply-to y lo indica en el mensaje', async () => {
    const r = await processQuote(quoteSchema.parse({ nombre: 'Luis', tel: '+56 9 1234 5678' }), []);
    expect(r.emailed).toBe(true);
    expect(sent[0].replyTo).toBeUndefined();
    expect(sent[0].subject).toBe('Cotización: Luis');
    expect(sent[0].text).toContain('+56 9 1234 5678');
    expect(getDb().select().from(schema.quoteLog).all()[0].type).toBe('contacto');
  });

  it('si falla el correo deja el registro en failed y no pierde la solicitud', async () => {
    setMailer({ kind: 'outbox', send: async () => { throw new Error('Resend caído'); } });
    const r = await processQuote(q, []);
    expect(r.emailed).toBe(false);
    const row = getDb().select().from(schema.quoteLog).all()[0];
    expect(row.emailStatus).toBe('failed');
    expect(row.emailError).toContain('Resend caído');
    expect(JSON.parse(row.payloadJson).email).toBe('ana@correo.cl');
  });

  it('sin QUOTE_TO_EMAIL queda failed', async () => {
    const prev = process.env.QUOTE_TO_EMAIL; process.env.QUOTE_TO_EMAIL = '';
    const r = await processQuote(q, []);
    process.env.QUOTE_TO_EMAIL = prev;
    expect(r.emailed).toBe(false);
  });
});

describe('readAttachments', () => {
  const fdWith = (...files: File[]) => { const fd = new FormData(); files.forEach((f) => fd.append('adjuntos', f)); return fd; };
  it('acepta PDF y rechaza un .jpg falso', async () => {
    expect(await readAttachments(fdWith(new File(['%PDF-1.7 x'], 'a.pdf')))).toHaveLength(1);
    await expect(readAttachments(fdWith(new File(['<script>'], 'foto.jpg', { type: 'image/jpeg' })))).rejects.toBeInstanceOf(FileError);
  });
  it('rechaza más de 3 y más de 5 MB; ignora archivos vacíos', async () => {
    const f = () => new File(['%PDF-1.7 x'], 'a.pdf');
    await expect(readAttachments(fdWith(f(), f(), f(), f()))).rejects.toThrow(/máximo 3/);
    await expect(readAttachments(fdWith(new File([new Uint8Array(5 * 1024 * 1024 + 1)], 'big.pdf')))).rejects.toThrow(/5 MB/);
    expect(await readAttachments(fdWith(new File([], 'vacio.pdf')))).toHaveLength(0);
  });
});

describe('purga', () => {
  it('borra filas vencidas y sus archivos; deja las vigentes', async () => {
    const old = await processQuote(q, [pdf()], 1_000);
    await processQuote(q, [pdf()], Date.now());
    const oldRow = getDb().select().from(schema.quoteLog).all().find((r) => r.id === old.id)!;
    const key = JSON.parse(oldRow.attachmentsJson)[0].key as string;
    expect(await getStorage().get(key)).not.toBeNull();
    const n = await purgeExpired(Date.now());
    expect(n).toBe(1);
    expect(getDb().select().from(schema.quoteLog).all()).toHaveLength(1);
    expect(await getStorage().get(key)).toBeNull();
    expect(existsSync(join(process.env.UPLOAD_DIR!, key))).toBe(false);
  });
});
