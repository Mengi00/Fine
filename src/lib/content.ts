import { randomUUID } from 'node:crypto';
import { asc, eq, inArray, max } from 'drizzle-orm';
import { z } from 'zod';
import { getDb, schema } from '../db';
import { sniff } from './files';
import { MAX_IMAGES_PER_PROJECT, MAX_IMAGE_BYTES, optimizeImage } from './images';
import { getStorage } from './storage';

export class FormError extends Error {
  constructor(public fields: Record<string, string>, message?: string) { super(message ?? Object.values(fields)[0]); }
}

export const slugify = (s: string) =>
  s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 60);

/** Convierte los errores de zod en { campo: mensaje } (primer mensaje por campo). `prefix` sirve para listas: "0.quote". */
function zodFields(err: z.ZodError, flat = true): Record<string, string> {
  const fields: Record<string, string> = {};
  for (const i of err.issues) {
    const key = flat ? String(i.path[0] ?? 'form') : i.path.join('.') || 'form';
    fields[key] ??= i.message;
  }
  return fields;
}

/* ───────── Proyectos ───────── */

export type Fact = [string, string];
export const MAX_FACTS = 4;

const txt = (max: number, msg = `Máximo ${max} caracteres.`) => z.string({ error: 'Texto inválido.' }).trim().max(max, msg);

const projectInput = z.object({
  title: txt(100).min(2, 'Escribe el título del proyecto.'),
  slug: txt(60).default(''),
  line: z.enum(['retail', 'hogar'], { error: 'Elige Retail u Hogar.' }),
  meta: txt(120).default(''),
  description: txt(600).default(''),
  seoTitle: txt(70).default(''),
  seoDescription: txt(160).default(''),
  facts: z.array(z.tuple([txt(30), txt(30)])).max(MAX_FACTS, `Máximo ${MAX_FACTS} cifras.`).default([]),
  published: z.boolean().default(false),
  /** Orden y descripción de las fotos. Las que no aparezcan se eliminan. Si se omite, no se tocan. */
  images: z.array(z.object({ id: z.number().int(), alt: txt(200).default('') })).max(MAX_IMAGES_PER_PROJECT).optional(),
});
export type ProjectInput = z.infer<typeof projectInput>;

export function parseProjectInput(raw: unknown): ProjectInput {
  const r = projectInput.safeParse(raw);
  if (!r.success) throw new FormError(zodFields(r.error));
  const facts = r.data.facts.filter(([k, v]) => k && v);
  const slug = slugify(r.data.slug || r.data.title);
  if (!slug) throw new FormError({ slug: 'No pude armar una dirección web con ese título.' });
  return { ...r.data, slug, facts };
}

export type AdminImage = { id: number; key: string; alt: string };
export type AdminProject = {
  id: number; slug: string; line: 'retail' | 'hogar'; title: string; meta: string; description: string; facts: Fact[];
  seoTitle: string; seoDescription: string; published: boolean; images: AdminImage[];
};

function safeFacts(json: string): Fact[] {
  try { const v = JSON.parse(json); return Array.isArray(v) ? v.filter((x) => Array.isArray(x) && typeof x[0] === 'string' && typeof x[1] === 'string').map((x) => [x[0], x[1]] as Fact) : []; } catch { return []; }
}

function toAdmin(p: typeof schema.project.$inferSelect, images: (typeof schema.projectImage.$inferSelect)[]): AdminProject {
  return {
    id: p.id, slug: p.slug, line: p.line, title: p.title, meta: p.meta, description: p.description, facts: safeFacts(p.factsJson),
    seoTitle: p.seoTitle ?? '', seoDescription: p.seoDescription ?? '', published: p.published,
    images: images.filter((i) => i.projectId === p.id).map((i) => ({ id: i.id, key: i.key, alt: i.alt })),
  };
}

export function listProjects(): AdminProject[] {
  const db = getDb();
  const imgs = db.select().from(schema.projectImage).orderBy(asc(schema.projectImage.sort), asc(schema.projectImage.id)).all();
  return db.select().from(schema.project).orderBy(asc(schema.project.sort), asc(schema.project.id)).all().map((p) => toAdmin(p, imgs));
}

