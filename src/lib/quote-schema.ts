import { z } from 'zod';

const text = (max: number) => z.string().trim().max(max, `Máximo ${max} caracteres.`);
const optionalText = (max: number) => text(max).optional().transform((v) => v || undefined);

export const MSG_CONTACT = 'Déjanos un correo o un teléfono para responderte.';
export const MSG_EMAIL = 'Revisa el correo: falta la @ o el dominio.';
export const MSG_TEL = 'Revisa el teléfono: escribe al menos 8 dígitos.';

/** Formulario corto de cotización: nombre obligatorio y al menos un correo o un teléfono. */
export const quoteSchema = z.object({
  nombre: text(100).min(2, 'Escribe tu nombre para saber a quién responder.'),
  empresa: optionalText(120),
  email: optionalText(160).pipe(z.email(MSG_EMAIL).optional()),
  tel: optionalText(30).refine((v) => !v || (/^[+()\d\s.-]+$/.test(v) && v.replace(/\D/g, '').length >= 8), MSG_TEL),
  msg: optionalText(3000),
}).superRefine((q, ctx) => {
  if (!q.email && !q.tel) {
    ctx.addIssue({ code: 'custom', path: ['email'], message: MSG_CONTACT });
    ctx.addIssue({ code: 'custom', path: ['tel'], message: MSG_CONTACT });
  }
});

export type QuoteInput = z.infer<typeof quoteSchema>;

/** Convierte FormData en objeto plano con solo los campos conocidos. */
export function formToObject(fd: FormData): Record<string, string> {
  const out: Record<string, string> = {};
  for (const k of Object.keys(quoteSchema.shape)) {
    const v = fd.get(k);
    if (typeof v === 'string') out[k] = v;
  }
  return out;
}
