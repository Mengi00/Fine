import { randomUUID } from 'node:crypto';
import { asc, eq, inArray, max } from 'drizzle-orm';
import { z } from 'zod';
import { getDb, schema } from '../db';
import { sniff } from './files';
import { MAX_IMAGES_PER_PROJECT, MAX_IMAGE_BYTES, optimizeImage, safeSvg } from './images';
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
  line: z.enum(['retail', 'hogar', 'graficas'], { error: 'Elige la línea del proyecto.' }),
  meta: txt(120).default(''),
  description: txt(600).default(''),
  seoTitle: txt(70).default(''),
  seoDescription: txt(160).default(''),
  facts: z.array(z.tuple([txt(30), txt(30)])).max(MAX_FACTS, `Máximo ${MAX_FACTS} cifras.`).default([]),
  published: z.boolean().default(false),
  featured: z.boolean().default(false),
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
  id: number; slug: string; line: 'retail' | 'hogar' | 'graficas'; title: string; meta: string; description: string; facts: Fact[];
  seoTitle: string; seoDescription: string; published: boolean; featured: boolean; images: AdminImage[];
};

function safeFacts(json: string): Fact[] {
  try { const v = JSON.parse(json); return Array.isArray(v) ? v.filter((x) => Array.isArray(x) && typeof x[0] === 'string' && typeof x[1] === 'string').map((x) => [x[0], x[1]] as Fact) : []; } catch { return []; }
}

