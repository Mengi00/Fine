export const prerender = false;
export const GET = ({ url }: { url: URL }) => {
  const site = (process.env.SITE_URL ?? url.origin).replace(/\/$/, '');
  const body = process.env.APP_ENV === 'staging'
    ? 'User-agent: *\nDisallow: /\n'
    : `User-agent: *\nAllow: /\nDisallow: /admin\n\nSitemap: ${site}/sitemap.xml\n`;
  return new Response(body, { headers: { 'content-type': 'text/plain; charset=utf-8' } });
};
