// Envío por SMTP contra un servidor SMTP falso local (127.0.0.1). No sale ningún correo real.
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import type { AddressInfo } from 'node:net';
import { SMTPServer } from 'smtp-server';

process.env.DATABASE_PATH = ':memory:';
process.env.SITE_URL = 'https://fine.test';
process.env.UPLOAD_DIR = mkdtempSync(join(tmpdir(), 'fine-up-'));
process.env.OUTBOX_DIR = mkdtempSync(join(tmpdir(), 'fine-out-'));
delete process.env.S3_ENDPOINT;

const { getDb, schema } = await import('../src/db');
const { processQuote } = await import('../src/lib/quotes');
const { getMailer, setMailer, smtpMailer, cleanDisplayName, fromHeader } = await import('../src/lib/mail');
const { env } = await import('../src/lib/env');
const { quoteSchema } = await import('../src/lib/quote-schema');

type Received = { from: string; to: string[]; raw: string; user?: string; secure: boolean; ehlo: string };
const USER = 'cuenta@fine.test', PASS = 'clave-de-prueba';
// Solo en pruebas: el servidor falso local usa un certificado autofirmado. El código de la app
// verifica el certificado (ver la prueba «exige TLS» más abajo).
const TLS_TEST = { tls: { rejectUnauthorized: false } };

/** Servidor SMTP falso. `relay`: como el relé de Google autorizado por IP (no pide AUTH). */
function fakeSmtp(secure: boolean, relay = false) {
  const received: Received[] = [];
  const server = new SMTPServer({
    secure, // true = TLS directo (como 465); false = STARTTLS (como 587)
    authOptional: relay,
    authMethods: ['PLAIN', 'LOGIN'],
    disabledCommands: secure ? ['STARTTLS'] : [],
    logger: false,
    onAuth(auth, _s, cb) {
      if (auth.username === USER && auth.password === PASS) return cb(null, { user: auth.username });
      cb(new Error('Credenciales inválidas'));
    },
    onData(stream, session, cb) {
      let raw = '';
      stream.on('data', (c: Buffer) => { raw += c.toString('utf8'); });
      stream.on('end', () => {
        received.push({
          from: (session.envelope.mailFrom || { address: '' }).address,
          to: session.envelope.rcptTo.map((r) => r.address),
          raw, user: session.user as string | undefined, secure: session.secure, ehlo: session.hostNameAppearsAs,
        });
        cb();
      });
    },
  });
  return {
    received,
    start: () => new Promise<number>((ok) => server.listen(0, '127.0.0.1', () => ok((server.server.address() as AddressInfo).port))),
    stop: () => new Promise<void>((ok) => server.close(() => ok())),
  };
}

/** Cabeceras del correo crudo, con las palabras MIME (=?UTF-8?Q/B?…?=) decodificadas. */
function headers(raw: string): Record<string, string> {
  const head = raw.split(/\r?\n\r?\n/)[0].replace(/\r?\n[ \t]+/g, ' ');
  const word = (enc: string, txt: string) => enc.toLowerCase() === 'b'
    ? Buffer.from(txt, 'base64')
    : Buffer.from(txt.replace(/_/g, ' ').replace(/=([0-9a-f]{2})/gi, (_x, h: string) => String.fromCharCode(parseInt(h, 16))), 'latin1');
  const dec = (s: string) => s
    .replace(/(\?=)\s+(?==\?)/g, '$1')
    .replace(/=\?utf-8\?([qb])\?([^?]*)\?=/gi, (_m, enc: string, txt: string) => `\u0000${word(enc, txt).toString('latin1')}\u0001`)
    .replace(/\u0000([^\u0001]*)\u0001/g, (_m, b: string) => b) // junta los trozos antes de leerlos como UTF-8
    .replace(/[\u0080-\u00ff]+/g, (b) => Buffer.from(b, 'latin1').toString('utf8'));
  const out: Record<string, string> = {};
  for (const line of head.split(/\r?\n/)) {
    const i = line.indexOf(':');
    if (i > 0) out[line.slice(0, i).toLowerCase()] = dec(line.slice(i + 1).trim());
  }
  return out;
}

const KEYS = ['SMTP_HOST', 'SMTP_PORT', 'SMTP_USER', 'SMTP_PASSWORD', 'RESEND_API_KEY', 'QUOTE_FROM_EMAIL', 'QUOTE_TO_EMAIL', 'APP_ENV'];
const saved = Object.fromEntries(KEYS.map((k) => [k, process.env[k]]));
const clearEnv = () => { for (const k of KEYS) delete process.env[k]; };
afterEach(() => { clearEnv(); for (const [k, v] of Object.entries(saved)) if (v !== undefined) process.env[k] = v; setMailer(null); });
beforeEach(() => {
  clearEnv();
  Object.assign(process.env, { QUOTE_TO_EMAIL: 'info@fine.cl', QUOTE_FROM_EMAIL: 'reenvios@whynotdigital.cl' });
  getDb().delete(schema.quoteLog).run();
});

