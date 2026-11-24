import { handle, paramId, readJson } from '../../../../lib/api';
import { removeSiteImage, updateSiteImageAlt } from '../../../../lib/content';

export const prerender = false;

/** Cambia el nombre/descripción (en marcas es el nombre del logo). */
export const PUT = handle(async (ctx) => {
  updateSiteImageAlt(paramId(ctx), ((await readJson(ctx.request)) as { alt?: unknown })?.alt);
  return {};
});

export const DELETE = handle(async (ctx) => { await removeSiteImage(paramId(ctx)); return {}; });
