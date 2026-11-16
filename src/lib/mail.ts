import { mkdir, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { Resend } from 'resend';
import { env } from './env';

export type Mail = { to: string[]; replyTo?: string; subject: string; text: string; html: string };
export interface Mailer { readonly kind: 'resend' | 'outbox'; send(m: Mail): Promise<void> }

function resendMailer(key: string): Mailer {
  const r = new Resend(key);
  return {
    kind: 'resend',
    async send(m) {
      const { error } = await r.emails.send({ from: env.quoteFrom, to: m.to, replyTo: m.replyTo, subject: m.subject, text: m.text, html: m.html });
      if (error) throw new Error(`Resend: ${error.message}`);
    },
  };
}

/** Simulado para desarrollo: escribe el correo en data/outbox/. */
function outboxMailer(): Mailer {
  return {
    kind: 'outbox',
    async send(m) {
      await mkdir(env.outboxDir, { recursive: true });
      const file = join(env.outboxDir, `${Date.now()}-${Math.random().toString(36).slice(2, 8)}.json`);
      await writeFile(file, JSON.stringify(m, null, 2));
    },
  };
}

let override: Mailer | null = null;
export function setMailer(m: Mailer | null) { override = m; }

export function getMailer(): Mailer {
  if (override) return override;
  if (env.resendKey) return resendMailer(env.resendKey);
  if (env.appEnv === 'production') throw new Error('Falta RESEND_API_KEY en producción');
  return outboxMailer();
}

export const esc = (s: string) => s.replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]!);