export function getProject(id: number): AdminProject | null {
  const db = getDb();
  const p = db.select().from(schema.project).where(eq(schema.project.id, id)).get();
  if (!p) return null;
  return toAdmin(p, db.select().from(schema.projectImage).where(eq(schema.projectImage.projectId, id)).orderBy(asc(schema.projectImage.sort), asc(schema.projectImage.id)).all());
}

/** Crea o actualiza. Las fotos que no vengan en `images` se borran (disco/R2 incluido). Devuelve el id. */
export async function saveProject(input: ProjectInput, id: number | null, now = Date.now()): Promise<number> {
  const db = getDb();
  const clash = db.select({ id: schema.project.id }).from(schema.project).where(eq(schema.project.slug, input.slug)).get();
  if (clash && clash.id !== id) throw new FormError({ slug: 'Esa dirección web ya la usa otro proyecto. Cámbiala.' });
  if (id !== null && !db.select({ id: schema.project.id }).from(schema.project).where(eq(schema.project.id, id)).get()) throw new FormError({ form: 'El proyecto ya no existe.' });

  const values = {
    slug: input.slug, line: input.line, title: input.title, meta: input.meta, description: input.description, factsJson: JSON.stringify(input.facts),
    seoTitle: input.seoTitle || null, seoDescription: input.seoDescription || null, published: input.published, updatedAt: now,
  };
  const toDelete: string[] = [];
  const savedId = db.transaction((tx) => {
    let pid: number;
    if (id === null) {
      const next = (tx.select({ m: max(schema.project.sort) }).from(schema.project).get()?.m ?? 0) + 1;
      pid = tx.insert(schema.project).values({ ...values, sort: next, createdAt: now }).returning({ id: schema.project.id }).get().id;
    } else {
      pid = id;
      tx.update(schema.project).set(values).where(eq(schema.project.id, id)).run();
    }
    if (input.images) {
      const current = tx.select().from(schema.projectImage).where(eq(schema.projectImage.projectId, pid)).all();
      const keep = new Map(input.images.map((im, i) => [im.id, { alt: im.alt, sort: i }]));
      for (const im of current) {
        const k = keep.get(im.id);
        if (!k) { tx.delete(schema.projectImage).where(eq(schema.projectImage.id, im.id)).run(); toDelete.push(im.key); }
        else tx.update(schema.projectImage).set({ alt: k.alt, sort: k.sort }).where(eq(schema.projectImage.id, im.id)).run();
      }
    }
    return pid;
  });
  for (const key of toDelete) { try { await getStorage().delete(key); } catch (e) { console.error('[fotos] no se pudo borrar', key, e); } }
  return savedId;
}

export function setProjectPublished(id: number, published: boolean) {
  const r = getDb().update(schema.project).set({ published, updatedAt: Date.now() }).where(eq(schema.project.id, id)).run();
  if (!r.changes) throw new FormError({ form: 'El proyecto ya no existe.' });
}

/** `ids` debe ser exactamente el conjunto actual de proyectos, en el nuevo orden. */
export function reorderProjects(ids: number[]) {
  const db = getDb();
  const have = db.select({ id: schema.project.id }).from(schema.project).all().map((r) => r.id);
  if (ids.length !== have.length || new Set(ids).size !== ids.length || !ids.every((i) => have.includes(i))) throw new FormError({ form: 'La lista cambió. Recarga la página e inténtalo de nuevo.' });
  db.transaction((tx) => { ids.forEach((id, i) => tx.update(schema.project).set({ sort: i + 1 }).where(eq(schema.project.id, id)).run()); });
}

