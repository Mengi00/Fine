import { createHash, randomBytes } from 'node:crypto';
import { eq, lt } from 'drizzle-orm';
import { getDb, schema } from '../db';
import { env } from './env';
import { hashPassword, passwordProblem, verifyPassword } from './password.mjs';
import { clearRateLimit, rateLimit } from './ratelimit';

export const SESSION_COOKIE = 'fine_session';
export const SESSION_DAYS = 7;
const DAY = 86400_000;

export type AdminUser = { id: number; email: string };

const sha256 = (s: string) => createHash('sha256').update(s).digest('hex');
export const normalizeEmail = (e: string) => e.trim().toLowerCase();

/** Hash de relleno para que el login tarde igual exista o no el correo. */
let dummyHash: Promise<string> | null = null;
const getDummy = () => (dummyHash ??= hashPassword('relleno-para-igualar-tiempos'));

export function createSession(userId: number, now = Date.now()) {
  const token = randomBytes(32).toString('base64url');
  const expiresAt = now + SESSION_DAYS * DAY;
  getDb().insert(schema.session).values({ id: sha256(token), userId, createdAt: now, expiresAt }).run();
  return { token, expiresAt };
}

/** Devuelve el usuario si la sesión es válida. Renueva si queda menos de la mitad del plazo. */
export function validateSession(token: string | undefined, now = Date.now()): { user: AdminUser; expiresAt: number; renewed: boolean } | null {
  if (!token) return null;
  const db = getDb();
  const id = sha256(token);
  const row = db.select({ s: schema.session, u: schema.adminUser }).from(schema.session)
    .innerJoin(schema.adminUser, eq(schema.session.userId, schema.adminUser.id))
    .where(eq(schema.session.id, id)).get();
  if (!row) return null;
  if (row.s.expiresAt <= now) { db.delete(schema.session).where(eq(schema.session.id, id)).run(); return null; }
  let { expiresAt } = row.s;
  let renewed = false;
  if (expiresAt - now < (SESSION_DAYS * DAY) / 2) {
    expiresAt = now + SESSION_DAYS * DAY;
    db.update(schema.session).set({ expiresAt }).where(eq(schema.session.id, id)).run();
    renewed = true;
  }
  return { user: { id: row.u.id, email: row.u.email }, expiresAt, renewed };
}

export function destroySession(token: string | undefined) {
  if (token) getDb().delete(schema.session).where(eq(schema.session.id, sha256(token))).run();
}

export function destroyAllSessions(userId: number) {
  getDb().delete(schema.session).where(eq(schema.session.userId, userId)).run();
}

export function purgeExpiredSessions(now = Date.now()) {
  getDb().delete(schema.session).where(lt(schema.session.expiresAt, now)).run();
}

export type LoginResult =
  | { ok: true; token: string; expiresAt: number }
  | { ok: false; reason: 'invalid' | 'rate_limited' };

export async function login(emailRaw: string, password: string, ip: string, now = Date.now()): Promise<LoginResult> {
  const email = normalizeEmail(emailRaw);
  const ipKey = `login-ip:${ip}`;
  const mailKey = `login-mail:${email}`;
  const WINDOW = 15 * 60 * 1000;
  if (!rateLimit(ipKey, 10, WINDOW, now) || !rateLimit(mailKey, 5, WINDOW, now)) return { ok: false, reason: 'rate_limited' };

  const user = getDb().select().from(schema.adminUser).where(eq(schema.adminUser.email, email)).get();
  const ok = await verifyPassword(user?.passwordHash ?? (await getDummy()), password);
  if (!user || !ok) return { ok: false, reason: 'invalid' };

  clearRateLimit(ipKey); clearRateLimit(mailKey);
  purgeExpiredSessions(now);
  return { ok: true, ...createSession(user.id, now) };
}

export function sessionCookieOptions(expiresAt: number) {
  return { httpOnly: true, sameSite: 'strict' as const, secure: env.siteUrl.startsWith('https://'), path: '/', expires: new Date(expiresAt) };
}

/** Solo rutas internas del panel, para evitar redirecciones a otros sitios. */
export function safeNext(next: string | null | undefined): string {
  return next && /^\/admin(\/[A-Za-z0-9\-_/.?=&%]*)?$/.test(next) && !next.includes('..') && !next.startsWith('//') ? next : '/admin';
}

export async function changePassword(userId: number, current: string, next: string): Promise<string | null> {
  const user = getDb().select().from(schema.adminUser).where(eq(schema.adminUser.id, userId)).get();
  if (!user || !(await verifyPassword(user.passwordHash, current))) return 'La contraseña actual no es correcta.';
  const problem = passwordProblem(next);
  if (problem) return problem;
  getDb().update(schema.adminUser).set({ passwordHash: await hashPassword(next) }).where(eq(schema.adminUser.id, userId)).run();
  destroyAllSessions(userId);
  return null;
}
