import { handle, readJson } from '../../../lib/api';
import { saveTestimonials } from '../../../lib/content';

export const prerender = false;

export const PUT = handle(async (ctx) => {
  saveTestimonials(((await readJson(ctx.request)) as { items?: unknown })?.items);
  return {};
});
