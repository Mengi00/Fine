import { beforeEach, describe, expect, it } from 'vitest';
import { mkdtempSync, existsSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import sharp from 'sharp';

process.env.DATABASE_PATH = ':memory:';
process.env.UPLOAD_DIR = mkdtempSync(join(tmpdir(), 'fine-up-'));
delete process.env.S3_ENDPOINT;

const { getDb, schema } = await import('../src/db');
const c = await import('../src/lib/content');
const { getStorage } = await import('../src/lib/storage');

const base = { title: 'Living a medida', line: 'hogar', meta: 'Providencia · 2025', description: 'Un living' };
const png = async () => new File([await sharp({ create: { width: 3000, height: 2000, channels: 3, background: '#888' } }).png().toBuffer()], 'foto.png');
const create = (o: Record<string, unknown> = {}) => c.saveProject(c.parseProjectInput({ ...base, ...o }), null);
const fields = (fn: () => unknown) => { try { fn(); } catch (e) { return (e as InstanceType<typeof c.FormError>).fields; } throw new Error('no falló'); };

beforeEach(() => {
  const db = getDb();
  for (const t of [schema.projectImage, schema.siteImage, schema.project, schema.testimonial, schema.faq, schema.siteSetting]) db.delete(t).run();
});

describe('slugify', () => {
  it('quita tildes y símbolos', () => {
    expect(c.slugify('Biblioteca de muro — ¡completo! Ñuñoa')).toBe('biblioteca-de-muro-completo-nunoa');
    expect(c.slugify('***')).toBe('');
  });
});

describe('proyectos', () => {
  it('valida, arma el slug y descarta cifras incompletas', () => {
    const d = c.parseProjectInput({ ...base, facts: [['Piezas', '3'], ['Solo nombre', '']], published: true });
    expect(d.slug).toBe('living-a-medida'); expect(d.facts).toEqual([['Piezas', '3']]); expect(d.published).toBe(true);
    expect(fields(() => c.parseProjectInput({ ...base, title: 'A' }))).toHaveProperty('title');
    expect(c.parseProjectInput({ ...base, meta: 'Cliente: Promored', place: '  Paris Temuco ' })).toMatchObject({ meta: 'Promored', place: 'Paris Temuco' });
    expect(fields(() => c.parseProjectInput({ ...base, line: 'x' }))).toHaveProperty('line');
    expect(fields(() => c.parseProjectInput({ ...base, description: 'x'.repeat(601) }))).toHaveProperty('description');
    expect(fields(() => c.parseProjectInput({ ...base, facts: Array(5).fill(['a', 'b']) }))).toHaveProperty('facts');
    expect(fields(() => c.parseProjectInput({ ...base, title: '***' }))).toHaveProperty('slug');
  });
  it('crea al final del orden y rechaza slug repetido, pero permite conservar el propio', async () => {
    const a = await create(); const b = await create({ title: 'Otro' });
    expect(c.listProjects().map((p) => p.id)).toEqual([a, b]);
    await expect(create()).rejects.toThrow(/otro proyecto/);
    await c.saveProject(c.parseProjectInput({ ...base, description: 'nuevo' }), a);
    expect(c.getProject(a)?.description).toBe('nuevo');
  });
  it('publicar/ocultar y reordenar (exige la lista completa)', async () => {
    const [a, b, d] = [await create(), await create({ title: 'Beta' }), await create({ title: 'Gamma' })];
    c.setProjectPublished(b, true); expect(c.getProject(b)?.published).toBe(true);
    expect(() => c.setProjectPublished(999, true)).toThrow(c.FormError);
    c.reorderProjects([d, a, b]); expect(c.listProjects().map((p) => p.id)).toEqual([d, a, b]);
    expect(() => c.reorderProjects([a, b])).toThrow(/cambió/);
    expect(() => c.reorderProjects([a, a, b])).toThrow(c.FormError);
    expect(() => c.reorderProjects([a, b, 999])).toThrow(c.FormError);
  });
  it('sube foto a WebP de máx. 1800 px y la borra con el proyecto', async () => {
    const id = await create();
    const [img] = await c.addProjectImages(id, [await png()]);
    expect(img.key).toMatch(new RegExp(`^projects/${id}/[0-9a-f-]+\\.webp$`));
    const meta = await sharp(Buffer.from((await getStorage().get(img.key))!.body as Uint8Array)).metadata();
    expect(meta.format).toBe('webp'); expect(meta.width).toBe(1800);
    await c.deleteProject(id);
    expect(c.getProject(id)).toBeNull(); expect(existsSync(join(process.env.UPLOAD_DIR!, img.key))).toBe(false);
  });
  it('rechaza lo que no es imagen (PDF y html con extensión .jpg), vacío y más de 16', async () => {
    const id = await create();
    await expect(c.addProjectImages(id, [new File(['%PDF-1.7 x'], 'a.jpg')])).rejects.toThrow(/no es una imagen/);
    await expect(c.addProjectImages(id, [new File(['<script>'], 'a.jpg')])).rejects.toThrow(/no es una imagen/);
    await expect(c.addProjectImages(id, [])).rejects.toThrow(/al menos una/);
    expect(await c.addProjectImages(id, Array(17).fill(await png()))).toHaveLength(17); // sin tope de cantidad
    await expect(c.addProjectImages(999, [await png()])).rejects.toThrow(/ya no existe/);
  });
  it('al guardar: reordena, cambia descripciones y elimina las fotos que no vienen (también del disco)', async () => {
    const id = await create();
    await c.addProjectImages(id, [await png(), await png(), await png()]);
    const [a, b, d] = c.getProject(id)!.images;
    expect(c.getProject(id)!.images.every((i) => i.inMix)).toBe(true); // por defecto, todas entran al mix
    await c.saveProject(c.parseProjectInput({ ...base, images: [{ id: d.id, alt: 'Portada nueva' }, { id: a.id, alt: '', inMix: false }] }), id);
    const p = c.getProject(id)!;
    expect(p.images.map((i) => i.id)).toEqual([d.id, a.id]); expect(p.images[0].alt).toBe('Portada nueva');
    expect(p.images.map((i) => i.inMix)).toEqual([true, false]);
    expect(existsSync(join(process.env.UPLOAD_DIR!, b.key))).toBe(false); expect(existsSync(join(process.env.UPLOAD_DIR!, a.key))).toBe(true);
    await c.saveProject(c.parseProjectInput({ ...base }), id); // sin `images`: no toca las fotos
    expect(c.getProject(id)!.images).toHaveLength(2);
  });
  it('ignora ids de fotos que no son del proyecto', async () => {
    const a = await create(), b = await create({ title: 'Beta' });
    await c.addProjectImages(b, [await png()]);
    const other = c.getProject(b)!.images[0];
    await c.saveProject(c.parseProjectInput({ ...base, images: [{ id: other.id, alt: 'robada' }] }), a);
    expect(c.getProject(a)!.images).toHaveLength(0); expect(c.getProject(b)!.images[0].alt).toBe('');
  });
});

describe('testimonios y preguntas', () => {
  it('agrega varios, edita, reordena, oculta y elimina por ausencia; ignora filas nuevas vacías', () => {
    c.saveTestimonials([{ quote: 'Uno', author: 'A' }, { quote: 'Dos', author: 'B', published: false }, { quote: '', author: '' }]);
    let t = c.listTestimonials(); expect(t.map((x) => x.quote)).toEqual(['Uno', 'Dos']); expect(t[1].published).toBe(false);
    c.saveTestimonials([{ id: t[1].id, quote: 'Dos editado', author: 'B', published: true }, { id: t[0].id, quote: 'Uno', author: 'A', published: true }, { quote: 'Tres', author: 'C' }]);
    t = c.listTestimonials(); expect(t.map((x) => x.quote)).toEqual(['Dos editado', 'Uno', 'Tres']);
    c.saveTestimonials([{ id: t[2].id, quote: 'Tres', author: 'C', published: true }]);
    expect(c.listTestimonials().map((x) => x.quote)).toEqual(['Tres']);
  });
  it('marca el campo con error por fila y no guarda nada', () => {
    const f = fields(() => c.saveFaq([{ question: 'Ok', answer: 'ok' }, { question: 'Sin respuesta', answer: '' }]));
    expect(f).toHaveProperty(['1.answer']); expect(c.listFaq()).toHaveLength(0);
    expect(fields(() => c.saveTestimonials([{ quote: 'x'.repeat(401), author: 'a' }]))).toHaveProperty(['0.quote']);
    expect(fields(() => c.saveTestimonials('no es lista'))).toHaveProperty('form');
  });
  it('un id desconocido se trata como nuevo y no pisa filas ajenas', () => {
    c.saveFaq([{ question: 'P1', answer: 'R1' }]);
    c.saveFaq([{ id: 9999, question: 'P2', answer: 'R2', published: true }]);
    expect(c.listFaq().map((x) => x.question)).toEqual(['P2']);
  });
});

describe('ajustes y analítica', () => {
  it('guarda el horario y valida', () => {
    c.saveContact({ hours: 'Lun a sáb · 10 a 19' });
    expect(c.getSettings()).toMatchObject({ contact_hours: 'Lun a sáb · 10 a 19' });
    expect(() => c.saveContact({ hours: '' })).toThrow(c.FormError);
  });
  it('analítica: normaliza el dominio y rechaza dominios o URLs peligrosos', () => {
    c.saveAnalytics({ enabled: true, domain: 'https://Fine.cl/', scriptUrl: '' });
    expect(c.getSettings()).toMatchObject({ analytics_enabled: '1', analytics_domain: 'fine.cl', analytics_script_url: 'https://plausible.io/js/script.js' });
    for (const bad of [{ domain: 'x"><script>alert(1)</script>' }, { domain: 'fine.cl', scriptUrl: 'http://plausible.io/js/script.js' }, { domain: 'fine.cl', scriptUrl: 'javascript:alert(1)' }, { domain: 'fine.cl', scriptUrl: 'https://user:clave@evil.com/x.js' }, { domain: '' }]) {
      expect(() => c.saveAnalytics({ enabled: true, ...bad })).toThrow(c.FormError);
    }
  });
  it('la etiqueta solo sale en producción y con la analítica activa', () => {
    const on = { analytics_enabled: '1', analytics_domain: 'fine.cl', analytics_script_url: 'https://plausible.io/js/script.js' };
    expect(c.analyticsTag('production', on)).toEqual({ src: 'https://plausible.io/js/script.js', domain: 'fine.cl' });
    expect(c.analyticsTag('staging', on)).toBeNull(); expect(c.analyticsTag('development', on)).toBeNull();
    expect(c.analyticsTag('production', { ...on, analytics_enabled: '0' })).toBeNull();
    expect(c.analyticsTag('production', { ...on, analytics_domain: 'a b' })).toBeNull();
  });
});

describe('lista «Antes de lanzar»', () => {
  it('los puntos automáticos salen de los ajustes y de las fotos; los manuales se guardan; ignora ids desconocidos', () => {
    let l = c.getLaunch({}, new Set()); expect(l.filter((x) => x.done)).toHaveLength(0);
    l = c.getLaunch({ site_email: 'a@b.cl', site_address: 'x', analytics_enabled: '1', analytics_domain: 'fine.cl' }, new Set(['logo', 'brand']));
    expect(l.filter((x) => x.done).map((x) => x.id).sort()).toEqual(['analitica', 'contacto', 'logo', 'marcas']);
    c.saveLaunchDone(['fotos', 'logo', 'inventado', 'fotos']);
    expect(c.getLaunch(c.getSettings(), new Set()).filter((x) => x.done).map((x) => x.id)).toEqual(['fotos']);
    expect(() => c.saveLaunchDone('x')).toThrow(c.FormError);
  });
  it('cuenta proyectos, testimonios y preguntas', async () => {
    await create({ published: true }); await create({ title: 'Beta' });
    c.saveTestimonials([{ quote: 'a', author: 'b', published: false }]); c.saveFaq([{ question: 'p', answer: 'r' }]);
    expect(c.adminCounts()).toEqual({ projects: 2, projectsPublished: 1, testimonials: 1, testimonialsPublished: 0, faq: 1 });
  });
});

describe('líneas y destacados', () => {
  it('acepta Gráficas, guarda destacado y rechaza líneas inventadas', async () => {
    const id = await create({ line: 'graficas', featured: true });
    expect(c.getProject(id)).toMatchObject({ line: 'graficas', featured: true });
    expect(fields(() => c.parseProjectInput({ ...base, line: 'oficina' }))).toHaveProperty('line');
  });
});

const svgOk = '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 10 10"><rect width="10" height="10"/></svg>';
const f = (data: string | Uint8Array, name: string) => new File([data as BlobPart], name);

describe('fotos del sitio', () => {
  it('casilla única: reemplaza y borra la anterior del disco', async () => {
    const a = await c.setSiteImage('wide', await png());
    expect(a.key).toMatch(/^site\/[0-9a-f-]+\.webp$/);
    const b = await c.setSiteImage('wide', await png());
    expect(c.listSiteImages().filter((i) => i.slot === 'wide')).toHaveLength(1);
    expect(existsSync(join(process.env.UPLOAD_DIR!, a.key))).toBe(false); expect(existsSync(join(process.env.UPLOAD_DIR!, b.key))).toBe(true);
  });
  it('la portada es una lista (carrusel) sin tope de fotos', async () => {
    const h1 = await c.setSiteImage('hero', await png()); const h2 = await c.setSiteImage('hero', await png());
    expect(c.listSiteImages().filter((i) => i.slot === 'hero').map((i) => i.id)).toEqual([h1.id, h2.id]);
    for (let i = 0; i < 9; i++) await c.setSiteImage('hero', await png());
    expect(c.listSiteImages().filter((i) => i.slot === 'hero')).toHaveLength(11);
  });
  it('listas: agrega al final sin tope, reordena exigiendo el conjunto exacto y borra', async () => {
    const [x, y, z] = [await c.setSiteImage('taller', await png()), await c.setSiteImage('taller', await png()), await c.setSiteImage('taller', await png())];
    expect(c.listSiteImages().filter((i) => i.slot === 'taller').map((i) => i.id)).toEqual([x.id, y.id, z.id]);
    c.reorderSiteImages('taller', [z.id, x.id, y.id]);
    expect(c.listSiteImages().filter((i) => i.slot === 'taller').map((i) => i.id)).toEqual([z.id, x.id, y.id]);
    expect(() => c.reorderSiteImages('taller', [x.id, y.id])).toThrow(c.FormError);
    expect(() => c.reorderSiteImages('wide', [])).toThrow(c.FormError);
    await c.removeSiteImage(y.id);
    expect(existsSync(join(process.env.UPLOAD_DIR!, y.key))).toBe(false);
    await expect(c.removeSiteImage(y.id)).rejects.toThrow(c.FormError);
    for (let i = 0; i < 12; i++) await c.setSiteImage('taller', await png());
    expect(c.listSiteImages().filter((i) => i.slot === 'taller')).toHaveLength(14);
  });
  it('rechaza casillas inventadas, archivos que no son imagen y SVG fuera de logo/marcas', async () => {
    await expect(c.setSiteImage('otra', await png())).rejects.toThrow(/casilla/);
    await expect(c.setSiteImage('hero', f('<html>', 'a.jpg'))).rejects.toThrow(/no es una imagen/);
    await expect(c.setSiteImage('hero', f(svgOk, 'a.svg'))).rejects.toThrow(/no es una imagen/);
    await expect(c.setSiteImage('hero', null)).rejects.toThrow(/Elige/);
  });
  it('SVG: acepta uno limpio en logo/marcas y rechaza scripts, eventos y referencias externas', async () => {
    const ok = await c.setSiteImage('logo', f(svgOk, 'logo.svg'));
    expect(ok.key).toMatch(/\.svg$/);
    const bad = [
      '<svg xmlns="http://www.w3.org/2000/svg"><script>alert(1)</script></svg>',
      '<svg xmlns="http://www.w3.org/2000/svg" onload="alert(1)"></svg>',
      '<svg xmlns="http://www.w3.org/2000/svg"><a href="https://evil.com"><rect/></a></svg>',
      '<svg xmlns="http://www.w3.org/2000/svg"><foreignObject></foreignObject></svg>',
      '<svg xmlns="http://www.w3.org/2000/svg"><image href="javascript:alert(1)"/></svg>',
      'no es svg',
    ];
    for (const b of bad) await expect(c.setSiteImage('brand', f(b, 'x.svg'))).rejects.toThrow(c.FormError);
  });
  it('marcas: el nombre sale del archivo y se puede cambiar', async () => {
    const m = await c.setSiteImage('brand', f(svgOk, 'estee-lauder.svg'));
    expect(m.alt).toBe('estee lauder');
    c.updateSiteImageAlt(m.id, '  Estée Lauder ');
    expect(c.listSiteImages().find((i) => i.id === m.id)!.alt).toBe('Estée Lauder');
    expect(() => c.updateSiteImageAlt(m.id, 'x'.repeat(101))).toThrow(c.FormError);
  });
});

describe('datos del sitio', () => {
  it('guarda y normaliza contacto y redes; vacío = no se muestra', () => {
    c.saveSiteConfig({ email: 'a@b.cl', address: 'Calle 1', city: 'Santiago', instagram: 'https://instagram.com/fine', facebook: '', terms: '/privacidad' });
    expect(c.getSiteConfig()).toMatchObject({ email: 'a@b.cl', instagram: 'https://instagram.com/fine', facebook: '', terms: '/privacidad' });
    c.saveSiteConfig({});
    expect(c.getSiteConfig().email).toBe('');
  });
  it('rechaza correos y enlaces dudosos', () => {
    const bad = (o: object) => fields(() => c.saveSiteConfig(o));
    expect(bad({ email: 'sin-arroba' })).toHaveProperty('email');
    expect(bad({ instagram: 'javascript:alert(1)' })).toHaveProperty('instagram');
    expect(bad({ instagram: 'http://instagram.com/x' })).toHaveProperty('instagram');
    expect(bad({ facebook: 'https://u:p@facebook.com/x' })).toHaveProperty('facebook');
    expect(bad({ terms: '//evil.com' })).toHaveProperty('terms');
  });
});
