/* Utilidades compartidas del panel (cliente). */

export const $ = <T extends HTMLElement = HTMLElement>(s: string, r: ParentNode = document) => r.querySelector<T>(s);
export const $$ = <T extends HTMLElement = HTMLElement>(s: string, r: ParentNode = document) => [...r.querySelectorAll<T>(s)];
export const esc = (s: unknown) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]!);
export const clone = <T,>(o: T): T => JSON.parse(JSON.stringify(o));
export const slug = (s: string) => s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 60);

export const ic = {
  grip: '<svg viewBox="0 0 18 18"><circle cx="6.5" cy="4.5" r=".6"/><circle cx="11.5" cy="4.5" r=".6"/><circle cx="6.5" cy="9" r=".6"/><circle cx="11.5" cy="9" r=".6"/><circle cx="6.5" cy="13.5" r=".6"/><circle cx="11.5" cy="13.5" r=".6"/></svg>',
  trash: '<svg viewBox="0 0 18 18"><path d="M3 5h12M7 5V3h4v2M5 5l1 10h6l1-10"/></svg>',
  plus: '<svg viewBox="0 0 18 18"><path d="M9 3v12M3 9h12"/></svg>',
  star: '<svg viewBox="0 0 18 18"><path d="M9 2l2.2 4.6 5 .7-3.6 3.5.9 5-4.5-2.4-4.5 2.4.9-5L1.8 7.3l5-.7z"/></svg>',
  check: '<svg viewBox="0 0 18 18"><path d="M3 9.5l4 4 8-9"/></svg>',
  mix: '<svg viewBox="0 0 18 18"><rect x="2.5" y="2.5" width="5.5" height="5.5"/><rect x="10" y="2.5" width="5.5" height="5.5"/><rect x="2.5" y="10" width="5.5" height="5.5"/><rect x="10" y="10" width="5.5" height="5.5"/></svg>',
  mixOff: '<svg viewBox="0 0 18 18"><rect x="2.5" y="2.5" width="5.5" height="5.5"/><rect x="10" y="2.5" width="5.5" height="5.5"/><rect x="2.5" y="10" width="5.5" height="5.5"/><rect x="10" y="10" width="5.5" height="5.5"/><path d="M1.5 16.5l15-15"/></svg>',
  img: '<svg viewBox="0 0 18 18"><rect x="2" y="3" width="14" height="12"/><circle cx="6.5" cy="7.5" r="1.4"/><path d="M2 13l4-4 3 3 3-3 4 4"/></svg>',
};

/** Datos que el servidor deja en <script type="application/json" id="data">. */
export function pageData<T>(): T {
  return JSON.parse(document.getElementById('data')?.textContent ?? '{}') as T;
}

/* ---------- avisos ---------- */
export function toast(msg: string, undo?: () => void, ms = 7000) {
  const box = document.getElementById('toasts'); if (!box) return;
  const t = document.createElement('div'); t.className = 'toast'; t.setAttribute('role', 'status');
  const span = document.createElement('span'); span.textContent = msg; t.appendChild(span);
  if (undo) { const b = document.createElement('button'); b.type = 'button'; b.textContent = 'Deshacer'; b.onclick = () => { undo(); t.remove(); }; t.appendChild(b); }
  box.appendChild(t); setTimeout(() => t.remove(), undo ? ms : 3500);
}
/** Muestra un aviso tras recargar la página. */
export function toastNext(msg: string) { try { sessionStorage.setItem('fine-toast', msg); } catch { /* sin storage */ } }
try { const m = sessionStorage.getItem('fine-toast'); if (m) { sessionStorage.removeItem('fine-toast'); setTimeout(() => toast(m), 150); } } catch { /* sin storage */ }

/* ---------- API ---------- */
export class ApiError extends Error {
  constructor(public status: number, message: string, public fields: Record<string, string> = {}) { super(message); }
}

