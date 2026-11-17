import { describe, expect, it, beforeEach } from 'vitest';

process.env.DATABASE_PATH = ':memory:';
const { getDb, schema } = await import('../src/db');
const pub = await import('../src/lib/public');

const base = { line: 'hogar' as const, meta: '', description: '', factsJson: '[]', sort: 0, published: true, createdAt: 1, updatedAt: 1 };

beforeEach(() => {
  const db = getDb();
  for (const t of [schema.projectImage, schema.project, schema.testimonial, schema.faq]) db.delete(t).run();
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
  it('el interruptor de ejemplos está activo por defecto y se apaga con 0', () => {
    expect(pub.siteInfo({}).examples).toBe(true);
    expect(pub.siteInfo({ example_labels: '0', contact_hours: 'x' })).toEqual({ hours: 'x', examples: false });
    expect(pub.siteInfo().examples).toBe(true); // la migración 3 lo siembra en 1
  });
});
