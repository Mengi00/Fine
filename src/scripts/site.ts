const reduce = matchMedia('(prefers-reduced-motion: reduce)').matches;
document.body.classList.remove('no-js');

/* carrusel */
const hero = document.getElementById('hero');
if (hero) {
  const slides = [...hero.querySelectorAll<HTMLElement>('.slide')];
  const dots = [...hero.querySelectorAll<HTMLButtonElement>('.dots button:not(.pause)')];
  const pause = document.getElementById('pause') as HTMLButtonElement;
  let cur = 0;
  let timer: number | undefined;
  let manual = false; // pausado con el botón
  const go = (i: number) => {
    slides[cur].classList.remove('is-on');
    dots[cur].setAttribute('aria-current', 'false');
    cur = (i + slides.length) % slides.length;
    slides[cur].classList.add('is-on');
    const d = dots[cur];
    d.setAttribute('aria-current', 'false'); void d.offsetWidth; d.setAttribute('aria-current', 'true');
  };
  const stop = () => { clearInterval(timer); hero.classList.add('is-paused'); };
  const start = () => {
    if (reduce || manual) { hero.classList.add('is-paused'); return; }
    clearInterval(timer);
    hero.classList.remove('is-paused');
    timer = window.setInterval(() => go(cur + 1), 6000);
  };
  const setManual = (v: boolean) => {
    manual = v;
    pause.setAttribute('aria-pressed', String(v));
    pause.setAttribute('aria-label', v ? 'Reanudar carrusel' : 'Pausar carrusel');
    v ? stop() : start();
  };
  dots.forEach((d, i) => d.addEventListener('click', () => { go(i); start(); }));
  pause.addEventListener('click', () => setManual(!manual));
  hero.addEventListener('mouseenter', stop);
  hero.addEventListener('mouseleave', start);
  hero.addEventListener('focusin', stop);
  hero.addEventListener('focusout', (e) => { if (!hero.contains(e.relatedTarget as Node)) start(); });
  if (reduce) setManual(true); else start();
}

/* menú */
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

/* aparición al scroll */
const io = new IntersectionObserver((es) => es.forEach((e) => { if (e.isIntersecting) { e.target.classList.add('is-in'); io.unobserve(e.target); } }), { rootMargin: '0px 0px -10% 0px' });
document.querySelectorAll('.rv, .steps li').forEach((el) => io.observe(el));

/* pestañas de proyectos */
const grid = document.getElementById('grid');
if (grid) {
  const tabs = [...document.querySelectorAll<HTMLButtonElement>('.tabs [role=tab]')];
  const count = document.getElementById('count')!;
  const filter = (f: string) => {
    let n = 0;
    grid.querySelectorAll<HTMLElement>('.card').forEach((c) => {
      const s = f === 'todo' || c.dataset.line === f;
      c.classList.toggle('is-hidden', !s);
      if (s) { n++; c.classList.add('is-in'); }
    });
    count.textContent = `${n} proyectos`;
    tabs.forEach((t) => { const on = t.dataset.f === f; t.setAttribute('aria-selected', String(on)); t.tabIndex = on ? 0 : -1; if (on) grid.setAttribute('aria-labelledby', t.id); });
  };
  tabs.forEach((t) => t.addEventListener('click', () => filter(t.dataset.f!)));
  document.querySelector('.tabs')!.addEventListener('keydown', (e) => {
    const ev = e as KeyboardEvent;
    const i = tabs.indexOf(document.activeElement as HTMLButtonElement);
    if (i < 0 || !['ArrowRight', 'ArrowLeft'].includes(ev.key)) return;
    const n = tabs[(i + (ev.key === 'ArrowRight' ? 1 : tabs.length - 1)) % tabs.length];
    n.focus(); n.click();
  });
}

/* preguntas frecuentes */
const faq = document.getElementById('faq');
faq?.addEventListener('click', (e) => {
  const b = (e.target as Element).closest('button');
  if (!b) return;
  const q = b.parentElement!;
  const o = !q.hasAttribute('data-open');
  q.toggleAttribute('data-open', o);
  b.setAttribute('aria-expanded', String(o));
});

/* formulario */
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
  document.querySelectorAll<HTMLElement>('[data-aud]').forEach((a) => a.addEventListener('click', () => setType(a.dataset.aud!)));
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
