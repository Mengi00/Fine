import { beforeAll, beforeEach, describe, expect, it } from 'vitest';

process.env.DATABASE_PATH = ':memory:';
process.env.SITE_URL = 'https://fine.test';

const { getDb, schema } = await import('../src/db');
const auth = await import('../src/lib/auth');
const { hashPassword, verifyPassword, generatePassword, passwordProblem } = await import('../src/lib/password.mjs');
const { resetRateLimit } = await import('../src/lib/ratelimit');
const { migrate, migrations } = await import('../src/db/migrations.mjs');
const Database = (await import('better-sqlite3')).default;

const PASS = 'una-clave-larga-123';
let userId = 0;

beforeAll(async () => {
  const r = getDb().insert(schema.adminUser).values({ email: 'admin@fine.cl', passwordHash: await hashPassword(PASS), createdAt: 1 }).returning({ id: schema.adminUser.id }).get();
  userId = r.id;
});
beforeEach(() => { resetRateLimit(); getDb().delete(schema.session).run(); });

describe('contraseñas', () => {
  it('argon2id: verifica la correcta y rechaza la incorrecta y los hashes inválidos', async () => {
    const h = await hashPassword('secreto-secreto');
    expect(h.startsWith('$argon2id$')).toBe(true);
    expect(await verifyPassword(h, 'secreto-secreto')).toBe(true);
    expect(await verifyPassword(h, 'otra')).toBe(false);
    expect(await verifyPassword('no-es-un-hash', 'x')).toBe(false);
  });
  it('genera claves largas y distintas; exige mínimo 12', () => {
    const a = generatePassword(), b = generatePassword();
    expect(a).toHaveLength(20); expect(a).not.toBe(b);
    expect(passwordProblem('corta')).toMatch(/12/);
    expect(passwordProblem('x'.repeat(12))).toBeNull();
  });
});

describe('login y sesiones', () => {
  it('login correcto crea sesión válida; el token no se guarda en claro', async () => {
    const r = await auth.login(' Admin@Fine.cl ', PASS, '1.1.1.1', 1000);
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    const rows = getDb().select().from(schema.session).all();
    expect(rows).toHaveLength(1);
    expect(rows[0].id).not.toBe(r.token);
    expect(auth.validateSession(r.token, 2000)?.user.email).toBe('admin@fine.cl');
  });
  it('mismo error para correo inexistente y clave mala', async () => {
    expect(await auth.login('admin@fine.cl', 'mala', '1.1.1.1')).toEqual({ ok: false, reason: 'invalid' });
    expect(await auth.login('nadie@fine.cl', PASS, '1.1.1.2')).toEqual({ ok: false, reason: 'invalid' });
    expect(getDb().select().from(schema.session).all()).toHaveLength(0);
  });
  it('bloquea tras 5 intentos fallidos al mismo correo, aun con la clave correcta', async () => {
    for (let i = 0; i < 5; i++) await auth.login('admin@fine.cl', 'mala', `9.9.9.${i}`, 1000);
    expect(await auth.login('admin@fine.cl', PASS, '8.8.8.8', 1000)).toEqual({ ok: false, reason: 'rate_limited' });
    expect((await auth.login('admin@fine.cl', PASS, '8.8.8.8', 1000 + 16 * 60_000)).ok).toBe(true);
  });
  it('bloquea una IP tras 10 intentos', async () => {
    for (let i = 0; i < 10; i++) await auth.login(`u${i}@fine.cl`, 'x', '7.7.7.7', 1000);
    expect(await auth.login('admin@fine.cl', PASS, '7.7.7.7', 1000)).toEqual({ ok: false, reason: 'rate_limited' });
  });
  it('la sesión vence, se renueva a mitad de plazo y se puede cerrar', () => {
    const day = 86400_000;
    const { token } = auth.createSession(userId, 0);
    expect(auth.validateSession(token, 2 * day)?.renewed).toBe(false);
    const late = auth.validateSession(token, 5 * day)!;
    expect(late.renewed).toBe(true);
    expect(late.expiresAt).toBe(5 * day + 7 * day);
    expect(auth.validateSession(token, 5 * day + 8 * day)).toBeNull();
    const t2 = auth.createSession(userId).token;
    auth.destroySession(t2);
    expect(auth.validateSession(t2)).toBeNull();
    expect(auth.validateSession(undefined)).toBeNull();
    expect(auth.validateSession('inventado')).toBeNull();
  });
  it('cambiar contraseña exige la actual, valida largo y cierra todas las sesiones', async () => {
    const { token } = auth.createSession(userId);
    expect(await auth.changePassword(userId, 'mala', 'nueva-clave-larga-1')).toMatch(/actual/);
    expect(await auth.changePassword(userId, PASS, 'corta')).toMatch(/12/);
    expect(auth.validateSession(token)).not.toBeNull();
    expect(await auth.changePassword(userId, PASS, 'nueva-clave-larga-1')).toBeNull();
    expect(auth.validateSession(token)).toBeNull();
    expect((await auth.login('admin@fine.cl', 'nueva-clave-larga-1', '1.2.3.4')).ok).toBe(true);
    await auth.changePassword(userId, 'nueva-clave-larga-1', PASS);
  });
  it('safeNext solo acepta rutas del panel', () => {
    expect(auth.safeNext('/admin/proyectos?x=1')).toBe('/admin/proyectos?x=1');
    for (const bad of ['//evil.com', 'https://evil.com', '/otra', '/admin/../x@', null, undefined]) expect(auth.safeNext(bad as any)).toBe('/admin');
  });
  it('la cookie es httpOnly, strict y secure con https', () => {
    expect(auth.sessionCookieOptions(1)).toMatchObject({ httpOnly: true, sameSite: 'strict', secure: true, path: '/' });
  });
});

describe('migraciones', () => {
  it('son idempotentes y crean todas las tablas con valores por defecto', () => {
    const db = new Database(':memory:');
    migrate(db); migrate(db);
    expect(db.pragma('user_version', { simple: true })).toBe(migrations.length);
    const tables = db.prepare("select name from sqlite_master where type='table'").all().map((r: any) => r.name);
    for (const t of ['quote_log', 'admin_user', 'session', 'project', 'project_image', 'testimonial', 'faq', 'site_setting']) expect(tables).toContain(t);
    expect(db.prepare("select value from site_setting where key='analytics_enabled'").get()).toEqual({ value: '0' });
  });
  it('borrar un proyecto borra sus fotos (cascada)', () => {
    const db = new Database(':memory:'); db.pragma('foreign_keys = ON'); migrate(db);
    db.prepare("insert into project (slug,line,title,created_at,updated_at) values ('a','retail','A',1,1)").run();
    db.prepare("insert into project_image (project_id,key) values (1,'k')").run();
    db.prepare('delete from project where id=1').run();
    expect(db.prepare('select count(*) c from project_image').get()).toEqual({ c: 0 });
  });
});
