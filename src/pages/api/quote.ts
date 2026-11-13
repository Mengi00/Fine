export const prerender = false;

// Fase 2: validación, registro, adjuntos y envío con Resend. Por ahora responde 501
// para que el formulario muestre su estado de error real en vez de simular un envío.
export const POST = () =>
  new Response(JSON.stringify({ ok: false, error: 'not_implemented' }), {
    status: 501,
    headers: { 'content-type': 'application/json' },
  });
