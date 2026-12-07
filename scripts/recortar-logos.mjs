#!/usr/bin/env node
// Quita el margen vacío de los logos de marcas ya subidos, para que llenen su celda en la franja.
// Los logos nuevos ya se recortan al subirlos; este script es para los que se cargaron antes.
//   node scripts/recortar-logos.mjs        -> muestra qué haría, sin tocar nada
//   node scripts/recortar-logos.mjs --si   -> guarda cada logo recortado con un nombre nuevo y apunta la base a él
//                                           (nombre nuevo porque /uploads se sirve con caché immutable; el archivo viejo queda en disco)
// Solo disco local (UPLOAD_DIR). Los SVG se dejan como están.
import { randomUUID } from 'node:crypto';
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import sharp from 'sharp';
import { openDb, parseArgs } from './_db.mjs';

const { flags } = parseArgs(process.argv.slice(2));
if (process.env.S3_ENDPOINT) {
  console.error('Hay R2/S3 configurado: este script solo trabaja en disco local.');
  process.exit(1);
}
const write = flags.has('si');
const uploadDir = resolve(process.env.UPLOAD_DIR ?? './data/uploads');
const db = openDb();
const rows = db.prepare("SELECT id, key, alt FROM site_image WHERE slot = 'brand' ORDER BY sort").all();
const setKey = db.prepare('UPDATE site_image SET key = ? WHERE id = ?');

let done = 0;
for (const { id, key, alt } of rows) {
  const file = join(uploadDir, key);
  if (!key.endsWith('.webp') || !existsSync(file)) { console.log(`- ${alt}: se salta (${key.endsWith('.svg') ? 'SVG' : 'no está en disco'})`); continue; }
  const input = readFileSync(file);
  const before = await sharp(input).metadata();
  let out;
  try {
    out = await sharp(input).trim({ threshold: 12 }).webp({ quality: 90 }).toBuffer({ resolveWithObject: true });
  } catch {
    console.log(`- ${alt}: sin margen que recortar`);
    continue;
  }
  const { width, height } = out.info;
  if (width === before.width && height === before.height) { console.log(`- ${alt}: sin margen que recortar`); continue; }
  console.log(`- ${alt}: ${before.width}×${before.height} → ${width}×${height}`);
  if (write) {
    const next = `site/${randomUUID()}.webp`;
    writeFileSync(join(uploadDir, next), out.data);
    setKey.run(next, id);
    done++;
  }
}
console.log(write ? `Recortados ${done} logo(s).` : 'Nada se modificó. Corre con --si para aplicar.');
