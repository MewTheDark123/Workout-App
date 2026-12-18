// Trainingshistorie: Liste + Detail (mit nachträglicher Bearbeitung)

import * as store from '../store.js';
import { doneSets, setVolume } from '../stats.js';
import {
  esc, parseNum, fmtNum, fmtClock, fmtDuration, fmtDate, fmtTime, fmtMonth, toLocalInput, fromLocalInput, groupBy, sum,
} from '../utils.js';
import { icon, toast, confirmDialog, emptyState, pageHead } from '../ui.js';

let filterPlan = '';

const fieldVal = (v) => (v === null || v === undefined ? '' : String(v).replace('.', ','));

export function mountList(el) {
  function render() {
    const unit = store.state.settings.unit;
    let list = store.doneSessions();
    const plans = [...new Map(list.map((s) => [s.planId, s.planName])).entries()];
    if (filterPlan && !plans.some(([id]) => id === filterPlan)) filterPlan = '';
    if (filterPlan) list = list.filter((s) => s.planId === filterPlan);
    const total = store.doneSessions().length;

    const groups = groupBy(list, (s) => fmtMonth(s.startedAt));
    el.innerHTML = `
      ${pageHead('Historie', `${total} abgeschlossene Training${total === 1 ? '' : 's'}`)}
      ${plans.length > 1 ? `<label class="field"><span>Trainingsplan filtern</span><select id="h-plan"><option value="">Alle Pläne</option>${plans.map(([id, n]) => `<option value="${id}" ${id === filterPlan ? 'selected' : ''}>${esc(n)}</option>`).join('')}</select></label>` : ''}
      ${list.length ? [...groups.entries()].map(([month, items]) => `
        <section class="section"><div class="section-head"><h2>${esc(month)}</h2><span class="muted">${items.length}×</span></div>
        <div class="stack">${items.map((s) => {
          const sets = sum(s.exercises, (e) => e.sets.length);
          const vol = sum(s.exercises, (e) => sum(e.sets, (x) => (x.done !== false ? setVolume(x) : 0)));
          const d = new Date(s.startedAt);
          return `<a class="card hist-item" href="#/history/${s.id}">
            <div class="date-box"><b>${d.getDate()}</b><span>${d.toLocaleDateString('de-DE', { month: 'short' }).replace('.', '')}</span></div>
            <div class="grow"><h3>${esc(s.dayName)} <span class="lvl-pill">L${(s.levelIdx ?? 0) + 1} ${esc(s.levelName)}</span></h3>
              <p class="muted">${esc(s.planName)} · ${esc(fmtTime(s.startedAt))}</p>
              <p class="chips"><span class="chip">${fmtDuration(s.durationSec)}</span><span class="chip">${sets} Sätze</span><span class="chip">${fmtNum(vol, 0)} ${esc(unit)}</span>${s.early ? '<span class="chip warn">vorzeitig</span>' : ''}</p></div>
            <span class="chev">${icon('right')}</span></a>`;
        }).join('')}</div></section>`).join('')
        : emptyState('Noch keine Trainings', total ? 'Für diesen Filter gibt es keine Einträge.' : 'Sobald du ein Workout abschließt, erscheint es hier.', '<a class="btn primary" href="#/workout">Training starten</a>')}`;
  }
  el.addEventListener('change', (e) => { if (e.target.id === 'h-plan') { filterPlan = e.target.value; render(); } });
  render();
  return store.subscribe((t) => { if (['sessions', 'reset', 'ready'].includes(t)) render(); });
}

