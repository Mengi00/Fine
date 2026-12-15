# Fine — Guía de diseño

Estilo **"Estándar del rubro"** (maqueta 3 de la comparativa de estilos).
Referencia viva: [maqueta/estandar.html](maqueta/estandar.html) · Tokens: [tokens/tokens.css](tokens/tokens.css)

> Lo más cercano a las referencias del rubro: banners fotográficos en blanco y negro, grilla limpia, tipografía condensada en mayúsculas. Monocromo en la interfaz: no hay color de acento; el contraste lo ponen la foto y la tinta. Las fotos de hero y banners van en grises; las de proyectos van en color para que se vea la madera y la terminación.

---

## 1. Principios

1. **Monocromo.** Negro, blanco y grises fríos. Cero color de marca. Hero, banners y contacto con fotos en escala de grises; las tarjetas y páginas de proyecto en color.
2. **La foto manda.** Hero y banners a sangre completa, con degradado oscuro para que el texto blanco se lea.
3. **Titulares condensados en mayúsculas.** Archivo con `font-stretch` reducido y peso 800.
4. **Esquinas rectas.** `border-radius: 0` en botones, inputs, tarjetas y tags. Lo único redondeado son los puntos del proceso.
5. **Compromisos visibles.** El contenido habla de plazos, muestras y garantías "por escrito"; el diseño los presenta en tablas y listas sobrias, no en adornos.
6. **Honestidad del prototipo.** Todo dato de ejemplo lleva la etiqueta `.ex` ("Foto referencial", "Testimonio de ejemplo", etc.) hasta reemplazarse por datos reales.

---

## 2. Color

| Token | Claro | Oscuro | Uso |
|---|---|---|---|
| `--ink` | `#0f0f10` | `#efefee` | Texto principal, botón primario, bordes fuertes (2px) |
| `--ink-2` | `#3a3b3e` | `#c5c6c8` | Párrafos de apoyo, hover del botón |
| `--ink-3` | `#5f6166` | `#a3a6ab` | Metadatos, placeholders, encabezados de tabla |
| `--bg` | `#f4f4f4` | `#111112` | Fondo base, blanco grisáceo (referencia: fjallravenchile.com) |
| `--paper` | `#ffffff` | — | Marcos blancos de las fotos, paneles y modal sobre el fondo |
| `--bg-2` | `#ebebea` | `#1a1a1c` | Secciones alternas, testimonios, formulario |
| `--bg-3` | `#e0e0de` | `#26262a` | Placeholder de imagen |
| `--line` | `ink / 14%` | `ink / 14%` | Divisores |
| `--line-2` | `ink / 32%` | `ink / 34%` | Bordes de input y botón outline |
| `--black` | `#0b0b0c` | — | Barra de anuncio y footer (fijo en ambos temas) |
| `--silver` | `#b9bbbe` | — | Selección de texto |
| `--silver-2` | `#8d9095` | — | Numerales del proceso, scrollbar |

**Texto sobre foto:** `#fff` (titular), `#e6e6e4` (párrafo), `#cfd0d2` (etiqueta "Foto referencial").

**Tratamiento fotográfico**
- Hero: `filter: grayscale(1) contrast(1.05) brightness(.82)`
- Banners: `grayscale(1) brightness(.78)` · Contacto: `grayscale(1) brightness(.7)` · Tarjetas y páginas de proyecto: sin filtro (color)
- Degradado del hero: `linear-gradient(90deg, rgba(8,8,9,.72) 0%, rgba(8,8,9,.35) 45%, transparent 75%)` + `linear-gradient(0deg, rgba(8,8,9,.5), transparent 40%)`
- Degradado de banner: `linear-gradient(0deg, rgba(8,8,9,.75), transparent 60%)`

---

## 3. Tipografía

Familia única: **Archivo** (Google Fonts, eje de ancho `wdth 75–100`, peso `400–800`).

