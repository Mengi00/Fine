document.body.classList.remove('no-js');

/* menú móvil */
const burger = document.getElementById('burger');
const drawer = document.getElementById('drawer');
if (burger && drawer) {
  const close = () => { drawer.classList.remove('is-open'); burger.setAttribute('aria-expanded', 'false'); burger.setAttribute('aria-label', 'Abrir menú'); };
  burger.addEventListener('click', () => {
    const o = drawer.classList.toggle('is-open');
    burger.setAttribute('aria-expanded', String(o));
    burger.setAttribute('aria-label', o ? 'Cerrar menú' : 'Abrir menú');
  });
  drawer.addEventListener('click', (e) => { if ((e.target as Element).closest('a')) close(); });
  document.addEventListener('keydown', (e) => { if (e.key === 'Escape') close(); });
}

/* carruseles: flechas, y se ocultan si todo cabe */
document.querySelectorAll<HTMLElement>('[data-car]').forEach((car) => {
  const track = car.querySelector<HTMLElement>('.track')!;
  const l = car.querySelector<HTMLButtonElement>('.arr--l')!, r = car.querySelector<HTMLButtonElement>('.arr--r')!;
  const step = () => track.clientWidth * 0.8;
  const upd = () => {
    const max = track.scrollWidth - track.clientWidth - 2;
    l.hidden = r.hidden = max <= 0;
    if (max > 0) { l.hidden = track.scrollLeft <= 2; r.hidden = track.scrollLeft >= max; }
  };
  l.addEventListener('click', () => track.scrollBy({ left: -step(), behavior: 'smooth' }));
  r.addEventListener('click', () => track.scrollBy({ left: step(), behavior: 'smooth' }));
  track.addEventListener('scroll', upd, { passive: true });
  addEventListener('resize', upd);
  upd();
});

const reduceMotion = matchMedia('(prefers-reduced-motion: reduce)').matches;
const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));

/** Pausa una animación en bucle mientras el usuario la mira de cerca, la pestaña está oculta o el bloque no está en pantalla. */
function pauser(el: HTMLElement) {
  let hover = false, focus = false, onScreen = true;
  el.addEventListener('pointerenter', () => { hover = true; });
  el.addEventListener('pointerleave', () => { hover = false; });
  el.addEventListener('focusin', () => { focus = true; });
  el.addEventListener('focusout', () => { focus = el.contains(document.activeElement); });
  new IntersectionObserver(([e]) => { onScreen = e.isIntersecting; }).observe(el);
  return () => hover || focus || !onScreen || document.hidden;
}

/* marcas: 5 a la vista; si hay más, avanzan de a una, en orden y en bucle */
document.querySelectorAll<HTMLElement>('[data-brands]').forEach((box) => {
  const track = box.querySelector<HTMLElement>('.brands__track')!;
  const items = [...track.children] as HTMLElement[];
  const n = items.length;
  const visible = () => Math.round(parseFloat(getComputedStyle(box).getPropertyValue('--bv'))) || 5;
  if (reduceMotion || n <= 3) { box.classList.add('is-static'); return; }
  // copias de las primeras para que el bucle no tenga salto visible
  items.slice(0, 5).forEach((li) => {
    const c = li.cloneNode(true) as HTMLElement;
    c.setAttribute('aria-hidden', 'true');
    c.querySelector('img')?.setAttribute('alt', '');
    track.append(c);
  });
  box.classList.add('is-moving');
  let idx = 0;
  const place = (animate: boolean) => {
    track.style.transition = animate ? 'transform .9s var(--ease)' : 'none';
    track.style.transform = idx ? `translateX(${-idx * items[0].getBoundingClientRect().width}px)` : '';
  };
  track.addEventListener('transitionend', () => { if (idx >= n) { idx = 0; place(false); } });
  addEventListener('resize', () => place(false));
  const paused = pauser(box);
  setInterval(() => {
    if (paused() || n <= visible()) return;
    idx++; place(true);
  }, 3000);
});

/* mix de proyectos: cada ~6 s la tanda se funde y entra la siguiente */
const mixEl = document.querySelector<HTMLElement>('[data-mix]');
const mixPool = mixEl?.querySelector('[data-mix-pool]');
if (mixEl && mixPool && !reduceMotion) {
  type Pic = { url: string; alt: string; slug: string; title: string };
  const pool: Pic[] = JSON.parse(mixPool.textContent || '[]');
  const lis = [...mixEl.querySelectorAll<HTMLLIElement>('.mix__grid li')];
  lis.forEach((li, i) => li.style.setProperty('--i', String(i)));
  const shown = () => lis.filter((li) => li.offsetParent !== null).length || lis.length;
  const paused = pauser(mixEl);
  let start = 0, busy = false;
  const preload = (urls: string[]) => Promise.all(urls.map((u) => { const im = new Image(); im.src = u; return im.decode().catch(() => undefined); }));
  const next = async () => {
    if (busy || paused() || pool.length <= lis.length) return;
    busy = true;
    try {
      const k = shown();
      const s = start + k >= pool.length ? 0 : start + k;
      const batch = lis.map((_, i) => pool[(s + i) % pool.length]);
      await preload(batch.slice(0, k).map((b) => b.url));
      if (paused()) return;
      mixEl.classList.add('is-out');
      await wait(450 + 25 * k + 60);
      lis.forEach((li, i) => {
        const b = batch[i], a = li.querySelector('a')!, img = a.querySelector('img')!;
        a.href = `/proyectos/${b.slug}`; a.setAttribute('aria-label', b.title);
        img.src = b.url; img.alt = b.alt;
        a.querySelector('span')!.textContent = b.title;
      });
      start = s;
      requestAnimationFrame(() => mixEl.classList.remove('is-out'));
    } finally { busy = false; }
  };
  setInterval(next, 6000);
}

