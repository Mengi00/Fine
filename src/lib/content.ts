import { randomUUID } from 'node:crypto';
import { asc, eq, max } from 'drizzle-orm';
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

const str = (fd: FormData, k: string) => String(fd.get(k) ?? '').trim();
const num = (fd: FormData, k: string) => { const n = Number.parseInt(str(fd, k), 10); return Number.isFinite(n) ? Math.min(Math.max(n, 0), 9999) : 0; };
const flag = (fd: FormData, k: string) => fd.get(k) === 'on' || fd.get(k) === '1';

/* ───────── Proyectos ───────── */

const projectSchema = z.object({
  title: z.string().min(2, 'Escribe el título.').max(100, 'Máximo 100 caracteres.'),
  slug: z.string().max(60),
  line: z.enum(['retail', 'hogar'], { error: 'Elige Retail u Hogar.' }),
  meta: z.string().max(120, 'Máximo 120 caracteres.'),
  description: z.string().max(600, 'Máximo 600 caracteres.'),
  seoTitle: z.string().max(70, 'Máximo 70 caracteres.'),
  seoDescription: z.string().max(160, 'Máximo 160 caracteres.'),
});

export type Fact = [string, string];
export const MAX_FACTS = 4;

export function parseProjectForm(fd: FormData) {
  const raw = { title: str(fd, 'title'), slug: str(fd, 'slug'), line: str(fd, 'line'), meta: str(fd, 'meta'), description: str(fd, 'description'), seoTitle: str(fd, 'seo_title'), seoDescription: str(fd, 'seo_description') };
  const r = projectSchema.safeParse(raw);
  if (!r.success) {
    const fields: Record<string, string> = {};
    for (const i of r.error.issues) fields[String(i.path[0])] ??= i.message;
    throw new FormError(fields);
  }
  const slug = slugify(r.data.slug || r.data.title);
  if (!slug) throw new FormError({ slug: 'No pude armar una dirección web con ese título.' });
  const facts: Fact[] = [];
  for (let i = 0; i < MAX_FACTS; i++) {
    const k = str(fd, `fact_k_${i}`).slice(0, 30), v = str(fd, `fact_v_${i}`).slice(0, 30);
    if (k && v) facts.push([k, v]);
  }
  return { ...r.data, slug, facts, sort: num(fd, 'sort'), published: flag(fd, 'published') };
}

export function listProjects() {
  return getDb().select().from(schema.project).orderBy(asc(schema.project.sort), asc(schema.project.id)).all();
}

export function getProject(id: number) {
  const db = getDb();
  const p = db.select().from(schema.project).where(eq(schema.project.id, id)).get();
  if (!p) return null;
  const images = db.select().from(schema.projectImage).where(eq(schema.projectImage.projectId, id)).orderBy(asc(schema.projectImage.sort), asc(schema.projectImage.id)).all();
  return { ...p, facts: JSON.parse(p.factsJson) as Fact[], images };
}

export function saveProjectFields(data: ReturnType<typeof parseProjectForm>, id: number | null, now = Date.now()): number {
  const db = getDb();
  const clash = db.select({ id: schema.project.id }).from(schema.project).where(eq(schema.project.slug, data.slug)).get();
  if (clash && clash.id !== id) throw new FormError({ slug: 'Esa dirección web ya la usa otro proyecto. Cámbiala.' });
  const values = { slug: data.slug, line: data.line, title: data.title, meta: data.meta, description: data.description, factsJson: JSON.stringify(data.facts), seoTitle: data.seoTitle || null, seoDescription: data.seoDescription || null, sort: data.sort, published: data.published, updatedAt: now };
  if (id === null) return db.insert(schema.project).values({ ...values, createdAt: now }).returning({ id: schema.project.id }).get().id;
  db.update(schema.project).set(values).where(eq(schema.project.id, id)).run();
  return id;
}

