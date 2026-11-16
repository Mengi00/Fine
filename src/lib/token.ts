import { createHmac, timingSafeEqual } from 'node:crypto';
import { env } from './env';

const b64 = (b: Buffer) => b.toString('base64url');

/** Token firmado: <payload>.<firma>. payload = { k: clave del archivo, n: nombre, e: expira (s) } */
export function signFileToken(p: { k: string; n: string; e: number }, secret = env.appSecret): string {
  const payload = b64(Buffer.from(JSON.stringify(p)));
  const sig = b64(createHmac('sha256', secret).update(payload).digest());
  return `${payload}.${sig}`;
}

export function verifyFileToken(token: string, now = Date.now(), secret = env.appSecret): { k: string; n: string; e: number } | null {
  const [payload, sig] = token.split('.');
  if (!payload || !sig) return null;
  const expected = createHmac('sha256', secret).update(payload).digest();
  let given: Buffer;
  try { given = Buffer.from(sig, 'base64url'); } catch { return null; }
  if (given.length !== expected.length || !timingSafeEqual(given, expected)) return null;
  try {
    const p = JSON.parse(Buffer.from(payload, 'base64url').toString());
    if (typeof p.k !== 'string' || typeof p.n !== 'string' || typeof p.e !== 'number') return null;
    if (p.e * 1000 < now) return null;
    return p;
  } catch { return null; }
}
