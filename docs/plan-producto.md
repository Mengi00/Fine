# Fine — Plan de producto (borrador para aprobación)

Estado: **sin código escrito**. No se implementa nada hasta aprobar este plan.

## 1. Decisiones de stack

| Capa | Decisión |
|---|---|
| Framework | Astro SSR, `@astrojs/node` (standalone), un solo app: sitio público + `/admin` |
| Lenguaje | TypeScript |
| BD | SQLite (`better-sqlite3`) + Drizzle ORM, archivo en volumen persistente |
| Respaldo BD | Litestream hacia el bucket S3 (R2). Alternativa: cron con `sqlite3 .backup` |
| Fotos | Cloudflare R2 (S3 compatible), subida prefirmada, optimización con `sharp` a WebP/AVIF |
| Auth | Un usuario admin, email + contraseña (Argon2), sesión en cookie `httpOnly`, rate limit en login |
| Email | Resend, dominio de Fine verificado (SPF + DKIM) |
| Validación | Zod en servidor |
| Despliegue | Dokploy en VPS `wnd`, 1 réplica (SQLite no admite varias escritoras) |
| Diseño | `design/tokens/tokens.css` importado de verdad; fuente Archivo autoalojada |

## 2. Alcance del panel `/admin`

Editable por el cliente:
- Proyectos (título, línea Retail/Hogar, meta, descripción, cifras, fotos, orden, publicado/oculto)
- Testimonios (cita, autor, publicado/oculto)
- Preguntas frecuentes (pregunta, respuesta, orden)
- Textos de contacto (correo, teléfono, horario)

Queda en código (cambia con deploy): hero, 7 pasos, tabla "Lo que firmamos", beneficios, banners.

Fuera de alcance: gestión de cotizaciones en el panel, multiusuario, tienda en línea.

## 3. Cotizaciones

1. El formulario valida con Zod: nombre obligatorio y al menos correo o teléfono; empresa y «qué necesitas» opcionales (desde dic-2026; antes: correo obligatorio y campos según Retail/Hogar).
2. Defensas: honeypot, rate limit por IP, tamaño máximo de campos.
3. Se inserta en tabla `quote_log` (respaldo, sin pantalla en el panel).
4. Se envía el email por Resend al equipo de ventas, con `reply-to` del cliente.
5. Si el email falla, el usuario ve error (no "recibida" falso). El registro queda marcado `email_status = failed`.

## 4. Modelo de datos (SQLite)

- `admin_user(id, email, password_hash, created_at)`
- `session(id, user_id, expires_at)`
- `project(id, line, title, meta, description, facts_json, sort, published, created_at, updated_at)`
- `project_image(id, project_id, key, alt, sort)`
- `testimonial(id, quote, author, published, sort)`
- `faq(id, question, answer, sort, published)`
- `site_setting(key, value)` — contacto
- `quote_log(id, type, payload_json, email_status, created_at)`

## 5. Estructura de carpetas

```
Fine/
  design/                 (existente, fuente de verdad visual)
  docs/plan-producto.md
  src/
    pages/ (index.astro, api/quote.ts, admin/*)
    components/           (Hero, Benefits, Banner, Steps, Projects, Ledger, Quotes, Faq, QuoteForm, Footer)
    layouts/
    db/ (schema.ts, migrations/)
    lib/ (auth.ts, s3.ts, mail.ts, images.ts)
    styles/ (importa tokens.css)
  scripts/ (create-admin.ts, reset-password.ts)
  Dockerfile
```

## 6. Fases

