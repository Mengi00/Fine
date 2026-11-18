import { SESSION_COOKIE, changePassword } from '../../../lib/auth';
import { handle, readJson } from '../../../lib/api';
import { FormError } from '../../../lib/content';

export const prerender = false;

export const POST = handle(async (ctx) => {
  const b = (await readJson(ctx.request)) as Record<string, unknown>;
  const current = String(b.current ?? '').slice(0, 200), next = String(b.next ?? '').slice(0, 200), again = String(b.again ?? '').slice(0, 200);
  if (next !== again) throw new FormError({ again: 'Las dos contraseñas nuevas no coinciden.' });
  const problem = await changePassword(ctx.locals.user!.id, current, next);
  if (problem) throw new FormError({ [/actual/.test(problem) ? 'current' : 'next']: problem });
  ctx.cookies.delete(SESSION_COOKIE, { path: '/' });
  return {};
});
