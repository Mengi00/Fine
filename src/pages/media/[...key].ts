import type { APIRoute } from 'astro';
import { getStorage } from '../../lib/storage';

export const prerender = false;

/** Sirve solo las fotos de proyectos y del sitio (públicas). Los adjuntos de cotizaciones no pasan por aquí. */
export const GET: APIRoute = async ({ params }) => {
  const key = params.key ?? '';
  if (!/^(projects\/\d+|site)\/[A-Za-z0-9-]+\.(webp|svg)$/.test(key)) return new Response('No encontrado', { status: 404 });
  const f = await getStorage().get(key);
  if (!f) return new Response('No encontrado', { status: 404 });
  const svg = key.endsWith('.svg');
  return new Response(f.body as BodyInit, {
    headers: {
      'content-type': svg ? 'image/svg+xml' : 'image/webp', 'cache-control': 'public, max-age=31536000, immutable', 'x-content-type-options': 'nosniff',
      // Un SVG abierto directamente no puede ejecutar nada.
      ...(svg ? { 'content-security-policy': "default-src 'none'; style-src 'unsafe-inline'; sandbox" } : {}),
    },
  });
};