const q = quoteSchema.parse({ nombre: 'Ana Pérez', email: 'ana@correo.cl', msg: 'Una banca' });

describe('elección del método de envío', () => {
  it('relé de Google: solo SMTP_HOST basta (sin usuario ni contraseña, puerto 587) y gana a Resend', () => {
    Object.assign(process.env, { SMTP_HOST: 'smtp-relay.gmail.com', RESEND_API_KEY: 're_x' });
    expect(env.smtp).toEqual({ host: 'smtp-relay.gmail.com', port: 587 });
    expect(getMailer().kind).toBe('smtp');
  });
  it('si vienen usuario y contraseña, se usan (en Gmail sin los espacios de la contraseña de aplicación)', () => {
    Object.assign(process.env, { SMTP_HOST: 'smtp.gmail.com', SMTP_PORT: '465', SMTP_USER: USER, SMTP_PASSWORD: 'abcd efgh ijkl mnop' });
    expect(env.smtp).toEqual({ host: 'smtp.gmail.com', port: 465, user: USER, pass: 'abcdefghijklmnop' });
  });
  it('sin SMTP_* y con RESEND_API_KEY sigue usando Resend', () => {
    process.env.RESEND_API_KEY = 're_x';
    expect(getMailer().kind).toBe('resend');
  });
  it('sin nada: outbox fuera de producción (staging incluido) y error en producción', () => {
    process.env.APP_ENV = 'staging';
    expect(getMailer().kind).toBe('outbox');
    process.env.APP_ENV = 'production';
    expect(() => getMailer()).toThrow(/SMTP_\* o RESEND_API_KEY/);
  });
  it('configuración a medias falla con un mensaje claro en vez de caer a Resend/outbox', () => {
    Object.assign(process.env, { SMTP_HOST: 'smtp-relay.gmail.com', SMTP_USER: USER });
    expect(() => getMailer()).toThrow('SMTP incompleto: falta SMTP_PASSWORD');
    Object.assign(process.env, { SMTP_USER: '', SMTP_PASSWORD: PASS });
    expect(() => getMailer()).toThrow('SMTP incompleto: falta SMTP_USER');
    Object.assign(process.env, { SMTP_HOST: '', SMTP_USER: USER });
    expect(() => getMailer()).toThrow('SMTP incompleto: falta SMTP_HOST');
  });
  it('puerto inválido falla', () => {
    Object.assign(process.env, { SMTP_HOST: 'smtp-relay.gmail.com', SMTP_PORT: 'abc' });
    expect(() => env.smtp).toThrow(/SMTP_PORT inválido/);
  });
});

describe('remitente visible', () => {
  it('«<cliente> vía Why Not Digital» con la dirección de QUOTE_FROM_EMAIL; sin nombre, solo la marca', () => {
    expect(fromHeader('Ana Pérez')).toEqual({ name: 'Ana Pérez vía Why Not Digital', address: 'reenvios@whynotdigital.cl' });
    expect(fromHeader('')).toEqual({ name: 'Why Not Digital', address: 'reenvios@whynotdigital.cl' });
    expect(fromHeader(undefined)).toEqual({ name: 'Why Not Digital', address: 'reenvios@whynotdigital.cl' });
    expect(fromHeader('  "" \n ')).toEqual({ name: 'Why Not Digital', address: 'reenvios@whynotdigital.cl' });
  });
  it('si QUOTE_FROM_EMAIL trae nombre, ese nombre es la marca', () => {
    process.env.QUOTE_FROM_EMAIL = 'Fine <info@fine.cl>';
    expect(fromHeader('Ana')).toEqual({ name: 'Ana vía Fine', address: 'info@fine.cl' });
  });
  it('sanea el nombre: sin saltos de línea, comillas, <>, comas ni controles; máximo 60 caracteres', () => {
    expect(cleanDisplayName('Ana "La Jefa"\r\nBcc: x@y.cl')).toBe('Ana La Jefa Bcc x y.cl');
    expect(cleanDisplayName('O’Higgins <hack@x.cl>, “Pepe”\u0000\u202e')).toBe('O Higgins hack x.cl Pepe');
    expect(cleanDisplayName('José Ñuñoa')).toBe('José Ñuñoa');
    expect(cleanDisplayName('a'.repeat(100))).toHaveLength(60);
  });
});

