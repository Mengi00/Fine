import { handle, readJson } from '../../../lib/api';
import { saveFaq } from '../../../lib/content';

export const prerender = false;

export const PUT = handle(async (ctx) => {
  saveFaq(((await readJson(ctx.request)) as { items?: unknown })?.items);
  return {};
});
