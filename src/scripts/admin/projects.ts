import { $, $$, ApiError, api, clearErrors, clone, dnd, esc, fieldError, ic, moveBy, pageData, slug, toast } from './common';

type Img = { id: number; key: string; alt: string; inMix: boolean };
type P = { id: number | null; slug: string; line: 'retail' | 'hogar' | 'graficas'; title: string; meta: string; place: string; description: string; facts: [string, string][]; seoTitle: string; seoDescription: string; published: boolean; featured: boolean; images: Img[] };

let projects: P[] = pageData<{ projects: P[] }>().projects;
let filter = 'todos', q = '';
const NEW: P = { id: null, slug: '', line: 'retail', title: '', meta: '', place: '', description: '', facts: [], seoTitle: '', seoDescription: '', published: false, featured: false, images: [] };
// Todo texto del usuario pasa por esc() antes de entrar a innerHTML; la ruta de foto la genera el servidor y se escapa igual.
const src = (k: string) => esc('/media/' + k);
const LINES: [string, string][] = [['retail', 'Retail'], ['hogar', 'Oficina & Hogar'], ['graficas', 'Gráficas']];
const lineName = (l: string) => LINES.find((x) => x[0] === l)?.[1] ?? l;

/* ---------- listado ---------- */
function render() {
  const cnt: Record<string, number> = { todos: projects.length, retail: projects.filter((p) => p.line === 'retail').length, hogar: projects.filter((p) => p.line === 'hogar').length, graficas: projects.filter((p) => p.line === 'graficas').length, ocultos: projects.filter((p) => !p.published).length };
  $('#pfilter')!.innerHTML = [['todos', 'Todos'], ['retail', 'Retail'], ['hogar', 'Oficina & Hogar'], ['graficas', 'Gráficas'], ['ocultos', 'Ocultos']].map(([k, l]) => `<button class="chip" type="button" aria-pressed="${filter === k}" data-f="${k}">${l}<b>${cnt[k]}</b></button>`).join('');
  $$('#pfilter .chip').forEach((b) => (b.onclick = () => { filter = b.dataset.f!; render(); }));
  const list = projects.filter((p) => (filter === 'todos' || (filter === 'ocultos' ? !p.published : p.line === filter)) && (!q || (p.title + p.meta).toLowerCase().includes(q.toLowerCase())));
  const canDrag = filter === 'todos' && !q;
  const grid = $('#pgrid')!;
  grid.innerHTML = list.map((p) => `<article class="card ${p.published ? '' : 'hid'}" data-id="${p.id}" ${canDrag ? 'draggable="true"' : ''}>
    <div class="ph" data-open="${p.id}">${p.images[0] ? `<img src="${src(p.images[0].key)}" alt="" loading="lazy">` : '<div class="noimg">Sin fotos</div>'}${canDrag ? `<button class="grip" type="button" aria-label="Arrastrar para reordenar «${esc(p.title)}»" tabindex="-1">${ic.grip}</button>` : ''}<span class="ln">${lineName(p.line)}</span>${p.images.length ? `<span class="np">${p.images.length} foto${p.images.length > 1 ? 's' : ''}</span>` : ''}</div>
    <div class="bd" data-open="${p.id}"><h3>${esc(p.title)}</h3><div class="mt">${p.meta ? 'Cliente: ' + esc(p.meta) : '&nbsp;'}</div></div>
    <div class="ft"><button class="sw" type="button" role="switch" aria-checked="${p.published}" data-pub="${p.id}"><span class="t"></span><span class="lb">${p.published ? 'Publicado' : 'Oculto'}</span></button><button class="ed" type="button" data-open="${p.id}">Editar</button></div></article>`).join('')
    + (canDrag ? `<button class="card add" type="button" id="addcard">${ic.plus}Agregar proyecto</button>` : '');
  if (!list.length) grid.innerHTML = '<div class="empty" style="grid-column:1/-1">No hay proyectos que coincidan.</div>';
  $$('#pgrid [data-open]').forEach((e) => (e.onclick = () => openDrawer(Number(e.dataset.open))));
  $$('#pgrid [data-pub]').forEach((b) => (b.onclick = (e) => { e.stopPropagation(); void togglePub(Number(b.dataset.pub)); }));
  const add = $('#addcard'); if (add) add.onclick = () => openDrawer(null);
  if (canDrag) dnd<number>(grid, '.card[data-id]', (el) => Number(el.dataset.id), (from, to) => void reorder(from, to));
  const nav = $$('.nav a').find((a) => a.getAttribute('href') === '/admin/proyectos')?.querySelector('.n'); if (nav) nav.textContent = String(projects.length);
}