describe('relé de Google (587 STARTTLS, sin AUTH) contra servidor falso', () => {
  const srv = fakeSmtp(false, true);
  let port = 0;
  beforeAll(async () => { port = await srv.start(); });
  afterAll(() => srv.stop());
  beforeEach(() => { srv.received.length = 0; });
  // El servidor falso escucha en un puerto al azar: se fuerza el STARTTLS que tendría el 587.
  const relay = () => smtpMailer({ host: '127.0.0.1', port }, { ...TLS_TEST, secure: false, requireTLS: true });

  it('envía From «Ana Pérez vía Why Not Digital <reenvios@…>», To info@fine.cl y Reply-To del cliente', async () => {
    setMailer(relay());
    const r = await processQuote(q, []);
    expect(r.emailed).toBe(true);
    expect(getDb().select().from(schema.quoteLog).all()[0].emailStatus).toBe('sent');
    expect(srv.received).toHaveLength(1);
    const m = srv.received[0], h = headers(m.raw);
    expect(m.secure).toBe(true); // STARTTLS: la sesión quedó cifrada
    expect(m.user).toBeFalsy(); // no se autenticó
    expect(m.ehlo).toBe('whynotdigital.cl');
    expect(m.from).toBe('reenvios@whynotdigital.cl');
    expect(m.to).toEqual(['info@fine.cl']);
    expect(h.from).toBe('Ana Pérez vía Why Not Digital <reenvios@whynotdigital.cl>');
    expect(h.to).toBe('info@fine.cl');
    expect(h['reply-to']).toBe('ana@correo.cl');
    expect(h.subject).toBe('Cotización: Ana Pérez');
  });

  it('un nombre con saltos de línea y cabeceras inyectadas no agrega destinatarios ni cabeceras', async () => {
    setMailer(relay());
    const evil = quoteSchema.parse({ nombre: 'Eva "X"\r\nBcc: victima@otro.cl\r\nX-Malo: 1', email: 'eva@correo.cl' });
    expect((await processQuote(evil, [])).emailed).toBe(true);
    const m = srv.received[0], h = headers(m.raw);
    expect(m.to).toEqual(['info@fine.cl']);
    expect(h.bcc).toBeUndefined();
    expect(h['x-malo']).toBeUndefined();
    expect(h.from).toBe('Eva X Bcc victima otro.cl X-Malo 1 vía Why Not Digital <reenvios@whynotdigital.cl>');
  });

  it('sin correo del cliente no pone Reply-To', async () => {
    setMailer(relay());
    const r = await processQuote(quoteSchema.parse({ nombre: 'Luis', tel: '+56 9 1234 5678' }), []);
    expect(r.emailed).toBe(true);
    const h = headers(srv.received[0].raw);
    expect(h['reply-to']).toBeUndefined();
    expect(h.from).toBe('Luis vía Why Not Digital <reenvios@whynotdigital.cl>');
  });

  it('getMailer con las variables reales exige TLS válido: con certificado autofirmado no envía (no cae a texto plano)', async () => {
    Object.assign(process.env, { SMTP_HOST: '127.0.0.1', SMTP_PORT: String(port) });
    const r = await processQuote(q, []);
    expect(r.emailed).toBe(false);
    expect(r.error).toMatch(/^SMTP: .*(certificate|self.signed)/i);
    expect(srv.received).toHaveLength(0);
  });
});

for (const mode of [{ name: 'TLS directo (465)', secure: true }, { name: 'STARTTLS (587)', secure: false }]) {
  describe(`SMTP con usuario y contraseña, ${mode.name}, contra servidor falso`, () => {
    const srv = fakeSmtp(mode.secure);
    let port = 0;
    beforeAll(async () => { port = await srv.start(); });
    afterAll(() => srv.stop());
    beforeEach(() => { srv.received.length = 0; });
    const extra = () => ({ ...TLS_TEST, secure: mode.secure, requireTLS: !mode.secure });

    it('se autentica y envía', async () => {
      setMailer(smtpMailer({ host: '127.0.0.1', port, user: USER, pass: PASS }, extra()));
      expect((await processQuote(q, [])).emailed).toBe(true);
      expect(srv.received[0].user).toBe(USER);
      expect(srv.received[0].secure).toBe(true);
    });

    it('contraseña incorrecta: queda en failed con error SMTP y no se pierde la solicitud', async () => {
      setMailer(smtpMailer({ host: '127.0.0.1', port, user: USER, pass: 'mala' }, extra()));
      const r = await processQuote(q, []);
      expect(r.emailed).toBe(false);
      expect(r.error).toMatch(/^SMTP: /);
      const row = getDb().select().from(schema.quoteLog).all()[0];
      expect(row.emailStatus).toBe('failed');
      expect(JSON.parse(row.payloadJson).email).toBe('ana@correo.cl');
      expect(srv.received).toHaveLength(0);
    });

    it('si el servidor exige AUTH y no hay credenciales, no envía', async () => {
      setMailer(smtpMailer({ host: '127.0.0.1', port }, extra()));
      const r = await processQuote(q, []);
      expect(r.emailed).toBe(false);
      expect(srv.received).toHaveLength(0);
    });
  });
}
