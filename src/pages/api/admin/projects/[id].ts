import { handle, paramId, readJson, NotFound } from '../../../../lib/api';
import { FormError, deleteProject, getProject, parseProjectInput, saveProject, setProjectPublished } from '../../../../lib/content';

export const prerender = false;

export const GET = handle((ctx) => {
  const p = getProject(paramId(ctx));
  if (!p) throw new NotFound();
  return { project: p };
});

/** Guarda todos los campos del proyecto, el orden y la descripción de las fotos. */
export const PUT = handle(async (ctx) => {
  const id = paramId(ctx);
  if (!getProject(id)) throw new NotFound();
  const input = parseProjectInput(await readJson(ctx.request));
  await saveProject(input, id);
  return { project: getProject(id) };
});

/** Solo cambia publicado / oculto. */
export const PATCH = handle(async (ctx) => {
  const id = paramId(ctx);
  const body = (await readJson(ctx.request)) as { published?: unknown };
  if (typeof body?.published !== 'boolean') throw new FormError({ form: 'Datos no válidos.' });
  setProjectPublished(id, body.published);
  return { published: body.published };
});

export const DELETE = handle(async (ctx) => {
  const id = paramId(ctx);
  if (!getProject(id)) throw new NotFound();
  await deleteProject(id);
  return {};
});
