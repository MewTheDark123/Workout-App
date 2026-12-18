// PWA: Service-Worker-Registrierung, Installations-Hilfen

let deferred = null;

window.addEventListener('beforeinstallprompt', (e) => { e.preventDefault(); deferred = e; });
window.addEventListener('appinstalled', () => { deferred = null; });

export const isStandalone = () =>
  (window.matchMedia && window.matchMedia('(display-mode: standalone)').matches) || window.navigator.standalone === true;

export const isIOS = () =>
  /iphone|ipad|ipod/i.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);

export const getInstallState = () => ({ canPrompt: !!deferred });

export async function promptInstall() {
  if (!deferred) return false;
  deferred.prompt();
  try {
    const r = await deferred.userChoice;
    deferred = null;
    return r.outcome === 'accepted';
  } catch { deferred = null; return false; }
}

/** onUpdate(reg) wird aufgerufen, sobald eine neue Version bereitsteht. */
export function registerSW(onUpdate) {
  if (!('serviceWorker' in navigator) || location.protocol === 'file:') return;
  const hadController = !!navigator.serviceWorker.controller;
  let reloading = false;
  navigator.serviceWorker.addEventListener('controllerchange', () => {
    if (!hadController || reloading) return; // Erstinstallation: kein Neuladen nötig
    reloading = true;
    location.reload();
  });
  navigator.serviceWorker.register('service-worker.js').then((reg) => {
    if (reg.waiting && navigator.serviceWorker.controller) onUpdate(reg);
    reg.addEventListener('updatefound', () => {
      const nw = reg.installing;
      if (!nw) return;
      nw.addEventListener('statechange', () => {
        if (nw.state === 'installed' && navigator.serviceWorker.controller) onUpdate(reg);
      });
    });
    // Beim Zurückkehren in die App nach Updates suchen
    document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') reg.update().catch(() => {}); });
  }).catch((e) => console.warn('Service Worker konnte nicht registriert werden:', e));
}