| Rol | Tamaño | Peso | Estilo |
|---|---|---|---|
| Hero (h1) | `clamp(2.6rem, 6vw, 5.4rem)` | 800 | MAYÚS · stretch 78% · line-height .92 · tracking -.01em |
| Banner (h2) | `clamp(2.2rem, 4.6vw, 4rem)` | 800 | MAYÚS · stretch 78% · lh .95 |
| Encabezado de sección | `clamp(2.2rem, 4.2vw, 3.6rem)` | 800 | MAYÚS · stretch 78% · lh .95 |
| h3 tarjeta | `1.3rem` | 700 | MAYÚS |
| h3 paso | `1.1rem` | 700 | MAYÚS · tracking .01em |
| Cita | `clamp(1.35rem, 2.1vw, 1.85rem)` | 600 | lh 1.25 · tracking -.01em |
| Cuerpo | `1.0625rem` (`1rem` en móvil) | 400 | lh 1.55 |
| Etiqueta / nav / botón | `.8–.86rem` | 600–700 | MAYÚS · tracking .06–.08em |
| Metadato / ref | `.72–.92rem` | 400–600 | `--ink-3` |
| Logo | `1.7rem` | 800 | MAYÚS · stretch 80% · tracking .14em |

Reglas generales: `h1–h3` con `text-wrap: balance`, `p` con `text-wrap: pretty`; cifras con `font-variant-numeric: tabular-nums`. Ancho de lectura: 38–64ch.

---

## 4. Espaciado y layout

- Contenedor `.wrap`: `max-width: 1440px`, padding lateral `--g = clamp(16px, 4vw, 48px)`.
- Sección `.sec`: padding vertical `clamp(72px, 10vw, 140px)`.
- Encabezado de sección `.head`: flex con titular a la izquierda y bajada (máx. 44ch) a la derecha, alineados abajo; margen inferior `clamp(32px, 4vw, 56px)`.
- Grilla de proyectos: 3 columnas, gap `48px 24px` → 2 col (≤900px) → 1 col (≤600px).
- Banners apilados con separación de `4px`.

**Breakpoints:** `1100px` (proceso a 4 col, beneficios 2×2) · `900px` (menú hamburguesa, grilla 2 col, contacto en una columna) · `600px` (todo a una columna, tabla en tarjetas).

---

## 5. Componentes

### Botón `.btn`
Altura mínima 48px, padding `0 1.5rem`, texto 700 `.86rem` MAYÚS tracking .07em, sin radio.
- **Primario:** fondo `--ink`, texto `--bg`; hover → `--ink-2`.
- **Blanco** (`.btn--white`, sobre foto): fondo `#fff`, texto `#0b0b0c`; hover `#e6e6e4`.
- **Outline** (`.btn--line`): transparente, borde `--line-2`; hover borde `--ink`.
- Deshabilitado: opacidad .5.

### Barra de anuncio
Fondo `--black`, texto `#e6e6e4` `.8rem` 600 MAYÚS centrado. Ej.: "Fabricamos para retail y hogar · Plazos y condiciones por escrito".

### Navegación
Sticky, alto 76px, borde inferior `--line`. Grilla `1fr auto 1fr`: enlaces a la izquierda, **logo centrado**, "Preguntas" + botón "Cotizar" a la derecha. Hover de enlace: subrayado de 2px. Logo del cliente (SVG sin fondo, recortado al contorno): 3,2% del ancho de pantalla de alto (61 px en 1908, mín. 40 px), igual en el pie. Bajo 900px: hamburguesa 44×44 con borde `--line-2` y drawer con enlaces separados por líneas.

### Hero (carrusel)
Alto `min(86vh, 820px)`, mín. 520px. Crossfade de 1.4s entre diapositivas; la foto activa hace zoom lento (`scale 1.02 → 1.1` en 8s). Texto abajo a la izquierda (máx. 640px). Indicadores: barras de 36px que se llenan en 6s (tiempo de rotación), más un botón de pausa/reanudar (`aria-pressed`) para táctil y teclado. Se pausa también al hover/foco; sin autoplay con `prefers-reduced-motion`.

### Beneficios
Fila de 4 ítems con ícono lineal (30px, trazo 1.6) + título en negrita + bajada `--ink-3`; separados por bordes verticales `--line`.

### Banner de audiencia
Foto a sangre, alto `min(78vh, 720px)`, texto abajo. Variante `.banner--right` alinea el texto a la derecha. Hover: zoom 1.03 en 1.6s.

### Proceso (pasos)
Línea horizontal de 2px `--ink` con 7 columnas; cada paso tiene un punto de 12px que se rellena al entrar en pantalla, numeral grande (`2.4rem`, 800, stretch 75%, `--silver-2`), título, descripción y compromiso en negrita. En móvil la línea pasa a ser vertical a la izquierda.

