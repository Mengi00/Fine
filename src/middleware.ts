import { defineMiddleware } from 'astro:middleware';
import { SESSION_COOKIE, sessionCookieOptions, validateSession } from './lib/auth';
import { needsOriginCheck, sameOrigin } from './lib/origin';

const PUBLIC_ADMIN = new Set(['/admin/login']);

export const isAdminPath = (p: string) => p === '/admin' || p.startsWith('/admin/') || p.startsWith('/api/admin/');

export const onRequest = defineMiddleware(async (ctx, next) => {
  const path = ctx.url.pathname.replace(/\/+$/, '') || '/';
  const admin = isAdminPath(path);

  // Protección CSRF para todo POST/PUT/DELETE (reemplaza checkOrigin de Astro, ver astro.config.mjs).
  const r = ctx.request;
  if (needsOriginCheck(r.method) && !sameOrigin({ origin: r.headers.get('origin'), referer: r.headers.get('referer'), host: r.headers.get('host'), forwardedHost: r.headers.get('x-forwarded-host') })) {
    return new Response('Origen no permitido', { status: 403 });
  }

  if (admin && !PUBLIC_ADMIN.has(path)) {
    const session = validateSession(ctx.cookies.get(SESSION_COOKIE)?.value);
    if (!session) {
      if (path.startsWith('/api/')) return new Response(JSON.stringify({ ok: false, error: 'unauthorized' }), { status: 401, headers: { 'content-type': 'application/json' } });
      return ctx.redirect(`/admin/login?next=${encodeURIComponent(path + ctx.url.search)}`);
    }
    ctx.locals.user = session.user;
    if (session.renewed) ctx.cookies.set(SESSION_COOKIE, ctx.cookies.get(SESSION_COOKIE)!.value, sessionCookieOptions(session.expiresAt));
  }

  const res = await next();
  res.headers.set('X-Content-Type-Options', 'nosniff');
  res.headers.set('Referrer-Policy', 'strict-origin-when-cross-origin');
  res.headers.set('X-Frame-Options', 'SAMEORIGIN');
  if (admin) {
    res.headers.set('Cache-Control', 'no-store');
    res.headers.set('X-Robots-Tag', 'noindex, nofollow');
    res.headers.set('X-Frame-Options', 'DENY');
  }
  return res;
});
