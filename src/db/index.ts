import Database from 'better-sqlite3';
import { drizzle } from 'drizzle-orm/better-sqlite3';
import { mkdirSync } from 'node:fs';
import { dirname } from 'node:path';
import { env } from '../lib/env';
import { migrate } from './migrations.mjs';
import * as schema from './schema';

let cached: { sqlite: Database.Database; db: ReturnType<typeof drizzle<typeof schema>> } | null = null;

export function getDb(path = env.databasePath) {
  if (cached) return cached.db;
  if (path !== ':memory:') mkdirSync(dirname(path), { recursive: true });
  const sqlite = new Database(path);
  sqlite.pragma('journal_mode = WAL');
  sqlite.pragma('foreign_keys = ON');
  migrate(sqlite);
  cached = { sqlite, db: drizzle(sqlite, { schema }) };
  return cached.db;
}

export { schema };