### Pestañas de filtro
Texto 700 `.86rem` MAYÚS, `--ink-3`; seleccionada en `--ink` con subrayado de 2px. Contador alineado a la derecha. Navegación con flechas.

### Tarjeta de proyecto
Imagen 4:5 en color, zoom 1.06 al hover; enlaza a la página del proyecto (`/proyectos/[slug]`). Tag blanco arriba a la izquierda (Retail/Hogar), "Foto referencial" abajo a la derecha. Título MAYÚS, metadato, descripción y una `dl` de cifras separada por línea superior.

### Tabla de compromisos
Encabezados `.8rem` MAYÚS `--ink-3` con borde inferior de 2px `--ink`. Primera columna en 800 MAYÚS stretch 85% (`th scope="row"`); última en negrita. Los compromisos se publican sin cifras (sin porcentajes ni años) hasta que el negocio defina políticas reales. En móvil cada fila se vuelve bloque con etiquetas vía `data-l`.

### Testimonio
Fondo `--bg-2`, padding amplio, cita en 600 grande, pie con autor y etiqueta `.ex`.

### FAQ (acordeón)
Primera fila con borde superior de 2px `--ink`; resto con `--line`. Ícono "+" que rota 45° al abrir. Apertura con `grid-template-rows: 0fr → 1fr`.

### Sitio actual (portada y proyecto)
Fondo `--bg`, fotos en marco `--paper` de grosor `--frame`. Orden de la portada: carrusel de portada → marcas → 3 categorías → mix de proyectos → **El Taller** (título, foto ancha y carrusel de fotos del taller, sin enlaces; «Quiénes somos» lleva aquí).
- **Carrusel de portada:** sin tope de fotos (panel → Portada), fundido de 1.8s cada 7s y un acercamiento muy lento (1.02 → 1.08 en 9s); botón cuadrado de pausa abajo a la derecha.
- **Marcas:** franja sin fondo, logos en gris pleno, celdas iguales de 1/5 del ancho (1/3 en móvil); corren en continuo, lento (un logo cada ~3s). Tamaño de la maqueta del cliente (DESA PAGINA): todos a la misma altura, 6,8% del ancho de pantalla (130 px en 1908), contando la mesa de trabajo de cada logo con su margen. Los logos van en SVG con la mesa de trabajo completa del .ai (todas de 37 pt de alto); los logos de marcas no se retocan.
- **Mix de proyectos** (bajo las 3 categorías): **una fila** a todo el ancho, como las categorías, de fotos cuadradas (5 en escritorio, 4 / 3 / 2 según el ancho) tomadas de los proyectos e intercaladas. Solo entran las fotos marcadas para el mix en el panel. Cada una enlaza a su proyecto y muestra el título al hover.
- **Aire entre bloques** (`--sec` = el mayor entre `--gs` × 2,2 y 8vw: ~62 px en celular, ~123 px a 1200 px, ~154 px a 1920 px, ~205 px a 2560 px): de las categorías al mix, y del mix a la foto ancha de El Taller. El título «El Taller» va centrado a la vista dentro de ese espacio: el mismo blanco sobre las mayúsculas que bajo ellas (se compensa el aire propio de la fuente).
- **Portada**: `width:100%` fijo, para que el tope de alto (78vh) no achique el ancho en pantallas anchas.
- **Medidas de las fotos**: ver `docs/medidas-fotos.md`; el panel las repite bajo cada casilla.
- **Título de sección** (`.sec-t`, p. ej. «El Taller»): MAYÚS, 400 (sin negrita), `font-stretch` 80%, `clamp(1.9rem, 4.4vw, 3.2rem)`.
- **Detalle de proyecto:** visor 16:9 (4:3 en móvil) con `object-fit: contain` sobre `--paper`, para que las fotos verticales se vean completas; el botón y la foto van con `position:absolute; inset:0` porque Safari no resuelve `height:100%` contra un alto que sale de `aspect-ratio`; alto limitado para que la tira quede a la vista. Miniaturas 4:3 iguales (`cover`), barra de scroll de 4px (`--ink-2` sobre `--bg-3`), flechas redondas cuando no caben, ← → para recorrer.
- **Leyenda del proyecto** (recuadro `--paper` abajo a la derecha del visor): NOMBRE (800) · LUGAR (MAYÚS 800, .86rem) · «Cliente: …». Los tres se editan en el panel, por proyecto.
- **Vista grande:** clic en la foto abre un `<dialog>` a pantalla completa sobre negro al 94%: foto completa, flechas redondas a los lados, ✕ arriba a la derecha, leyenda abajo a la izquierda y contador «2 / 10» a la derecha. ← → y deslizar cambian de foto; Esc cierra.