0. **Base:** proyecto Astro, tokens, fuente autoalojada, Dockerfile, repo y CI (build + typecheck).
1. **Sitio público estático** con contenido de ejemplo en código: todos los bloques de DESIGN.md. Incluye correcciones de accesibilidad (pausa de carrusel, `aria-describedby` en errores, tabs con `aria-controls`, "Foto referencial" visible en móvil, contraste de foco en footer) y SEO base (meta, favicon, skip-link).
2. **Formulario:** endpoint, Zod, Resend, `quote_log`, anti-spam, estados de error.
3. **BD y auth:** Drizzle, migraciones, script de admin, login con rate limit.
4. **Panel CRUD:** proyectos con subida de fotos a R2, testimonios, FAQ, contacto.
5. **Sitio lee de la BD** (proyectos, testimonios, FAQ, contacto) con caché corta.
6. **Despliegue en Dokploy:** volumen, variables de entorno, Litestream, dominio, prueba de restauración del respaldo.
7. **Pre-lanzamiento:** reemplazar fotos y datos marcados `.ex`, definir políticas reales de la tabla de compromisos, revisión de rendimiento y accesibilidad.

## 7. Riesgos y mitigaciones

- Pérdida de datos SQLite → Litestream + prueba de restauración en fase 6.
- Email perdido o en spam → `quote_log` como respaldo; verificar SPF/DKIM.
- Admin único sin contraseña → `scripts/reset-password.ts` ejecutado en el servidor.
- Compromisos con cifras (descuento por atraso, garantía) → decisión del negocio antes de publicar.
- Fotos en escala de grises ocultan el producto real → decidir antes de la fotografía propia.

## 8. Pendientes del cliente

- Dominio y acceso DNS para Resend y el sitio
- Correo(s) destino de ventas
- Bucket R2 (cuenta y credenciales; irán como variables en Dokploy, nunca en el repo)
- Políticas reales, fotos propias, testimonios reales

## 9. Decisiones de producto (entrevista)

| Tema | Decisión |
|---|---|
| Fotos | Proyectos en color; hero y banners en escala de grises. Se actualiza DESIGN.md (`grayscale` solo en hero, banners y contacto) |
| Compromisos | Se publican **sin cifras**: sin porcentajes, años ni plazos en horas. La tabla "Lo que firmamos" pasa a compromisos cualitativos |
| Idioma | Solo español de Chile |
| Contacto | Solo el formulario (sin WhatsApp, teléfono clicable ni mapa). Correo visible solo como texto de contacto |
| Logo | Definitivo, lo entrega el cliente (SVG). Hasta recibirlo, el wordmark Archivo es provisorio |
| 7 pasos | Base de trabajo; el cliente los corrige antes de publicar |
| Formulario | ~~Se agrega presupuesto aproximado y adjuntos~~ → dic-2026: formulario corto en un modal (nombre, empresa, correo, teléfono, qué necesitas); sin presupuesto ni adjuntos |
| Adjuntos | Retirados del formulario en dic-2026 (la purga sigue cubriendo los existentes). Antes: máx. 3 archivos, 5 MB c/u, solo imágenes y PDF. Bucket R2 privado, enlaces en el email, borrado a los 6 meses |
| Retención | `quote_log` y adjuntos: 6 meses, borrado automático |
| SEO | Página propia por proyecto (`/proyectos/[slug]`), sitemap, datos estructurados |
| Analítica | Plausible, sin cookies ni banner, configurable desde el panel |
| Panel | Debe estar en el lanzamiento (sin segunda entrega) |
| Ambientes | Producción y staging en Dokploy |
| Cuentas | Dominio, R2, Resend y hosting a nombre de Why Not Digital, cobrados al cliente |
| Plazo | Menos de 1 mes |

### Cambios al plan por estas decisiones

- **Modelo de datos:** `project` suma `slug` único y campos SEO (`seo_title`, `seo_description`); `quote_log` suma `budget`, `attachments_json` y `expires_at`.
- **Adjuntos:** subida con validación en servidor de tipo real (magic bytes), tamaño y cantidad. Clave en R2 bajo prefijo `quotes/` con regla de ciclo de vida a 6 meses. Los enlaces prefirmados de S3/R2 duran 7 días como máximo, así que el email lleva un enlace propio `/api/files/<token>` (token firmado con HMAC, vence a los 6 meses) que genera la descarga al momento.
- **Purga:** tarea programada diaria que borra `quote_log` vencidos.
- **Privacidad:** página de política de privacidad (qué se guarda, para qué, 6 meses, contacto para borrar). El formulario enlaza a ella.
- **Staging:** segundo servicio en Dokploy con su propia BD, bucket de prueba y Resend en modo prueba; `noindex` obligatorio.
- **Cuentas:** credenciales a nombre de Why Not Digital; documentar el traspaso al cliente por si el contrato termina.