async function togglePub(id: number) {
  const p = projects.find((x) => x.id === id)!; const next = !p.published;
  p.published = next; render();
  try {
    await api('PATCH', `/api/admin/projects/${id}`, { published: next });
    toast(`«${p.title}» ${next ? 'publicado' : 'oculto'}`, async () => { try { await api('PATCH', `/api/admin/projects/${id}`, { published: !next }); p.published = !next; render(); } catch (e) { toast((e as Error).message); } });
  } catch (e) { p.published = !next; render(); toast((e as Error).message); }
}

async function reorder(from: number, to: number) {
  const prev = projects.map((p) => p.id!);
  moveBy(projects, (p) => p.id, from, to); render();
  const send = (ids: number[]) => api('POST', '/api/admin/projects/reorder', { ids });
  try { await send(projects.map((p) => p.id!)); toast('Orden actualizado en el sitio', async () => { try { await send(prev); projects.sort((a, b) => prev.indexOf(a.id!) - prev.indexOf(b.id!)); render(); } catch (e) { toast((e as Error).message); } }); }
  catch (e) { projects.sort((a, b) => prev.indexOf(a.id!) - prev.indexOf(b.id!)); render(); toast((e as Error).message); }
}

$('#newp')!.onclick = () => openDrawer(null);
($('#psearch') as HTMLInputElement).oninput = (e) => { q = (e.target as HTMLInputElement).value; render(); };

/* ---------- panel lateral ---------- */
type Drawer = { id: number | null; orig: P; draft: P; tab: 'contenido' | 'fotos'; slugTouched: boolean; busy: boolean; opener: HTMLElement | null };
let dr: Drawer | null = null;
const dirty = () => !!dr && JSON.stringify(dr.draft) !== JSON.stringify(dr.orig);

function openDrawer(id: number | null, tab: Drawer['tab'] = 'contenido') {
  const orig = id ? clone(projects.find((p) => p.id === id)!) : clone(NEW);
  dr = { id, orig, draft: clone(orig), tab, slugTouched: !!id, busy: false, opener: document.activeElement as HTMLElement };
  $('#drawer')!.classList.add('on'); $('#scrim')!.classList.add('on'); $('#drawer')!.setAttribute('aria-hidden', 'false');
  renderDrawer(); setTimeout(() => ($('#d-title') ?? $('#dr-x'))!.focus(), 350);
}
function closeDrawer(force = false) {
  if (!dr) return;
  if (!force && dirty() && !confirm('Tienes cambios sin guardar en este proyecto. ¿Salir sin guardar?')) return;
  $('#drawer')!.classList.remove('on'); $('#scrim')!.classList.remove('on'); $('#drawer')!.setAttribute('aria-hidden', 'true');
  dr.opener?.focus?.(); dr = null;
}
$('#dr-x')!.onclick = () => closeDrawer();
$('#scrim')!.onclick = () => closeDrawer();
document.addEventListener('keydown', (e) => { if (e.key === 'Escape' && dr) closeDrawer(); });
window.addEventListener('beforeunload', (e) => { if (dirty()) { e.preventDefault(); e.returnValue = ''; } });
// El foco no sale del panel mientras está abierto.
$('#drawer')!.addEventListener('keydown', (e) => {
  if ((e as KeyboardEvent).key !== 'Tab') return;
  const f = $$('button:not([disabled]),input:not([disabled]),textarea,[tabindex="0"]', $('#drawer')!).filter((x) => x.offsetParent !== null);
  if (!f.length) return; const first = f[0], last = f[f.length - 1];
  if ((e as KeyboardEvent).shiftKey && document.activeElement === first) { e.preventDefault(); last.focus(); }
  else if (!(e as KeyboardEvent).shiftKey && document.activeElement === last) { e.preventDefault(); first.focus(); }
});