export async function addProjectImages(projectId: number, files: File[]): Promise<AdminImage[]> {
  const db = getDb();
  if (!db.select({ id: schema.project.id }).from(schema.project).where(eq(schema.project.id, projectId)).get()) throw new FormError({ fotos: 'El proyecto ya no existe.' });
  const real = files.filter((f) => f.size > 0);
  if (!real.length) throw new FormError({ fotos: 'Elige al menos una foto.' });
  const have = db.select({ n: schema.projectImage.id }).from(schema.projectImage).where(eq(schema.projectImage.projectId, projectId)).all().length;
  if (have + real.length > MAX_IMAGES_PER_PROJECT) throw new FormError({ fotos: `Un proyecto admite hasta ${MAX_IMAGES_PER_PROJECT} fotos (ya tiene ${have}).` });
  let order = (db.select({ m: max(schema.projectImage.sort) }).from(schema.projectImage).where(eq(schema.projectImage.projectId, projectId)).get()?.m ?? -1) + 1;
  const added: AdminImage[] = [];
  for (const f of real) {
    if (f.size > MAX_IMAGE_BYTES) throw new FormError({ fotos: `“${f.name}” pesa más de 10 MB.` });
    const buf = new Uint8Array(await f.arrayBuffer());
    const kind = sniff(buf);
    if (!kind || !kind.mime.startsWith('image/')) throw new FormError({ fotos: `“${f.name}” no es una imagen (JPG, PNG, WebP o GIF).` });
    let out;
    try { out = await optimizeImage(buf); } catch { throw new FormError({ fotos: `No pude leer “${f.name}”. Prueba con otra foto.` }); }
    const key = `projects/${projectId}/${randomUUID()}.webp`;
    await getStorage().put(key, out.data, 'image/webp');
    const row = db.insert(schema.projectImage).values({ projectId, key, alt: '', sort: order++ }).returning().get();
    added.push({ id: row.id, key: row.key, alt: row.alt });
  }
  return added;
}

export async function deleteProject(id: number) {
  const p = getProject(id);
  if (!p) return;
  getDb().delete(schema.project).where(eq(schema.project.id, id)).run();
  for (const im of p.images) { try { await getStorage().delete(im.key); } catch (e) { console.error('[fotos] no se pudo borrar', im.key, e); } }
}

/* ───────── Testimonios y preguntas (listas editables en bloque) ───────── */

const listItem = (a: z.ZodString, b: z.ZodString) => z.object({ id: z.number().int().nullable().optional(), a, b, published: z.boolean().default(true) });

type ListRow = { id?: number | null; a: string; b: string; published: boolean };

/** Valida una lista y devuelve las filas útiles (descarta las nuevas totalmente vacías). Errores con clave "índice.campo". */
function parseList(raw: unknown, schemaItem: z.ZodType<ListRow>, names: [string, string], msgs: [string, string]): ListRow[] {
  if (!Array.isArray(raw) || raw.length > 100) throw new FormError({ form: 'La lista no es válida.' });
  const out: ListRow[] = [];
  const errors: Record<string, string> = {};
  raw.forEach((it, i) => {
    const o = (it ?? {}) as Record<string, unknown>;
    const blank = !o.id && !String(o[names[0]] ?? '').trim() && !String(o[names[1]] ?? '').trim();
    if (blank) return;
    const r = schemaItem.safeParse({ id: o.id ?? null, a: o[names[0]], b: o[names[1]], published: o.published });
    if (r.success) { out.push(r.data); return; }
    const p = r.error.issues[0]?.path[0];
    errors[`${i}.${p === 'b' ? names[1] : names[0]}`] = p === 'b' ? msgs[1] : msgs[0];
  });
  if (Object.keys(errors).length) throw new FormError(errors);
  return out;
}

