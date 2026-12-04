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

/* portada: carrusel con fundido lento; pausa con el botón, fuera de pantalla o con la pestaña oculta */
const hero = document.querySelector<HTMLElement>('[data-hero]');
const heroImgs = hero ? [...hero.querySelectorAll<HTMLImageElement>('.hero__img')] : [];
if (hero && heroImgs.length > 1 && !reduceMotion) {
  const btn = hero.querySelector<HTMLButtonElement>('.hero__pause')!;
  let i = 0, user = false, onScreen = true;
  new IntersectionObserver(([e]) => { onScreen = e.isIntersecting; }).observe(hero);
  btn.addEventListener('click', () => {
    user = !user;
    btn.setAttribute('aria-pressed', String(user));
    btn.setAttribute('aria-label', user ? 'Reanudar el carrusel de portada' : 'Pausar el carrusel de portada');
  });
  setInterval(() => {
    if (user || !onScreen || document.hidden) return;
    const cur = heroImgs[i], next = heroImgs[(i + 1) % heroImgs.length];
    heroImgs.forEach((im) => im.classList.remove('prev'));
    cur.classList.replace('on', 'prev'); cur.setAttribute('aria-hidden', 'true');
    next.classList.add('on'); next.removeAttribute('aria-hidden');
    i = (i + 1) % heroImgs.length;
  }, 7000);
} else if (hero && heroImgs.length > 1) {
  hero.querySelector<HTMLElement>('.hero__pause')!.hidden = true;
}