export async function addProjectImages(projectId: number, files: File[]) {
  const db = getDb();
  const real = files.filter((f) => f.size > 0);
  const have = db.select({ n: schema.projectImage.id }).from(schema.projectImage).where(eq(schema.projectImage.projectId, projectId)).all().length;
  if (have + real.length > MAX_IMAGES_PER_PROJECT) throw new FormError({ fotos: `Un proyecto admite hasta ${MAX_IMAGES_PER_PROJECT} fotos.` });
  let order = (db.select({ m: max(schema.projectImage.sort) }).from(schema.projectImage).where(eq(schema.projectImage.projectId, projectId)).get()?.m ?? -1) + 1;
  for (const f of real) {
    if (f.size > MAX_IMAGE_BYTES) throw new FormError({ fotos: `“${f.name}” pesa más de 10 MB.` });
    const buf = new Uint8Array(await f.arrayBuffer());
    const kind = sniff(buf);
    if (!kind || !kind.mime.startsWith('image/')) throw new FormError({ fotos: `“${f.name}” no es una imagen (JPG, PNG, WebP o GIF).` });
    let out;
    try { out = await optimizeImage(buf); } catch { throw new FormError({ fotos: `No pude leer “${f.name}”. Prueba con otra foto.` }); }
    const key = `projects/${projectId}/${randomUUID()}.webp`;
    await getStorage().put(key, out.data, 'image/webp');
    db.insert(schema.projectImage).values({ projectId, key, alt: '', sort: order++ }).run();
  }
}

export async function deleteProjectImage(imageId: number) {
  const db = getDb();
  const img = db.select().from(schema.projectImage).where(eq(schema.projectImage.id, imageId)).get();
  if (!img) return;
  db.delete(schema.projectImage).where(eq(schema.projectImage.id, imageId)).run();
  try { await getStorage().delete(img.key); } catch (e) { console.error('[fotos] no se pudo borrar', img.key, e); }
}

export function updateProjectImages(projectId: number, fd: FormData) {
  const db = getDb();
  for (const im of db.select().from(schema.projectImage).where(eq(schema.projectImage.projectId, projectId)).all()) {
    db.update(schema.projectImage).set({ alt: str(fd, `alt_${im.id}`).slice(0, 200), sort: num(fd, `isort_${im.id}`) }).where(eq(schema.projectImage.id, im.id)).run();
  }
}

export async function deleteProject(id: number) {
  const p = getProject(id);
  if (!p) return;
  getDb().delete(schema.project).where(eq(schema.project.id, id)).run();
  for (const im of p.images) { try { await getStorage().delete(im.key); } catch (e) { console.error('[fotos] no se pudo borrar', im.key, e); } }
}

/* ───────── Testimonios y preguntas (listas editables en bloque) ───────── */

export type Row = { id: number | 'new'; a: string; b: string; sort: number; published: boolean; del: boolean };

function readRows(fd: FormData, ids: number[], aKey: string, bKey: string): Row[] {
  return [...ids, 'new' as const].map((id) => ({ id, a: str(fd, `${aKey}_${id}`), b: str(fd, `${bKey}_${id}`), sort: num(fd, `sort_${id}`), published: flag(fd, `pub_${id}`), del: flag(fd, `del_${id}`) }));
}

export function listTestimonials() { return getDb().select().from(schema.testimonial).orderBy(asc(schema.testimonial.sort), asc(schema.testimonial.id)).all(); }
export function saveTestimonials(fd: FormData) {
  const db = getDb();
  const rows = readRows(fd, listTestimonials().map((t) => t.id), 'quote', 'author');
  const errors: Record<string, string> = {};
  for (const r of rows) {
    if (r.del && r.id !== 'new') continue;
    if (r.id === 'new' && !r.a && !r.b) continue;
    if (!r.a || r.a.length > 400) errors[`quote_${r.id}`] = 'La cita es obligatoria (máximo 400 caracteres).';
    if (!r.b || r.b.length > 100) errors[`author_${r.id}`] = 'Indica quién la dice (máximo 100 caracteres).';
  }
  if (Object.keys(errors).length) throw new FormError(errors);
  for (const r of rows) {
    if (r.id === 'new') { if (r.a) db.insert(schema.testimonial).values({ quote: r.a, author: r.b, sort: r.sort, published: r.published }).run(); continue; }
    if (r.del) db.delete(schema.testimonial).where(eq(schema.testimonial.id, r.id)).run();
    else db.update(schema.testimonial).set({ quote: r.a, author: r.b, sort: r.sort, published: r.published }).where(eq(schema.testimonial.id, r.id)).run();
  }
}

