// Einstellungen: Personalisierung, Datensicherung, Zurücksetzen

import * as store from '../store.js';
import { unlockAudio, playNow, vibrate } from '../timer.js';
import { esc, parseNum, parseDuration, downloadFile, fmtDate, fmtTime, fmtClock } from '../utils.js';
import { icon, toast, modal, confirmDialog, choiceDialog, pageHead } from '../ui.js';
import { getInstallState, promptInstall, isStandalone, isIOS } from '../pwa.js';

export function mount(el) {
  function render() {
    const s = store.state.settings;
    const counts = { plans: store.state.plans.length, sessions: store.doneSessions().length };
    const notifOk = 'Notification' in window;
    const inst = getInstallState();
    el.innerHTML = `
      ${pageHead('Einstellungen')}

      <section class="section"><div class="section-head"><h2>Training</h2></div>
        <div class="card form-list">
          <label class="row-field"><span>Gewichtseinheit</span>
            <select data-s="unit"><option value="kg" ${s.unit === 'kg' ? 'selected' : ''}>Kilogramm (kg)</option><option value="lb" ${s.unit === 'lb' ? 'selected' : ''}>Pfund (lb)</option></select></label>
          <label class="row-field"><span>Schrittweite Gewicht (+/−)</span>
            <input data-s="weightStep" type="text" inputmode="decimal" value="${String(s.weightStep).replace('.', ',')}" size="4"></label>
          <label class="row-field"><span>Standard-Satzpause<small>Wenn bei der Übung keine angegeben ist</small></span>
            <input data-s="defaultSetRest" type="text" inputmode="numeric" value="${s.defaultSetRest}" size="5"></label>
          <label class="row-field"><span>Levelaufstieg, wenn …<small>Endziele zählen über alle Trainings dieses Levels. „Ein Satz“: einmal erreicht genügt. „Alle Sätze“: in einem Training müssen alle Sätze das Ziel erreichen.</small></span>
            <select data-s="goalMode"><option value="any" ${s.goalMode === 'any' ? 'selected' : ''}>ein Satz das Ziel erreicht</option><option value="all" ${s.goalMode === 'all' ? 'selected' : ''}>alle Sätze das Ziel erreichen</option></select></label>
        </div>
      </section>

      <section class="section"><div class="section-head"><h2>Timer &amp; Signale</h2></div>
        <div class="card form-list">
          <label class="row-field"><span>Signalton</span><input class="switch" type="checkbox" data-s="sound" ${s.sound ? 'checked' : ''}></label>
          <label class="row-field"><span>Vibration<small>Nicht auf iPhones verfügbar</small></span><input class="switch" type="checkbox" data-s="vibrate" ${s.vibrate ? 'checked' : ''}></label>
          <label class="row-field"><span>Bildschirm anlassen<small>Während des Trainings</small></span><input class="switch" type="checkbox" data-s="keepAwake" ${s.keepAwake ? 'checked' : ''}></label>
          ${notifOk ? `<label class="row-field"><span>Benachrichtigung bei Timer-Ende<small>Wenn die App im Hintergrund ist</small></span><input class="switch" type="checkbox" data-s="notify" ${s.notify && Notification.permission === 'granted' ? 'checked' : ''}></label>` : ''}
          <div class="row-field"><span>Signal testen</span><button class="btn ghost sm" data-a="test">${icon('bell')}Testen</button></div>
        </div>
        <p class="hint">Mobile Browser bremsen Web-Apps im Hintergrund. Die Restzeit wird deshalb anhand der Uhrzeit berechnet und der Ton vorab geplant – so läuft der Timer zuverlässig weiter. Bei gesperrtem Display kann ein Signal je nach Gerät verzögert oder stumm sein; lass das Display deshalb möglichst an („Bildschirm anlassen“) und schalte den Lautlos-Modus aus.</p>
      </section>

      <section class="section"><div class="section-head"><h2>App</h2></div>
        <div class="card form-list">
          <div class="row-field"><span>Installation<small>${isStandalone() ? 'Als App installiert ✓' : isIOS() ? 'Safari → Teilen → „Zum Home-Bildschirm“' : inst.canPrompt ? 'Zum Startbildschirm hinzufügen' : 'Über das Browser-Menü installierbar'}</small></span>
            ${!isStandalone() && inst.canPrompt ? `<button class="btn primary sm" data-a="install">Installieren</button>` : ''}</div>
          <div class="row-field"><span>Speicher<small>${store.state.storageMode === 'idb' ? 'IndexedDB (dauerhaft lokal)' : 'Notfall-Modus: localStorage'}</small></span><span class="muted" id="persist-state">…</span></div>
          <div class="row-field"><span>Version<small>Offline bereit: <span id="sw-state">…</span></small></span><button class="btn ghost sm" data-a="update">Auf Updates prüfen</button></div>
        </div>
      </section>

      <section class="section"><div class="section-head"><h2>Datensicherung</h2></div>
        <div class="card">
          <p class="muted">${counts.plans} Pläne · ${counts.sessions} Trainings${s.lastExportAt ? ` · letztes Backup ${esc(fmtDate(s.lastExportAt))}, ${esc(fmtTime(s.lastExportAt))}` : ' · noch kein Backup'}</p>
          <div class="stack">
            <button class="btn primary block" data-a="export">${icon('download')}Alle Daten exportieren (JSON)</button>
            <button class="btn ghost block" data-a="import">${icon('upload')}Backup importieren</button>
            <input type="file" id="import-file" accept=".json,application/json" hidden>
          </div>
          <p class="hint">Alle Daten liegen ausschließlich auf diesem Gerät. Erstelle regelmäßig ein Backup – besonders vor dem Löschen von Browserdaten oder einem Gerätewechsel.</p>
        </div>
      </section>

      <section class="section"><div class="section-head"><h2>Gefahrenzone</h2></div>
        <div class="card"><button class="btn danger block" data-a="reset">${icon('trash')}Alle Daten zurücksetzen</button></div>
      </section>`;

    navigator.storage?.persisted?.().then((p) => { const x = el.querySelector('#persist-state'); if (x) x.textContent = p ? 'geschützt' : 'Standard'; }).catch(() => {});
    if ('serviceWorker' in navigator) navigator.serviceWorker.getRegistration().then((r) => { const x = el.querySelector('#sw-state'); if (x) x.textContent = r?.active ? 'ja' : 'wird vorbereitet'; }).catch(() => {});
    else { const x = el.querySelector('#sw-state'); if (x) x.textContent = 'nicht unterstützt'; }
  }

  el.addEventListener('change', async (e) => {
    const t = e.target;
    const k = t.dataset?.s;
    if (t.id === 'import-file') { handleFile(t); return; }
    if (!k) return;
    if (t.type === 'checkbox') {
      if (k === 'notify') {
        if (t.checked) {
          const p = await Notification.requestPermission();
          if (p !== 'granted') { t.checked = false; toast('Benachrichtigungen wurden nicht erlaubt.', { kind: 'warn' }); store.updateSettings({ notify: false }); return; }
        }
      }
      store.updateSettings({ [k]: t.checked });
      return;
    }
    if (k === 'unit' || k === 'goalMode') { store.updateSettings({ [k]: t.value }); return; }
    if (k === 'weightStep') {
      const n = parseNum(t.value);
      if (n === null || n <= 0 || n > 100) { toast('Schrittweite: Zahl größer 0 eingeben.', { kind: 'warn' }); t.value = String(s().weightStep).replace('.', ','); return; }
      store.updateSettings({ weightStep: n });
    } else if (k === 'defaultSetRest') {
      const n = parseDuration(t.value);
      if (n === null || Number.isNaN(n) || n < 0 || n > 3600) { toast('Pause: 0 bis 3600 Sekunden (oder m:ss).', { kind: 'warn' }); t.value = s().defaultSetRest; return; }
      store.updateSettings({ defaultSetRest: n }); t.value = n;
    }
  });
  const s = () => store.state.settings;

  /* ---------- Import ---------- */
  async function handleFile(input) {
    const file = input.files?.[0];
    input.value = '';
    if (!file) return;
    let text;
    try { text = await file.text(); } catch { toast('Die Datei konnte nicht gelesen werden.', { kind: 'warn' }); return; }
    let obj;
    try { obj = JSON.parse(text); } catch { await showImportError(['Die Datei ist kein gültiges JSON.']); return; }
    const res = store.validateBackup(obj);
    if (!res.ok) { await showImportError(res.errors); return; }
    const d = res.data;
    const choice = await choiceDialog({
      title: 'Backup gefunden',
      message: `<b>${d.plans.length}</b> Pläne, <b>${d.sessions.filter((x) => x.status === 'done').length}</b> Trainings${obj.exportedAt ? `<br>Erstellt am ${esc(new Date(obj.exportedAt).toLocaleString('de-DE'))}` : ''}<br><br>Wie soll importiert werden?`,
      options: [
        { label: 'Zusammenführen', sub: 'Vorhandene Daten bleiben, gleiche IDs werden überschrieben', value: 'merge', kind: 'primary' },
        { label: 'Alles ersetzen', sub: 'Aktuelle Daten werden vollständig gelöscht', value: 'replace', kind: 'danger' },
      ],
    });
    if (!choice) return;
    if (choice === 'replace') {
      const ok = await confirmDialog({ title: 'Alle Daten ersetzen?', danger: true, confirmLabel: 'Ersetzen', message: 'Deine aktuellen Daten werden gelöscht und durch das Backup ersetzt. Das kann nicht rückgängig gemacht werden.' });
      if (!ok) return;
    }
    try {
      // Laufende Trainings im Backup nicht übernehmen, falls hier eines läuft
      if (store.runningSession()) d.sessions = d.sessions.filter((x) => x.status === 'done');
      await store.importData(d, choice);
      toast('Import erfolgreich', { kind: 'ok' });
    } catch (err) {
      console.error(err);
      toast('Import fehlgeschlagen: ' + (err?.message || err), { kind: 'warn', ms: 6000 });
    }
  }
  function showImportError(errors) {
    return new Promise((resolve) => modal({
      title: 'Import nicht möglich',
      body: `<p class="dlg-text">Die Datei passt nicht zur Datenstruktur dieser App. Es wurde nichts verändert.</p><ul class="err-list">${errors.map((e) => `<li>${esc(e)}</li>`).join('')}</ul>`,
      actions: [{ label: 'OK', kind: 'primary' }], onClose: resolve,
    }));
  }

  el.addEventListener('click', async (e) => {
    const b = e.target.closest('[data-a]');
    if (!b) return;
    switch (b.dataset.a) {
      case 'test': unlockAudio(); playNow('set'); if (s().vibrate) vibrate([200, 100, 200]); toast('Signal gespielt'); break;
      case 'install': await promptInstall(); render(); break;
      case 'update': {
        if (!('serviceWorker' in navigator)) { toast('Nicht unterstützt', { kind: 'warn' }); break; }
        try { const r = await navigator.serviceWorker.getRegistration(); if (r) { await r.update(); toast('Auf Updates geprüft – du hast die aktuelle Version oder sie wird beim nächsten Start aktiv.'); } } catch { toast('Update-Prüfung nicht möglich (offline?).', { kind: 'warn' }); }
        break;
      }
      case 'export': {
        const json = JSON.stringify(store.buildExport(), null, 2);
        const stamp = new Date().toISOString().slice(0, 10);
        downloadFile(`workout-backup-${stamp}.json`, json);
        store.markExported();
        toast('Backup exportiert');
        break;
      }
      case 'import': el.querySelector('#import-file').click(); break;
      case 'reset': {
        const ok = await confirmDialog({ title: 'Alle Daten löschen?', danger: true, confirmLabel: 'Weiter', message: 'Pläne, Trainings, Statistiken und Level-Fortschritt werden unwiderruflich gelöscht. Erstelle vorher ein Backup!' });
        if (!ok) break;
        const word = await new Promise((resolve) => {
          let v = null;
          modal({
            title: 'Letzte Bestätigung',
            body: `<p class="dlg-text">Tippe <b>LÖSCHEN</b> ein, um alle Daten endgültig zu löschen.</p><label class="field"><input id="rs-in" data-autofocus type="text" autocomplete="off" autocapitalize="characters"></label>`,
            actions: [{ label: 'Abbrechen', kind: 'ghost' }, { label: 'Alles löschen', kind: 'danger', onClick: (ctx) => { const x = ctx.el.querySelector('#rs-in').value.trim().toUpperCase(); if (x !== 'LÖSCHEN' && x !== 'LOESCHEN') { toast('Bitte „LÖSCHEN“ eintippen.', { kind: 'warn' }); return false; } v = x; } }],
            onClose: () => resolve(v),
          });
        });
        if (word) { await store.resetAll(); toast('Alle Daten wurden gelöscht'); }
        break;
      }
    }
  });

  render();
  return store.subscribe((t) => { if (['reset', 'ready'].includes(t)) render(); });
}