export function listTestimonials() { return getDb().select().from(schema.testimonial).orderBy(asc(schema.testimonial.sort), asc(schema.testimonial.id)).all(); }
export function saveTestimonials(raw: unknown) {
  const rows = parseList(raw, listItem(txt(400).min(1), txt(100).min(1)), ['quote', 'author'], ['La cita es obligatoria (máximo 400 caracteres).', 'Indica quién la dice (máximo 100 caracteres).']);
  const db = getDb();
  db.transaction((tx) => {
    const have = new Set(tx.select({ id: schema.testimonial.id }).from(schema.testimonial).all().map((r) => r.id));
    const keep = new Set(rows.map((r) => r.id).filter((i): i is number => !!i && have.has(i)));
    const gone = [...have].filter((i) => !keep.has(i));
    if (gone.length) tx.delete(schema.testimonial).where(inArray(schema.testimonial.id, gone)).run();
    rows.forEach((r, i) => {
      const v = { quote: r.a, author: r.b, sort: i + 1, published: r.published };
      if (r.id && keep.has(r.id)) tx.update(schema.testimonial).set(v).where(eq(schema.testimonial.id, r.id)).run();
      else tx.insert(schema.testimonial).values(v).run();
    });
  });
}

export function listFaq() { return getDb().select().from(schema.faq).orderBy(asc(schema.faq.sort), asc(schema.faq.id)).all(); }
export function saveFaq(raw: unknown) {
  const rows = parseList(raw, listItem(txt(200).min(1), txt(1000).min(1)), ['question', 'answer'], ['La pregunta es obligatoria (máximo 200 caracteres).', 'La respuesta es obligatoria (máximo 1000 caracteres).']);
  const db = getDb();
  db.transaction((tx) => {
    const have = new Set(tx.select({ id: schema.faq.id }).from(schema.faq).all().map((r) => r.id));
    const keep = new Set(rows.map((r) => r.id).filter((i): i is number => !!i && have.has(i)));
    const gone = [...have].filter((i) => !keep.has(i));
    if (gone.length) tx.delete(schema.faq).where(inArray(schema.faq.id, gone)).run();
    rows.forEach((r, i) => {
      const v = { question: r.a, answer: r.b, sort: i + 1, published: r.published };
      if (r.id && keep.has(r.id)) tx.update(schema.faq).set(v).where(eq(schema.faq.id, r.id)).run();
      else tx.insert(schema.faq).values(v).run();
    });
  });
}

/* ───────── Ajustes ───────── */

export function getSettings(): Record<string, string> {
  return Object.fromEntries(getDb().select().from(schema.siteSetting).all().map((r) => [r.key, r.value]));
}
function setSettings(values: Record<string, string>) {
  const db = getDb();
  db.transaction((tx) => {
    for (const [key, value] of Object.entries(values)) tx.insert(schema.siteSetting).values({ key, value }).onConflictDoUpdate({ target: schema.siteSetting.key, set: { value } }).run();
  });
}

const contactInput = z.object({ hours: txt(100).min(1, 'Escribe el horario (máximo 100 caracteres).'), examples: z.boolean() });
export function saveContact(raw: unknown) {
  const r = contactInput.safeParse(raw);
  if (!r.success) throw new FormError(zodFields(r.error));
  setSettings({ contact_hours: r.data.hours, example_labels: r.data.examples ? '1' : '0' });
}

