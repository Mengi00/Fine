#!/usr/bin/env node
// Cambia la contraseña del administrador y cierra todas sus sesiones.
//   node scripts/reset-password.mjs                      -> genera una nueva y la muestra una vez
//   echo "clave" | node scripts/reset-password.mjs --password-stdin
import { hashPassword, generatePassword, passwordProblem } from '../src/lib/password.mjs';
import { openDb, parseArgs, readStdin } from './_db.mjs';

const { flags } = parseArgs(process.argv.slice(2));
const db = openDb();
const user = db.prepare('SELECT id, email FROM admin_user LIMIT 1').get();
if (!user) { console.error('No hay administrador. Créalo con scripts/create-admin.mjs.'); process.exit(1); }

const generated = !flags.has('password-stdin');
const password = generated ? generatePassword() : await readStdin();
const problem = passwordProblem(password);
if (problem) { console.error(problem); process.exit(1); }

const hash = await hashPassword(password);
db.transaction(() => {
  db.prepare('UPDATE admin_user SET password_hash = ? WHERE id = ?').run(hash, user.id);
  db.prepare('DELETE FROM session WHERE user_id = ?').run(user.id);
})();
console.log(`Contraseña actualizada para ${user.email}. Se cerraron todas sus sesiones.`);
if (generated) console.log(`Nueva contraseña (se muestra una sola vez, guárdala en un gestor de contraseñas): ${password}`);
