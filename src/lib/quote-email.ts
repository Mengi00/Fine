import type { QuoteInput } from './quote-schema';
import { esc, type Mail } from './mail';

export type AttachmentLink = { name: string; size: number; url: string };

const label: Record<keyof QuoteInput, string> = {
  nombre: 'Nombre', empresa: 'Empresa', email: 'Correo', tel: 'Teléfono', msg: 'Qué necesita',
};

export function buildQuoteMail(q: QuoteInput, links: AttachmentLink[], to: string[]): Mail {
  const rows = (Object.keys(label) as (keyof QuoteInput)[]).filter((k) => q[k]).map((k) => [label[k], String(q[k])] as const);
  const mb = (n: number) => (n >= 1024 * 1024 ? `${(n / 1024 / 1024).toFixed(1)} MB` : `${Math.max(1, Math.round(n / 1024))} KB`);
  const reply = q.email ? 'Responde a este correo para escribirle directamente al cliente.' : `El cliente no dejó correo: llámalo o escríbele al ${q.tel}.`;
  const text = [
    'Nueva solicitud de cotización', '',
    ...rows.map(([k, v]) => `${k}: ${v}`),
    ...(links.length ? ['', 'Adjuntos (los enlaces vencen a los 6 meses):', ...links.map((l) => `- ${l.name} (${mb(l.size)}): ${l.url}`)] : []),
    '', reply,
  ].join('\n');
  const html = `<h2>Nueva solicitud de cotización</h2>
<table cellpadding="6" style="border-collapse:collapse">${rows.map(([k, v]) => `<tr><td><b>${esc(k)}</b></td><td style="white-space:pre-wrap">${esc(v)}</td></tr>`).join('')}</table>
${links.length ? `<h3>Adjuntos</h3><p>Los enlaces vencen a los 6 meses.</p><ul>${links.map((l) => `<li><a href="${esc(l.url)}">${esc(l.name)}</a> (${mb(l.size)})</li>`).join('')}</ul>` : ''}
<p>${esc(reply)}</p>`;
  return { to, ...(q.email ? { replyTo: q.email } : {}), fromName: q.nombre, subject: `Cotización: ${q.nombre}${q.empresa ? ` (${q.empresa})` : ''}`, text, html };
}