export function listFaq() { return getDb().select().from(schema.faq).orderBy(asc(schema.faq.sort), asc(schema.faq.id)).all(); }
export function saveFaq(fd: FormData) {
  const db = getDb();
  const rows = readRows(fd, listFaq().map((t) => t.id), 'q', 'a');
  const errors: Record<string, string> = {};
  for (const r of rows) {
    if (r.del && r.id !== 'new') continue;
    if (r.id === 'new' && !r.a && !r.b) continue;
    if (!r.a || r.a.length > 200) errors[`q_${r.id}`] = 'La pregunta es obligatoria (máximo 200 caracteres).';
    if (!r.b || r.b.length > 1000) errors[`a_${r.id}`] = 'La respuesta es obligatoria (máximo 1000 caracteres).';
  }
  if (Object.keys(errors).length) throw new FormError(errors);
  for (const r of rows) {
    if (r.id === 'new') { if (r.a) db.insert(schema.faq).values({ question: r.a, answer: r.b, sort: r.sort, published: r.published }).run(); continue; }
    if (r.del) db.delete(schema.faq).where(eq(schema.faq.id, r.id)).run();
    else db.update(schema.faq).set({ question: r.a, answer: r.b, sort: r.sort, published: r.published }).where(eq(schema.faq.id, r.id)).run();
  }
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

export function saveContact(fd: FormData) {
  const hours = str(fd, 'hours');
  if (!hours || hours.length > 100) throw new FormError({ hours: 'Escribe el horario (máximo 100 caracteres).' });
  setSettings({ contact_hours: hours, example_labels: flag(fd, 'example_labels') ? '1' : '0' });
}

export const DEFAULT_SCRIPT_URL = 'https://plausible.io/js/script.js';
const HOST = /^(?=.{1,253}$)([a-z0-9]([a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z]{2,63}$/;

export function validateAnalytics(fd: FormData) {
  const enabled = flag(fd, 'enabled');
  const domain = str(fd, 'domain').toLowerCase().replace(/^https?:\/\//, '').replace(/\/.*$/, '');
  const scriptUrl = str(fd, 'script_url') || DEFAULT_SCRIPT_URL;
  const errors: Record<string, string> = {};
  if (enabled && !HOST.test(domain)) errors.domain = 'Escribe el dominio del sitio, por ejemplo fine.cl (sin https://).';
  if (!enabled && domain && !HOST.test(domain)) errors.domain = 'Ese dominio no es válido.';
  try { const u = new URL(scriptUrl); if (u.protocol !== 'https:' || u.username || u.password || u.search || u.hash) throw 0; if (!HOST.test(u.hostname)) throw 0; } catch { errors.script_url = 'Debe ser una dirección https válida, por ejemplo https://plausible.io/js/script.js'; }
  if (Object.keys(errors).length) throw new FormError(errors);
  return { enabled, domain, scriptUrl: new URL(scriptUrl).toString() };
}
export function saveAnalytics(fd: FormData) {
  const a = validateAnalytics(fd);
  setSettings({ analytics_enabled: a.enabled ? '1' : '0', analytics_domain: a.domain, analytics_script_url: a.scriptUrl });
}

/** Datos para el <script> de Plausible, o null si no corresponde mostrarlo. Nunca en staging. */
export function analyticsTag(appEnv: string, settings?: Record<string, string>): { src: string; domain: string } | null {
  if (appEnv === 'staging' || appEnv === 'development') return null;
  const s = settings ?? getSettings();
  if (s.analytics_enabled !== '1' || !HOST.test(s.analytics_domain ?? '')) return null;
  try { const u = new URL(s.analytics_script_url || DEFAULT_SCRIPT_URL); if (u.protocol !== 'https:') return null; return { src: u.toString(), domain: s.analytics_domain }; } catch { return null; }
}
