import { mkdir, writeFile, readFile, rm } from 'node:fs/promises';
import { dirname, resolve, sep } from 'node:path';
import { S3Client, PutObjectCommand, GetObjectCommand, DeleteObjectCommand } from '@aws-sdk/client-s3';
import { env } from './env';

export interface Storage {
  readonly kind: 'r2' | 'local';
  put(key: string, body: Uint8Array, mime: string): Promise<void>;
  get(key: string): Promise<{ body: ReadableStream | Uint8Array; mime?: string } | null>;
  delete(key: string): Promise<void>;
}

const validKey = (k: string) => /^(quotes|projects)\/[A-Za-z0-9_-]+\/[A-Za-z0-9._-]+$/.test(k) || /^site\/[A-Za-z0-9_-]+\.(webp|svg)$/.test(k);

function localStorageAdapter(root = env.uploadDir): Storage {
  const path = (key: string) => {
    if (!validKey(key)) throw new Error('Clave de archivo inválida');
    const full = resolve(root, key);
    if (!full.startsWith(resolve(root) + sep)) throw new Error('Ruta fuera del directorio');
    return full;
  };
  return {
    kind: 'local',
    async put(key, body) { const p = path(key); await mkdir(dirname(p), { recursive: true }); await writeFile(p, body); },
    async get(key) { try { return { body: await readFile(path(key)) }; } catch { return null; } },
    async delete(key) { await rm(path(key), { force: true }); },
  };
}

function r2Adapter(cfg: NonNullable<typeof env.s3>): Storage {
  const c = new S3Client({ region: 'auto', endpoint: cfg.endpoint, forcePathStyle: true, credentials: { accessKeyId: cfg.accessKeyId, secretAccessKey: cfg.secretAccessKey } });
  return {
    kind: 'r2',
    async put(key, body, mime) {
      if (!validKey(key)) throw new Error('Clave de archivo inválida');
      await c.send(new PutObjectCommand({ Bucket: cfg.bucket, Key: key, Body: body, ContentType: mime }));
    },
    async get(key) {
      if (!validKey(key)) return null;
      try {
        const r = await c.send(new GetObjectCommand({ Bucket: cfg.bucket, Key: key }));
        return r.Body ? { body: r.Body.transformToWebStream(), mime: r.ContentType } : null;
      } catch { return null; }
    },
    async delete(key) {
      if (!validKey(key)) return;
      await c.send(new DeleteObjectCommand({ Bucket: cfg.bucket, Key: key }));
    },
  };
}

let override: Storage | null = null;
/** Solo para pruebas. */
export function setStorage(s: Storage | null) { override = s; }

export function getStorage(): Storage {
  if (override) return override;
  const cfg = env.s3;
  if (cfg) return r2Adapter(cfg);
  if (env.appEnv === 'production') throw new Error('Falta configurar S3/R2 en producción');
  return localStorageAdapter();
}
