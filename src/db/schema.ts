import { sqliteTable, integer, text } from 'drizzle-orm/sqlite-core';

/** Respaldo de cada solicitud de cotización (no hay pantalla en el panel). */
export const quoteLog = sqliteTable('quote_log', {
  id: integer('id').primaryKey({ autoIncrement: true }),
  type: text('type', { enum: ['retail', 'hogar', 'contacto'] }).notNull(), // retail/hogar: formulario anterior
  payloadJson: text('payload_json').notNull(),
  budget: text('budget'),
  attachmentsJson: text('attachments_json').notNull().default('[]'),
  emailStatus: text('email_status', { enum: ['pending', 'sent', 'failed'] }).notNull().default('pending'),
  emailError: text('email_error'),
  createdAt: integer('created_at').notNull(),
  expiresAt: integer('expires_at').notNull(),
});

export const adminUser = sqliteTable('admin_user', {
  id: integer('id').primaryKey({ autoIncrement: true }),
  email: text('email').notNull().unique(),
  passwordHash: text('password_hash').notNull(),
  createdAt: integer('created_at').notNull(),
});

/** id = SHA-256 del token de la cookie (el token en claro nunca se guarda). */
export const session = sqliteTable('session', {
  id: text('id').primaryKey(),
  userId: integer('user_id').notNull().references(() => adminUser.id, { onDelete: 'cascade' }),
  createdAt: integer('created_at').notNull(),
  expiresAt: integer('expires_at').notNull(),
});

export const project = sqliteTable('project', {
  id: integer('id').primaryKey({ autoIncrement: true }),
  slug: text('slug').notNull().unique(),
  line: text('line', { enum: ['retail', 'hogar', 'graficas'] }).notNull(),
  title: text('title').notNull(),
  meta: text('meta').notNull().default(''),
  place: text('place').notNull().default(''),
  description: text('description').notNull().default(''),
  factsJson: text('facts_json').notNull().default('[]'),
  seoTitle: text('seo_title'),
  seoDescription: text('seo_description'),
  sort: integer('sort').notNull().default(0),
  published: integer('published', { mode: 'boolean' }).notNull().default(true),
  createdAt: integer('created_at').notNull(),
  updatedAt: integer('updated_at').notNull(),
  featured: integer('featured', { mode: 'boolean' }).notNull().default(false),
});

export const projectImage = sqliteTable('project_image', {
  id: integer('id').primaryKey({ autoIncrement: true }),
  projectId: integer('project_id').notNull().references(() => project.id, { onDelete: 'cascade' }),
  key: text('key').notNull(),
  alt: text('alt').notNull().default(''),
  sort: integer('sort').notNull().default(0),
  /** Si la foto puede salir en el mix de proyectos de la portada. */
  inMix: integer('in_mix', { mode: 'boolean' }).notNull().default(true),
});

export const testimonial = sqliteTable('testimonial', {
  id: integer('id').primaryKey({ autoIncrement: true }),
  quote: text('quote').notNull(),
  author: text('author').notNull(),
  sort: integer('sort').notNull().default(0),
  published: integer('published', { mode: 'boolean' }).notNull().default(true),
});

export const faq = sqliteTable('faq', {
  id: integer('id').primaryKey({ autoIncrement: true }),
  question: text('question').notNull(),
  answer: text('answer').notNull(),
  sort: integer('sort').notNull().default(0),
  published: integer('published', { mode: 'boolean' }).notNull().default(true),
});

export const siteSetting = sqliteTable('site_setting', {
  key: text('key').primaryKey(),
  value: text('value').notNull(),
});

/** Fotos del sitio por casilla: logo, tile_retail, tile_hogar, tile_graficas, wide (una cada una); hero, taller y brand (listas). */
export const siteImage = sqliteTable('site_image', {
  id: integer('id').primaryKey({ autoIncrement: true }),
  slot: text('slot').notNull(),
  key: text('key').notNull(),
  alt: text('alt').notNull().default(''),
  sort: integer('sort').notNull().default(0),
});
