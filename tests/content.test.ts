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

const fd = (o: Record<string, string>) => { const f = new FormData(); for (const [k, v] of Object.entries(o)) f.set(k, v); return f; };
const base = { title: 'Living a medida', line: 'hogar', meta: 'Providencia · 2025', description: 'Un living' };
const png = async () => new File([await sharp({ create: { width: 3000, height: 2000, channels: 3, background: '#888' } }).png().toBuffer()], 'foto.png');

beforeEach(() => {
  const db = getDb();
  for (const t of [schema.projectImage, schema.project, schema.testimonial, schema.faq]) db.delete(t).run();
});

describe('slugify', () => {
  it('quita tildes y símbolos', () => {
    expect(c.slugify('Biblioteca de muro — ¡completo! Ñuñoa')).toBe('biblioteca-de-muro-completo-nunoa');
    expect(c.slugify('***')).toBe('');
  });
});

describe('proyectos', () => {
  it('valida y arma slug y cifras', () => {
    const d = c.parseProjectForm(fd({ ...base, fact_k_0: 'Piezas', fact_v_0: '3', fact_k_1: 'Solo nombre', published: 'on', sort: '5' }));
    expect(d.slug).toBe('living-a-medida');
    expect(d.facts).toEqual([['Piezas', '3']]);
    expect(d.published).toBe(true); expect(d.sort).toBe(5);
    expect(() => c.parseProjectForm(fd({ ...base, title: 'A' }))).toThrow(c.FormError);
    expect(() => c.parseProjectForm(fd({ ...base, line: 'x' }))).toThrow(c.FormError);
  });
  it('slug duplicado se rechaza; el propio proyecto puede conservar el suyo', () => {
    const a = c.saveProjectFields(c.parseProjectForm(fd(base)), null);
    expect(() => c.saveProjectFields(c.parseProjectForm(fd(base)), null)).toThrow(/otro proyecto/);
    expect(c.saveProjectFields(c.parseProjectForm(fd({ ...base, description: 'nuevo' })), a)).toBe(a);
    expect(c.getProject(a)?.description).toBe('nuevo');
  });
  it('sube foto: la pasa a WebP de máx. 1800 px, y se borra con el proyecto', async () => {
    const id = c.saveProjectFields(c.parseProjectForm(fd(base)), null);
    await c.addProjectImages(id, [await png()]);
    const p = c.getProject(id)!;
    expect(p.images).toHaveLength(1);
    expect(p.images[0].key).toMatch(new RegExp(`^projects/${id}/[0-9a-f-]+\\.webp$`));
    const got = await getStorage().get(p.images[0].key);
    const meta = await sharp(Buffer.from(got!.body as Uint8Array)).metadata();
    expect(meta.format).toBe('webp'); expect(meta.width).toBe(1800);
    await c.deleteProject(id);
    expect(c.getProject(id)).toBeNull();
    expect(existsSync(join(process.env.UPLOAD_DIR!, p.images[0].key))).toBe(false);
  });
  it('rechaza archivos que no son imagen, PDF incluido, y más de 8 fotos', async () => {
    const id = c.saveProjectFields(c.parseProjectForm(fd(base)), null);
    await expect(c.addProjectImages(id, [new File(['%PDF-1.7 x'], 'a.jpg')])).rejects.toThrow(/no es una imagen/);
    await expect(c.addProjectImages(id, [new File(['<script>'], 'a.jpg')])).rejects.toThrow(/no es una imagen/);
    const f = await png();
    await expect(c.addProjectImages(id, Array(9).fill(f))).rejects.toThrow(/hasta 8/);
  });
  it('elimina una foto y actualiza descripciones y orden', async () => {
    const id = c.saveProjectFields(c.parseProjectForm(fd(base)), null);
    await c.addProjectImages(id, [await png(), await png()]);
    const [a, b] = c.getProject(id)!.images;
    c.updateProjectImages(id, fd({ [`alt_${a.id}`]: 'Vista general', [`isort_${a.id}`]: '9', [`isort_${b.id}`]: '1' }));
    expect(c.getProject(id)!.images.map((i) => i.id)).toEqual([b.id, a.id]);
    expect(c.getProject(id)!.images[1].alt).toBe('Vista general');
    await c.deleteProjectImage(b.id);
    expect(c.getProject(id)!.images).toHaveLength(1);
  });
});

describe('testimonios y preguntas', () => {
  it('agrega, edita, oculta y elimina; ignora la fila nueva vacía', () => {
    c.saveTestimonials(fd({ quote_new: 'Muy buen servicio', author_new: 'Ana, Ñuñoa', pub_new: 'on' }));
    const t = c.listTestimonials(); expect(t).toHaveLength(1);
    c.saveTestimonials(fd({ [`quote_${t[0].id}`]: 'Cambiada', [`author_${t[0].id}`]: 'Ana', quote_new: '', author_new: '' }));
    expect(c.listTestimonials()[0]).toMatchObject({ quote: 'Cambiada', published: false });
    c.saveTestimonials(fd({ [`quote_${t[0].id}`]: 'x', [`author_${t[0].id}`]: 'y', [`del_${t[0].id}`]: 'on' }));
    expect(c.listTestimonials()).toHaveLength(0);
  });
  it('error por fila con el campo marcado y sin guardar nada', () => {
    try { c.saveFaq(fd({ q_new: 'Pregunta sin respuesta', a_new: '' })); throw new Error('no falló'); }
    catch (e) { expect((e as InstanceType<typeof c.FormError>).fields).toHaveProperty('a_new'); }
    expect(c.listFaq()).toHaveLength(0);
  });
});

describe('ajustes y analítica', () => {
  it('guarda horario y valida', () => {
    c.saveContact(fd({ hours: 'Lun a sáb · 10 a 19' }));
    expect(c.getSettings().contact_hours).toBe('Lun a sáb · 10 a 19');
    expect(() => c.saveContact(fd({ hours: '' }))).toThrow(c.FormError);
  });
  it('analítica: normaliza el dominio y rechaza dominios o URLs peligrosos', () => {
    c.saveAnalytics(fd({ enabled: 'on', domain: 'https://Fine.cl/', script_url: '' }));
    expect(c.getSettings()).toMatchObject({ analytics_enabled: '1', analytics_domain: 'fine.cl', analytics_script_url: 'https://plausible.io/js/script.js' });
    for (const bad of <Record<string, string>[]>[{ domain: 'x"><script>alert(1)</script>' }, { domain: 'fine.cl', script_url: 'http://plausible.io/js/script.js' }, { domain: 'fine.cl', script_url: 'javascript:alert(1)' }, { domain: 'fine.cl', script_url: 'https://user:p@evil.com/x.js' }, { domain: '' }]) {
      expect(() => c.saveAnalytics(fd({ enabled: 'on', ...bad }))).toThrow(c.FormError);
    }
  });
  it('la etiqueta solo sale en producción y con la analítica activa', () => {
    const on = { analytics_enabled: '1', analytics_domain: 'fine.cl', analytics_script_url: 'https://plausible.io/js/script.js' };
    expect(c.analyticsTag('production', on)).toEqual({ src: 'https://plausible.io/js/script.js', domain: 'fine.cl' });
    expect(c.analyticsTag('staging', on)).toBeNull();
    expect(c.analyticsTag('development', on)).toBeNull();
    expect(c.analyticsTag('production', { ...on, analytics_enabled: '0' })).toBeNull();
    expect(c.analyticsTag('production', { ...on, analytics_domain: 'a b' })).toBeNull();
  });
});
