import { $, $$, ApiError, api, clearErrors, clone, dnd, esc, fieldError, ic, moveBy, pageData, slug, toast } from './common';

type Img = { id: number; key: string; alt: string };
type P = { id: number | null; slug: string; line: 'retail' | 'hogar'; title: string; meta: string; description: string; facts: [string, string][]; seoTitle: string; seoDescription: string; published: boolean; images: Img[] };

const MAX_PHOTOS = 8;
let projects: P[] = pageData<{ projects: P[] }>().projects;
let filter = 'todos', q = '';
const NEW: P = { id: null, slug: '', line: 'retail', title: '', meta: '', description: '', facts: [], seoTitle: '', seoDescription: '', published: false, images: [] };
// Todo texto del usuario pasa por esc() antes de entrar a innerHTML; la ruta de foto la genera el servidor y se escapa igual.
const src = (k: string) => esc('/media/' + k);
const lineName = (l: string) => (l === 'retail' ? 'Retail' : 'Hogar');

/* ---------- listado ---------- */
function render() {
  const cnt: Record<string, number> = { todos: projects.length, retail: projects.filter((p) => p.line === 'retail').length, hogar: projects.filter((p) => p.line === 'hogar').length, ocultos: projects.filter((p) => !p.published).length };
  $('#pfilter')!.innerHTML = [['todos', 'Todos'], ['retail', 'Retail'], ['hogar', 'Hogar'], ['ocultos', 'Ocultos']].map(([k, l]) => `<button class="chip" type="button" aria-pressed="${filter === k}" data-f="${k}">${l}<b>${cnt[k]}</b></button>`).join('');
  $$('#pfilter .chip').forEach((b) => (b.onclick = () => { filter = b.dataset.f!; render(); }));
  const list = projects.filter((p) => (filter === 'todos' || (filter === 'ocultos' ? !p.published : p.line === filter)) && (!q || (p.title + p.meta).toLowerCase().includes(q.toLowerCase())));
  const canDrag = filter === 'todos' && !q;
  const grid = $('#pgrid')!;
  grid.innerHTML = list.map((p) => `<article class="card ${p.published ? '' : 'hid'}" data-id="${p.id}" ${canDrag ? 'draggable="true"' : ''}>
    <div class="ph" data-open="${p.id}">${p.images[0] ? `<img src="${src(p.images[0].key)}" alt="" loading="lazy">` : '<div class="noimg">Sin fotos</div>'}${canDrag ? `<button class="grip" type="button" aria-label="Arrastrar para reordenar «${esc(p.title)}»" tabindex="-1">${ic.grip}</button>` : ''}<span class="ln">${lineName(p.line)}</span>${p.images.length ? `<span class="np">${p.images.length} foto${p.images.length > 1 ? 's' : ''}</span>` : ''}</div>
    <div class="bd" data-open="${p.id}"><h3>${esc(p.title)}</h3><div class="mt">${esc(p.meta) || '&nbsp;'}</div></div>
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
type Drawer = { id: number | null; orig: P; draft: P; tab: 'contenido' | 'fotos' | 'google'; slugTouched: boolean; busy: boolean; opener: HTMLElement | null };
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
  $('#dr-tabs')!.innerHTML = [['contenido', 'Contenido'], ['fotos', `Fotos (${d.images.length})`], ['google', 'Google']].map(([k, l]) => `<button type="button" role="tab" aria-selected="${dr!.tab === k}" data-t="${k}">${l}</button>`).join('');
  $$('#dr-tabs button').forEach((b) => (b.onclick = () => { dr!.tab = b.dataset.t as Drawer['tab']; renderDrawer(); }));
  $('#dr-b')!.innerHTML = { contenido: tabContenido, fotos: tabFotos, google: tabGoogle }[dr!.tab]();
  $('#dr-f')!.innerHTML = `<button class="sw" type="button" role="switch" aria-checked="${d.published}" id="d-pub"><span class="t"></span><span class="lb">${d.published ? 'Publicado' : 'Oculto'}</span></button><span class="sp"></span>${dr!.id ? '<button class="btn line sm" type="button" id="d-del">Eliminar</button>' : ''}<button class="btn line sm" type="button" id="d-x">Cancelar</button><button class="btn sm" type="button" id="d-s">${dr!.id ? 'Guardar' : 'Crear proyecto'}</button>`;
  bind(); flag();
}

function previewCard(d: P) {
  return `<div class="demo"><span class="lbl">Así se ve en el sitio</span><div class="mini"><div class="ph">${d.images[0] ? `<img src="${src(d.images[0].key)}" alt="">` : '<div class="noimg" style="position:absolute;inset:0;display:grid;place-items:center;font-size:.7rem;color:var(--ink-3);font-weight:700;text-transform:uppercase">Sin foto</div>'}</div><div class="tx"><span class="tag" style="font-size:.64rem">${lineName(d.line)}</span><h3 style="margin-top:.4rem">${esc(d.title) || '<span style="color:var(--ink-3)">Título del proyecto</span>'}</h3><div class="hint">${esc(d.meta)}</div><p class="hint" style="margin-top:.3rem;color:var(--ink-2)">${esc(d.description)}</p><div class="hint" style="margin-top:.4rem">${d.facts.filter((f) => f[0] && f[1]).map((f) => `${esc(f[0])} <b style="color:var(--ink)">${esc(f[1])}</b>`).join(' · ')}</div></div></div></div>`;
}
const err = (name: string, msg: string) => `<span class="err" id="e-${name}">${msg}</span>`;

function tabContenido() {
  const d = dr!.draft;
  return `<div id="pv">${previewCard(d)}</div>
  <div class="f"><label for="d-title">Título</label><input id="d-title" maxlength="100" value="${esc(d.title)}" placeholder="Ej.: Living a medida" aria-describedby="e-title"><div class="cnt" id="c-title">${d.title.length}/100</div>${err('title', 'Escribe el título del proyecto.')}</div>
  <div class="two"><div class="f"><span class="lbl" id="l-line">Línea</span><div class="seg" role="group" aria-labelledby="l-line"><button type="button" aria-pressed="${d.line === 'retail'}" data-line="retail">Retail</button><button type="button" aria-pressed="${d.line === 'hogar'}" data-line="hogar">Hogar</button></div></div>
  <div class="f"><label for="d-meta">Cliente y año</label><input id="d-meta" maxlength="120" value="${esc(d.meta)}" placeholder="Cadena de decoración · 2025"></div></div>
  <div class="f"><label for="d-desc">Descripción</label><textarea id="d-desc" maxlength="600">${esc(d.description)}</textarea><div class="cnt" id="c-desc">${d.description.length}/600</div></div>
  <div class="f"><span class="lbl">Cifras destacadas <span class="hint" style="text-transform:none;letter-spacing:0;font-weight:400">(hasta 4)</span></span>
    ${d.facts.map((f, i) => `<div class="factrow"><input data-fk="${i}" maxlength="30" value="${esc(f[0])}" placeholder="Nombre" aria-label="Cifra ${i + 1}, nombre"><input data-fv="${i}" maxlength="30" value="${esc(f[1])}" placeholder="Valor" aria-label="Cifra ${i + 1}, valor"><button class="ico" type="button" data-fd="${i}" aria-label="Quitar cifra ${i + 1}">${ic.trash}</button></div>`).join('')}
    ${d.facts.length < 4 ? `<button class="btn ghost sm" type="button" id="addfact" style="justify-self:start">${ic.plus} Agregar cifra</button>` : ''}</div>`;
}

function tabFotos() {
  const d = dr!.draft;
  if (!dr!.id) return '<div class="empty">Primero crea el proyecto (botón de abajo). Después podrás subir sus fotos aquí mismo.</div>';
  return `<div class="drop" id="drop" tabindex="0" role="button" aria-label="Agregar fotos">${ic.img.replace('<svg', '<svg style="width:28px;height:28px;margin:0 auto 4px"')}<b class="up-idle">Arrastra fotos aquí o pulsa para elegirlas</b><b class="up-state" id="up-state">Subiendo…</b><span class="hint">JPG, PNG o WebP · se optimizan solas · hasta ${MAX_PHOTOS} fotos</span></div>
  <input type="file" id="file" accept="image/jpeg,image/png,image/webp,image/gif" multiple class="sr" tabindex="-1">
  <p class="err-line hint" id="up-err" role="alert" style="color:var(--ink);font-weight:700"></p>
  ${d.images.length ? `<p class="hint">La <b>primera</b> es la portada. Arrastra para reordenar o usa la estrella. Los cambios se guardan con el botón «Guardar».</p><div class="photos" id="photos">${d.images.map((im, i) => `<div class="ph2" draggable="true" data-k="${i}"><div class="im"><img src="${src(im.key)}" alt="">${i === 0 ? '<span class="cover">Portada</span>' : ''}<div class="tools">${i ? `<button type="button" data-cov="${i}" aria-label="Usar como portada" title="Usar como portada">${ic.star}</button>` : ''}<button type="button" data-rm="${i}" aria-label="Quitar foto ${i + 1}" title="Quitar">${ic.trash}</button></div></div><div class="meta"><input data-alt="${i}" maxlength="200" value="${esc(im.alt)}" placeholder="Describe la foto (accesibilidad y Google)" aria-label="Descripción de la foto ${i + 1}"></div></div>`).join('')}</div>` : '<div class="empty">Este proyecto aún no tiene fotos.</div>'}`;
}

function tabGoogle() {
  const d = dr!.draft, sl = d.slug || slug(d.title) || 'nuevo-proyecto';
  return `<div class="gsnip"><div class="u">fine.cl › proyectos › ${esc(sl)}</div><div class="t" id="g-t">${esc((d.seoTitle || d.title || 'Título del proyecto') + ' — Fine Muebles')}</div><div class="d" id="g-d">${esc(d.seoDescription || d.description || 'La descripción del proyecto aparecerá aquí.')}</div></div>
  <p class="hint">Así podría verse en los resultados de Google. Si dejas los campos vacíos, se usan el título y la descripción del proyecto.</p>
  <div class="f"><label for="d-seot">Título para Google <span class="hint" style="text-transform:none;letter-spacing:0">(opcional)</span></label><input id="d-seot" maxlength="70" value="${esc(d.seoTitle)}"><div class="cnt" id="c-seot">${d.seoTitle.length}/70</div></div>
  <div class="f"><label for="d-seod">Descripción para Google <span class="hint" style="text-transform:none;letter-spacing:0">(opcional)</span></label><textarea id="d-seod" maxlength="160">${esc(d.seoDescription)}</textarea><div class="cnt" id="c-seod">${d.seoDescription.length}/160</div></div>
  <div class="f"><label for="d-slug">Dirección web</label><input id="d-slug" maxlength="60" value="${esc(d.slug)}" placeholder="se arma sola desde el título" aria-describedby="e-slug">${err('slug', '')}<span class="hint">fine.cl/proyectos/<b id="g-slug">${esc(sl)}</b> · solo letras, números y guiones</span></div>`;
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
  on('#d-desc', (v) => { d.description = v; $('#c-desc')!.textContent = v.length + '/600'; });
  on('#d-seot', (v) => { d.seoTitle = v; $('#c-seot')!.textContent = v.length + '/70'; $('#g-t')!.textContent = (v || d.title || 'Título del proyecto') + ' — Fine Muebles'; });
  on('#d-seod', (v) => { d.seoDescription = v; $('#c-seod')!.textContent = v.length + '/160'; $('#g-d')!.textContent = v || d.description || ''; });
  const sl = $<HTMLInputElement>('#d-slug');
  if (sl) sl.oninput = () => { d.slug = slug(sl.value); dr!.slugTouched = true; $('#g-slug')!.textContent = d.slug || slug(d.title); $('#d-slug')!.closest('.f')!.classList.remove('bad'); flag(); };
  $$('[data-line]').forEach((b) => (b.onclick = () => { d.line = b.dataset.line as P['line']; $$('[data-line]').forEach((x) => x.setAttribute('aria-pressed', String(x === b))); up(); }));
  $$<HTMLInputElement>('[data-fk]').forEach((i) => (i.oninput = () => { d.facts[Number(i.dataset.fk)][0] = i.value; up(); }));
  $$<HTMLInputElement>('[data-fv]').forEach((i) => (i.oninput = () => { d.facts[Number(i.dataset.fv)][1] = i.value; up(); }));
  $$('[data-fd]').forEach((b) => (b.onclick = () => { d.facts.splice(Number(b.dataset.fd), 1); renderDrawer(); }));
  const af = $('#addfact'); if (af) af.onclick = () => { d.facts.push(['', '']); renderDrawer(); setTimeout(() => $$('[data-fk]').pop()?.focus(), 30); };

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
  const room = MAX_PHOTOS - dr.draft.images.length;
  if (room <= 0) { if (box) box.textContent = `Un proyecto admite hasta ${MAX_PHOTOS} fotos.`; return; }
  const skipped = files.length - room; files = files.slice(0, room);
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
    toast(`${added.length} foto${added.length > 1 ? 's' : ''} subida${added.length > 1 ? 's' : ''}` + (skipped > 0 ? ` (${skipped} no cabían)` : ''));
  } catch (e) {
    if (dr === mine) { renderDrawer(); const b = $('#up-err'); if (b) b.textContent = (e as Error).message; }
  } finally { drop?.classList.remove('busy'); }
}

function showErrors(fields: Record<string, string>) {
  clearErrors($('#drawer')!);
  const tabOf = (k: string) => (['seoTitle', 'seoDescription', 'slug'].includes(k) ? 'google' : 'contenido');
  const first = Object.keys(fields)[0]; if (first && dr) { dr.tab = tabOf(first); renderDrawer(); }
  for (const [k, m] of Object.entries(fields)) {
    const el = $(k === 'title' ? '#d-title' : k === 'slug' ? '#d-slug' : k === 'description' ? '#d-desc' : k === 'meta' ? '#d-meta' : '#dr-b');
    if (el && el.closest('.f')) { fieldError(el, m); el.focus(); } else toast(m);
  }
}

async function save() {
  if (!dr || dr.busy) return;
  const mine = dr, d = mine.draft;
  const body = { title: d.title, slug: d.slug, line: d.line, meta: d.meta, description: d.description, seoTitle: d.seoTitle, seoDescription: d.seoDescription, facts: d.facts.filter((f) => f[0].trim() && f[1].trim()), published: d.published, ...(mine.id ? { images: d.images.map((i) => ({ id: i.id, alt: i.alt })) } : {}) };
  if (body.title.trim().length < 2) return showErrors({ title: 'Escribe el título del proyecto.' });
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