### Ronda 4: panel en el lanzamiento y analítica

- **Panel en el lanzamiento:** no hay entrega en dos partes. Las fases 4 y 5 entran antes de publicar.
- **Analítica: Plausible**, configurable desde el panel. Nueva sección `/admin/analitica` con: activada sí/no, dominio del sitio (`data-domain`), URL del script (Plausible Cloud por defecto, o instancia propia) y enlace al panel de Plausible. Se guarda en `site_setting` (`analytics_enabled`, `analytics_domain`, `analytics_script_url`).
- **Seguridad de esa configuración:** el layout inyecta solo la etiqueta `<script defer data-domain=… src=…>` armada por el servidor. El panel no acepta HTML ni JS libre; el dominio y la URL se validan (hostname válido, `https`) y se escapan.
- **Staging:** analítica siempre desactivada, sin importar la configuración.
- **Alcance del panel actualizado:** proyectos (con slug y SEO), testimonios, FAQ, textos de contacto, **analítica**, y cambio de contraseña del admin.

### Ronda 5: operación

- **Seguimiento:** ventas responde desde el correo, sin sistema de seguimiento ni respuesta automática al cliente.
- **Soporte:** Why Not Digital con plan mensual de mantención (errores, actualizaciones, monitoreo de email y respaldo). Implica una alerta si falla Litestream o el envío de email.
- **Dominio:** propio de Fine, ya comprado. Falta el nombre exacto y acceso DNS.
- **Aprobaciones:** fases 0 a 3 juntas, luego 4 a 7.
- **Repo y CI:** GitHub privado en la cuenta de Why Not Digital, CI de build y typecheck.

### Riesgo de plazo

Menos de 1 mes con el panel incluido es muy ajustado: panel CRUD con subida a R2, adjuntos de cotización, páginas por proyecto, Litestream y staging. No hay corte por entregas, así que el plazo depende de dos cosas:
- El cliente entrega logo, fotos y textos en la primera semana.
- Si algo se atrasa, se recorta alcance dentro del panel, no el panel completo. Orden de corte propuesto: (1) campos SEO por proyecto, (2) cambio de contraseña desde el panel (queda el script), (3) reordenar con arrastrar y soltar (queda con campo numérico).

Propuesta de orden de trabajo para el mes: semana 1 fases 0 y 1; semana 2 fases 2 y 3; semana 3 fases 4 y 5; semana 4 fase 6 y 7 con staging y revisión del cliente.

## 10. Estado de las fases

- **Fase 0 y 1:** hechas y commiteadas (`7e7b75a`).
- **Fase 2 (formulario):** hecha con servicios simulados; pendiente probar con Resend y R2 reales.
  - Sin `RESEND_API_KEY` los correos se guardan en `data/outbox/`; sin `S3_*` los adjuntos van a `data/uploads/`. En `APP_ENV=production` ambos fallan en vez de simularse.
  - Retención: 180 días (`RETENTION_DAYS`), purga al arrancar y cada 24 h.
  - Migraciones de SQLite a mano en `src/db/migrations.mjs` (`PRAGMA user_version`); `drizzle-kit` quedó fuera porque su `esbuild` falla al instalar en esta máquina. Drizzle ORM se usa solo para consultas.
