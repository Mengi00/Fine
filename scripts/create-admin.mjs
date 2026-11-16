#!/usr/bin/env node
// Crea el usuario administrador (solo puede existir uno).
//   node scripts/create-admin.mjs correo@dominio.cl            -> genera una contraseña y la muestra una vez
//   echo "clave" | node scripts/create-admin.mjs correo@dominio.cl --password-stdin
import { hashPassword, generatePassword, passwordProblem } from '../src/lib/password.mjs';
import { openDb, parseArgs, readStdin } from './_db.mjs';

const { _: [emailRaw], flags } = parseArgs(process.argv.slice(2));
const email = (emailRaw ?? '').trim().toLowerCase();
if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
  console.error('Uso: node scripts/create-admin.mjs correo@dominio.cl [--password-stdin]');
  process.exit(1);
}

const db = openDb();
const existing = db.prepare('SELECT email FROM admin_user LIMIT 1').get();
if (existing) {
  console.error(`Ya existe un administrador (${existing.email}). Para cambiar su contraseña usa scripts/reset-password.mjs.`);
  process.exit(1);
}

const generated = !flags.has('password-stdin');
const password = generated ? generatePassword() : await readStdin();
const problem = passwordProblem(password);
if (problem) { console.error(problem); process.exit(1); }

db.prepare('INSERT INTO admin_user (email, password_hash, created_at) VALUES (?, ?, ?)').run(email, await hashPassword(password), Date.now());
console.log(`Administrador creado: ${email}`);
if (generated) {
  console.log(`Contraseña (se muestra una sola vez, guárdala en un gestor de contraseñas): ${password}`);
}
