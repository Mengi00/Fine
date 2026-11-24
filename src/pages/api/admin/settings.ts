import { handle, readJson } from '../../../lib/api';
import { saveAnalytics, saveContact, saveLaunchDone, saveSiteConfig, saveSiteLayout } from '../../../lib/content';

export const prerender = false;

/** Una sola ruta para los ajustes del sitio: { section: 'contact' | 'analytics' | 'launch', ...datos } */
export const PUT = handle(async (ctx) => {
  const body = (await readJson(ctx.request)) as Record<string, unknown>;
  if (body.section === 'contact') saveContact(body);
  else if (body.section === 'analytics') saveAnalytics(body);
  else if (body.section === 'site') saveSiteConfig(body);
  else if (body.section === 'layout') saveSiteLayout(body);
  else if (body.section === 'launch') saveLaunchDone(body.done);
  else return new Response(JSON.stringify({ ok: false, message: 'Sección desconocida.' }), { status: 400, headers: { 'content-type': 'application/json' } });
  return {};
});
