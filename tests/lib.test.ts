import { describe, expect, it, beforeEach } from 'vitest';
import { signFileToken, verifyFileToken } from '../src/lib/token';
import { safeName, sniff } from '../src/lib/files';
import { formToObject, MSG_CONTACT, quoteSchema } from '../src/lib/quote-schema';
import { rateLimit, resetRateLimit } from '../src/lib/ratelimit';

describe('token de archivos', () => {
  const p = { k: 'quotes/1/a.pdf', n: 'plano.pdf', e: 2_000_000_000 };
  it('firma y verifica', () => {
    expect(verifyFileToken(signFileToken(p, 's'), 1_000, 's')).toEqual(p);
  });
  it('rechaza firma alterada, otro secreto y vencido', () => {
    const t = signFileToken(p, 's');
    const [pay, sig] = t.split('.');
    const forged = Buffer.from(JSON.stringify({ ...p, k: 'quotes/2/b.pdf' })).toString('base64url');
    expect(verifyFileToken(`${forged}.${sig}`, 1_000, 's')).toBeNull();
    expect(verifyFileToken(t, 1_000, 'otro')).toBeNull();
    expect(verifyFileToken(t, 2_000_000_001_000, 's')).toBeNull();
    expect(verifyFileToken('basura', 1_000, 's')).toBeNull();
    expect(pay).toBeTruthy();
  });
});

describe('detección de tipo por bytes', () => {
  it('reconoce los permitidos', () => {
    expect(sniff(Uint8Array.from([0xff, 0xd8, 0xff, 0xe0]))?.mime).toBe('image/jpeg');
    expect(sniff(Uint8Array.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))?.mime).toBe('image/png');
    expect(sniff(new TextEncoder().encode('%PDF-1.7'))?.mime).toBe('application/pdf');
    expect(sniff(new TextEncoder().encode('RIFF\0\0\0\0WEBPVP8 '))?.mime).toBe('image/webp');
  });
  it('rechaza ejecutables y html aunque se llamen .jpg', () => {
    expect(sniff(new TextEncoder().encode('<html><script>'))).toBeNull();
    expect(sniff(Uint8Array.from([0x4d, 0x5a, 0x90, 0x00]))).toBeNull();
  });
  it('limpia nombres', () => {
    expect(safeName('../../etc/pass"wd.pdf')).toBe('pass_wd.pdf');
    expect(safeName('')).toBe('archivo');
  });
});

describe('validación del formulario', () => {
  const base = { nombre: 'Ana Pérez', email: 'ana@correo.cl' };
  const errs = (o: object) => { const r = quoteSchema.safeParse(o); return r.success ? {} : Object.fromEntries(r.error.issues.map((i) => [String(i.path[0]), i.message])); };
  it('acepta nombre con correo, o nombre con teléfono', () => {
    expect(quoteSchema.safeParse(base).success).toBe(true);
    expect(quoteSchema.safeParse({ nombre: 'Ana', tel: '+56 9 1234 5678' }).success).toBe(true);
  });
  it('vacíos opcionales quedan undefined', () => {
    const r = quoteSchema.parse({ ...base, tel: '', empresa: '  ', msg: '' });
    expect(r.tel).toBeUndefined(); expect(r.empresa).toBeUndefined(); expect(r.msg).toBeUndefined();
  });
  it('exige correo o teléfono y marca ambos campos', () => {
    expect(errs({ nombre: 'Ana' })).toMatchObject({ email: MSG_CONTACT, tel: MSG_CONTACT });
    expect(errs({ nombre: 'Ana', email: ' ', tel: '' })).toMatchObject({ email: MSG_CONTACT });
  });
  it('rechaza nombre corto, correo malo, teléfono corto y mensaje largo', () => {
    expect(errs({ ...base, nombre: 'A' })).toHaveProperty('nombre');
    expect(errs({ ...base, email: 'ana@' })).toHaveProperty('email');
    expect(errs({ ...base, tel: '1234' })).toHaveProperty('tel');
    expect(errs({ ...base, msg: 'x'.repeat(3001) })).toHaveProperty('msg');
  });
  it('ignora campos desconocidos al leer FormData', () => {
    const fd = new FormData(); fd.set('nombre', 'Ana'); fd.set('admin', 'true');
    expect(formToObject(fd)).toEqual({ nombre: 'Ana' });
  });
});

describe('límite por IP', () => {
  beforeEach(resetRateLimit);
  it('permite 5 y bloquea la sexta; se libera con el tiempo', () => {
    for (let i = 0; i < 5; i++) expect(rateLimit('1.1.1.1', 5, 1000, 0)).toBe(true);
    expect(rateLimit('1.1.1.1', 5, 1000, 10)).toBe(false);
    expect(rateLimit('2.2.2.2', 5, 1000, 10)).toBe(true);
    expect(rateLimit('1.1.1.1', 5, 1000, 2000)).toBe(true);
  });
});