function renderDrawer() {
  const d = dr!.draft;
  $('#dr-t')!.textContent = dr!.id ? 'Editar proyecto' : 'Nuevo proyecto';
  $('#dr-tabs')!.innerHTML = [['contenido', 'Contenido'], ['fotos', `Fotos (${d.images.length})`]].map(([k, l]) => `<button type="button" role="tab" aria-selected="${dr!.tab === k}" data-t="${k}">${l}</button>`).join('');
  $$('#dr-tabs button').forEach((b) => (b.onclick = () => { dr!.tab = b.dataset.t as Drawer['tab']; renderDrawer(); }));
  $('#dr-b')!.innerHTML = { contenido: tabContenido, fotos: tabFotos }[dr!.tab]();
  $('#dr-f')!.innerHTML = `<button class="sw" type="button" role="switch" aria-checked="${d.published}" id="d-pub"><span class="t"></span><span class="lb">${d.published ? 'Publicado' : 'Oculto'}</span></button><span class="sp"></span>${dr!.id ? '<button class="btn line sm" type="button" id="d-del">Eliminar</button>' : ''}<button class="btn line sm" type="button" id="d-x">Cancelar</button><button class="btn sm" type="button" id="d-s">${dr!.id ? 'Guardar' : 'Crear proyecto'}</button>`;
  bind(); flag();
}

function previewCard(d: P) {
  return `<div class="demo"><span class="lbl">Así se ve en el sitio</span><div class="mini"><div class="ph">${d.images[0] ? `<img src="${src(d.images[0].key)}" alt="">` : '<div class="noimg" style="position:absolute;inset:0;display:grid;place-items:center;font-size:.7rem;color:var(--ink-3);font-weight:700;text-transform:uppercase">Sin foto</div>'}</div><div class="tx"><span class="tag" style="font-size:.64rem">${lineName(d.line)}</span><h3 style="margin-top:.4rem">${esc(d.title) || '<span style="color:var(--ink-3)">Nombre del proyecto</span>'}</h3><div class="hint">${esc(d.place)}${d.place && d.meta ? '<br>' : ''}${d.meta ? 'Cliente: ' + esc(d.meta) : ''}</div></div></div></div>`;
}
const err = (name: string, msg: string) => `<span class="err" id="e-${name}">${msg}</span>`;

function tabContenido() {
  const d = dr!.draft;
  return `<div id="pv">${previewCard(d)}</div>
  <div class="f"><label for="d-title">Nombre del proyecto</label><input id="d-title" maxlength="100" value="${esc(d.title)}" placeholder="Ej.: Clinique" aria-describedby="e-title"><div class="cnt" id="c-title">${d.title.length}/100</div>${err('title', 'Escribe el nombre del proyecto.')}</div>
  <div class="two"><div class="f"><span class="lbl" id="l-line">Línea</span><div class="seg" role="group" aria-labelledby="l-line">${LINES.map(([k, l]) => `<button type="button" aria-pressed="${d.line === k}" data-line="${k}">${l}</button>`).join('')}</div></div>
  <div class="f"><label for="d-place">Lugar</label><input id="d-place" maxlength="120" value="${esc(d.place)}" placeholder="Paris Temuco"><span class="hint">Tienda, mall o ciudad.</span></div></div>
  <div class="f"><label for="d-meta">Cliente</label><input id="d-meta" maxlength="120" value="${esc(d.meta)}" placeholder="Cela Cosméticos"><span class="hint">En el sitio, el nombre, el lugar y el cliente se muestran sobre las fotos del proyecto.</span></div>`;
}