export const DEFAULT_SCRIPT_URL = 'https://plausible.io/js/script.js';
const HOST = /^(?=.{1,253}$)([a-z0-9]([a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z]{2,63}$/;
export const isHost = (v: string) => HOST.test(v);

export function validateAnalytics(raw: unknown) {
  const o = (raw ?? {}) as Record<string, unknown>;
  const enabled = o.enabled === true;
  const domain = String(o.domain ?? '').trim().toLowerCase().replace(/^https?:\/\//, '').replace(/\/.*$/, '');
  const scriptUrl = String(o.scriptUrl ?? '').trim() || DEFAULT_SCRIPT_URL;
  const errors: Record<string, string> = {};
  if (enabled && !HOST.test(domain)) errors.domain = 'Escribe el dominio del sitio, por ejemplo fine.cl (sin https://).';
  if (!enabled && domain && !HOST.test(domain)) errors.domain = 'Ese dominio no es válido.';
  try { const u = new URL(scriptUrl); if (u.protocol !== 'https:' || u.username || u.password || u.search || u.hash) throw 0; if (!HOST.test(u.hostname)) throw 0; } catch { errors.scriptUrl = 'Debe ser una dirección https válida, por ejemplo https://plausible.io/js/script.js'; }
  if (Object.keys(errors).length) throw new FormError(errors);
  return { enabled, domain, scriptUrl: new URL(scriptUrl).toString() };
}
export function saveAnalytics(raw: unknown) {
  const a = validateAnalytics(raw);
  setSettings({ analytics_enabled: a.enabled ? '1' : '0', analytics_domain: a.domain, analytics_script_url: a.scriptUrl });
}

/** Datos para el <script> de Plausible, o null si no corresponde mostrarlo. Nunca en staging. */
export function analyticsTag(appEnv: string, settings?: Record<string, string>): { src: string; domain: string } | null {
  if (appEnv === 'staging' || appEnv === 'development') return null;
  const s = settings ?? getSettings();
  if (s.analytics_enabled !== '1' || !HOST.test(s.analytics_domain ?? '')) return null;
  try { const u = new URL(s.analytics_script_url || DEFAULT_SCRIPT_URL); if (u.protocol !== 'https:') return null; return { src: u.toString(), domain: s.analytics_domain }; } catch { return null; }
}

/* ───────── Lista «Antes de lanzar» ───────── */

export type LaunchItem = { id: string; title: string; desc: string; who: string; go?: string; auto: boolean; done: boolean };
const LAUNCH_DEFS: Omit<LaunchItem, 'done'>[] = [
  { id: 'logo', title: 'Logo definitivo', desc: 'El cliente entrega el archivo SVG. Hoy se usa un nombre provisorio.', who: 'Cliente', auto: false },
  { id: 'fotos', title: 'Fotos propias', desc: 'Reemplazar las fotos de ejemplo de proyectos, portada y banners.', who: 'Cliente', auto: false },
  { id: 'politicas', title: 'Políticas reales de «Lo que firmamos»', desc: 'Plazos, compensaciones y garantía aprobados por el negocio.', who: 'Cliente', auto: false },
  { id: 'ejemplos', title: 'Apagar las etiquetas «de ejemplo»', desc: 'Cuando todo el contenido sea real.', who: 'Tú', go: '/admin/contacto', auto: true },
  { id: 'analitica', title: 'Activar la analítica', desc: 'Dominio definitivo y Plausible activado.', who: 'Tú', go: '/admin/analitica', auto: true },
  { id: 'correo', title: 'Correo de ventas y envío de cotizaciones', desc: 'Resend verificado y destinatarios configurados en el servidor.', who: 'Equipo técnico', auto: false },
];
const MANUAL_IDS = LAUNCH_DEFS.filter((d) => !d.auto).map((d) => d.id);

export function getLaunch(s: Record<string, string> = getSettings()): LaunchItem[] {
  let manual: string[] = [];
  try { const v = JSON.parse(s.launch_done ?? '[]'); if (Array.isArray(v)) manual = v.filter((x) => typeof x === 'string'); } catch { /* vacío */ }
  const auto: Record<string, boolean> = { ejemplos: s.example_labels === '0', analitica: s.analytics_enabled === '1' && HOST.test(s.analytics_domain ?? '') };
  return LAUNCH_DEFS.map((d) => ({ ...d, done: d.auto ? !!auto[d.id] : manual.includes(d.id) }));
}
export function saveLaunchDone(raw: unknown) {
  if (!Array.isArray(raw)) throw new FormError({ form: 'Datos no válidos.' });
  const ids = [...new Set(raw.filter((x): x is string => typeof x === 'string' && MANUAL_IDS.includes(x)))];
  setSettings({ launch_done: JSON.stringify(ids) });
}

/* ───────── Contadores para el panel ───────── */

export function adminCounts() {
  const db = getDb();
  const p = db.select({ published: schema.project.published }).from(schema.project).all();
  const t = db.select({ published: schema.testimonial.published }).from(schema.testimonial).all();
  const f = db.select({ id: schema.faq.id }).from(schema.faq).all();
  return { projects: p.length, projectsPublished: p.filter((x) => x.published).length, testimonials: t.length, testimonialsPublished: t.filter((x) => x.published).length, faq: f.length };
}
