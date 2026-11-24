import { $, $$, ApiError, api, dnd, esc, ic, moveBy, pageData, toast } from './common';

export type SiteImg = { id: number; slot: string; key: string; alt: string; sort: number };
let imgs: SiteImg[] = pageData<{ images: SiteImg[] }>().images ?? [];
const url = (k: string) => esc('/media/' + k);
const bySlot = (s: string) => imgs.filter((i) => i.slot === s).sort((a, b) => a.sort - b.sort || a.id - b.id);

async function send(slot: string, file: File): Promise<SiteImg> {
  const fd = new FormData(); fd.append('slot', slot); fd.append('foto', file);
  return (await api<{ image: SiteImg }>('POST', '/api/admin/site-images', fd)).image;
}
const errText = (e: unknown) => (e instanceof ApiError ? e.message : 'No pude subir la foto.');

/** Casillas con una sola foto: subir/cambiar y quitar. Markup: .slotbox[data-slot][data-ratio][data-svg] */
function mountSingle(box: HTMLElement) {
  const slot = box.dataset.slot!, ratio = box.dataset.ratio ?? '4/3', svg = box.dataset.svg === '1';
  const accept = svg ? 'image/jpeg,image/png,image/webp,image/svg+xml,.svg' : 'image/jpeg,image/png,image/webp';
  const draw = () => {
    const cur = bySlot(slot)[0];
    // Todo lo que viene de la base pasa por esc() antes de entrar a innerHTML.
    box.innerHTML = `<div class="slot ${cur ? '' : 'empty'}" style="aspect-ratio:${esc(ratio)}${svg ? ';background:#fff' : ''}" data-drop>${cur ? `<img src="${url(cur.key)}" alt="" style="${svg ? 'object-fit:contain;padding:8px' : ''}">` : '<span>Sin foto</span>'}</div>
    <div class="row" style="gap:8px;margin-top:8px"><button class="btn sm" type="button" data-pick>${cur ? 'Cambiar' : 'Subir foto'}</button>${cur ? '<button class="btn line sm" type="button" data-rm>Quitar</button>' : ''}<span class="busy hint" hidden>Subiendo…</span></div>
    <input type="file" accept="${accept}" class="sr" tabindex="-1" aria-label="Elegir archivo para ${esc(box.dataset.label ?? slot)}">`;
    const file = $<HTMLInputElement>('input', box)!, busy = $('.busy', box)!;
    const up = async (f?: File) => {
      if (!f) return; busy.hidden = false;
      try { const r = await send(slot, f); imgs = imgs.filter((i) => i.slot !== slot).concat(r); draw(); toast('Foto guardada'); }
      catch (e) { busy.hidden = true; toast(errText(e)); }
    };
    $('[data-pick]', box)!.onclick = () => file.click();
    file.onchange = () => { void up(file.files?.[0]); file.value = ''; };
    const dz = $('[data-drop]', box)!;
    dz.addEventListener('dragover', (e) => { if ((e as DragEvent).dataTransfer?.types.includes('Files')) { e.preventDefault(); dz.classList.add('over'); } });
    dz.addEventListener('dragleave', () => dz.classList.remove('over'));
    dz.addEventListener('drop', (e) => { e.preventDefault(); dz.classList.remove('over'); void up((e as DragEvent).dataTransfer?.files?.[0]); });
    const rm = $('[data-rm]', box);
    if (rm) rm.onclick = async () => {
      if (!confirm('¿Quitar esta foto? En el sitio quedará un recuadro gris hasta que subas otra.')) return;
      const id = cur!.id;
      try { await api('DELETE', `/api/admin/site-images/${id}`); imgs = imgs.filter((i) => i.id !== id); draw(); toast('Foto quitada'); } catch (e) { toast((e as Error).message); }
    };
  };
  draw();
}

