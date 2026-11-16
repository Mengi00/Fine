import { z } from 'zod';

export const PROYECTOS = ['Mobiliario para tienda o cadena', 'Exhibición o temporada', 'Mueble a medida para casa', 'Otro'] as const;
export const SUCURSALES = ['1 a 5', '6 a 20', '21 a 50', 'Más de 50'] as const;
export const PRESUPUESTOS = ['Menos de $1.000.000', '$1.000.000 a $5.000.000', '$5.000.000 a $20.000.000', 'Más de $20.000.000'] as const;

const text = (max: number) => z.string().trim().max(max, `Máximo ${max} caracteres.`);
const optionalText = (max: number) => text(max).optional().transform((v) => v || undefined);
const optionalEnum = <T extends readonly [string, ...string[]]>(vals: T) =>
  z.union([z.enum(vals), z.literal('')]).optional().transform((v) => v || undefined);

export const quoteSchema = z.object({
  tipo: z.enum(['retail', 'hogar'], { error: 'Elige Retail o Hogar.' }),
  nombre: text(100).min(2, 'Escribe tu nombre para saber a quién responder.'),
  email: text(160).pipe(z.email('Revisa el correo: falta la @ o el dominio.')),
  tel: optionalText(30),
  empresa: optionalText(120),
  comuna: optionalText(80),
  sucursales: optionalEnum(SUCURSALES),
  proyecto: optionalEnum(PROYECTOS),
  presupuesto: optionalEnum(PRESUPUESTOS),
  msg: optionalText(3000),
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
