import { defineConfig } from 'astro/config';
import node from '@astrojs/node';

export default defineConfig({
  output: 'server',
  adapter: node({ mode: 'standalone' }),
  server: { host: true },
  // Detrás de Cloudflare + Traefik la app ve http aunque el visitante use https, así que la
  // verificación de origen de Astro (que compara protocolo) rechazaría todo POST. La reemplaza
  // src/middleware.ts, que compara solo el host.
  security: { checkOrigin: false },
});
