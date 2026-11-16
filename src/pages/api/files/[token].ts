import type { APIRoute } from 'astro';
import { getStorage } from '../../../lib/storage';
import { verifyFileToken } from '../../../lib/token';

export const prerender = false;

const MIME_BY_EXT: Record<string, string> = { jpg: 'image/jpeg', png: 'image/png', webp: 'image/webp', gif: 'image/gif', pdf: 'application/pdf' };

export const GET: APIRoute = async ({ params }) => {
  const t = verifyFileToken(params.token ?? '');
  if (!t) return new Response('No encontrado', { status: 404 });
  const f = await getStorage().get(t.k);
  if (!f) return new Response('No encontrado', { status: 404 });
  const mime = MIME_BY_EXT[t.k.split('.').pop() ?? ''] ?? 'application/octet-stream';
  const name = encodeURIComponent(t.n);
  return new Response(f.body as BodyInit, {
    headers: {
      'content-type': mime,
      'content-disposition': `attachment; filename*=UTF-8''${name}`,
      'x-content-type-options': 'nosniff',
      'cache-control': 'private, no-store',
      'x-robots-tag': 'noindex',
    },
  });
};