### Formulario de cotización (modal)
Los botones «Cotizar» (menú, menú móvil y pie) abren un `<dialog>` nativo: panel `--paper` de hasta 720px sobre la página oscurecida (`ink / 50%`), botón ✕ cuadrado de 44px arriba a la derecha, foco atrapado y cierre con Esc o clic fuera; en móvil ocupa toda la pantalla. Sin JS el enlace va a `/cotizar`, que muestra el mismo formulario en la página.
- Campos: Nombre (obligatorio) · Empresa (opcional) · Correo · Teléfono · ¿Qué necesitas? (textarea). Se exige **al menos correo o teléfono**; una nota sobre ese par lo explica y, si faltan ambos, los dos se marcan con el mismo mensaje.
- Inputs sobre `--paper`, borde `--line-2`; con error, borde de 2px `--ink` y mensaje bajo el campo.
- Estado enviado reemplaza el formulario con titular y, en el modal, botones «Cerrar» y «Enviar otra solicitud». Enlaza a la política de privacidad.

## 6. Movimiento

- Curva única: `--ease: cubic-bezier(.22, 1, .36, 1)`.
- Aparición al scroll (`.rv`): opacidad 0 → 1 y `translateY(24px) → 0` en .9s.
- Hover de color en .2–.25s; zoom de imagen entre 1.2s y 1.6s.
- Carrusel de portada: fundido de 1.8s cada 7s, acercamiento lento de la foto activa.
- Franja de marcas: movimiento continuo y lineal, en el orden del panel; se detiene solo fuera de pantalla o con la pestaña oculta.
- Mix de proyectos: la tanda sale en .45s (ease-in, con leve desenfoque) y la siguiente entra en .7s con `--ease`, escalonada 45ms por foto; cambia cada ~6s y se precarga antes.
- Visor de proyecto: cambio de foto con fundido corto (.18s salida, .35s entrada).
- El mix se pausa además con hover y foco; el carrusel de portada, con su botón de pausa.
- `prefers-reduced-motion`: todas las transiciones a ~0, sin rotación de portada, marcas ni mix.

---

## 7. Accesibilidad

- Foco visible: `outline: 2px solid var(--focus); outline-offset: 3px`.
- Objetivos táctiles ≥ 44px (botones 48px).
- Carrusel con `aria-roledescription`, botón de pausa, indicadores con `aria-current`; pestañas con `role="tab"`, `aria-controls` y flechas; acordeón con `aria-expanded`/`aria-controls`.
- Errores de formulario con `aria-invalid`, `aria-describedby` hacia el mensaje, campos obligatorios rotulados y foco en el primer campo con error. Error de envío en bloque con `role="alert"`.
- Contenido visible sin JS (`.no-js .rv`).

---

## 8. Voz y contenido

- Español de Chile, tuteo ("Cuéntanos tu proyecto", "Cotizar mi mueble").
- Frases cortas y concretas, centradas en compromisos verificables: plazo en la orden, plano antes de cortar, muestra aprobada, garantía por escrito.
- Dos audiencias siempre en paralelo: **Retail / empresa** y **Hogar**.
- CTA principal: **Cotizar**. No hay venta en línea.

### Estructura de la página de inicio
1. Barra de anuncio → 2. Navegación → 3. Hero (3 diapositivas) → 4. Beneficios → 5. Banners Retail / Hogar → 6. Proceso (7 pasos) → 7. Proyectos con filtro → 8. "Lo que firmamos" (tabla) → 9. Testimonios → 10. Preguntas frecuentes → 11. Cotización → 12. Footer.

---

## 9. Pendiente antes de publicar

- Reemplazar fotos referenciales (Unsplash) por fotografía propia.
- Reemplazar las políticas de la tabla "Lo que firmamos", los 7 pasos, testimonios, proyectos y datos de contacto marcados como ejemplo.
- Reemplazar el wordmark provisorio por el logo SVG definitivo del cliente.
- Revisar la política de privacidad (borrador) con el cliente.
- Formulario: la interfaz está lista; el envío real llega en la fase 2 (hoy responde error).
