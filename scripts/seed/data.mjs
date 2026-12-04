// Contenido de demostración. Las fotos son las de ejemplo (Unsplash) de la maqueta.
const P = (id) => `photo-${id}`;

export const projects = [
  { slug: 'mobiliario-para-40-sucursales', line: 'retail', sort: 1, published: true,
    title: 'Mobiliario para 40 sucursales', meta: 'Cadena de decoración · 2025',
    description: 'Góndolas murales y mesas exhibidoras en tres lotes, etiquetadas por sucursal.',
    facts: [['Piezas', '1.240'], ['Lotes', '3'], ['Plazo', '10 sem.']],
    seoTitle: 'Mobiliario retail para 40 sucursales', seoDescription: 'Góndolas y mesas exhibidoras fabricadas en serie y embaladas por sucursal para una cadena de decoración.',
    images: [[P('1567401893414-76b7b1e5a7a5'), 'Tienda con góndolas y mesas exhibidoras'], [P('1441986300917-64674bd600d8'), 'Vista general del local con el mobiliario instalado'], [P('1490481651871-ab68de25d43d'), 'Detalle de exhibición de producto']] },
  { slug: 'living-a-medida', line: 'hogar', sort: 2, published: true,
    title: 'Living a medida', meta: 'Departamento en Providencia · 2025',
    description: 'Aparador, banca y mesa lateral diseñados sobre el plano del living.',
    facts: [['Piezas', '3'], ['Plazo', '5 sem.'], ['Entrega', 'Instalado']],
    seoTitle: null, seoDescription: null,
    images: [[P('1493663284031-b7e3aefcae8e'), 'Living con aparador y mesa lateral'], [P('1555041469-a586c61ea9bc'), 'Banca a medida junto a la ventana'], [P('1586023492125-27b2c045efd7'), 'Interior con mobiliario de madera']] },
  { slug: 'caja-y-mostrador', line: 'retail', sort: 3, published: true,
    title: 'Caja y mostrador', meta: 'Café de especialidad · 2024',
    description: 'Mostrador con repisa posterior, montado en una noche sin cerrar el local.',
    facts: [['Piezas', '2'], ['Plazo', '4 sem.'], ['Montaje', '1 noche']],
    seoTitle: null, seoDescription: null,
    images: [[P('1554118811-1e0d58224f24'), 'Mostrador de un café'], [P('1524758631624-e2822e304c36'), 'Repisa posterior con vajilla']] },
  { slug: 'biblioteca-de-muro-completo', line: 'hogar', sort: 4, published: true,
    title: 'Biblioteca de muro completo', meta: 'Casa en La Reina · 2024',
    description: 'Tres módulos de 2,2 metros de alto, anclados a muro y nivelados en obra.',
    facts: [['Módulos', '3'], ['Plazo', '6 sem.'], ['Altura', '220 cm']],
    seoTitle: null, seoDescription: null,
    images: [[P('1513694203232-719a280e022f'), 'Muro con estanterías y libros'], [P('1497366216548-37526070297c'), 'Módulo de la biblioteca con iluminación']] },
  { slug: 'probadores-y-bancas', line: 'retail', sort: 5, published: true,
    title: 'Probadores y bancas', meta: 'Tienda de ropa · 2024',
    description: 'Probadores modulares con banca integrada, replicados en cuatro tiendas.',
    facts: [['Probadores', '12'], ['Tiendas', '4'], ['Plazo', '8 sem.']],
    seoTitle: null, seoDescription: null,
    images: [[P('1441986300917-64674bd600d8'), 'Interior de tienda de ropa'], [P('1490481651871-ab68de25d43d'), 'Banca integrada al probador']] },
  { slug: 'escritorio-y-repisas', line: 'hogar', sort: 6, published: true,
    title: 'Escritorio y repisas', meta: 'Oficina en casa en Ñuñoa · 2023',
    description: 'Escritorio de 1,3 metros con estantería a juego.',
    facts: [['Piezas', '2'], ['Plazo', '4 sem.'], ['Entrega', 'Instalado']],
    seoTitle: null, seoDescription: null,
    images: [[P('1497366216548-37526070297c'), 'Escritorio con estantería en una oficina'], [P('1504148455328-c376907d081c'), 'Detalle de terminación del escritorio']] },
  { slug: 'letrero-corporeo-fachada', line: 'graficas', sort: 8, published: true,
    title: 'Letrero corpóreo de fachada', meta: 'Cadena de cosmética · 2025', description: '', facts: [], seoTitle: null, seoDescription: null,
    images: [[P('1524758631624-e2822e304c36'), 'Fachada con letrero'], [P('1554118811-1e0d58224f24'), 'Detalle del letrero']] },
  { slug: 'grafica-de-vitrina', line: 'graficas', sort: 9, published: true,
    title: 'Gráfica de vitrina', meta: 'Tienda de ropa · 2025', description: '', facts: [], seoTitle: null, seoDescription: null,
    images: [[P('1441986300917-64674bd600d8'), 'Vitrina con gráfica'], [P('1567401893414-76b7b1e5a7a5'), 'Vista interior']] },
  { slug: 'senaletica-interior', line: 'graficas', sort: 10, published: true,
    title: 'Señalética interior', meta: 'Oficinas corporativas · 2024', description: '', facts: [], seoTitle: null, seoDescription: null,
    images: [[P('1497366216548-37526070297c'), 'Señalética en oficina']] },
  // Borrador oculto: sirve para ver cómo se gestiona un proyecto sin publicar.
  { slug: 'mesa-de-directorio', line: 'retail', sort: 7, published: false,
    title: 'Mesa de directorio (borrador)', meta: 'Cliente por confirmar · 2026',
    description: 'Proyecto en preparación. No se muestra en el sitio hasta publicarlo.',
    facts: [['Piezas', '1']], seoTitle: null, seoDescription: null, images: [] },
];

