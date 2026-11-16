import type { QuoteInput } from './quote-schema';
import { esc, type Mail } from './mail';

export type AttachmentLink = { name: string; size: number; url: string };

const label: Record<string, string> = {
  tipo: 'Tipo de cliente', nombre: 'Nombre', email: 'Correo', tel: 'Teléfono', empresa: 'Empresa', comuna: 'Comuna',
  sucursales: 'Sucursales', proyecto: 'Tipo de proyecto', presupuesto: 'Presupuesto aproximado', msg: 'Qué necesita',
};

export function buildQuoteMail(q: QuoteInput, links: AttachmentLink[], to: string[]): Mail {
  const rows = (Object.keys(label) as (keyof QuoteInput)[])
    .filter((k) => q[k])
    .map((k) => [label[k], k === 'tipo' ? (q.tipo === 'retail' ? 'Retail / empresa' : 'Hogar') : String(q[k])] as const);
  const mb = (n: number) => (n >= 1024 * 1024 ? `${(n / 1024 / 1024).toFixed(1)} MB` : `${Math.max(1, Math.round(n / 1024))} KB`);
  const text = [
    `Nueva solicitud de cotización (${q.tipo === 'retail' ? 'Retail' : 'Hogar'})`, '',
    ...rows.map(([k, v]) => `${k}: ${v}`),
    ...(links.length ? ['', 'Adjuntos (los enlaces vencen a los 6 meses):', ...links.map((l) => `- ${l.name} (${mb(l.size)}): ${l.url}`)] : []),
    '', 'Responde a este correo para escribirle directamente al cliente.',
  ].join('\n');
  const html = `<h2>Nueva solicitud de cotización (${q.tipo === 'retail' ? 'Retail' : 'Hogar'})</h2>
<table cellpadding="6" style="border-collapse:collapse">${rows.map(([k, v]) => `<tr><td><b>${esc(k)}</b></td><td style="white-space:pre-wrap">${esc(v)}</td></tr>`).join('')}</table>
${links.length ? `<h3>Adjuntos</h3><p>Los enlaces vencen a los 6 meses.</p><ul>${links.map((l) => `<li><a href="${esc(l.url)}">${esc(l.name)}</a> (${mb(l.size)})</li>`).join('')}</ul>` : ''}
<p>Responde a este correo para escribirle directamente al cliente.</p>`;
  return { to, replyTo: q.email, subject: `Cotización ${q.tipo === 'retail' ? 'Retail' : 'Hogar'}: ${q.nombre}${q.empresa ? ` (${q.empresa})` : ''}`, text, html };
}
