import { listPublicProjects } from '../lib/public';
export const prerender = false;
export const GET = ({ url }: { url: URL }) => {
  const site = (process.env.SITE_URL ?? url.origin).replace(/\/$/, '');
  const paths = ['/', '/proyectos', '/cotizar', '/privacidad', ...listPublicProjects().map((p) => `/proyectos/${p.slug}`)];
  const xml = `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${paths.map((p) => `  <url><loc>${site}${p}</loc></url>`).join('\n')}\n</urlset>\n`;
  return new Response(xml, { headers: { 'content-type': 'application/xml; charset=utf-8' } });
};