export async function api<T = Record<string, unknown>>(method: string, url: string, body?: unknown, opts: { keepalive?: boolean } = {}): Promise<T> {
  const isForm = typeof FormData !== 'undefined' && body instanceof FormData;
  let res: Response;
  try {
    res = await fetch(url, { method, keepalive: opts.keepalive, headers: body === undefined || isForm ? undefined : { 'content-type': 'application/json' }, body: body === undefined ? undefined : isForm ? (body as FormData) : JSON.stringify(body) });
  } catch { throw new ApiError(0, 'No hay conexión. Revisa tu internet e inténtalo de nuevo.'); }
  if (res.status === 401) { location.href = '/admin/login?next=' + encodeURIComponent(location.pathname); throw new ApiError(401, 'Tu sesión venció.'); }
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new ApiError(res.status, data.message ?? 'Algo salió mal. Intenta de nuevo.', data.fields ?? {});
  return data as T;
}

/* ---------- arrastrar y soltar ---------- */
export function dnd<I extends string | number>(root: HTMLElement, sel: string, idOf: (el: HTMLElement) => I, onDrop: (from: I, to: I) => void) {
  let dragId: I | null = null;
  $$(sel, root).forEach((el) => {
    el.addEventListener('dragstart', (e) => { dragId = idOf(el); el.classList.add('drag'); if (e.dataTransfer) { e.dataTransfer.effectAllowed = 'move'; try { e.dataTransfer.setData('text/plain', String(dragId)); } catch { /* */ } } });
    el.addEventListener('dragend', () => { el.classList.remove('drag'); $$(sel, root).forEach((x) => x.classList.remove('over')); dragId = null; });
    el.addEventListener('dragover', (e) => { if (dragId == null) return; e.preventDefault(); el.classList.add('over'); });
    el.addEventListener('dragleave', () => el.classList.remove('over'));
    el.addEventListener('drop', (e) => { e.preventDefault(); el.classList.remove('over'); const to = idOf(el); if (dragId != null && dragId !== to) onDrop(dragId, to); dragId = null; });
  });
}
export function moveBy<T>(arr: T[], idOf: (x: T) => unknown, from: unknown, to: unknown) {
  const i = arr.findIndex((x) => idOf(x) === from), j = arr.findIndex((x) => idOf(x) === to);
  if (i < 0 || j < 0 || i === j) return; const [it] = arr.splice(i, 1); arr.splice(j, 0, it);
}

/* ---------- barra de cambios sin guardar ---------- */
export type SaveBar = { refresh(): void };
/** Conecta #savebar con un estado: muestra la barra si hay cambios, avisa al salir y atiende ⌘/Ctrl+S. */
export function saveBar(o: { isDirty: () => boolean; save: () => Promise<void>; discard: () => void }): SaveBar {
  const bar = document.getElementById('savebar'), bs = document.getElementById('sb-s') as HTMLButtonElement | null, bx = document.getElementById('sb-x');
  let busy = false;
  const refresh = () => { bar?.classList.toggle('on', o.isDirty()); };
  const doSave = async () => {
    if (busy || !o.isDirty()) return; busy = true; if (bs) { bs.disabled = true; bs.firstChild!.textContent = 'Guardando…'; }
    try { await o.save(); } finally { busy = false; if (bs) { bs.disabled = false; bs.firstChild!.textContent = 'Guardar cambios'; } refresh(); }
  };
  bs?.addEventListener('click', doSave);
  bx?.addEventListener('click', () => { o.discard(); refresh(); });
  document.addEventListener('keydown', (e) => { if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 's') { e.preventDefault(); void doSave(); } });
  window.addEventListener('beforeunload', (e) => { if (o.isDirty()) { e.preventDefault(); e.returnValue = ''; } });
  return { refresh };
}

/** Marca un campo con error y muestra su mensaje (usa .f > .err). */
export function fieldError(input: HTMLElement | null, msg: string) {
  const f = input?.closest('.f'); if (!f) return;
  f.classList.add('bad'); const e = f.querySelector('.err'); if (e && msg) e.textContent = msg;
}
export const clearErrors = (root: ParentNode = document) => $$('.f.bad', root).forEach((f) => f.classList.remove('bad'));

/** Interruptor accesible (button role=switch). */
export function setSwitch(btn: HTMLElement, on: boolean, label?: string) {
  btn.setAttribute('aria-checked', String(on)); if (label != null) { const t = btn.querySelector('.lb'); if (t) t.textContent = label; }
}
