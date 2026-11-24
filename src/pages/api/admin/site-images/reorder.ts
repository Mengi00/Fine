import { handle, readJson } from '../../../../lib/api';
import { reorderSiteImages } from '../../../../lib/content';

export const prerender = false;

export const POST = handle(async (ctx) => {
  const b = (await readJson(ctx.request)) as { slot?: unknown; ids?: unknown };
  reorderSiteImages(b?.slot, b?.ids);
  return {};
});