function tabFotos() {
  const d = dr!.draft;
  if (!dr!.id) return '<div class="empty">Primero crea el proyecto (botón de abajo). Después podrás subir sus fotos aquí mismo.</div>';
  return `<div class="drop" id="drop" tabindex="0" role="button" aria-label="Agregar fotos">${ic.img.replace('<svg', '<svg style="width:28px;height:28px;margin:0 auto 4px"')}<b class="up-idle">Arrastra fotos aquí o pulsa para elegirlas</b><b class="up-state" id="up-state">Subiendo…</b><span class="hint">JPG, PNG o WebP · se optimizan solas · sin límite de cantidad</span><span class="hint">Medida recomendada: <strong>1800 × 1350 px</strong> (4:3, horizontal), con el tema al centro: el listado y el mix las recortan en cuadrado.</span></div>
  <input type="file" id="file" accept="image/jpeg,image/png,image/webp,image/gif" multiple class="sr" tabindex="-1">
  <p class="err-line hint" id="up-err" role="alert" style="color:var(--ink);font-weight:700"></p>
  ${d.images.length ? `<p class="hint">La <b>primera</b> es la portada. Arrastra para reordenar o usa la estrella. El ícono de cuadritos (abajo a la izquierda de cada foto) dice si la foto puede salir en el <b>mix de proyectos</b> de la página de inicio: negro = sí, tachado = no. Los cambios se guardan con el botón «Guardar».</p><div class="photos" id="photos">${d.images.map((im, i) => `<div class="ph2" draggable="true" data-k="${i}"><div class="im"><img src="${src(im.key)}" alt="">${i === 0 ? '<span class="cover">Portada</span>' : ''}<button class="mixb" type="button" data-mix="${i}" aria-pressed="${im.inMix !== false}" aria-label="Foto ${i + 1} en el mix de la portada" title="${im.inMix !== false ? 'Sale en el mix de la portada · pulsa para quitarla' : 'No sale en el mix de la portada · pulsa para incluirla'}">${im.inMix !== false ? ic.mix : ic.mixOff}</button><div class="tools">${i ? `<button type="button" data-cov="${i}" aria-label="Usar como portada" title="Usar como portada">${ic.star}</button>` : ''}<button type="button" data-rm="${i}" aria-label="Quitar foto ${i + 1}" title="Quitar">${ic.trash}</button></div></div><div class="meta"><input data-alt="${i}" maxlength="200" value="${esc(im.alt)}" placeholder="Describe la foto (accesibilidad y Google)" aria-label="Descripción de la foto ${i + 1}"></div></div>`).join('')}</div>` : '<div class="empty">Este proyecto aún no tiene fotos.</div>'}`;
}

function flag() {
  $('#dr-d')!.classList.toggle('on', dirty());
  const s = $('#d-s') as HTMLButtonElement | null; if (s) s.disabled = dr!.busy || (!!dr!.id && !dirty());
}

function bind() {
  const d = dr!.draft;
  const up = () => { flag(); const pv = $('#pv'); if (pv) pv.innerHTML = previewCard(d); };
  const on = (sel: string, fn: (v: string) => void) => { const el = $<HTMLInputElement>(sel); if (el) el.oninput = () => { fn(el.value); up(); }; };
  on('#d-title', (v) => { d.title = v; if (!dr!.slugTouched) d.slug = slug(v); $('#c-title')!.textContent = v.length + '/100'; $('#d-title')!.closest('.f')!.classList.remove('bad'); });
  on('#d-meta', (v) => (d.meta = v));
  on('#d-place', (v) => (d.place = v));
  $$('[data-line]').forEach((b) => (b.onclick = () => { d.line = b.dataset.line as P['line']; $$('[data-line]').forEach((x) => x.setAttribute('aria-pressed', String(x === b))); up(); }));

  const drop = $('#drop'), file = $<HTMLInputElement>('#file');
  if (drop && file) {
    drop.onclick = () => file.click();
    drop.onkeydown = (e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); file.click(); } };
    file.onchange = () => { void upload([...(file.files ?? [])]); file.value = ''; };
    ['dragenter', 'dragover'].forEach((ev) => drop.addEventListener(ev, (e) => { if ((e as DragEvent).dataTransfer?.types.includes('Files')) { e.preventDefault(); drop.classList.add('over'); } }));
    ['dragleave', 'drop'].forEach((ev) => drop.addEventListener(ev, (e) => { e.preventDefault(); drop.classList.remove('over'); if (ev === 'drop') void upload([...((e as DragEvent).dataTransfer?.files ?? [])]); }));
  }
  $$<HTMLInputElement>('[data-alt]').forEach((i) => (i.oninput = () => { d.images[Number(i.dataset.alt)].alt = i.value; flag(); }));
  $$('[data-rm]').forEach((b) => (b.onclick = () => { const i = Number(b.dataset.rm), [rm] = d.images.splice(i, 1); renderDrawer(); toast('Foto quitada (se elimina al guardar)', () => { if (dr) { dr.draft.images.splice(i, 0, rm); renderDrawer(); } }); }));
  $$('[data-mix]').forEach((b) => (b.onclick = () => { const im = d.images[Number(b.dataset.mix)]; im.inMix = im.inMix === false; renderDrawer(); $<HTMLButtonElement>(`[data-mix="${b.dataset.mix}"]`)?.focus(); }));
  $$('[data-cov]').forEach((b) => (b.onclick = () => { const [it] = d.images.splice(Number(b.dataset.cov), 1); d.images.unshift(it); renderDrawer(); }));
  const ph = $('#photos'); if (ph) dnd<number>(ph, '.ph2', (el) => Number(el.dataset.k), (a, b2) => { const [it] = d.images.splice(a, 1); d.images.splice(b2, 0, it); renderDrawer(); });
  $('#d-pub')!.onclick = () => { d.published = !d.published; renderDrawer(); };
  $('#d-x')!.onclick = () => closeDrawer();
  $('#d-s')!.onclick = () => void save();
  const del = $('#d-del'); if (del) del.onclick = () => void remove();
}

