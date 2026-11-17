import { and, asc, eq } from 'drizzle-orm';
import { getDb, schema } from '../db';
import { getSettings } from './content';

export type PublicImage = { id: number; url: string; alt: string };
export type PublicProject = {
  id: number; slug: string; line: 'retail' | 'hogar'; title: string; meta: string; desc: string;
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
    id: p.id, slug: p.slug, line: p.line, title: p.title, meta: p.meta, desc: p.description,
    facts: parseFacts(p.factsJson), seoTitle: p.seoTitle, seoDescription: p.seoDescription,
    images: imgs.filter((i) => i.projectId === p.id).map((i) => ({ id: i.id, url: `/media/${i.key}`, alt: i.alt })),
  }));
}

export function listPublicProjects(): PublicProject[] {
  return withImages(getDb().select().from(schema.project).where(eq(schema.project.published, true)).orderBy(asc(schema.project.sort), asc(schema.project.id)).all());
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

export type SiteInfo = { hours: string; examples: boolean };

/** Ajustes visibles en el sitio. `examples` controla las etiquetas «de ejemplo» y «foto referencial». */
export function siteInfo(settings: Record<string, string> = getSettings()): SiteInfo {
  return { hours: settings.contact_hours ?? '', examples: (settings.example_labels ?? '1') === '1' };
}
