/** Origen válido: el host del encabezado Origin (o Referer) coincide con el host de la petición. Ignora el protocolo, porque detrás de Cloudflare y Traefik la app ve http aunque el visitante use https. */
export function sameOrigin(h: { origin: string | null; referer: string | null; host: string | null; forwardedHost: string | null }): boolean {
  const source = h.origin ?? h.referer;
  if (!source) return false;
  const host = h.forwardedHost?.split(',')[0].trim() || h.host;
  if (!host) return false;
  try { return new URL(source).host === host; } catch { return false; }
}

const SAFE = new Set(['GET', 'HEAD', 'OPTIONS']);
export const needsOriginCheck = (method: string) => !SAFE.has(method.toUpperCase());
