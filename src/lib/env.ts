/** Lectura de configuración en tiempo de ejecución (no se inlinea en el build). */
const e = () => process.env;

export const env = {
  get appEnv() { return e().APP_ENV ?? 'development'; },
  get siteUrl() { return (e().SITE_URL ?? 'http://localhost:4321').replace(/\/$/, ''); },
  get databasePath() { return e().DATABASE_PATH ?? './data/fine.db'; },
  get uploadDir() { return e().UPLOAD_DIR ?? './data/uploads'; },
  get outboxDir() { return e().OUTBOX_DIR ?? './data/outbox'; },
  get appSecret() {
    const s = e().APP_SECRET;
    if (s) return s;
    if (this.appEnv === 'production') throw new Error('APP_SECRET es obligatorio en producción');
    return 'dev-secret-no-usar-en-produccion';
  },
  get resendKey() { return e().RESEND_API_KEY ?? ''; },
  /**
   * SMTP. Pensado para el relé de Google Workspace (smtp-relay.gmail.com:587 con STARTTLS),
   * que autoriza por la IP del servidor: SMTP_USER/SMTP_PASSWORD son opcionales, pero van juntos.
   * null si no hay ninguna variable SMTP_*; error si está a medias, para no caer
   * en silencio a Resend/outbox con una configuración incompleta.
   */
  get smtp(): { host: string; port: number; user?: string; pass?: string } | null {
    const v = e();
    const host = (v.SMTP_HOST ?? '').trim(), user = (v.SMTP_USER ?? '').trim();
    let pass = v.SMTP_PASSWORD ?? '';
    const portRaw = (v.SMTP_PORT ?? '').trim();
    if (!host && !user && !pass.trim()) return null;
    if (!host) throw new Error('SMTP incompleto: falta SMTP_HOST');
    if (!user !== !pass.trim()) throw new Error(`SMTP incompleto: falta ${user ? 'SMTP_PASSWORD' : 'SMTP_USER'} (van los dos o ninguno)`);
    const port = portRaw ? Number(portRaw) : 587;
    if (!Number.isInteger(port) || port <= 0 || port > 65535) throw new Error(`SMTP_PORT inválido: ${portRaw}`);
    if (!user) return { host, port };
    // Google muestra la contraseña de aplicación en grupos de 4 separados por espacios.
    if (/(^|\.)(gmail|googlemail)\.com$/i.test(host)) pass = pass.replace(/\s+/g, '');
    return { host, port, user, pass };
  },
  get quoteTo() { return (e().QUOTE_TO_EMAIL ?? '').split(',').map((s) => s.trim()).filter(Boolean); },
  /**
   * Remitente: QUOTE_FROM_EMAIL es solo la dirección (p. ej. reenvios@whynotdigital.cl).
   * Si viene con nombre («Marca <dir@dominio>»), ese nombre reemplaza a «Why Not Digital».
   */
  get quoteFrom(): { brand: string; address: string } {
    const raw = (e().QUOTE_FROM_EMAIL ?? '').trim();
    const m = raw.match(/^(.*?)\s*<([^<>\s]+@[^<>\s]+)>$/);
    const brand = m ? m[1].replace(/^"|"$/g, '').trim() : '';
    const address = m ? m[2] : raw || (e().SMTP_USER ?? '').trim() || 'onboarding@resend.dev';
    return { brand: brand || 'Why Not Digital', address };
  },
  get s3() {
    const { S3_ENDPOINT: endpoint, S3_BUCKET: bucket, S3_ACCESS_KEY_ID: accessKeyId, S3_SECRET_ACCESS_KEY: secretAccessKey } = e();
    return endpoint && bucket && accessKeyId && secretAccessKey ? { endpoint, bucket, accessKeyId, secretAccessKey } : null;
  },
};

/** Meses de retención de cotizaciones y adjuntos. */
export const RETENTION_DAYS = 180;