function toAdmin(p: typeof schema.project.$inferSelect, images: (typeof schema.projectImage.$inferSelect)[]): AdminProject {
  return {
    id: p.id, slug: p.slug, line: p.line, title: p.title, meta: p.meta, description: p.description, facts: safeFacts(p.factsJson),
    seoTitle: p.seoTitle ?? '', seoDescription: p.seoDescription ?? '', published: p.published, featured: p.featured,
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
  if (clash && clash.id !== id) throw new FormError({ slug: 'Ya hay otro proyecto con ese nombre. Cámbialo un poco.' });
  if (id !== null && !db.select({ id: schema.project.id }).from(schema.project).where(eq(schema.project.id, id)).get()) throw new FormError({ form: 'El proyecto ya no existe.' });

  const values = {
    slug: input.slug, line: input.line, title: input.title, meta: input.meta, description: input.description, factsJson: JSON.stringify(input.facts),
    seoTitle: input.seoTitle || null, seoDescription: input.seoDescription || null, published: input.published, featured: input.featured, updatedAt: now,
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

const contactInput = z.object({ hours: txt(100).min(1, 'Escribe el horario (máximo 100 caracteres).') });
export function saveContact(raw: unknown) {
  const r = contactInput.safeParse(raw);
  if (!r.success) throw new FormError(zodFields(r.error));
  setSettings({ contact_hours: r.data.hours });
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
  { id: 'logo', title: 'Logo definitivo', desc: 'Sube el archivo SVG o PNG en Configuración. Mientras tanto se muestra el nombre en texto.', who: 'Cliente', go: '/admin/configuracion', auto: true },
  { id: 'fotos', title: 'Fotos propias de portada y proyectos', desc: 'Reemplazar las fotos de ejemplo en Portada y carruseles y en Proyectos.', who: 'Cliente', go: '/admin/portada', auto: false },
  { id: 'marcas', title: 'Logos de marcas', desc: 'Los logos de la franja bajo la portada.', who: 'Cliente', go: '/admin/marcas', auto: true },
  { id: 'contacto', title: 'WhatsApp, dirección y redes', desc: 'Datos del pie de página y botón de WhatsApp.', who: 'Tú', go: '/admin/configuracion', auto: true },
  { id: 'analitica', title: 'Activar la analítica', desc: 'Dominio definitivo y Plausible activado.', who: 'Tú', go: '/admin/analitica', auto: true },
  { id: 'correo', title: 'Correo de ventas y envío de cotizaciones', desc: 'Resend verificado y destinatarios configurados en el servidor.', who: 'Equipo técnico', auto: false },
];
const MANUAL_IDS = LAUNCH_DEFS.filter((d) => !d.auto).map((d) => d.id);

export function getLaunch(s: Record<string, string> = getSettings(), slots: Set<string> = usedSlots()): LaunchItem[] {
  let manual: string[] = [];
  try { const v = JSON.parse(s.launch_done ?? '[]'); if (Array.isArray(v)) manual = v.filter((x) => typeof x === 'string'); } catch { /* vacío */ }
  const auto: Record<string, boolean> = {
    logo: slots.has('logo'), marcas: slots.has('brand'),
    contacto: !!(s.whatsapp && s.address),
    analitica: s.analytics_enabled === '1' && HOST.test(s.analytics_domain ?? ''),
  };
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

/* ───────── Fotos del sitio (logo, portada, accesos, foto ancha, taller, marcas) ───────── */

export const SINGLE_SLOTS = ['logo', 'hero', 'tile_retail', 'tile_hogar', 'tile_graficas', 'wide'] as const;
export const LIST_SLOTS = { taller: 12, brand: 14 } as const;
export type SiteSlot = (typeof SINGLE_SLOTS)[number] | keyof typeof LIST_SLOTS;
const SVG_OK: string[] = ['logo', 'brand'];
const MAX_SITE_BYTES = 10 * 1024 * 1024;
export const isSlot = (v: unknown): v is SiteSlot => typeof v === 'string' && ((SINGLE_SLOTS as readonly string[]).includes(v) || v in LIST_SLOTS);

export type SiteImage = { id: number; slot: SiteSlot; key: string; alt: string; sort: number };

export function listSiteImages(): SiteImage[] {
  return getDb().select().from(schema.siteImage).orderBy(asc(schema.siteImage.sort), asc(schema.siteImage.id)).all() as SiteImage[];
}
const usedSlots = () => new Set(listSiteImages().map((i) => i.slot));

/** Sube una foto a una casilla. En las casillas únicas reemplaza la anterior; en las listas agrega al final. */
export async function setSiteImage(slot: unknown, file: File | null, alt = ''): Promise<SiteImage> {
  if (!isSlot(slot)) throw new FormError({ form: 'Esa casilla no existe.' });
  if (!file || file.size === 0) throw new FormError({ fotos: 'Elige un archivo.' });
  if (file.size > MAX_SITE_BYTES) throw new FormError({ fotos: `“${file.name}” pesa más de 10 MB.` });
  const db = getDb();
  const single = (SINGLE_SLOTS as readonly string[]).includes(slot);
  if (!single) {
    const n = db.select({ id: schema.siteImage.id }).from(schema.siteImage).where(eq(schema.siteImage.slot, slot)).all().length;
    if (n >= LIST_SLOTS[slot as keyof typeof LIST_SLOTS]) throw new FormError({ fotos: `Esta lista admite hasta ${LIST_SLOTS[slot as keyof typeof LIST_SLOTS]} fotos.` });
  }
  const buf = new Uint8Array(await file.arrayBuffer());
  let data: Uint8Array, ext: 'webp' | 'svg', mime: string;
  const kind = sniff(buf);
  if (kind && kind.mime.startsWith('image/')) {
    try { data = (await optimizeImage(buf, SVG_OK.includes(slot) ? 900 : 2400)).data; } catch { throw new FormError({ fotos: `No pude leer “${file.name}”. Prueba con otra foto.` }); }
    ext = 'webp'; mime = 'image/webp';
  } else if (SVG_OK.includes(slot) && safeSvg(buf)) {
    data = buf; ext = 'svg'; mime = 'image/svg+xml';
  } else {
    throw new FormError({ fotos: `“${file.name}” no es una imagen válida (${SVG_OK.includes(slot) ? 'SVG, ' : ''}JPG, PNG o WebP).` });
  }
  const key = `site/${randomUUID()}.${ext}`;
  await getStorage().put(key, data, mime);
  const old: string[] = [];
  const label = alt.trim().slice(0, 100) || (slot === 'brand' ? file.name.replace(/\.[^.]+$/, '').replace(/[-_]+/g, ' ').slice(0, 100) : '');
  const row = db.transaction((tx) => {
    if (single) {
      for (const o of tx.select().from(schema.siteImage).where(eq(schema.siteImage.slot, slot)).all()) old.push(o.key);
      tx.delete(schema.siteImage).where(eq(schema.siteImage.slot, slot)).run();
    }
    const next = (tx.select({ m: max(schema.siteImage.sort) }).from(schema.siteImage).where(eq(schema.siteImage.slot, slot)).get()?.m ?? -1) + 1;
    return tx.insert(schema.siteImage).values({ slot, key, alt: label, sort: next }).returning().get();
  });
  for (const k of old) { try { await getStorage().delete(k); } catch (e) { console.error('[fotos] no se pudo borrar', k, e); } }
  return row as SiteImage;
}

export async function removeSiteImage(id: number) {
  const db = getDb();
  const row = db.select().from(schema.siteImage).where(eq(schema.siteImage.id, id)).get();
  if (!row) throw new FormError({ form: 'La foto ya no existe.' });
  db.delete(schema.siteImage).where(eq(schema.siteImage.id, id)).run();
  try { await getStorage().delete(row.key); } catch (e) { console.error('[fotos] no se pudo borrar', row.key, e); }
}

export function updateSiteImageAlt(id: number, alt: unknown) {
  const v = z.string().trim().max(100, 'Máximo 100 caracteres.').safeParse(alt);
  if (!v.success) throw new FormError({ alt: v.error.issues[0].message });
  const r = getDb().update(schema.siteImage).set({ alt: v.data }).where(eq(schema.siteImage.id, id)).run();
  if (!r.changes) throw new FormError({ form: 'La foto ya no existe.' });
}

/** `ids` debe ser exactamente el conjunto actual de la lista. */
export function reorderSiteImages(slot: unknown, ids: unknown) {
  if (!isSlot(slot) || !(slot in LIST_SLOTS) || !Array.isArray(ids) || !ids.every((n) => Number.isInteger(n))) throw new FormError({ form: 'Datos no válidos.' });
  const db = getDb();
  const have = db.select({ id: schema.siteImage.id }).from(schema.siteImage).where(eq(schema.siteImage.slot, slot)).all().map((r) => r.id);
  if (ids.length !== have.length || new Set(ids).size !== ids.length || !ids.every((i) => have.includes(i))) throw new FormError({ form: 'La lista cambió. Recarga la página e inténtalo de nuevo.' });
  db.transaction((tx) => { (ids as number[]).forEach((id, i) => tx.update(schema.siteImage).set({ sort: i }).where(eq(schema.siteImage.id, id)).run()); });
}

/* ───────── Datos del sitio: contacto, redes, términos ───────── */

export type SiteConfig = { whatsapp: string; email: string; address: string; city: string; instagram: string; facebook: string; terms: string };
export const SITE_CONFIG_KEYS = { whatsapp: 'site_whatsapp', email: 'site_email', address: 'site_address', city: 'site_city', instagram: 'site_instagram', facebook: 'site_facebook', terms: 'site_terms_url' } as const;

export function getSiteConfig(s: Record<string, string> = getSettings()): SiteConfig {
  const o = {} as SiteConfig;
  for (const [k, key] of Object.entries(SITE_CONFIG_KEYS)) o[k as keyof SiteConfig] = s[key] ?? '';
  return o;
}

const optUrl = (what: string, rel = false) => z.string().trim().max(300, 'Máximo 300 caracteres.').refine((v) => {
  if (!v) return true;
  if (rel && /^\/(?!\/)[A-Za-z0-9\-._~/%?=&#]*$/.test(v)) return true;
  try { const u = new URL(v); return u.protocol === 'https:' && !u.username && !u.password && HOST.test(u.hostname); } catch { return false; }
}, `Pega la dirección completa de ${what}, empezando con https://`);

const siteConfigInput = z.object({
  whatsapp: z.string().trim().max(30).refine((v) => !v || /^\+?[0-9][0-9 ()-]{6,24}$/.test(v) && v.replace(/\D/g, '').length >= 8 && v.replace(/\D/g, '').length <= 15, 'Escribe el número con código de país, por ejemplo +56 9 1234 5678.'),
  email: z.string().trim().max(120).refine((v) => !v || /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(v), 'Revisa el correo: falta la @ o el dominio.'),
  address: txt(120), city: txt(80),
  instagram: optUrl('tu Instagram'), facebook: optUrl('tu Facebook'), terms: optUrl('los términos y condiciones', true),
});
export function saveSiteConfig(raw: unknown) {
  const blank = Object.fromEntries(Object.keys(SITE_CONFIG_KEYS).map((k) => [k, '']));
  const r = siteConfigInput.safeParse({ ...blank, ...((raw ?? {}) as object) });
  if (!r.success) throw new FormError(zodFields(r.error));
  const out: Record<string, string> = {};
  for (const [k, key] of Object.entries(SITE_CONFIG_KEYS)) out[key] = r.data[k as keyof SiteConfig];
  setSettings(out);
}

/** Número solo con dígitos para wa.me */
export const whatsappDigits = (v: string) => v.replace(/\D/g, '');

/* ───────── Espaciado del sitio (márgenes y marco de las fotos) ───────── */

/** `null` = usa el valor por defecto del CSS (el cliente no lo ha tocado). */
export type SiteLayout = { gapImg: number | null; gapSection: number | null; frame: number | null };
export const SITE_LAYOUT_KEYS = { gapImg: 'layout_gap_img', gapSection: 'layout_gap_section', frame: 'layout_frame' } as const;
export const SITE_LAYOUT_LIMITS = { gapImg: [0, 40], gapSection: [0, 120], frame: [0, 40] } as const;

export function getSiteLayout(s: Record<string, string> = getSettings()): SiteLayout {
  const o = {} as SiteLayout;
  for (const [k, key] of Object.entries(SITE_LAYOUT_KEYS)) {
    const v = s[key];
    o[k as keyof SiteLayout] = v != null && v !== '' ? Number(v) : null;
  }
  return o;
}

const layoutField = (k: keyof typeof SITE_LAYOUT_LIMITS) => {
  const [min, max] = SITE_LAYOUT_LIMITS[k];
  return z.union([z.number(), z.null()]).refine((v) => v === null || (Number.isInteger(v) && v >= min && v <= max), `Un número entero entre ${min} y ${max} píxeles.`);
};
const siteLayoutInput = z.object({ gapImg: layoutField('gapImg'), gapSection: layoutField('gapSection'), frame: layoutField('frame') });
export function saveSiteLayout(raw: unknown) {
  const blank = { gapImg: null, gapSection: null, frame: null };
  const r = siteLayoutInput.safeParse({ ...blank, ...((raw ?? {}) as object) });
  if (!r.success) throw new FormError(zodFields(r.error));
  const out: Record<string, string> = {};
  for (const [k, key] of Object.entries(SITE_LAYOUT_KEYS)) { const v = r.data[k as keyof SiteLayout]; out[key] = v === null ? '' : String(v); }
  setSettings(out);
}