export function mountDetail(el, { id }) {
  let edit = false;
  let draft = null;

  const get = () => store.getSession(id);

  function render() {
    const s = get();
    if (!s || s.status !== 'done') {
      el.innerHTML = `<a class="back" href="#/history">${icon('left')}Historie</a>${emptyState('Training nicht gefunden', 'Dieser Eintrag existiert nicht (mehr).', '<a class="btn primary" href="#/history">Zur Historie</a>')}`;
      return;
    }
    const src = edit ? draft : s;
    const unit = store.state.settings.unit;
    const sets = sum(src.exercises, (e) => e.sets.length);
    const reps = sum(src.exercises, (e) => sum(e.sets, (x) => x.reps));
    const vol = sum(src.exercises, (e) => sum(e.sets, setVolume));
    el.innerHTML = `
      <a class="back" href="#/history">${icon('left')}Historie</a>
      <header class="page-head"><div><h1>${esc(src.dayName)}</h1>
        <p class="sub">${esc(src.planName)} · <span class="lvl-pill">L${(src.levelIdx ?? 0) + 1} ${esc(src.levelName)}</span></p></div>
        ${edit ? '' : `<button class="icon-btn" data-a="edit" aria-label="Bearbeiten">${icon('edit')}</button>`}</header>

      ${edit ? `
        <section class="card">
          <label class="field"><span>Start (Datum &amp; Uhrzeit)</span><input id="e-start" type="datetime-local" value="${toLocalInput(draft.startedAt)}"></label>
          <label class="field"><span>Gesamtdauer (Minuten)</span><input id="e-dur" type="text" inputmode="numeric" value="${Math.round((draft.durationSec || 0) / 60)}"></label>
        </section>` : `
        <section class="card">
          <div class="meta-grid">
            <div><span>Datum</span><b>${esc(fmtDate(s.startedAt))}</b></div>
            <div><span>Uhrzeit</span><b>${esc(fmtTime(s.startedAt))}${s.endedAt ? ' – ' + esc(fmtTime(s.endedAt)) : ''}</b></div>
            <div><span>Dauer</span><b>${fmtDuration(s.durationSec)}</b></div>
            <div><span>Trainingstag</span><b>${esc(s.dayName)}</b></div>
          </div>
          <div class="stat-grid tight">
            <div class="stat"><b>${sets}</b><span>Sätze</span></div>
            <div class="stat"><b>${fmtNum(reps, 0)}</b><span>Wdh.</span></div>
            <div class="stat"><b>${fmtNum(vol, 0)}</b><span>Volumen (${esc(unit)})</span></div>
          </div>
          ${s.early ? '<p class="hint">Dieses Training wurde vorzeitig beendet.</p>' : ''}
        </section>`}

      ${src.exercises.map((e, ei) => `
        <section class="card hist-ex" data-ei="${ei}">
          <h3>${esc(e.name)}</h3>
          ${e.goalReps != null || e.goalWeight != null ? `<p class="muted">Endziel: ${e.goalReps != null ? fmtNum(e.goalReps, 0) + ' Wdh.' : ''}${e.goalReps != null && e.goalWeight != null ? ' bei ' : ''}${e.goalWeight != null ? fmtNum(e.goalWeight) + ' ' + esc(unit) : ''}</p>` : ''}
          ${edit ? `<label class="field"><span>Anmerkung zur Übung</span><textarea data-f="exnote" rows="2">${esc(e.notes || '')}</textarea></label>` : (e.notes ? `<p class="note">${esc(e.notes)}</p>` : '')}
          <div class="hist-sets ${edit ? 'editing' : ''}">
            <div class="hs-head"><span>Satz</span><span>Gewicht (${esc(unit)})</span><span>Wdh.</span><span>Pause</span>${edit ? '<span></span>' : ''}</div>
            ${e.sets.map((x, si) => edit ? `
              <div class="hs-row" data-si="${si}">
                <span class="set-no">${si + 1}</span>
                <input data-f="weight" type="text" inputmode="decimal" value="${fieldVal(x.weight)}" aria-label="Gewicht Satz ${si + 1}">
                <input data-f="reps" type="text" inputmode="numeric" value="${fieldVal(x.reps)}" aria-label="Wiederholungen Satz ${si + 1}">
                <input data-f="rest" type="text" inputmode="numeric" value="${fieldVal(x.rest)}" aria-label="Pause Satz ${si + 1} in Sekunden" placeholder="s">
                <button class="icon-btn danger-text" data-a="del-set" aria-label="Satz löschen">${icon('trash')}</button>
              </div>` : `
              <div class="hs-row"><span class="set-no">${si + 1}</span><span>${x.weight === null || x.weight === undefined ? '–' : fmtNum(x.weight)}</span><span>${x.reps ?? '–'}</span><span class="muted">${x.rest !== null && x.rest !== undefined ? fmtClock(x.rest) : '–'}</span></div>`).join('')}
          </div>
          ${edit ? `<div class="btn-row"><button class="btn ghost sm" data-a="add-set">${icon('plus')}Satz</button><button class="btn ghost sm danger-text" data-a="del-ex">${icon('trash')}Übung entfernen</button></div>` : ''}
        </section>`).join('')}

      ${edit ? `<label class="field"><span>Notiz zum Training</span><textarea id="e-note" rows="3">${esc(draft.note || '')}</textarea></label>`
        : (s.note ? `<section class="card"><p class="eyebrow">Notiz</p><p>${esc(s.note)}</p></section>` : '')}

      ${edit ? `<p class="field-err" id="e-err" hidden></p><div class="sticky-cta two"><button class="btn ghost" data-a="cancel">Abbrechen</button><button class="btn primary" data-a="save">${icon('check')}Speichern</button></div>`
        : `<div class="btn-row"><button class="btn ghost danger-text block" data-a="delete">${icon('trash')}Training löschen</button></div>`}`;
  }

  el.addEventListener('input', (e) => {
    if (!edit) return;
    const inp = e.target;
    const card = inp.closest('[data-ei]');
    if (inp.id === 'e-note') { draft.note = inp.value; return; }
    if (!card) return;
    const ex = draft.exercises[Number(card.dataset.ei)];
    if (inp.dataset.f === 'exnote') { ex.notes = inp.value; return; }
    const row = inp.closest('[data-si]');
    if (!row) return;
    const f = inp.dataset.f;
    const n = parseNum(inp.value);
    const valid = inp.value.trim() === '' || (n !== null && n >= 0);
    inp.classList.toggle('invalid', !valid);
    if (valid) ex.sets[Number(row.dataset.si)][f] = inp.value.trim() === '' ? null : n;
  });

  el.addEventListener('click', async (e) => {
    const b = e.target.closest('[data-a]');
    if (!b) return;
    const a = b.dataset.a;
    const s = get();
    if (a === 'edit') { draft = JSON.parse(JSON.stringify(s)); edit = true; render(); window.scrollTo({ top: 0 }); return; }
    if (a === 'cancel') { edit = false; draft = null; render(); return; }
    if (a === 'delete') {
      const ok = await confirmDialog({ title: 'Training löschen?', danger: true, confirmLabel: 'Löschen', message: 'Dieses Training wird endgültig aus der Historie und aus allen Statistiken entfernt.' });
      if (ok) { store.deleteSession(id); toast('Training gelöscht'); location.hash = '#/history'; }
      return;
    }
    if (!edit) return;
    const card = b.closest('[data-ei]');
    const ex = card ? draft.exercises[Number(card.dataset.ei)] : null;
    if (a === 'add-set' && ex) {
      const last = ex.sets[ex.sets.length - 1];
      ex.sets.push({ weight: last?.weight ?? null, reps: last?.reps ?? null, done: true, doneAt: null, rest: null });
      render();
    } else if (a === 'del-set' && ex) {
      ex.sets.splice(Number(b.closest('[data-si]').dataset.si), 1); render();
    } else if (a === 'del-ex' && ex) {
      draft.exercises.splice(Number(card.dataset.ei), 1); render();
    } else if (a === 'save') {
      const err = (m) => { const x = el.querySelector('#e-err'); x.textContent = m; x.hidden = false; x.scrollIntoView({ block: 'center' }); };
      if (el.querySelector('.invalid')) return err('Bitte korrigiere die rot markierten Felder (nur Zahlen ≥ 0).');
      draft.exercises = draft.exercises.filter((x) => x.sets.length > 0);
      if (!draft.exercises.length) return err('Ein Training braucht mindestens eine Übung mit einem Satz. Zum Entfernen nutze „Training löschen“.');
      if (draft.exercises.some((x) => x.sets.some((st) => st.reps === null))) return err('Bei jedem Satz müssen Wiederholungen eingetragen sein.');
      const start = fromLocalInput(el.querySelector('#e-start').value);
      if (start === null) return err('Bitte ein gültiges Datum eintragen.');
      const mins = parseNum(el.querySelector('#e-dur').value);
      if (mins === null || mins < 0 || mins > 1440) return err('Dauer: bitte Minuten zwischen 0 und 1440 eingeben.');
      draft.exercises.forEach((x) => x.sets.forEach((st) => { st.done = true; }));
      draft.startedAt = start;
      draft.durationSec = Math.round(mins * 60);
      draft.endedAt = start + draft.durationSec * 1000;
      store.saveSession(draft);
      store.applyUnlock(draft);
      edit = false; draft = null; render();
      toast('Änderungen gespeichert');
    }
  });

  render();
  return store.subscribe((t) => { if (!edit && ['sessions', 'reset'].includes(t)) render(); });
}
