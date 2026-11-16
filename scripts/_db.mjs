// Utilidades compartidas por los scripts de administración (Node plano, sin build).
import Database from 'better-sqlite3';
import { mkdirSync } from 'node:fs';
import { dirname } from 'node:path';
import { migrate } from '../src/db/migrations.mjs';

export function openDb() {
  const path = process.env.DATABASE_PATH ?? './data/fine.db';
  if (path !== ':memory:') mkdirSync(dirname(path), { recursive: true });
  const db = new Database(path);
  db.pragma('journal_mode = WAL');
  db.pragma('foreign_keys = ON');
  migrate(db);
  return db;
}

export function parseArgs(argv) {
  const out = { _: [], flags: new Set() };
  for (const a of argv) a.startsWith('--') ? out.flags.add(a.slice(2)) : out._.push(a);
  return out;
}

/** Lee una contraseña de stdin (para --password-stdin). */
export async function readStdin() {
  let s = '';
  for await (const c of process.stdin) s += c;
  return s.replace(/\r?\n$/, '');
}