- **Fase 3 (base de datos y login):** hecha.
  - Migración 2: `admin_user`, `session`, `project`, `project_image`, `testimonial`, `faq`, `site_setting` (con valores iniciales de contacto y analítica).
  - Sesiones: token aleatorio en cookie `httpOnly`, `SameSite=Strict`, `Secure` con https; en BD solo se guarda su SHA-256. Duran 7 días y se renuevan a mitad de plazo.
  - Login: Argon2id, mensaje único para correo o clave erróneos, límite de 5 intentos por correo y 10 por IP cada 15 minutos.
  - Middleware: protege `/admin/*` y `/api/admin/*` (redirige o responde 401) y agrega cabeceras de seguridad.
  - Scripts en el contenedor: `node scripts/create-admin.mjs correo` (genera y muestra la clave una vez) y `node scripts/reset-password.mjs` (cierra todas las sesiones). Solo puede existir un administrador.
  - En producción `SITE_URL` debe ser https para que la cookie salga `Secure`. El límite por IP confía en `x-forwarded-for` del proxy de Dokploy.
- **Fase 4 (panel):** hecha, sin commit.
  - `/admin/proyectos` (alta, edición, fotos, cifras, SEO, publicar/ocultar, eliminar), `/admin/testimonios`, `/admin/preguntas`, `/admin/contacto`, `/admin/analitica`, `/admin/cuenta` (cambio de contraseña, cierra todas las sesiones).
  - Fotos: se validan por bytes, se re-codifican a WebP de máx. 1800 px (sin EXIF), sin tope de cantidad por proyecto, y se sirven públicas en `/media/projects/...`. Los adjuntos de cotizaciones no se sirven por esa ruta.
  - Analítica: la etiqueta de Plausible la arma el servidor solo en producción y con dominio y URL https validados; nunca en staging ni desarrollo.
  - El sitio público todavía lee el contenido de `src/data/content.ts`; pasar a leer de la BD es la fase 5.
  - Para el despliegue detrás del proxy de Dokploy hay que revisar `security.allowedDomains` de Astro (verificación de origen en POST).

## Cambios pedidos por el cliente (dic-2026)
- Fondo blanco grisáceo `#f4f4f4` (referencia: fjallravenchile.com); las fotos mantienen marco blanco.
- Marcas: 5 a la vista, rotando en orden.
- Bajo las categorías, mix de fotos de todos los proyectos con fundido por tandas; reemplaza el carrusel de destacados (la marca «destacado» del panel ya no se usa en la portada).
- Contacto: solo Instagram y Facebook (sin WhatsApp); correo info@fine.cl.
- Cotizar: modal con formulario corto (ver §3).
- Detalle de proyecto: fotos completas en un visor de formato fijo (las verticales quedan con blanco a los lados) y miniaturas iguales.

### Segunda ronda (dic-2026)
- Portada como **carrusel** (sin tope de fotos, se suben en Panel → Portada).
- Marcas en **movimiento continuo** y lento.
- Mix de proyectos en **una sola fila** (5 fotos en escritorio).
- Nueva sección **«El Taller»** tras el mix: título, foto ancha y fotos del taller (Panel → Portada → «El Taller»).
- Proyectos: campo nuevo **Lugar** (además de Nombre y Cliente), mostrado como leyenda sobre las fotos; clic en la foto abre la **vista grande** con flechas. El campo Cliente ignora un «Cliente:» escrito al inicio (en el demo salía repetido).
- El panel permite 16 fotos por proyecto (antes cortaba en 8 aunque el servidor aceptaba 16).

### Tercera ronda (dic-2026)
- Logos de marcas y de Fine al tamaño de la maqueta «DESA PAGINA»; los de marcas, todos a la misma altura.
- Logos en SVG convertidos del .ai del cliente («LOGOS TRAZADOS EN MESA 2.0»), sin retocar el dibujo. Los de marcas conservan su mesa de trabajo; el de Fine va recortado al contorno.
- Al subir un logo raster de marca se recorta su margen vacío. Los logos de marcas **no se retocan** (riesgo legal): si falta nitidez, se pide el vectorial a la marca.
