// UI-Bausteine: Icons, Toasts, Dialoge/Bottom-Sheets

import { esc } from './utils.js';

/* ---------- Icons (Feather-ähnlich, 24x24, Strich) ---------- */
const ICONS = {
  plus: '<path d="M12 5v14M5 12h14"/>',
  minus: '<path d="M5 12h14"/>',
  edit: '<path d="M4 20h4L19 9l-4-4L4 16v4z"/><path d="M13.5 6.5l4 4"/>',
  trash: '<path d="M4 7h16M10 11v6M14 11v6M6 7l1 13h10l1-13M9 7V4h6v3"/>',
  copy: '<rect x="8" y="8" width="12" height="12" rx="2"/><path d="M16 8V6a2 2 0 0 0-2-2H6a2 2 0 0 0-2 2v8a2 2 0 0 0 2 2h2"/>',
  up: '<path d="M6 15l6-6 6 6"/>',
  down: '<path d="M6 9l6 6 6-6"/>',
  left: '<path d="M15 6l-6 6 6 6"/>',
  right: '<path d="M9 6l6 6-6 6"/>',
  check: '<path d="M5 12.5l4.5 4.5L19 7.5"/>',
  close: '<path d="M6 6l12 12M18 6L6 18"/>',
  play: '<path d="M7 5l12 7-12 7V5z" fill="currentColor"/>',
  pause: '<path d="M8 5v14M16 5v14" stroke-width="3"/>',
  skip: '<path d="M5 5l9 7-9 7V5zM18 5v14" />',
  lock: '<rect x="5" y="11" width="14" height="9" rx="2"/><path d="M8 11V8a4 4 0 0 1 8 0v3"/>',
  unlock: '<rect x="5" y="11" width="14" height="9" rx="2"/><path d="M8 11V8a4 4 0 0 1 7.5-2"/>',
  trophy: '<path d="M8 4h8v5a4 4 0 0 1-8 0V4zM8 6H5v1a3 3 0 0 0 3 3M16 6h3v1a3 3 0 0 1-3 3M12 13v4M8 20h8M10 17h4"/>',
  download: '<path d="M12 4v11M7 11l5 5 5-5M5 20h14"/>',
  upload: '<path d="M12 16V5M7 9l5-5 5 5M5 20h14"/>',
  clock: '<circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/>',
  flag: '<path d="M5 21V4M5 4h11l-2 4 2 4H5"/>',
  more: '<circle cx="5" cy="12" r="1.4" fill="currentColor"/><circle cx="12" cy="12" r="1.4" fill="currentColor"/><circle cx="19" cy="12" r="1.4" fill="currentColor"/>',
  bell: '<path d="M6 16V11a6 6 0 0 1 12 0v5l2 2H4l2-2zM10 21h4"/>',
  repeat: '<path d="M4 12a8 8 0 0 1 14-5l2 2M20 12a8 8 0 0 1-14 5l-2-2M20 4v5h-5M4 20v-5h5"/>',
  dumbbell: '<path d="M6.5 6.5v11M17.5 6.5v11M3 9v6M21 9v6M6.5 12h11"/>',
  home: '<path d="M4 11l8-7 8 7v9a1 1 0 0 1-1 1h-4v-6H9v6H5a1 1 0 0 1-1-1v-9z"/>',
  list: '<path d="M8 6h12M8 12h12M8 18h12M4 6h.01M4 12h.01M4 18h.01" stroke-width="2.6"/>',
  chart: '<path d="M4 20V10M10 20V4M16 20v-7M22 20H2"/>',
  gear: '<circle cx="12" cy="12" r="3"/><path d="M12 2v3M12 19v3M2 12h3M19 12h3M4.9 4.9l2.1 2.1M17 17l2.1 2.1M4.9 19.1L7 17M17 7l2.1-2.1"/>',
};
export const icon = (name, cls = '') =>
  `<svg class="ic ${cls}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${ICONS[name] || ''}</svg>`;

/* ---------- Toast ---------- */
export function toast(msg, { action = null, label = '', ms = 3200, kind = '' } = {}) {
  const root = document.getElementById('toast-root');
  if (!root) return;
  const el = document.createElement('div');
  el.className = `toast ${kind}`;
  el.setAttribute('role', 'status');
  el.innerHTML = `<span>${esc(msg)}</span>${action ? `<button class="toast-btn">${esc(label)}</button>` : ''}`;
  root.appendChild(el);
  requestAnimationFrame(() => el.classList.add('show'));
  const remove = () => { el.classList.remove('show'); setTimeout(() => el.remove(), 250); };
  if (action) el.querySelector('button').addEventListener('click', () => { action(); remove(); });
  setTimeout(remove, action ? Math.max(ms, 8000) : ms);
}

/* ---------- Modal / Bottom-Sheet ---------- */
let openCount = 0;

/**
 * @param {object} o { title, body (HTML-String), actions:[{label, kind:'primary'|'danger'|'ghost', onClick(ctx)->false|Promise (false = offen lassen), id}],
 *                     onMount(el, ctx), onClose(), className, dismissable }
 */
