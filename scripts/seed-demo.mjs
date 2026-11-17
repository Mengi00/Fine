#!/usr/bin/env node
// Carga contenido de demostración (proyectos con fotos, testimonios, preguntas y ajustes).
//   node scripts/seed-demo.mjs            -> solo si la base no tiene proyectos
//   node scripts/seed-demo.mjs --append   -> suma el contenido demo sin borrar lo existente (falla si un slug ya existe)
//   node scripts/seed-demo.mjs --force    -> borra proyectos, testimonios y preguntas y vuelve a cargar
// Las fotos se guardan en UPLOAD_DIR (disco local). Con R2 configurado no corre: sube las fotos desde el panel.
import { randomUUID } from 'node:crypto';
import { existsSync, mkdirSync, rmSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import sharp from 'sharp';
import { openDb, parseArgs } from './_db.mjs';
import { faq, projects, settings, testimonials } from './seed/data.mjs';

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
  db.exec('DELETE FROM project; DELETE FROM testimonial; DELETE FROM faq;'); // project_image cae por cascada
  rmSync(join(uploadDir, 'projects'), { recursive: true, force: true });
}

const now = Date.now();
const insProject = db.prepare('INSERT INTO project (slug,line,title,meta,description,facts_json,seo_title,seo_description,sort,published,created_at,updated_at) VALUES (?,?,?,?,?,?,?,?,?,?,?,?)');
const insImage = db.prepare('INSERT INTO project_image (project_id,key,alt,sort) VALUES (?,?,?,?)');

let photos = 0;
for (const p of projects) {
  const id = insProject.run(p.slug, p.line, p.title, p.meta, p.description, JSON.stringify(p.facts), p.seoTitle, p.seoDescription, p.sort, p.published ? 1 : 0, now, now).lastInsertRowid;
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
const insT = db.prepare('INSERT INTO testimonial (quote,author,sort,published) VALUES (?,?,?,?)');
for (const t of testimonials) insT.run(t.quote, t.author, t.sort, t.published ? 1 : 0);
const insF = db.prepare('INSERT INTO faq (question,answer,sort,published) VALUES (?,?,?,1)');
for (const f of faq) insF.run(f.question, f.answer, f.sort);
const upsert = db.prepare('INSERT INTO site_setting (key,value) VALUES (?,?) ON CONFLICT(key) DO UPDATE SET value=excluded.value');
for (const [k, v] of Object.entries(settings)) upsert.run(k, v);

console.log(`Cargado: ${projects.length} proyectos (${projects.filter((p) => !p.published).length} oculto), ${photos} fotos, ${testimonials.length} testimonios, ${faq.length} preguntas y ${Object.keys(settings).length} ajustes.`);
