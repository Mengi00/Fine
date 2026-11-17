import { FormError } from './content';

/** Mensajes fijos para mostrar tras redirigir (?ok=...). Nunca texto del usuario. */
export const FLASH: Record<string, string> = {
  saved: 'Cambios guardados.',
  created: 'Creado. Ahora puedes agregar fotos.',
  deleted: 'Eliminado.',
  password: 'Contraseña cambiada. Vuelve a ingresar.',
};

export const flash = (url: URL) => FLASH[url.searchParams.get('ok') ?? ''] ?? '';

export function errorsOf(e: unknown): { fields: Record<string, string>; message: string } {
  if (e instanceof FormError) return { fields: e.fields, message: 'Revisa los campos marcados.' };
  console.error('[admin] error', e);
  return { fields: {}, message: 'Algo salió mal al guardar. Intenta de nuevo.' };
}