async function upload(files: File[]) {
  if (!dr?.id) return;
  const box = $('#up-err'); if (box) box.textContent = '';
  files = files.filter((f) => f.type.startsWith('image/'));
  if (!files.length) { if (box) box.textContent = 'Elige archivos de imagen (JPG, PNG o WebP).'; return; }
  const mine = dr, drop = $('#drop'); drop?.classList.add('busy'); const state = $('#up-state'); if (state) state.textContent = `Subiendo ${files.length} foto${files.length > 1 ? 's' : ''}…`;
  try {
    // De una en una para no superar el tope de tamaño de la petición y poder informar cada error.
    const added: Img[] = [];
    for (const f of files) {
      const fd = new FormData(); fd.append('fotos', f);
      const r = await api<{ images: Img[] }>('POST', `/api/admin/projects/${mine.id}/images`, fd);
      added.push(...r.images);
      mine.orig.images.push(...clone(r.images)); mine.draft.images.push(...r.images);
      const sp = projects.find((p) => p.id === mine.id); if (sp) sp.images.push(...clone(r.images));
    }
    if (dr === mine) renderDrawer(); render();
    toast(`${added.length} foto${added.length > 1 ? 's' : ''} subida${added.length > 1 ? 's' : ''}`);
  } catch (e) {
    if (dr === mine) { renderDrawer(); const b = $('#up-err'); if (b) b.textContent = (e as Error).message; }
  } finally { drop?.classList.remove('busy'); }
}

function showErrors(fields: Record<string, string>) {
  clearErrors($('#drawer')!);
  if (dr) { dr.tab = 'contenido'; renderDrawer(); }
  for (const [k, m] of Object.entries(fields)) {
    const el = $(k === 'title' || k === 'slug' ? '#d-title' : k === 'meta' ? '#d-meta' : k === 'place' ? '#d-place' : '#dr-b');
    if (el && el.closest('.f')) { fieldError(el, m); el.focus(); } else toast(m);
  }
}

async function save() {
  if (!dr || dr.busy) return;
  const mine = dr, d = mine.draft;
  const body = { title: d.title, slug: d.slug, line: d.line, meta: d.meta, place: d.place, description: d.description, seoTitle: d.seoTitle, seoDescription: d.seoDescription, facts: d.facts, published: d.published, featured: d.featured, ...(mine.id ? { images: d.images.map((i) => ({ id: i.id, alt: i.alt, inMix: i.inMix !== false })) } : {}) };
  if (body.title.trim().length < 2) return showErrors({ title: 'Escribe el nombre del proyecto.' });
  mine.busy = true; flag(); const btn = $('#d-s'); if (btn) btn.textContent = 'Guardando…';
  try {
    const r = await api<{ project: P }>(mine.id ? 'PUT' : 'POST', mine.id ? `/api/admin/projects/${mine.id}` : '/api/admin/projects', body);
    const i = projects.findIndex((p) => p.id === r.project.id); if (i >= 0) projects[i] = r.project; else projects.push(r.project);
    render();
    if (!mine.id) { closeDrawer(true); toast(`«${r.project.title}» creado. Ahora sube sus fotos.`); openDrawer(r.project.id, 'fotos'); }
    else { closeDrawer(true); toast('Cambios guardados'); }
  } catch (e) {
    mine.busy = false; if (dr === mine) { renderDrawer(); if (e instanceof ApiError && Object.keys(e.fields).length) showErrors(e.fields); else toast((e as Error).message); }
  }
}

async function remove() {
  if (!dr?.id) return;
  const p = projects.find((x) => x.id === dr!.id)!;
  if (!confirm(`¿Eliminar «${p.title}»? Se borrarán también sus fotos y no se puede deshacer.`)) return;
  try { await api('DELETE', `/api/admin/projects/${p.id}`); projects = projects.filter((x) => x.id !== p.id); closeDrawer(true); render(); toast(`«${p.title}» eliminado`); }
  catch (e) { toast((e as Error).message); }
}

render();
