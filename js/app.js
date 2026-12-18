// Einstiegspunkt: Start, Router, Navigation

import * as store from './store.js';
import * as ctl from './workout-ctl.js';
import { initDock } from './dock.js';
import { icon, toast } from './ui.js';
import { registerSW } from './pwa.js';
import * as dashboard from './views/dashboard.js';
import * as plans from './views/plans.js';
import * as workout from './views/workout.js';
import * as stats from './views/stats.js';
import * as history from './views/history.js';
import * as settings from './views/settings.js';

const NAV = [
  { id: 'dash', href: '#/', icon: 'home', label: 'Start', full: 'Dashboard' },
  { id: 'plans', href: '#/plans', icon: 'list', label: 'Pläne', full: 'Trainingspläne' },
  { id: 'workout', href: '#/workout', icon: 'dumbbell', label: 'Workout', full: 'Workout' },
  { id: 'stats', href: '#/stats', icon: 'chart', label: 'Statistik', full: 'Statistiken' },
  { id: 'history', href: '#/history', icon: 'clock', label: 'Historie', full: 'Historie' },
  { id: 'settings', href: '#/settings', icon: 'gear', label: 'Mehr', full: 'Einstellungen' },
];

const ROUTES = [
  { re: /^\/?$/, nav: 'dash', mount: (el) => dashboard.mount(el) },
  { re: /^\/plans$/, nav: 'plans', mount: (el) => plans.mountList(el) },
  { re: /^\/plans\/([^/]+)$/, nav: 'plans', mount: (el, m) => plans.mountPlan(el, { planId: m[1] }) },
  { re: /^\/plans\/([^/]+)\/day\/([^/]+)$/, nav: 'plans', mount: (el, m) => plans.mountDay(el, { planId: m[1], dayId: m[2] }) },
  { re: /^\/workout$/, nav: 'workout', mount: (el) => workout.mount(el) },
  { re: /^\/stats$/, nav: 'stats', mount: (el) => stats.mount(el) },
  { re: /^\/history$/, nav: 'history', mount: (el) => history.mountList(el) },
  { re: /^\/history\/([^/]+)$/, nav: 'history', mount: (el, m) => history.mountDetail(el, { id: m[1] }) },
  { re: /^\/settings$/, nav: 'settings', mount: (el) => settings.mount(el) },
];

const viewRoot = () => document.getElementById('view');
let cleanup = null;
let currentPath = null;

function renderNav(activeId) {
  const nav = document.getElementById('nav');
  const running = !!ctl.getSession();
  nav.innerHTML = NAV.map((n) => `
    <a href="${n.href}" class="nav-item ${n.id === activeId ? 'on' : ''}" ${n.id === activeId ? 'aria-current="page"' : ''} aria-label="${n.full}">
      <span class="nav-ic">${icon(n.icon)}${n.id === 'workout' && running ? '<i class="nav-dot"></i>' : ''}</span>
      <span class="nav-l">${n.label}</span>
    </a>`).join('');
}

function route() {
  const path = (location.hash.replace(/^#/, '') || '/').replace(/\/+$/, '') || '/';
  let match = null, def = null;
  for (const r of ROUTES) { const m = path.match(r.re); if (m) { def = r; match = m.map((x) => (x ? decodeURIComponent(x) : x)); break; } }
  if (!def) { location.replace('#/'); return; }

  if (typeof cleanup === 'function') { try { cleanup(); } catch (e) { console.error(e); } }
  cleanup = null;

  const el = document.createElement('div');
  el.className = 'view-inner';
  viewRoot().replaceChildren(el);
  if (path !== currentPath) window.scrollTo(0, 0);
  currentPath = path;
  renderNav(def.nav);
  try {
    cleanup = def.mount(el, match) || null;
  } catch (err) {
    console.error(err);
    el.innerHTML = `<div class="empty"><h3>Etwas ist schiefgelaufen</h3><p>${String(err?.message || err).replace(/</g, '&lt;')}</p><a class="btn primary" href="#/">Zum Dashboard</a></div>`;
  }
}

async function boot() {
  store.onSaveError(() => toast('Speichern fehlgeschlagen – bitte Backup exportieren und Speicherplatz prüfen.', { kind: 'warn', ms: 8000 }));
  try {
    await store.load();
  } catch (err) {
    console.error(err);
    document.getElementById('splash').innerHTML = `<div class="empty"><h3>Daten konnten nicht geladen werden</h3><p>${String(err?.message || err).replace(/</g, '&lt;')}</p><button class="btn primary" onclick="location.reload()">Erneut versuchen</button></div>`;
    return;
  }
  ctl.init();
  initDock();
  store.requestPersistence();

  // Läuft noch ein Training (z. B. nach Neuladen)? Direkt dorthin.
  if (!location.hash && ctl.getSession()) location.hash = '#/workout';

  window.addEventListener('hashchange', route);
  ctl.on((t) => { if (t === 'change') renderNav(ROUTES.find((r) => r.re.test((location.hash.replace(/^#/, '') || '/').replace(/\/+$/, '') || '/'))?.nav); });
  route();
  document.getElementById('splash').remove();

  registerSW((reg) => toast('Neue Version verfügbar', {
    label: 'Aktualisieren', ms: 15000,
    action: () => { ctl.flush(); reg.waiting?.postMessage({ type: 'SKIP_WAITING' }); },
  }));
}

boot();
