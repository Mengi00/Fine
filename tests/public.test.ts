import { describe, expect, it, beforeEach } from 'vitest';

process.env.DATABASE_PATH = ':memory:';
const { getDb, schema } = await import('../src/db');
const pub = await import('../src/lib/public');

const base = { line: 'hogar' as const, meta: '', description: '', factsJson: '[]', sort: 0, published: true, createdAt: 1, updatedAt: 1 };

beforeEach(() => {
  const db = getDb();
  for (const t of [schema.projectImage, schema.project, schema.testimonial, schema.faq, schema.siteImage]) db.delete(t).run();
});

describe('contenido público', () => {
  it('solo muestra lo publicado, en orden, con fotos ordenadas y la primera como portada', () => {
    const db = getDb();
    const a = db.insert(schema.project).values({ ...base, slug: 'a', title: 'A', sort: 2, factsJson: '[["Piezas","3"]]' }).returning({ id: schema.project.id }).get().id;
    db.insert(schema.project).values({ ...base, slug: 'b', title: 'B', sort: 1 }).run();
    db.insert(schema.project).values({ ...base, slug: 'oculto', title: 'O', published: false }).run();
    db.insert(schema.projectImage).values([{ projectId: a, key: `projects/${a}/2.webp`, alt: 'segunda', sort: 5 }, { projectId: a, key: `projects/${a}/1.webp`, alt: 'portada', sort: 1 }]).run();
    const list = pub.listPublicProjects();
    expect(list.map((p) => p.slug)).toEqual(['b', 'a']);
    const pa = list.find((p) => p.slug === 'a')!;
    expect(pa.images.map((i) => i.alt)).toEqual(['portada', 'segunda']);
    expect(pa.images[0].url).toBe(`/media/projects/${a}/1.webp`);
    expect(pa.facts).toEqual([['Piezas', '3']]);
    expect(pub.getPublicProject('oculto')).toBeNull();
    expect(pub.getPublicProject('a')?.title).toBe('A');
  });
  it('el mix intercala fotos de todos los proyectos, respeta el máximo y omite los que no tienen fotos', () => {
    const mk = (slug: string, n: number) => ({ slug, title: slug.toUpperCase(), images: Array.from({ length: n }, (_, i) => ({ id: i, url: `/media/${slug}/${i}.webp`, alt: '' })) }) as unknown as import('../src/lib/public').PublicProject;
    const keep = () => 0.999; // no baraja: conserva el orden de entrada
    const mix = pub.projectMix([mk('a', 3), mk('b', 1), mk('c', 0), mk('d', 2)], 48, keep);
    expect(mix.map((m) => m.url)).toEqual(['/media/a/0.webp', '/media/b/0.webp', '/media/d/0.webp', '/media/a/1.webp', '/media/d/1.webp', '/media/a/2.webp']);
    expect(mix[0]).toMatchObject({ slug: 'a', title: 'A', alt: 'A' });
    expect(pub.projectMix([mk('a', 3), mk('b', 3)], 4, keep)).toHaveLength(4);
    expect(pub.projectMix([], 8)).toEqual([]);
  });
  it('el mix deja fuera las fotos desmarcadas y los proyectos sin ninguna marcada', () => {
    const pr = (slug: string, flags: boolean[]) => ({ slug, title: slug, images: flags.map((inMix, i) => ({ id: i, url: `/${slug}/${i}`, alt: '', inMix })) }) as unknown as import('../src/lib/public').PublicProject;
    const mix = pub.projectMix([pr('a', [true, false, true]), pr('b', [false])], 48, () => 0.999);
    expect(mix.map((m) => m.url)).toEqual(['/a/0', '/a/2']);
  });
  it('cifras corruptas no rompen la página', () => {
    getDb().insert(schema.project).values({ ...base, slug: 'x', title: 'X', factsJson: 'no es json' }).run();
    expect(pub.getPublicProject('x')?.facts).toEqual([]);
  });
  it('testimonios y preguntas: solo publicados y ordenados', () => {
    const db = getDb();
    db.insert(schema.testimonial).values([{ quote: 'q2', author: 'b', sort: 2, published: true }, { quote: 'q1', author: 'a', sort: 1, published: true }, { quote: 'oculto', author: 'c', sort: 0, published: false }]).run();
    db.insert(schema.faq).values([{ question: 'p2', answer: 'r', sort: 2, published: true }, { question: 'p1', answer: 'r', sort: 1, published: true }, { question: 'no', answer: 'r', sort: 0, published: false }]).run();
    expect(pub.publicTestimonials().map((t) => t.quote)).toEqual(['q1', 'q2']);
    expect(pub.publicFaq().map((f) => f.question)).toEqual(['p1', 'p2']);
  });
  it('destacados, líneas y datos del sitio para la landing', async () => {
    const db = getDb();
    db.delete(schema.siteImage).run(); db.delete(schema.siteSetting).run();
    db.insert(schema.project).values({ ...base, slug: 'g', title: 'G', line: 'graficas', featured: true }).run();
    const p = pub.getPublicProject('g')!;
    expect(p).toMatchObject({ line: 'graficas', featured: true });
    expect(pub.isLine('graficas')).toBe(true); expect(pub.isLine('oficina')).toBe(false);
    db.insert(schema.siteImage).values([{ slot: 'hero', key: 'site/h.webp', alt: '', sort: 0 }, { slot: 'brand', key: 'site/b2.svg', alt: 'B2', sort: 1 }, { slot: 'brand', key: 'site/b1.svg', alt: 'B1', sort: 0 }]).run();
    db.insert(schema.siteSetting).values([{ key: 'site_email', value: 'info@fine.cl' }, { key: 'site_address', value: 'Calle 1' }]).run();
    const s = pub.siteContent();
    expect(s.heroes.map((h) => h.url)).toEqual(['/media/site/h.webp']); expect(s.logo).toBeNull(); expect(s.wide).toBeNull();
    expect(s.brands.map((b) => b.alt)).toEqual(['B1', 'B2']);
    expect(s.config.email).toBe('info@fine.cl'); expect(s.config).not.toHaveProperty('whatsapp'); expect(s.config.address).toBe('Calle 1'); expect(s.config.instagram).toBe('');
  });
});
