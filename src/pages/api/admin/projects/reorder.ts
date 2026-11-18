import { handle, readJson } from '../../../../lib/api';
import { FormError, reorderProjects } from '../../../../lib/content';

export const prerender = false;

export const POST = handle(async (ctx) => {
  const body = (await readJson(ctx.request)) as { ids?: unknown };
  if (!Array.isArray(body?.ids) || !body.ids.every((n) => Number.isInteger(n))) throw new FormError({ form: 'Datos no válidos.' });
  reorderProjects(body.ids as number[]);
  return {};
});
