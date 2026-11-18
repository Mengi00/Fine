import { handle, readJson } from '../../../../lib/api';
import { getProject, listProjects, parseProjectInput, saveProject } from '../../../../lib/content';

export const prerender = false;

export const GET = handle(() => ({ projects: listProjects() }));

export const POST = handle(async (ctx) => {
  const input = parseProjectInput({ ...((await readJson(ctx.request)) as object), images: undefined });
  const id = await saveProject(input, null);
  return { project: getProject(id) };
});
