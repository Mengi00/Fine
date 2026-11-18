import { $, $$, api, dnd, esc, fieldError, clearErrors, ic, moveBy, pageData, saveBar, toast, toastNext } from './common';

export type Item = { id: number | null; a: string; b: string; published: boolean; _k: number };
type Kind = 'testimonials' | 'faq';
const CFG = {
  testimonials: { api: '/api/admin/testimonials', one: 'testimonio', pub: ['Publicado', 'Oculto'], names: ['quote', 'author'], navHref: '/admin/testimonios' },
  faq: { api: '/api/admin/faq', one: 'pregunta', pub: ['Publicada', 'Oculta'], names: ['question', 'answer'], navHref: '/admin/preguntas' },
} as const;

export function listPage(kind: Kind) {
  const cfg = CFG[kind], isT = kind === 'testimonials';
  const rows = pageData<{ items: { id: number; a: string; b: string; published: boolean }[] }>().items;
  let seq = 0;
  const mk = (r: { id: number | null; a: string; b: string; published: boolean }): Item => ({ ...r, _k: ++seq });
  let items: Item[] = rows.map(mk);
  let saved = JSON.stringify(rows.map((r) => [r.id, r.a, r.b, r.published]));
  const snap = () => JSON.stringify(items.filter((i) => i.id || i.a.trim() || i.b.trim()).map((r) => [r.id, r.a, r.b, r.published]));
  const bar = saveBar({ isDirty: () => snap() !== saved, save, discard: () => { items = (JSON.parse(saved) as [number, string, string, boolean][]).map(([id, a, b, published]) => mk({ id, a, b, published })); draw(); } });
  const root = $('#list')!;

  function count() { const n = $$('.nav a').find((a) => a.getAttribute('href') === cfg.navHref)?.querySelector('.n'); if (n) n.textContent = isT ? `${items.filter((i) => i.published && (i.a.trim() || i.b.trim())).length}/${items.length}` : String(items.length); }

  function draw() {
    root.innerHTML = items.map((it) => `<div class="item ${it.published ? '' : 'hid'}" data-k="${it._k}" draggable="true"><button class="gripb" type="button" aria-label="Arrastrar para reordenar" tabindex="-1">${ic.grip}</button>
      <div class="grp">${isT
        ? `<div class="f"><textarea data-f="a" class="q" aria-label="Cita" rows="2" maxlength="400" placeholder="Lo que dijo el cliente">${esc(it.a)}</textarea><span class="err"></span></div><div class="f"><input data-f="b" class="au" maxlength="100" value="${esc(it.b)}" aria-label="Quién lo dice" placeholder="Nombre, cargo o empresa"><span class="err"></span></div>`
        : `<div class="f"><input data-f="a" class="q" maxlength="200" value="${esc(it.a)}" aria-label="Pregunta" placeholder="Pregunta"><span class="err"></span></div><div class="f"><textarea data-f="b" aria-label="Respuesta" rows="2" maxlength="1000" placeholder="Respuesta" style="color:var(--ink-2)">${esc(it.b)}</textarea><span class="err"></span></div>`}</div>
      <div class="act"><button class="sw" type="button" role="switch" aria-checked="${it.published}" data-pub><span class="t"></span><span class="lb">${it.published ? cfg.pub[0] : cfg.pub[1]}</span></button><button class="ico" type="button" data-rm aria-label="Eliminar">${ic.trash}</button></div></div>`).join('')
      + `<button class="addrow" type="button" id="add">${ic.plus}Agregar ${cfg.one}</button>`;
    const find = (el: Element) => items.find((x) => x._k === Number((el.closest('.item') as HTMLElement).dataset.k))!;
    $$('textarea', root).forEach((t) => { const fit = () => { t.style.height = 'auto'; t.style.height = t.scrollHeight + 2 + 'px'; }; fit(); t.addEventListener('input', fit); });
    $$<HTMLInputElement>('[data-f]', root).forEach((el) => (el.oninput = () => { find(el)[el.dataset.f as 'a' | 'b'] = el.value; el.closest('.f')!.classList.remove('bad'); bar.refresh(); count(); }));
    $$('[data-pub]', root).forEach((b) => (b.onclick = () => { const it = find(b); it.published = !it.published; draw(); bar.refresh(); count(); }));
    $$('[data-rm]', root).forEach((b) => (b.onclick = () => { const it = find(b), i = items.indexOf(it); items.splice(i, 1); draw(); bar.refresh(); count(); toast('Eliminado (se confirma al guardar)', () => { items.splice(i, 0, it); draw(); bar.refresh(); count(); }); }));
    $('#add')!.onclick = () => { items.push(mk({ id: null, a: '', b: '', published: true })); draw(); bar.refresh(); count(); const last = $$('.item', root).pop()!; $<HTMLInputElement>('[data-f]', last)!.focus(); };
    dnd<number>(root, '.item', (el) => Number(el.dataset.k), (a, b) => { moveBy(items, (x) => x._k, a, b); draw(); bar.refresh(); });
    count();
  }

  async function save() {
    clearErrors(root);
    const payload = items.map((i) => ({ id: i.id, [cfg.names[0]]: i.a, [cfg.names[1]]: i.b, published: i.published }));
    try {
      await api('PUT', cfg.api, { items: payload });
      toastNext('Cambios guardados'); location.reload();
    } catch (e) {
      const fields = (e as { fields?: Record<string, string> }).fields ?? {};
      const keys = Object.keys(fields).filter((k) => /^\d+\./.test(k));
      if (!keys.length) { toast((e as Error).message); return; }
      let firstEl: HTMLElement | null = null;
      for (const k of keys) {
        const [n, name] = k.split('.'); const row = items[Number(n)]; if (!row) continue;
        const el = $(`.item[data-k="${row._k}"] [data-f="${name === cfg.names[0] ? 'a' : 'b'}"]`) as HTMLElement | null;
        if (el) { fieldError(el, fields[k]); firstEl ??= el; }
      }
      firstEl?.focus(); toast('Revisa los campos marcados');
    }
  }

  draw();
}