export const testimonials = [
  { quote: 'Necesitábamos todas las tiendas abastecidas el mismo mes. Llegó todo, y cada caja venía con la etiqueta de su sucursal.', author: 'Jefa de compras, cadena de decoración', sort: 1, published: true },
  { quote: 'Pedí una banca a medida y me enviaron el plano antes de cortar. Quedó exactamente como la dibujamos.', author: 'Cliente particular, Ñuñoa', sort: 2, published: true },
  { quote: 'Testimonio pendiente de aprobación del cliente.', author: 'Por confirmar', sort: 3, published: false },
];

export const faq = [
  { question: '¿Puedo comprar muebles directamente en la página?', answer: 'No vendemos en línea. Cada mueble se fabrica por proyecto: nos cuentas qué necesitas y te enviamos plano y presupuesto.', sort: 1 },
  { question: '¿Hay un pedido mínimo para retail?', answer: 'Producimos en serie para retail y piezas únicas para hogar. Cuéntanos modelos y cantidades y te decimos qué es posible.', sort: 2 },
  { question: '¿Cuánto demora un pedido?', answer: 'Al aprobar el plano te damos una fecha de entrega que queda escrita en la orden de compra.', sort: 3 },
  { question: '¿Pueden fabricar con nuestro diseño o marca?', answer: 'Sí. Trabajamos sobre tus planos o desarrollamos el modelo contigo, con muestra aprobada antes de la serie.', sort: 4 },
  { question: '¿Despachan a regiones?', answer: 'Despachamos a todo Chile. Para retail etiquetamos por sucursal; para hogar coordinamos entrega e instalación.', sort: 5 },
  { question: '¿Cómo se paga?', answer: 'Se acuerda en el presupuesto: un anticipo al aprobar el plano y el saldo contra entrega. Pregunta por las condiciones de tu proyecto.', sort: 6 },
];

export const settings = {
  contact_hours: 'Lun a vie · 9:00 a 18:00',
  site_email: 'info@fine.cl',
  site_address: 'Nicolás de Garnica 499, Recoleta',
  site_city: 'Santiago · Chile',
  site_instagram: 'https://instagram.com/fine',
  site_facebook: 'https://facebook.com/fine',
  analytics_enabled: '0',
  analytics_domain: 'demofine.whynotdigital.cl',
  analytics_script_url: 'https://plausible.io/js/script.js',
};

/** Proyectos que salen en el primer carrusel de la landing. */
export const featuredSlugs = ['mobiliario-para-40-sucursales', 'living-a-medida', 'caja-y-mostrador', 'biblioteca-de-muro-completo', 'probadores-y-bancas', 'letrero-corporeo-fachada'];

/** Fotos del sitio (casilla -> [archivo]); `hero` (carrusel de portada) y `taller` son listas. */
export const siteImages = {
  hero: [P('1567401893414-76b7b1e5a7a5'), P('1441986300917-64674bd600d8'), P('1497366216548-37526070297c')],
  tile_retail: [P('1441986300917-64674bd600d8')],
  tile_hogar: [P('1493663284031-b7e3aefcae8e')],
  tile_graficas: [P('1524758631624-e2822e304c36')],
  wide: [P('1504148455328-c376907d081c')],
  taller: [P('1504148455328-c376907d081c'), P('1586023492125-27b2c045efd7'), P('1513694203232-719a280e022f'), P('1555041469-a586c61ea9bc'), P('1497366216548-37526070297c'), P('1490481651871-ab68de25d43d')],
};
export const brands = ['Falabella', 'Clinique', 'MAC', 'Estée Lauder', 'Jo Malone'];
