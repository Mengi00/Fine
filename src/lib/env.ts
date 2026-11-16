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
  get quoteTo() { return (e().QUOTE_TO_EMAIL ?? '').split(',').map((s) => s.trim()).filter(Boolean); },
  get quoteFrom() { return e().QUOTE_FROM_EMAIL ?? 'Fine <onboarding@resend.dev>'; },
  get s3() {
    const { S3_ENDPOINT: endpoint, S3_BUCKET: bucket, S3_ACCESS_KEY_ID: accessKeyId, S3_SECRET_ACCESS_KEY: secretAccessKey } = e();
    return endpoint && bucket && accessKeyId && secretAccessKey ? { endpoint, bucket, accessKeyId, secretAccessKey } : null;
  },
};

/** Meses de retención de cotizaciones y adjuntos. */
export const RETENTION_DAYS = 180;