/* marcas: 5 a la vista y siempre corriendo, lento y continuo; con 5 o menos quedan quietas */
document.querySelectorAll<HTMLElement>('[data-brands]').forEach((box) => {
  const track = box.querySelector<HTMLElement>('.brands__track')!;
  const items = [...track.children] as HTMLElement[];
  const visible = () => Math.round(parseFloat(getComputedStyle(box).getPropertyValue('--bv'))) || 5;
  if (reduceMotion || items.length <= visible()) { box.classList.add('is-static'); return; }
  // una copia completa de la fila: el recorrido de -50% empalma sin salto
  items.forEach((li) => {
    const c = li.cloneNode(true) as HTMLElement;
    c.setAttribute('aria-hidden', 'true');
    c.querySelector('img')?.setAttribute('alt', '');
    track.append(c);
  });
  box.style.setProperty('--dur', `${items.length * 3.2}s`); // un logo cada ~3 s
  box.classList.add('is-moving');
  let onScreen = true;
  const upd = () => box.classList.toggle('is-paused', !onScreen || document.hidden);
  new IntersectionObserver(([e]) => { onScreen = e.isIntersecting; upd(); }).observe(box);
  document.addEventListener('visibilitychange', upd);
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

/* detalle de proyecto: las miniaturas cambian la foto grande (con fundido), se recorren con ← → y la activa queda a la vista */
const thumbs = document.getElementById('thumbs');
const big = document.getElementById('bigimg') as HTMLImageElement | null;
if (thumbs && big) {
  const links = [...thumbs.querySelectorAll<HTMLAnchorElement>('a[data-full]')];
  let token = 0;
  const show = async (a: HTMLAnchorElement) => {
    links.forEach((x) => x.removeAttribute('aria-current'));
    a.setAttribute('aria-current', 'true');
    const li = a.parentElement!;
    thumbs.scrollTo({ left: li.offsetLeft - (thumbs.clientWidth - li.offsetWidth) / 2 });
    if (big.getAttribute('src') === a.dataset.full) return;
    const mine = ++token;
    const pre = new Image(); pre.src = a.dataset.full!;
    big.classList.add('is-swapping');
    await Promise.all([pre.decode().catch(() => undefined), wait(reduceMotion ? 0 : 180)]);
    if (mine !== token) return;
    big.src = a.dataset.full!; big.alt = a.dataset.alt ?? '';
    big.classList.remove('is-swapping');
  };
  thumbs.addEventListener('click', (e) => {
    const a = (e.target as Element).closest<HTMLAnchorElement>('a[data-full]');
    if (!a) return;
    e.preventDefault();
    show(a);
  });
  thumbs.addEventListener('keydown', (e) => {
    const i = links.indexOf(document.activeElement as HTMLAnchorElement);
    if (i < 0) return;
    const j = e.key === 'ArrowRight' ? Math.min(i + 1, links.length - 1) : e.key === 'ArrowLeft' ? Math.max(i - 1, 0) : e.key === 'Home' ? 0 : e.key === 'End' ? links.length - 1 : -1;
    if (j < 0) return;
    e.preventDefault();
    links[j].focus();
    show(links[j]);
  });
  // flechas de la tira: avanzan una página de miniaturas y se ocultan si todo cabe
  const strip = thumbs.closest<HTMLElement>('[data-strip]');
  if (strip) {
    const l = strip.querySelector<HTMLButtonElement>('.arr--l')!, r = strip.querySelector<HTMLButtonElement>('.arr--r')!;
    const upd = () => {
      const max = thumbs.scrollWidth - thumbs.clientWidth - 2;
      l.hidden = max <= 0 || thumbs.scrollLeft <= 2;
      r.hidden = max <= 0 || thumbs.scrollLeft >= max;
    };
    l.addEventListener('click', () => thumbs.scrollBy({ left: -thumbs.clientWidth * 0.8 }));
    r.addEventListener('click', () => thumbs.scrollBy({ left: thumbs.clientWidth * 0.8 }));
    thumbs.addEventListener('scroll', upd, { passive: true });
    addEventListener('resize', upd);
    upd();
  }
}

/* detalle de proyecto: vista grande con flechas, ← → y deslizar; al cerrar, el visor queda en la última foto vista */
const lb = document.getElementById('lb') as HTMLDialogElement | null;
const bigOpen = document.getElementById('bigopen');
if (lb && bigOpen && big) {
  const thumbLinks = [...document.querySelectorAll<HTMLAnchorElement>('#thumbs a[data-full]')];
  const pics = thumbLinks.length ? thumbLinks.map((a) => ({ url: a.dataset.full!, alt: a.dataset.alt ?? '' })) : [{ url: big.getAttribute('src')!, alt: big.alt }];
  const img = document.getElementById('lbimg') as HTMLImageElement, count = document.getElementById('lbn')!;
  let i = 0, token = 0;
  const go = async (n: number) => {
    i = (n + pics.length) % pics.length;
    count.textContent = pics.length > 1 ? `${i + 1} / ${pics.length}` : '';
    const mine = ++token, p = pics[i];
    if (img.getAttribute('src') === p.url) return;
    const pre = new Image(); pre.src = p.url;
    img.classList.add('is-swapping');
    await Promise.all([pre.decode().catch(() => undefined), wait(reduceMotion ? 0 : 150)]);
    if (mine !== token) return;
    img.src = p.url; img.alt = p.alt;
    img.classList.remove('is-swapping');
  };
  bigOpen.addEventListener('click', () => {
    const cur = big.getAttribute('src');
    lb.showModal();
    void go(Math.max(0, pics.findIndex((p) => p.url === cur)));
  });
  document.getElementById('lbprev')?.addEventListener('click', () => go(i - 1));
  document.getElementById('lbnext')?.addEventListener('click', () => go(i + 1));
  lb.addEventListener('keydown', (e) => {
    if (e.key === 'ArrowLeft') { e.preventDefault(); void go(i - 1); }
    if (e.key === 'ArrowRight') { e.preventDefault(); void go(i + 1); }
  });
  lb.addEventListener('click', (e) => {
    const t = e.target as Element;
    if (t.closest('[data-close]') || t === lb || t.classList.contains('lb__fig')) lb.close();
  });
  let x0: number | null = null;
  lb.addEventListener('pointerdown', (e) => { if (e.pointerType !== 'mouse') x0 = e.clientX; });
  lb.addEventListener('pointerup', (e) => {
    if (x0 === null) return;
    const dx = e.clientX - x0; x0 = null;
    if (Math.abs(dx) > 50) void go(i + (dx < 0 ? 1 : -1));
  });
  lb.addEventListener('close', () => { if (thumbLinks[i]) thumbLinks[i].click(); });
}

/* modal de cotización: los enlaces «Cotizar» lo abren; sin JS van a /cotizar */
const qm = document.getElementById('quote-modal') as HTMLDialogElement | null;
if (qm) {
  document.addEventListener('click', (e) => {
    const a = (e.target as Element).closest('[data-quote]');
    if (!a || e.defaultPrevented || (e as MouseEvent).ctrlKey || (e as MouseEvent).metaKey) return;
    e.preventDefault();
    qm.showModal();
    const sent = qm.querySelector('.contact')!.classList.contains('is-sent');
    (qm.querySelector<HTMLElement>(sent ? '#sent' : '#f-n'))?.focus();
  });
  qm.addEventListener('click', (e) => {
    if (e.target === qm || (e.target as Element).closest('[data-close]')) qm.close();
  });
}

/* formulario de cotización: nombre obligatorio y al menos correo o teléfono */
const form = document.getElementById('form') as HTMLFormElement | null;
if (form) {
  const contact = document.getElementById('cotizar')!;
  const errBox = document.getElementById('form-error')!;
  const MSG_CONTACT = 'Déjanos un correo o un teléfono para responderte.';
  const n = form.nombre as HTMLInputElement, m = form.email as HTMLInputElement, t = form.tel as HTMLInputElement;
  const errOf: Record<string, [HTMLInputElement, string]> = { nombre: [n, 'e-n'], email: [m, 'e-m'], tel: [t, 'e-t'] };
  const mark = (el: HTMLInputElement, errId: string, msg: string | null) => {
    const f = el.closest('.f')!;
    f.classList.toggle('bad', !!msg);
    if (msg) { el.setAttribute('aria-invalid', 'true'); document.getElementById(errId)!.textContent = msg; }
    else el.removeAttribute('aria-invalid');
  };
  const clearContact = () => { for (const k of ['email', 'tel']) if (document.getElementById(errOf[k][1])!.textContent === MSG_CONTACT) mark(errOf[k][0], errOf[k][1], null); };
  form.addEventListener('input', (e) => {
    const el = e.target as HTMLInputElement;
    const hit = Object.values(errOf).find(([x]) => x === el);
    if (hit) mark(hit[0], hit[1], null);
    if (el === m || el === t) clearContact();
    errBox.classList.remove('on');
  });
  form.addEventListener('submit', async (e) => {
    e.preventDefault();
    errBox.classList.remove('on');
    const email = m.value.trim(), tel = t.value.trim();
    const problems: [HTMLInputElement, string, string | null][] = [
      [n, 'e-n', n.value.trim().length > 1 ? null : 'Escribe tu nombre para saber a quién responder.'],
      [m, 'e-m', !email && !tel ? MSG_CONTACT : email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) ? 'Revisa el correo: falta la @ o el dominio.' : null],
      [t, 'e-t', !email && !tel ? MSG_CONTACT : tel && tel.replace(/\D/g, '').length < 8 ? 'Revisa el teléfono: escribe al menos 8 dígitos.' : null],
    ];
    problems.forEach(([el, id, msg]) => mark(el, id, msg));
    const first = problems.find(([, , msg]) => msg);
    if (first) { first[0].focus(); return; }
    const b = form.querySelector<HTMLButtonElement>('[type=submit]')!;
    b.disabled = true; b.textContent = 'Enviando…';
    const fail = (msg: string) => { errBox.textContent = msg; errBox.classList.add('on'); errBox.focus(); };
    try {
      const res = await fetch(form.action, { method: 'POST', body: new FormData(form) });
      if (res.ok) {
        const who = n.value.trim().split(/\s+/)[0];
        document.getElementById('sentTxt')!.textContent = email
          ? `Gracias, ${who}. Te escribiremos a ${email} con plano y presupuesto.`
          : `Gracias, ${who}. Te llamaremos al ${tel} para conversar tu proyecto.`;
        contact.classList.add('is-sent');
        document.getElementById('sent')!.focus();
        return;
      }
      const data = await res.json().catch(() => ({}));
      const fields: Record<string, string> = data.fields ?? {};
      const others: string[] = [];
      let focused: HTMLInputElement | null = null;
      for (const [k, msg] of Object.entries(fields)) {
        const hit = errOf[k];
        if (!hit) { others.push(msg); continue; }
        mark(hit[0], hit[1], msg);
        focused ??= hit[0];
      }
      if (focused) { (focused as HTMLInputElement).focus(); if (others.length) fail(others.join(' ')); }
      else fail(others.join(' ') || data.message || 'No pudimos enviar tu solicitud. Intenta de nuevo en unos minutos.');
    } catch {
      fail('No pudimos enviar tu solicitud. Revisa tu conexión e intenta de nuevo.');
    } finally {
      b.disabled = false; b.textContent = 'Enviar solicitud';
    }
  });
  document.getElementById('again')!.addEventListener('click', () => { form.reset(); contact.classList.remove('is-sent'); n.focus(); });
}