/** Listas de fotos (taller) o de logos con nombre (marcas). Markup: .listbox[data-slot][data-max][data-ratio][data-brand] */
function mountList(box: HTMLElement) {
  const slot = box.dataset.slot!, max = Number(box.dataset.max ?? 12), ratio = box.dataset.ratio ?? '3/4', brand = box.dataset.brand === '1';
  const accept = brand ? 'image/jpeg,image/png,image/webp,image/svg+xml,.svg' : 'image/jpeg,image/png,image/webp';
  const sync = () => { const c = $(`[data-count="${slot}"]`); if (c) c.textContent = String(bySlot(slot).length); };
  const draw = () => {
    const list = bySlot(slot);
    const items = brand
      ? list.map((im) => `<div class="brandrow" draggable="true" data-id="${im.id}"><span class="gripb" aria-hidden="true">${ic.grip}</span><div class="pv"><img src="${url(im.key)}" alt=""></div><input data-alt="${im.id}" maxlength="100" value="${esc(im.alt)}" aria-label="Nombre de la marca" placeholder="Nombre de la marca"><button class="btn line sm" type="button" data-rm="${im.id}">Quitar</button></div>`).join('')
      : `<div class="slots">${list.map((im, i) => `<div class="slot" draggable="true" data-id="${im.id}" style="aspect-ratio:${esc(ratio)}"><img src="${url(im.key)}" alt=""><i>${i + 1}</i><button class="x" type="button" data-rm="${im.id}" aria-label="Quitar foto ${i + 1}">${ic.trash}</button></div>`).join('')}</div>`;
    box.innerHTML = `${items || '<div class="empty">Aún no hay elementos.</div>'}
      <div class="up" tabindex="0" role="button" data-add ${list.length >= max ? 'hidden' : ''}>+ ${brand ? 'Agregar logo' : 'Agregar fotos'} <span class="hint" style="text-transform:none;letter-spacing:0;font-weight:400">· arrastra archivos aquí o pulsa · hasta ${max}</span></div>
      <p class="hint" role="alert" data-err></p><input type="file" multiple accept="${accept}" class="sr" tabindex="-1" aria-label="Elegir archivos">`;
    sync();
    const file = $<HTMLInputElement>('input[type=file]', box)!, add = $('[data-add]', box)!, err = $('[data-err]', box)!;
    const up = async (fs: File[]) => {
      err.textContent = ''; fs = fs.slice(0, Math.max(0, max - bySlot(slot).length));
      if (!fs.length) { err.textContent = `Esta lista admite hasta ${max}.`; return; }
      add.textContent = `Subiendo ${fs.length}…`; let ok = 0, msg = '';
      for (const f of fs) { try { imgs.push(await send(slot, f)); ok++; } catch (e) { msg = errText(e); break; } }
      draw(); if (msg) $('[data-err]', box)!.textContent = msg; if (ok) toast(`${ok} subida${ok > 1 ? 's' : ''}`);
    };
    add.onclick = () => file.click();
    add.onkeydown = (e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); file.click(); } };
    file.onchange = () => { void up([...(file.files ?? [])]); file.value = ''; };
    add.addEventListener('dragover', (e) => { if ((e as DragEvent).dataTransfer?.types.includes('Files')) { e.preventDefault(); add.classList.add('over'); } });
    add.addEventListener('dragleave', () => add.classList.remove('over'));
    add.addEventListener('drop', (e) => { e.preventDefault(); add.classList.remove('over'); void up([...((e as DragEvent).dataTransfer?.files ?? [])]); });
    $$('[data-rm]', box).forEach((b) => (b.onclick = async () => {
      if (!confirm('¿Quitar este elemento? No se puede deshacer.')) return;
      const id = Number(b.dataset.rm);
      try { await api('DELETE', `/api/admin/site-images/${id}`); imgs = imgs.filter((i) => i.id !== id); draw(); toast('Quitado'); } catch (e) { toast((e as Error).message); }
    }));
    $$<HTMLInputElement>('[data-alt]', box).forEach((inp) => (inp.onchange = async () => {
      const id = Number(inp.dataset.alt);
      try { await api('PUT', `/api/admin/site-images/${id}`, { alt: inp.value }); const im = imgs.find((x) => x.id === id); if (im) im.alt = inp.value.trim(); toast('Nombre guardado'); } catch (e) { toast((e as Error).message); }
    }));
    dnd<number>(box, '[data-id]', (el) => Number(el.dataset.id), async (from, to) => {
      const prev = new Map(bySlot(slot).map((i) => [i.id, i.sort])), cur = bySlot(slot);
      moveBy(cur, (x) => x.id, from, to); cur.forEach((im, i) => (im.sort = i)); draw();
      try { await api('POST', '/api/admin/site-images/reorder', { slot, ids: cur.map((i) => i.id) }); toast('Orden guardado'); }
      catch (e) { imgs.filter((i) => i.slot === slot).forEach((im) => (im.sort = prev.get(im.id) ?? 0)); draw(); toast((e as Error).message); }
    });
  };
  draw();
}

export function mountSlots() {
  $$('.slotbox').forEach(mountSingle);
  $$('.listbox').forEach(mountList);
}
