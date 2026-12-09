import { and, asc, eq } from 'drizzle-orm';
import { getDb, schema } from '../db';
import { getSettings, getSiteConfig, getSiteLayout, listSiteImages, type SiteConfig, type SiteLayout } from './content';

export type Line = 'retail' | 'hogar' | 'graficas';
export const LINES: { key: Line; name: string; short: string }[] = [
  { key: 'retail', name: 'Retail', short: 'Retail' },
  { key: 'hogar', name: 'Oficina & Hogar', short: 'Oficina' },
  { key: 'graficas', name: 'Gráficas', short: 'Gráficas' },
];
export const isLine = (v: unknown): v is Line => LINES.some((l) => l.key === v);

export type PublicImage = { id: number; url: string; alt: string; inMix: boolean };
export type PublicProject = {
  id: number; slug: string; line: Line; title: string; meta: string; place: string; desc: string; featured: boolean;
  facts: [string, string][]; seoTitle: string | null; seoDescription: string | null; images: PublicImage[];
};

function parseFacts(json: string): [string, string][] {
  try {
    const v = JSON.parse(json);
    return Array.isArray(v) ? v.filter((x) => Array.isArray(x) && typeof x[0] === 'string' && typeof x[1] === 'string').map((x) => [x[0], x[1]] as [string, string]) : [];
  } catch { return []; }
}

function withImages(rows: (typeof schema.project.$inferSelect)[]): PublicProject[] {
  if (!rows.length) return [];
  const db = getDb();
  const imgs = db.select().from(schema.projectImage).orderBy(asc(schema.projectImage.sort), asc(schema.projectImage.id)).all();
  return rows.map((p) => ({
    id: p.id, slug: p.slug, line: p.line, title: p.title, meta: p.meta, place: p.place, desc: p.description, featured: p.featured,
    facts: parseFacts(p.factsJson), seoTitle: p.seoTitle, seoDescription: p.seoDescription,
    images: imgs.filter((i) => i.projectId === p.id).map((i) => ({ id: i.id, url: `/media/${i.key}`, alt: i.alt, inMix: i.inMix })),
  }));
}

export function listPublicProjects(): PublicProject[] {
  return withImages(getDb().select().from(schema.project).where(eq(schema.project.published, true)).orderBy(asc(schema.project.sort), asc(schema.project.id)).all());
}

export type MixPic = { url: string; alt: string; slug: string; title: string };

/**
 * Fotos de todos los proyectos mezcladas para el mix de la portada. Intercala proyectos
 * (una foto de cada uno por vuelta) para que no queden dos del mismo proyecto seguidas;
 * el orden de los proyectos se baraja con `rand` en cada visita. Solo entran las fotos marcadas para el mix en el panel.
 */
export function projectMix(projects: PublicProject[], max = Infinity, rand: () => number = Math.random): MixPic[] {
  const queues = projects.map((p) => p.images.filter((i) => i.inMix !== false).map((i) => ({ url: i.url, alt: i.alt || p.title, slug: p.slug, title: p.title }))).filter((q) => q.length);
  for (let i = queues.length - 1; i > 0; i--) { const j = Math.floor(rand() * (i + 1)); [queues[i], queues[j]] = [queues[j], queues[i]]; }
  const out: MixPic[] = [];
  for (let k = 0; out.length < max && queues.some((q) => k < q.length); k++) {
    for (const q of queues) if (k < q.length && out.length < max) out.push(q[k]);
  }
  return out;
}

export function getPublicProject(slug: string): PublicProject | null {
  return withImages(getDb().select().from(schema.project).where(and(eq(schema.project.slug, slug), eq(schema.project.published, true))).all())[0] ?? null;
}

export function publicTestimonials() {
  return getDb().select().from(schema.testimonial).where(eq(schema.testimonial.published, true)).orderBy(asc(schema.testimonial.sort), asc(schema.testimonial.id)).all();
}

export function publicFaq() {
  return getDb().select().from(schema.faq).where(eq(schema.faq.published, true)).orderBy(asc(schema.faq.sort), asc(schema.faq.id)).all();
}

export type SiteInfo = { hours: string };
export function siteInfo(settings: Record<string, string> = getSettings()): SiteInfo {
  return { hours: settings.contact_hours ?? '' };
}

export type SitePic = { url: string; alt: string };
export type SiteContent = {
  logo: SitePic | null; heroes: SitePic[]; wide: SitePic | null;
  tiles: Record<Line, SitePic | null>; taller: SitePic[]; brands: SitePic[];
  config: SiteConfig;
  layout: SiteLayout;
};

/** Todo lo que la landing y el pie leen del panel. Lo que falta queda en null/vacío y no se dibuja. */
export function siteContent(): SiteContent {
  const settings = getSettings();
  const imgs = listSiteImages();
  const one = (slot: string): SitePic | null => { const i = imgs.find((x) => x.slot === slot); return i ? { url: `/media/${i.key}`, alt: i.alt } : null; };
  const many = (slot: string): SitePic[] => imgs.filter((x) => x.slot === slot).map((i) => ({ url: `/media/${i.key}`, alt: i.alt }));
  const config = getSiteConfig(settings);
  return {
    logo: one('logo'), heroes: many('hero'), wide: one('wide'),
    tiles: { retail: one('tile_retail'), hogar: one('tile_hogar'), graficas: one('tile_graficas') },
    taller: many('taller'), brands: many('brand'),
    config,
    layout: getSiteLayout(settings),
  };
}