export function modal(o) {
  const root = document.getElementById('overlay-root');
  const wrap = document.createElement('div');
  wrap.className = `overlay ${o.className || ''}`;
  wrap.innerHTML = `
    <div class="sheet" role="dialog" aria-modal="true" aria-label="${esc(o.title || 'Dialog')}">
      <div class="sheet-grip" aria-hidden="true"></div>
      ${o.title ? `<div class="sheet-head"><h2>${esc(o.title)}</h2><button class="icon-btn" data-close aria-label="Schließen">${icon('close')}</button></div>` : ''}
      <div class="sheet-body">${o.body || ''}</div>
      ${o.actions?.length ? `<div class="sheet-actions">${o.actions.map((a, i) => `<button class="btn ${a.kind || 'ghost'}" data-act-i="${i}">${esc(a.label)}</button>`).join('')}</div>` : ''}
    </div>`;
  root.appendChild(wrap);
  openCount++;
  document.body.classList.add('modal-open');

  let closed = false;
  const ctx = {
    el: wrap,
    sheet: wrap.querySelector('.sheet'),
    body: wrap.querySelector('.sheet-body'),
    close() {
      if (closed) return;
      closed = true;
      wrap.classList.remove('show');
      setTimeout(() => wrap.remove(), 220);
      openCount = Math.max(0, openCount - 1);
      if (openCount === 0) document.body.classList.remove('modal-open');
      o.onClose?.();
    },
  };
  requestAnimationFrame(() => wrap.classList.add('show'));

  wrap.addEventListener('click', async (e) => {
    if (e.target === wrap && o.dismissable !== false) { ctx.close(); return; }
    if (e.target.closest('[data-close]')) { ctx.close(); return; }
    const b = e.target.closest('[data-act-i]');
    if (b) {
      const a = o.actions[Number(b.dataset.actI)];
      b.disabled = true;
      let res;
      try { res = await a.onClick?.(ctx); } catch (err) { console.error(err); res = false; }
      b.disabled = false;
      if (res !== false) ctx.close();
    }
  });
  wrap.addEventListener('keydown', (e) => { if (e.key === 'Escape' && o.dismissable !== false) ctx.close(); });
  o.onMount?.(wrap, ctx);
  const first = wrap.querySelector('[data-autofocus]');
  if (first) setTimeout(() => { first.focus(); if (first.select) first.select(); }, 60);
  return ctx;
}

export function confirmDialog({ title = 'Bist du sicher?', message = '', confirmLabel = 'OK', cancelLabel = 'Abbrechen', danger = false } = {}) {
  return new Promise((resolve) => {
    let result = false;
    modal({
      title,
      body: `<p class="dlg-text">${message}</p>`,
      actions: [
        { label: cancelLabel, kind: 'ghost' },
        { label: confirmLabel, kind: danger ? 'danger' : 'primary', onClick: () => { result = true; } },
      ],
      onClose: () => resolve(result),
    });
  });
}

/** Einfache Texteingabe. Löst mit String oder null (abgebrochen) auf. */
export function promptDialog({ title, label = '', value = '', placeholder = '', inputmode = 'text', confirmLabel = 'OK', validate = null } = {}) {
  return new Promise((resolve) => {
    let result = null;
    modal({
      title,
      body: `<label class="field"><span>${esc(label)}</span><input type="text" id="prompt-input" data-autofocus inputmode="${inputmode}" value="${esc(value)}" placeholder="${esc(placeholder)}" autocomplete="off"></label><p class="field-err" id="prompt-err" hidden></p>`,
      actions: [
        { label: 'Abbrechen', kind: 'ghost' },
        {
          label: confirmLabel, kind: 'primary',
          onClick: (ctx) => {
            const v = ctx.el.querySelector('#prompt-input').value.trim();
            const msg = validate ? validate(v) : null;
            if (msg) { const e = ctx.el.querySelector('#prompt-err'); e.textContent = msg; e.hidden = false; return false; }
            result = v;
          },
        },
      ],
      onMount: (el, ctx) => {
        el.querySelector('#prompt-input').addEventListener('keydown', (e) => {
          if (e.key === 'Enter') { e.preventDefault(); el.querySelector('[data-act-i="1"]').click(); }
        });
      },
      onClose: () => resolve(result),
    });
  });
}

/** Auswahl aus Optionen. Löst mit dem value oder null auf. */
export function choiceDialog({ title, message = '', options = [], cancelLabel = 'Abbrechen' } = {}) {
  return new Promise((resolve) => {
    let result = null;
    modal({
      title,
      body: `${message ? `<p class="dlg-text">${message}</p>` : ''}<div class="choice-list">${options.map((o, i) =>
        `<button class="btn ${o.kind || 'ghost'} block" data-choice="${i}">${esc(o.label)}${o.sub ? `<small>${esc(o.sub)}</small>` : ''}</button>`).join('')}</div>`,
      actions: [{ label: cancelLabel, kind: 'ghost' }],
      onMount: (el, ctx) => {
        el.addEventListener('click', (e) => {
          const b = e.target.closest('[data-choice]');
          if (b) { result = options[Number(b.dataset.choice)].value; ctx.close(); }
        });
      },
      onClose: () => resolve(result),
    });
  });
}

/* ---------- Kleine Helfer für Views ---------- */
export const emptyState = (title, text, actionsHtml = '') =>
  `<div class="empty"><div class="empty-ic">${icon('dumbbell')}</div><h3>${esc(title)}</h3><p>${text}</p>${actionsHtml}</div>`;

export function pageHead(title, sub = '', rightHtml = '') {
  return `<header class="page-head"><div><h1>${esc(title)}</h1>${sub ? `<p class="sub">${sub}</p>` : ''}</div>${rightHtml}</header>`;
}

export const progressBar = (ratio, cls = '') =>
  `<div class="pbar ${cls}"><i style="width:${Math.round(Math.min(1, Math.max(0, ratio || 0)) * 100)}%"></i></div>`;