/* detalle de proyecto: las miniaturas cambian la foto grande */
const thumbs = document.getElementById('thumbs');
const big = document.getElementById('bigimg') as HTMLImageElement | null;
if (thumbs && big) {
  thumbs.addEventListener('click', (e) => {
    const a = (e.target as Element).closest<HTMLAnchorElement>('a[data-full]');
    if (!a) return;
    e.preventDefault();
    big.src = a.dataset.full!; big.alt = a.dataset.alt ?? '';
    thumbs.querySelectorAll('a').forEach((x) => x.removeAttribute('aria-current'));
    a.setAttribute('aria-current', 'true');
  });
}

/* formulario de cotización */
const form = document.getElementById('form') as HTMLFormElement | null;
if (form) {
  const contact = document.getElementById('cotizar')!;
  const errBox = document.getElementById('form-error')!;
  const MAX_FILES = 3, MAX_BYTES = 5 * 1024 * 1024;
  const setType = (t: string) => {
    (document.getElementById('t-' + t) as HTMLInputElement).checked = true;
    const r = t === 'retail';
    (document.getElementById('x-emp') as HTMLElement).hidden = !r;
    (document.getElementById('x-suc') as HTMLElement).hidden = !r;
    (document.getElementById('x-com') as HTMLElement).hidden = r;
  };
  form.addEventListener('change', (e) => { const t = e.target as HTMLInputElement; if (t.name === 'tipo') setType(t.value); });
  form.addEventListener('input', (e) => {
    const t = e.target as HTMLInputElement;
    const f = t.closest('.f');
    if (f) { f.classList.remove('bad'); t.removeAttribute('aria-invalid'); }
    errBox.classList.remove('on');
  });
  const fileError = (): string => {
    const files = [...(form.adjuntos as HTMLInputElement).files!];
    if (files.length > MAX_FILES) return `Adjunta como máximo ${MAX_FILES} archivos.`;
    const big = files.find((f) => f.size > MAX_BYTES);
    if (big) return `“${big.name}” pesa más de 5 MB. Comprímelo o envía otro.`;
    const bad = files.find((f) => !/^(image\/(jpeg|png|webp|gif)|application\/pdf)$/.test(f.type));
    if (bad) return `“${bad.name}” no es JPG, PNG, WebP, GIF ni PDF.`;
    return '';
  };
  form.addEventListener('submit', async (e) => {
    e.preventDefault();
    errBox.classList.remove('on');
    const n = form.nombre as HTMLInputElement, m = form.email as HTMLInputElement, a = form.adjuntos as HTMLInputElement;
    const fe = fileError();
    document.getElementById('e-a2')!.textContent = fe;
    const checks: [HTMLInputElement, boolean][] = [
      [n, n.value.trim().length > 1],
      [m, /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(m.value.trim())],
      [a, !fe],
    ];
    let first: HTMLInputElement | null = null;
    checks.forEach(([el, ok]) => {
      el.closest('.f')!.classList.toggle('bad', !ok);
      if (ok) el.removeAttribute('aria-invalid'); else el.setAttribute('aria-invalid', 'true');
      if (!ok && !first) first = el;
    });
    if (first) { (first as HTMLInputElement).focus(); return; }
    const b = form.querySelector<HTMLButtonElement>('[type=submit]')!;
    b.disabled = true; b.textContent = 'Enviando…';
    const fail = (msg: string) => { errBox.textContent = msg; errBox.classList.add('on'); errBox.focus(); };
    try {
      const res = await fetch(form.action, { method: 'POST', body: new FormData(form) });
      if (res.ok) {
        document.getElementById('sentTxt')!.textContent = `Gracias, ${n.value.trim().split(' ')[0]}. Te escribiremos a ${m.value.trim()} con plano y presupuesto.`;
        contact.classList.add('is-sent');
        document.getElementById('sent')!.focus();
        return;
      }
      const data = await res.json().catch(() => ({}));
      const fields: Record<string, string> = data.fields ?? {};
      const map: Record<string, [string, HTMLInputElement]> = { nombre: ['e-n', n], email: ['e-m', m], adjuntos: ['e-a2', a] };
      let focused: HTMLInputElement | null = null;
      const others: string[] = [];
      for (const [k, msg] of Object.entries(fields)) {
        const hit = map[k];
        if (!hit) { others.push(msg); continue; }
        document.getElementById(hit[0])!.textContent = msg;
        hit[1].closest('.f')!.classList.add('bad');
        hit[1].setAttribute('aria-invalid', 'true');
        focused ??= hit[1];
      }
      if (focused) { (focused as HTMLInputElement).focus(); if (others.length) fail(others.join(' ')); }
      else fail(others.join(' ') || data.message || 'No pudimos enviar tu solicitud. Intenta de nuevo en unos minutos.');
    } catch {
      fail('No pudimos enviar tu solicitud. Revisa tu conexión e intenta de nuevo.');
    } finally {
      b.disabled = false; b.textContent = 'Enviar solicitud';
    }
  });
  document.getElementById('again')!.addEventListener('click', () => { form.reset(); setType('retail'); contact.classList.remove('is-sent'); (form.nombre as HTMLInputElement).focus(); });
}
