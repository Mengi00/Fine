import { describe, expect, it } from 'vitest';
import Database from 'better-sqlite3';
import { migrate, migrations } from '../src/db/migrations.mjs';

describe('migración 4: tercera línea y destacados', () => {
  it('conserva proyectos, fotos y referencias al reconstruir la tabla', () => {
    const db = new Database(':memory:');
    db.pragma('foreign_keys = ON');
    // Estado de producción antes de esta versión: migraciones 1 a 3.
    const old = migrations.slice(0, 3);
    for (const [i, sql] of old.entries()) { db.exec(sql); db.pragma(`user_version = ${i + 1}`); }
    db.prepare("INSERT INTO project (slug,line,title,sort,published,created_at,updated_at) VALUES ('a','hogar','A',1,1,1,1),('b','retail','B',2,0,1,1)").run();
    db.prepare("INSERT INTO project_image (project_id,key,alt,sort) VALUES (1,'projects/1/x.webp','uno',0),(1,'projects/1/y.webp','dos',1),(2,'projects/2/z.webp','tres',0)").run();

    migrate(db);

    expect(db.pragma('foreign_keys', { simple: true })).toBe(1); // se restaura
    expect(db.pragma('user_version', { simple: true })).toBe(migrations.length);
    expect(db.prepare('SELECT slug,line,published,featured FROM project ORDER BY id').all()).toEqual([
      { slug: 'a', line: 'hogar', published: 1, featured: 0 }, { slug: 'b', line: 'retail', published: 0, featured: 0 },
    ]);
    expect(db.prepare('SELECT COUNT(*) n FROM project_image').get()).toEqual({ n: 3 });
    db.prepare("INSERT INTO project (slug,line,title,created_at,updated_at) VALUES ('g','graficas','G',1,1)").run();
    expect(() => db.prepare("INSERT INTO project (slug,line,title,created_at,updated_at) VALUES ('z','otra','Z',1,1)").run()).toThrow();
    // las fotos siguen ligadas: borrar el proyecto las borra
    db.prepare('DELETE FROM project WHERE id = 1').run();
    expect(db.prepare('SELECT COUNT(*) n FROM project_image').get()).toEqual({ n: 1 });
    expect(db.prepare('SELECT COUNT(*) n FROM site_image').get()).toEqual({ n: 0 });
  });
  it('en una base nueva corre todo de una vez y es idempotente', () => {
    const db = new Database(':memory:');
    migrate(db); migrate(db);
    expect(db.pragma('user_version', { simple: true })).toBe(migrations.length);
  });
});
