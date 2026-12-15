import { mkdir, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import nodemailer from 'nodemailer';
import type SMTPTransport from 'nodemailer/lib/smtp-transport';
import { Resend } from 'resend';
import { env } from './env';

/** `fromName`: nombre de quien cotiza; el remitente se muestra como «<nombre> vía Why Not Digital». */
export type Mail = { to: string[]; replyTo?: string; fromName?: string; subject: string; text: string; html: string };
export interface Mailer { readonly kind: 'smtp' | 'resend' | 'outbox'; send(m: Mail): Promise<void> }

export type SmtpConfig = { host: string; port: number; user?: string; pass?: string };

/** Deja el nombre apto para la cabecera From: sin saltos de línea, controles, comillas, <> ni separadores. */
export function cleanDisplayName(s = ''): string {
  return s.normalize('NFC')
    .replace(/[\p{Cc}\p{Cf}\p{Zl}\p{Zp}]+/gu, ' ')
    .replace(/["'`´‘’“”«»<>\\;,@()[\]:]+/g, ' ')
    .replace(/\s+/g, ' ').trim().slice(0, 60).trim();
}

/** «Ana Pérez vía Why Not Digital <reenvios@…>», o solo «Why Not Digital» si no hay nombre. */
export function fromHeader(clientName?: string): { name: string; address: string } {
  const { brand, address } = env.quoteFrom;
  const who = cleanDisplayName(clientName);
  return { name: who ? `${who} vía ${brand}` : brand, address };
}

/**
 * SMTP con TLS obligatorio: 465 = TLS directo; cualquier otro puerto (587) = STARTTLS exigido.
 * Sin usuario no autentica (relé de Google Workspace autorizado por IP).
 * `extra` solo existe para las pruebas (certificado autofirmado del servidor falso).
 */
export function smtpMailer(cfg: SmtpConfig, extra: Partial<SMTPTransport.Options> = {}): Mailer {
  const secure = cfg.port === 465;
  const transport = nodemailer.createTransport({
    host: cfg.host, port: cfg.port, secure, requireTLS: !secure,
    ...(cfg.user ? { auth: { user: cfg.user, pass: cfg.pass ?? '' } } : {}),
    // EHLO con el dominio del remitente y no con el id del contenedor (el relé de Google lo puede rechazar).
    name: env.quoteFrom.address.split('@')[1] || undefined,
    // Que el formulario no quede colgado si el servidor no responde.
    connectionTimeout: 10_000, greetingTimeout: 10_000, socketTimeout: 20_000,
    ...extra,
  });
  return {
    kind: 'smtp',
    async send(m) {
      try {
        const info = await transport.sendMail({ from: fromHeader(m.fromName), to: m.to, replyTo: m.replyTo, subject: m.subject, text: m.text, html: m.html });
        // Deja constancia de la respuesta del servidor (p. ej. «250 2.0.0 OK …») sin datos del cliente.
        console.log(`[correo] SMTP ${cfg.host}:${cfg.port} aceptó ${info.accepted?.length ?? 0} destinatario(s), rechazó ${info.rejected?.length ?? 0}: ${info.response} id=${info.messageId}`);
      } catch (err) {
        console.error(`[correo] SMTP ${cfg.host}:${cfg.port} falló: ${err instanceof Error ? err.message : String(err)}`);
        throw new Error(`SMTP: ${err instanceof Error ? err.message : String(err)}`);
      }
    },
  };
}

function resendMailer(key: string): Mailer {
  const r = new Resend(key);
  return {
    kind: 'resend',
    async send(m) {
      const f = fromHeader(m.fromName); // el nombre ya viene sin comillas ni <>
      const { error } = await r.emails.send({ from: `"${f.name}" <${f.address}>`, to: m.to, replyTo: m.replyTo, subject: m.subject, text: m.text, html: m.html });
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
  // Prioridad: SMTP (Google) > Resend > outbox (solo fuera de producción).
  const smtp = env.smtp;
  if (smtp) return smtpMailer(smtp);
  if (env.resendKey) return resendMailer(env.resendKey);
  if (env.appEnv === 'production') throw new Error('Falta SMTP_* o RESEND_API_KEY en producción');
  return outboxMailer();
}

export const esc = (s: string) => s.replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]!);
