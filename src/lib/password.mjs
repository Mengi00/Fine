// @ts-check
import { hash, verify } from '@node-rs/argon2';
import { randomBytes } from 'node:crypto';

export const MIN_PASSWORD_LENGTH = 12;

/** Argon2id con los parámetros por defecto de @node-rs/argon2 (OWASP: m=19 MiB, t=2, p=1). */
export const hashPassword = (/** @type {string} */ pw) => hash(pw);

export async function verifyPassword(/** @type {string} */ stored, /** @type {string} */ pw) {
  try { return await verify(stored, pw); } catch { return false; }
}

/** Contraseña aleatoria legible (sin caracteres ambiguos), 20 caracteres. */
export function generatePassword(length = 20) {
  const alphabet = 'abcdefghijkmnpqrstuvwxyzABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  const bytes = randomBytes(length);
  let out = '';
  for (let i = 0; i < length; i++) out += alphabet[bytes[i] % alphabet.length];
  return out;
}

/** @returns {string | null} mensaje de error o null si es válida */
export function passwordProblem(/** @type {string} */ pw) {
  if (pw.length < MIN_PASSWORD_LENGTH) return `La contraseña debe tener al menos ${MIN_PASSWORD_LENGTH} caracteres.`;
  if (pw.length > 200) return 'La contraseña es demasiado larga.';
  return null;
}
