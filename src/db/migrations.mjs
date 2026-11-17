// @ts-check
/**
 * Migraciones de SQLite, en orden. Se aplican según PRAGMA user_version.
 * Solo agregar al final; nunca editar una ya publicada.
 * Es .mjs plano para que lo usen tanto la app como los scripts de scripts/.
 * @type {string[]}
 */
export const migrations = [
  // 1 — respaldo de cotizaciones
  `CREATE TABLE quote_log (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    type TEXT NOT NULL,
    payload_json TEXT NOT NULL,
    budget TEXT,
    attachments_json TEXT NOT NULL DEFAULT '[]',
    email_status TEXT NOT NULL DEFAULT 'pending',
    email_error TEXT,
    created_at INTEGER NOT NULL,
    expires_at INTEGER NOT NULL
  );
  CREATE INDEX quote_log_expires_idx ON quote_log (expires_at);`,

  // 2 — panel: usuario, sesiones y contenido editable
  `CREATE TABLE admin_user (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    email TEXT NOT NULL UNIQUE,
    password_hash TEXT NOT NULL,
    created_at INTEGER NOT NULL
  );
  CREATE TABLE session (
    id TEXT PRIMARY KEY,
    user_id INTEGER NOT NULL REFERENCES admin_user(id) ON DELETE CASCADE,
    created_at INTEGER NOT NULL,
    expires_at INTEGER NOT NULL
  );
  CREATE INDEX session_user_idx ON session (user_id);
  CREATE INDEX session_expires_idx ON session (expires_at);

  CREATE TABLE project (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    slug TEXT NOT NULL UNIQUE,
    line TEXT NOT NULL CHECK (line IN ('retail','hogar')),
    title TEXT NOT NULL,
    meta TEXT NOT NULL DEFAULT '',
    description TEXT NOT NULL DEFAULT '',
    facts_json TEXT NOT NULL DEFAULT '[]',
    seo_title TEXT,
    seo_description TEXT,
    sort INTEGER NOT NULL DEFAULT 0,
    published INTEGER NOT NULL DEFAULT 1,
    created_at INTEGER NOT NULL,
    updated_at INTEGER NOT NULL
  );
  CREATE TABLE project_image (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    project_id INTEGER NOT NULL REFERENCES project(id) ON DELETE CASCADE,
    key TEXT NOT NULL,
    alt TEXT NOT NULL DEFAULT '',
    sort INTEGER NOT NULL DEFAULT 0
  );
  CREATE INDEX project_image_project_idx ON project_image (project_id);

  CREATE TABLE testimonial (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    quote TEXT NOT NULL,
    author TEXT NOT NULL,
    sort INTEGER NOT NULL DEFAULT 0,
    published INTEGER NOT NULL DEFAULT 1
  );
  CREATE TABLE faq (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    question TEXT NOT NULL,
    answer TEXT NOT NULL,
    sort INTEGER NOT NULL DEFAULT 0,
    published INTEGER NOT NULL DEFAULT 1
  );
  CREATE TABLE site_setting (
    key TEXT PRIMARY KEY,
    value TEXT NOT NULL
  );
  INSERT INTO site_setting (key, value) VALUES
    ('contact_hours', 'Lun a vie · 9:00 a 18:00'),
    ('analytics_enabled', '0'),
    ('analytics_domain', ''),
    ('analytics_script_url', 'https://plausible.io/js/script.js');`,

  // 3 — interruptor de etiquetas «de ejemplo» / «foto referencial» (se apaga al lanzar)
  `INSERT OR IGNORE INTO site_setting (key, value) VALUES ('example_labels', '1');`,
];

/** @param {import('better-sqlite3').Database} db */
export function migrate(db) {
  const current = /** @type {number} */ (db.pragma('user_version', { simple: true }));
  for (let v = current; v < migrations.length; v++) {
    db.transaction(() => {
      db.exec(migrations[v]);
      db.pragma(`user_version = ${v + 1}`);
    })();
  }
}
