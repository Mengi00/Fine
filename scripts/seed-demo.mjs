#!/usr/bin/env node
// Carga contenido de demostración (proyectos con fotos, testimonios, preguntas y ajustes).
//   node scripts/seed-demo.mjs            -> solo si la base no tiene proyectos
//   node scripts/seed-demo.mjs --append   -> suma el contenido demo sin borrar lo existente (los proyectos que ya existen se saltan)
//   node scripts/seed-demo.mjs --force    -> borra proyectos, testimonios y preguntas y vuelve a cargar
// Las fotos se guardan en UPLOAD_DIR (disco local). Con R2 configurado no corre: sube las fotos desde el panel.
import { randomUUID } from 'node:crypto';
import { existsSync, mkdirSync, rmSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import sharp from 'sharp';
import { openDb, parseArgs } from './_db.mjs';
import { brands, faq, featuredSlugs, projects, settings, siteImages, testimonials } from './seed/data.mjs';

const { flags } = parseArgs(process.argv.slice(2));
if (process.env.S3_ENDPOINT) {
  console.error('Hay R2/S3 configurado: este script solo escribe en disco local. Sube las fotos desde el panel.');
  process.exit(1);
}

const here = dirname(fileURLToPath(import.meta.url));
const uploadDir = resolve(process.env.UPLOAD_DIR ?? './data/uploads');
const db = openDb();

const have = db.prepare('SELECT COUNT(*) c FROM project').get().c;
if (have > 0 && !flags.has('force') && !flags.has('append')) {
  console.error(`La base ya tiene ${have} proyecto(s). Usa --append para sumar el contenido demo sin borrar nada, o --force para reemplazarlo todo.`);
  process.exit(1);
}
if (flags.has('force')) {
  db.exec('DELETE FROM project; DELETE FROM testimonial; DELETE FROM faq; DELETE FROM site_image;'); // project_image cae por cascada
  rmSync(join(uploadDir, 'projects'), { recursive: true, force: true });
  rmSync(join(uploadDir, 'site'), { recursive: true, force: true });
}

const now = Date.now();
const insProject = db.prepare('INSERT INTO project (slug,line,title,meta,description,facts_json,seo_title,seo_description,sort,published,created_at,updated_at,featured) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?)');
const insImage = db.prepare('INSERT INTO project_image (project_id,key,alt,sort) VALUES (?,?,?,?)');

let photos = 0;
const exists = db.prepare('SELECT id FROM project WHERE slug = ?');
const setFeat = db.prepare('UPDATE project SET featured = 1 WHERE id = ?');
for (const p of projects) {
  const dup = exists.get(p.slug);
  if (dup && flags.has('append')) { if (featuredSlugs.includes(p.slug)) setFeat.run(dup.id); continue; } // ya estaba: solo se marca destacado
  const id = insProject.run(p.slug, p.line, p.title, p.meta, p.description, JSON.stringify(p.facts), p.seoTitle, p.seoDescription, p.sort, p.published ? 1 : 0, now, now, featuredSlugs.includes(p.slug) ? 1 : 0).lastInsertRowid;
  let order = 0;
  for (const [file, alt] of p.images) {
    const src = join(here, 'seed', 'img', `${file}.jpg`);
    if (!existsSync(src)) throw new Error(`Falta la foto ${src}`);
    const data = await sharp(src).rotate().resize({ width: 1800, withoutEnlargement: true }).webp({ quality: 80 }).toBuffer();
    const key = `projects/${id}/${randomUUID()}.webp`;
    mkdirSync(dirname(join(uploadDir, key)), { recursive: true });
    writeFileSync(join(uploadDir, key), data);
    insImage.run(id, key, alt, order++);
    photos++;
  }
}
// Fotos del sitio y logos de marcas: solo en las casillas que estén vacías (no pisa lo que ya subió el cliente).
mkdirSync(join(uploadDir, 'site'), { recursive: true });
const insSite = db.prepare('INSERT INTO site_image (slot,key,alt,sort) VALUES (?,?,?,?)');
const filled = new Set(db.prepare('SELECT DISTINCT slot FROM site_image').all().map((r) => r.slot));
let sitePhotos = 0;
for (const [slot, files] of Object.entries(siteImages)) {
  if (filled.has(slot)) continue;
  let order = 0;
  for (const file of files) {
    const data = await sharp(join(here, 'seed', 'img', `${file}.jpg`)).rotate().resize({ width: 2400, withoutEnlargement: true }).webp({ quality: 80 }).toBuffer();
    const key = `site/${randomUUID()}.webp`;
    writeFileSync(join(uploadDir, key), data);
    insSite.run(slot, key, '', order++); sitePhotos++;
  }
}
if (!filled.has('brand')) {
  brands.forEach((name, i) => {
    const esc = name.toUpperCase().replace(/&/g, '&amp;');
    // caja ajustada al texto, sin aire: el CSS de la franja decide el tamaño final
    const w = Math.max(200, name.length * 30 + 10);
    const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${w} 44"><text x="${w / 2}" y="35" text-anchor="middle" font-family="Arial, Helvetica, sans-serif" font-weight="700" font-size="36" letter-spacing="2" fill="#222">${esc}</text></svg>`;
    const key = `site/${randomUUID()}.svg`;
    writeFileSync(join(uploadDir, key), svg);
    insSite.run('brand', key, name, i); sitePhotos++;
  });
}
const insT = db.prepare('INSERT INTO testimonial (quote,author,sort,published) VALUES (?,?,?,?)');
const append = flags.has('append');
const count = (t) => db.prepare(`SELECT COUNT(*) c FROM ${t}`).get().c;
for (const t of (append && count('testimonial') ? [] : testimonials)) insT.run(t.quote, t.author, t.sort, t.published ? 1 : 0);
const insF = db.prepare('INSERT INTO faq (question,answer,sort,published) VALUES (?,?,?,1)');
for (const f of (append && count('faq') ? [] : faq)) insF.run(f.question, f.answer, f.sort);
const upsert = db.prepare(`INSERT INTO site_setting (key,value) VALUES (?,?) ON CONFLICT(key) DO ${append ? 'NOTHING' : 'UPDATE SET value=excluded.value'}`);
for (const [k, v] of Object.entries(settings)) upsert.run(k, v);

console.log(`Cargado: ${projects.length} proyectos (${projects.filter((p) => !p.published).length} oculto), ${photos} fotos de proyectos, ${sitePhotos} fotos del sitio, ${testimonials.length} testimonios, ${faq.length} preguntas y ${Object.keys(settings).length} ajustes.`);
