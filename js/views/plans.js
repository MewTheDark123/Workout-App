// Trainingspläne: Liste, Plan-Editor, Tag-Editor (Übungen pro Level)

import * as store from '../store.js';
import * as ctl from '../workout-ctl.js';
import {
  newPlan, newDay, newExercise, newLevel, duplicatePlan, duplicateDay, copyLevelExercises,
  buildExamplePlan, WEEKDAY_NAMES, WEEKDAY_SHORT, WEEK_ORDER,
} from '../model.js';
import { activeLevel, unlockedSet, highestUnlockedIdx, levelStatus } from '../levels.js';
import { esc, parseNum, parseDuration, fmtNum, fmtClock } from '../utils.js';
import { icon, modal, toast, confirmDialog, promptDialog, choiceDialog, emptyState, pageHead, progressBar } from '../ui.js';

const exSummary = (e, unit) => {
  const bits = [`${e.sets}×`];
  if (e.repMin !== null || e.repMax !== null) bits[0] += e.repMin !== null && e.repMax !== null && e.repMin !== e.repMax ? `${fmtNum(e.repMin, 0)}–${fmtNum(e.repMax, 0)}` : fmtNum(e.repMax ?? e.repMin, 0);
  if (e.targetWeight !== null) bits.push(`${fmtNum(e.targetWeight)} ${unit}`);
  return bits.join(' · ');
};
const goalText = (e, unit) => {
  const r = e.goalReps !== null ? `${fmtNum(e.goalReps, 0)} Wdh.` : '';
  const w = e.goalWeight !== null ? `${fmtNum(e.goalWeight)} ${unit}` : '';
  return r && w ? `${r} bei ${w}` : r || w;
};

/* ============================================================
   Plan-Liste
   ============================================================ */
export function mountList(el) {
  function render() {
    const { plans, settings } = store.state;
    const active = store.activePlan();
    el.innerHTML = `
      ${pageHead('Trainingspläne', 'Pläne, Workouts, Übungen und Level verwalten.', `<button class="btn primary sm" data-a="new">${icon('plus')}Neu</button>`)}
      ${plans.length ? `<div class="stack">${plans.map((p) => {
        const workouts = p.days.filter((d) => !d.rest).length;
        const isActive = active && active.id === p.id;
        return `
        <article class="card plan-card ${isActive ? 'is-active' : ''}" data-id="${p.id}">
          <div class="plan-top" data-a="open">
            <div>
              <h3>${esc(p.name)} ${isActive ? '<span class="tag ok">aktiv</span>' : ''}</h3>
              ${p.description ? `<p class="muted clamp2">${esc(p.description)}</p>` : ''}
              <p class="chips"><span class="chip">${p.levels.length} Level</span><span class="chip">${workouts} Workouts</span><span class="chip">${p.days.length - workouts} Pausentage</span></p>
            </div>
            <span class="chev">${icon('right')}</span>
          </div>
          <div class="row-actions">
            <button class="btn ghost sm" data-a="open">${icon('edit')}Bearbeiten</button>
            <button class="btn ghost sm" data-a="dup">${icon('copy')}Duplizieren</button>
            ${isActive ? '' : `<button class="btn ghost sm" data-a="activate">${icon('check')}Aktiv setzen</button>`}
            <button class="btn ghost sm danger-text" data-a="del">${icon('trash')}Löschen</button>
          </div>
        </article>`;
      }).join('')}</div>
      <p class="hint">Der <b>aktive Plan</b> wird im Dashboard angezeigt. Alle Pläne bleiben jederzeit startbar.</p>`
      : emptyState('Noch kein Trainingsplan', 'Lege deinen ersten Plan an – oder lade den Beispielplan, um die App sofort auszuprobieren.',
        `<div class="stack"><button class="btn primary block" data-a="new">${icon('plus')}Eigenen Plan erstellen</button><button class="btn ghost block" data-a="example">Beispielplan laden</button></div>`)}
      ${plans.length ? `<button class="btn ghost block" data-a="example">${icon('plus')}Beispielplan hinzufügen</button>` : ''}
    `;
  }

  el.addEventListener('click', async (e) => {
    const b = e.target.closest('[data-a]');
    if (!b) return;
    const id = b.closest('[data-id]')?.dataset.id;
    const plan = id ? store.getPlan(id) : null;
    switch (b.dataset.a) {
      case 'new': {
        const name = await promptDialog({ title: 'Neuer Trainingsplan', label: 'Name des Plans', placeholder: 'z. B. Push / Pull / Legs', confirmLabel: 'Erstellen', validate: (v) => (v ? null : 'Bitte einen Namen eingeben.') });
        if (name) {
          const p = newPlan({ name });
          store.savePlan(p);
          if (!store.state.settings.activePlanId) store.updateSettings({ activePlanId: p.id });
          location.hash = `#/plans/${p.id}`;
        }
        break;
      }
      case 'example': {
        const p = buildExamplePlan();
        store.savePlan(p);
        if (!store.state.settings.activePlanId) store.updateSettings({ activePlanId: p.id });
        toast('Beispielplan hinzugefügt');
        break;
      }
      case 'open': if (plan) location.hash = `#/plans/${plan.id}`; break;
      case 'dup': if (plan) { const c = duplicatePlan(plan); store.savePlan(c); toast(`„${c.name}“ erstellt`); } break;
      case 'activate': if (plan) { store.updateSettings({ activePlanId: plan.id }); toast('Aktiver Plan geändert'); } break;
      case 'del': if (plan) {
        const ok = await confirmDialog({
          title: 'Plan löschen?', danger: true, confirmLabel: 'Löschen',
          message: `„${esc(plan.name)}“ wird mit allen Workouts, Übungen und Level-Freischaltungen gelöscht.<br><br>Bereits absolvierte Trainings bleiben in der Historie erhalten.`,
        });
        if (ok) {
          if (ctl.getSession()?.planId === plan.id) { toast('Beende zuerst das laufende Training dieses Plans.', { kind: 'warn' }); break; }
          store.deletePlan(plan.id); toast('Plan gelöscht');
        }
      } break;
    }
  });

  render();
  return store.subscribe((t) => { if (['plans', 'settings', 'ready', 'reset'].includes(t)) render(); });
}

/* ============================================================
   Plan-Editor
   ============================================================ */
export function mountPlan(el, { planId }) {
  const plan = store.getPlan(planId);
  if (!plan) { el.innerHTML = `${pageHead('Plan nicht gefunden')}${emptyState('Dieser Plan existiert nicht (mehr).', '', '<a class="btn primary" href="#/plans">Zu den Plänen</a>')}`; return; }

  const save = () => store.savePlan(plan);

  function render() {
    const unit = store.state.settings.unit;
    el.innerHTML = `
      <a class="back" href="#/plans">${icon('left')}Pläne</a>
      ${pageHead('Plan bearbeiten')}
      <section class="card">
        <label class="field"><span>Name</span><input id="plan-name" type="text" maxlength="60" value="${esc(plan.name)}"></label>
        <label class="field"><span>Beschreibung (optional)</span><textarea id="plan-desc" rows="2" maxlength="300">${esc(plan.description)}</textarea></label>
      </section>

      <section class="section">
        <div class="section-head"><h2>Level</h2><button class="btn ghost sm" data-a="add-level">${icon('plus')}Level</button></div>
        <p class="hint">Alle Trainingstage teilen sich diese Stufen. Jeder Tag schaltet sie einzeln frei.</p>
        <div class="card list">
          ${plan.levels.map((l, i) => `
            <div class="list-row" data-lid="${l.id}">
              <span class="badge">${i + 1}</span>
              <div class="grow"><b>${esc(l.name)}</b></div>
              <button class="icon-btn" data-a="lvl-left" aria-label="Nach oben" ${i === 0 ? 'disabled' : ''}>${icon('up')}</button>
              <button class="icon-btn" data-a="lvl-right" aria-label="Nach unten" ${i === plan.levels.length - 1 ? 'disabled' : ''}>${icon('down')}</button>
              <button class="icon-btn" data-a="lvl-rename" aria-label="Umbenennen">${icon('edit')}</button>
              <button class="icon-btn danger-text" data-a="lvl-del" aria-label="Löschen" ${plan.levels.length === 1 ? 'disabled' : ''}>${icon('trash')}</button>
            </div>`).join('')}
        </div>
      </section>

      <section class="section">
        <div class="section-head"><h2>Trainingstage</h2>
          <div class="btn-row"><button class="btn ghost sm" data-a="add-day">${icon('plus')}Workout</button><button class="btn ghost sm" data-a="add-rest">${icon('plus')}Pause</button></div>
        </div>
        ${plan.days.length ? `<div class="stack">${plan.days.map((d, i) => {
          const prog = store.getProgress(plan.id, d.id);
          const lvl = activeLevel(plan, prog);
          const n = d.rest ? 0 : (d.exercises[lvl.id] || []).length;
          return `
          <article class="card day-card ${d.rest ? 'is-rest' : ''}" data-did="${d.id}">
            <div class="day-top" data-a="open-day">
              <span class="wd ${d.weekday === null ? 'none' : ''}">${d.weekday === null ? '–' : WEEKDAY_SHORT[d.weekday]}</span>
              <div class="grow">
                <h3>${esc(d.name)}</h3>
                <p class="muted">${d.rest ? 'Pausentag' : `${n} Übung${n === 1 ? '' : 'en'} · <span class="lvl-pill">L${plan.levels.indexOf(lvl) + 1} ${esc(lvl.name)}</span>`}</p>
              </div>
              ${d.rest ? '' : `<span class="chev">${icon('right')}</span>`}
            </div>
            <div class="row-actions">
              <button class="icon-btn" data-a="day-up" aria-label="Nach oben" ${i === 0 ? 'disabled' : ''}>${icon('up')}</button>
              <button class="icon-btn" data-a="day-down" aria-label="Nach unten" ${i === plan.days.length - 1 ? 'disabled' : ''}>${icon('down')}</button>
              <button class="btn ghost sm" data-a="day-edit">${icon('edit')}${d.rest ? 'Bearbeiten' : 'Details'}</button>
              <button class="icon-btn" data-a="day-dup" aria-label="Kopieren">${icon('copy')}</button>
              <button class="icon-btn danger-text" data-a="day-del" aria-label="Löschen">${icon('trash')}</button>
            </div>
          </article>`;
        }).join('')}</div>` : `<div class="card"><p class="muted">Noch keine Trainingstage. Füge Workouts (z. B. „Push“) oder Pausentage hinzu.</p></div>`}
      </section>`;
  }

  async function dayDialog(day, isNew = false) {
    return new Promise((resolve) => {
      let saved = false;
      modal({
        title: isNew ? (day.rest ? 'Pausentag hinzufügen' : 'Workout hinzufügen') : (day.rest ? 'Pausentag bearbeiten' : 'Workout bearbeiten'),
        body: `
          <label class="field"><span>Name</span><input id="d-name" data-autofocus type="text" maxlength="50" value="${esc(day.name)}"></label>
          <label class="field"><span>Wochentag</span>
            <select id="d-wd"><option value="">Kein fester Wochentag</option>${WEEK_ORDER.map((w) => `<option value="${w}" ${day.weekday === w ? 'selected' : ''}>${WEEKDAY_NAMES[w]}</option>`).join('')}</select>
          </label>
          <p class="field-err" id="d-err" hidden></p>`,
        actions: [
          { label: 'Abbrechen', kind: 'ghost' },
          {
            label: 'Speichern', kind: 'primary', onClick: (ctx) => {
              const name = ctx.el.querySelector('#d-name').value.trim();
              if (!name) { const e = ctx.el.querySelector('#d-err'); e.textContent = 'Bitte einen Namen eingeben.'; e.hidden = false; return false; }
              const wd = ctx.el.querySelector('#d-wd').value;
              day.name = name; day.weekday = wd === '' ? null : Number(wd);
              saved = true;
            },
          },
        ],
        onClose: () => resolve(saved),
      });
    });
  }

  el.addEventListener('change', (e) => {
    if (e.target.id === 'plan-name') {
      const v = e.target.value.trim();
      if (!v) { e.target.value = plan.name; toast('Der Name darf nicht leer sein.', { kind: 'warn' }); return; }
      plan.name = v; save();
    } else if (e.target.id === 'plan-desc') { plan.description = e.target.value.trim(); save(); }
  });

  el.addEventListener('click', async (e) => {
    const b = e.target.closest('[data-a]');
    if (!b) return;
    const a = b.dataset.a;
    const lid = b.closest('[data-lid]')?.dataset.lid;
    const did = b.closest('[data-did]')?.dataset.did;
    const move = (arr, i, d) => { const j = i + d; if (j < 0 || j >= arr.length) return false; [arr[i], arr[j]] = [arr[j], arr[i]]; return true; };

    if (a === 'add-level') {
      const name = await promptDialog({ title: 'Neues Level', label: 'Name', value: `Level ${plan.levels.length + 1}`, confirmLabel: 'Hinzufügen', validate: (v) => (v ? null : 'Bitte einen Namen eingeben.') });
      if (!name) return;
      const prev = plan.levels[plan.levels.length - 1];
      const lvl = newLevel(name);
      plan.levels.push(lvl);
      const copy = await confirmDialog({ title: 'Übungen übernehmen?', message: `Sollen die Übungen aller Trainingstage von „${esc(prev.name)}“ in das neue Level kopiert werden? Du kannst sie danach anpassen (z. B. höhere Gewichte).`, confirmLabel: 'Ja, kopieren', cancelLabel: 'Leer lassen' });
      plan.days.forEach((d) => { d.exercises[lvl.id] = []; if (copy && !d.rest) copyLevelExercises(d, prev.id, lvl.id, true); });
      save(); render();
    } else if (a === 'lvl-rename') {
      const l = plan.levels.find((x) => x.id === lid);
      const name = await promptDialog({ title: 'Level umbenennen', label: 'Name', value: l.name, validate: (v) => (v ? null : 'Bitte einen Namen eingeben.') });
      if (name) { l.name = name; save(); render(); }
    } else if (a === 'lvl-left' || a === 'lvl-right') {
      const i = plan.levels.findIndex((x) => x.id === lid);
      if (move(plan.levels, i, a === 'lvl-left' ? -1 : 1)) { save(); render(); }
    } else if (a === 'lvl-del') {
      const l = plan.levels.find((x) => x.id === lid);
      if (plan.levels.length <= 1) return;
      const ok = await confirmDialog({ title: 'Level löschen?', danger: true, confirmLabel: 'Löschen', message: `„${esc(l.name)}“ und alle zugehörigen Übungen werden aus dem Plan entfernt. Absolvierte Trainings bleiben in der Historie.` });
      if (!ok) return;
      plan.levels = plan.levels.filter((x) => x.id !== lid);
      plan.days.forEach((d) => { delete d.exercises[lid]; });
      save(); store.cleanupProgress(plan); render();
    } else if (a === 'add-day' || a === 'add-rest') {
      const d = newDay(plan, { name: a === 'add-rest' ? 'Pause' : 'Neues Workout', rest: a === 'add-rest' });
      if (await dayDialog(d, true)) {
        plan.days.push(d); save();
        if (!d.rest) location.hash = `#/plans/${plan.id}/day/${d.id}`; else render();
      }
    } else if (a === 'open-day') {
      const d = plan.days.find((x) => x.id === did);
      if (d && !d.rest) location.hash = `#/plans/${plan.id}/day/${did}`;
      else if (d) { if (await dayDialog(d)) { save(); render(); } }
    } else if (a === 'day-edit') {
      const d = plan.days.find((x) => x.id === did);
      if (d.rest) { if (await dayDialog(d)) { save(); render(); } } else location.hash = `#/plans/${plan.id}/day/${did}`;
    } else if (a === 'day-up' || a === 'day-down') {
      const i = plan.days.findIndex((x) => x.id === did);
      if (move(plan.days, i, a === 'day-up' ? -1 : 1)) { save(); render(); }
    } else if (a === 'day-dup') {
      const c = duplicateDay(plan, did); if (c) { save(); render(); toast(`„${c.name}“ erstellt`); }
    } else if (a === 'day-del') {
      const d = plan.days.find((x) => x.id === did);
      const ok = await confirmDialog({ title: 'Trainingstag löschen?', danger: true, confirmLabel: 'Löschen', message: `„${esc(d.name)}“ mit allen Übungen und dem Level-Fortschritt wird gelöscht. Absolvierte Trainings bleiben in der Historie.` });
      if (!ok) return;
      if (ctl.getSession()?.dayId === did) { toast('Beende zuerst das laufende Training dieses Tages.', { kind: 'warn' }); return; }
      plan.days = plan.days.filter((x) => x.id !== did);
      save(); store.cleanupProgress(plan); render();
    }
  });

  render();
  return store.subscribe((t) => { if (t === 'progress' || t === 'reset') render(); });
}

/* ============================================================
   Tag-Editor (Übungen je Level)
   ============================================================ */
export function mountDay(el, { planId, dayId }) {
  const plan = store.getPlan(planId);
  const day = plan?.days.find((d) => d.id === dayId);
  if (!plan || !day) { el.innerHTML = `${pageHead('Nicht gefunden')}${emptyState('Dieser Trainingstag existiert nicht (mehr).', '', `<a class="btn primary" href="#/plans">Zu den Plänen</a>`)}`; return; }

  let levelId = activeLevel(plan, store.getProgress(plan.id, day.id)).id;
  const save = () => store.savePlan(plan);
  const unit = () => store.state.settings.unit;

  function render() {
    const prog = store.getProgress(plan.id, day.id);
    const unlocked = unlockedSet(plan, prog);
    if (!plan.levels.some((l) => l.id === levelId)) levelId = plan.levels[0].id;
    const list = day.exercises[levelId] || [];
    const lvl = plan.levels.find((l) => l.id === levelId);
    const act = activeLevel(plan, prog);
    const st = levelStatus(plan, day, levelId, store.state.sessions, store.state.settings.goalMode);
    const isUnlocked = unlocked.has(levelId);
    const nextLocked = plan.levels.find((l) => !unlocked.has(l.id));

    el.innerHTML = `
      <a class="back" href="#/plans/${plan.id}">${icon('left')}${esc(plan.name)}</a>
      ${pageHead(day.name, `${day.weekday !== null ? WEEKDAY_NAMES[day.weekday] + ' · ' : ''}Aktives Level: <b>${esc(act.name)}</b>`, `<button class="icon-btn" data-a="edit-day" aria-label="Tag bearbeiten">${icon('edit')}</button>`)}

      <div class="seg scroll-x" role="tablist">
        ${plan.levels.map((l, i) => `<button class="seg-btn ${l.id === levelId ? 'on' : ''}" data-a="level" data-lid="${l.id}" role="tab">${unlocked.has(l.id) ? '' : icon('lock')}<span>L${i + 1} · ${esc(l.name)}</span></button>`).join('')}
      </div>

      <section class="card">
        <div class="between"><h3>${isUnlocked ? icon('unlock') : icon('lock')} ${esc(lvl.name)} <span class="tag ${isUnlocked ? 'ok' : ''}">${isUnlocked ? (l_is(act, lvl) ? 'aktiv' : 'freigeschaltet') : 'gesperrt'}</span></h3></div>
        ${st.total ? `<p class="muted">${st.reached} von ${st.total} Endzielen erreicht</p>${progressBar(st.reached / st.total)}
          <ul class="goal-list">${st.goals.map((g) => `<li class="${g.reached ? 'ok' : ''}">${g.reached ? icon('check') : '<span class="dot"></span>'}<span><b>${esc(g.ex.name)}</b> <small>${esc(goalText(g.ex, unit()))}</small>${!g.reached && g.best ? `<small class="muted"> · Bestwert ${fmtNum(g.best.weight)} ${unit()} × ${g.best.reps}</small>` : ''}</span></li>`).join('')}</ul>`
          : `<p class="muted">Für dieses Level ist noch kein Endziel definiert. Lege bei den Übungen ein Endziel fest, damit das nächste Level automatisch freigeschaltet werden kann.</p>`}
        <div class="btn-row wrap">
          ${isUnlocked && !l_is(act, lvl) ? `<button class="btn ghost sm" data-a="make-active">Dieses Level aktivieren</button>` : ''}
          ${nextLocked && levelId === plan.levels[plan.levels.findIndex((x) => x.id === nextLocked.id) - 1]?.id ? `<button class="btn ghost sm" data-a="manual-unlock">${icon('unlock')}„${esc(nextLocked.name)}“ manuell freischalten</button>` : ''}
        </div>
      </section>

      <section class="section">
        <div class="section-head"><h2>Übungen</h2><div class="btn-row">
          ${plan.levels.length > 1 ? `<button class="btn ghost sm" data-a="copy-from">${icon('copy')}Von Level…</button>` : ''}
          <button class="btn primary sm" data-a="add-ex">${icon('plus')}Übung</button></div></div>
        ${list.length ? `<div class="stack">${list.map((ex, i) => `
          <article class="card ex-item" data-eid="${ex.id}">
            <div class="ex-main" data-a="edit-ex">
              <span class="badge">${i + 1}</span>
              <div class="grow">
                <h3>${esc(ex.name || 'Ohne Namen')}</h3>
                <p class="muted">${esc(exSummary(ex, unit()))}</p>
                <p class="chips">
                  ${goalText(ex, unit()) ? `<span class="chip goal">${icon('flag')}Ziel: ${esc(goalText(ex, unit()))}</span>` : ''}
                  ${ex.setRest !== null ? `<span class="chip">Satzpause ${fmtClock(ex.setRest)}</span>` : ''}
                  ${ex.repRest ? `<span class="chip">Wdh.-Pause ${fmtNum(ex.repRest, 0)} s</span>` : ''}
                </p>
                ${ex.notes ? `<p class="note">${esc(ex.notes)}</p>` : ''}
              </div>
            </div>
            <div class="row-actions">
              <button class="icon-btn" data-a="ex-up" aria-label="Nach oben" ${i === 0 ? 'disabled' : ''}>${icon('up')}</button>
              <button class="icon-btn" data-a="ex-down" aria-label="Nach unten" ${i === list.length - 1 ? 'disabled' : ''}>${icon('down')}</button>
              <button class="btn ghost sm" data-a="edit-ex">${icon('edit')}Bearbeiten</button>
              <button class="icon-btn" data-a="ex-dup" aria-label="Duplizieren">${icon('copy')}</button>
              <button class="icon-btn danger-text" data-a="ex-del" aria-label="Löschen">${icon('trash')}</button>
            </div>
          </article>`).join('')}</div>`
          : `<div class="card"><p class="muted">Auf diesem Level gibt es noch keine Übungen.</p></div>`}
      </section>

      <div class="sticky-cta">
        <button class="btn primary block lg" data-a="start" ${list.length && isUnlocked ? '' : 'disabled'}>${icon('play')}Dieses Workout starten (${esc(lvl.name)})</button>
      </div>`;
  }
  const l_is = (a, b) => a.id === b.id;

  function exerciseSheet(ex, isNew) {
    const u = unit();
    const val = (v) => (v === null || v === undefined ? '' : String(v).replace('.', ','));
    modal({
      title: isNew ? 'Neue Übung' : 'Übung bearbeiten',
      className: 'tall',
      body: `
        <label class="field"><span>Übungsname *</span><input id="x-name" data-autofocus type="text" maxlength="80" value="${esc(ex.name)}" placeholder="z. B. Bankdrücken"></label>
        <div class="grid2">
          <label class="field"><span>Sätze *</span><input id="x-sets" type="text" inputmode="numeric" value="${ex.sets}"></label>
          <label class="field"><span>Zielgewicht (${esc(u)})</span><input id="x-tw" type="text" inputmode="decimal" value="${val(ex.targetWeight)}" placeholder="optional"></label>
        </div>
        <div class="grid2">
          <label class="field"><span>Wdh. von</span><input id="x-rmin" type="text" inputmode="numeric" value="${val(ex.repMin)}" placeholder="z. B. 8"></label>
          <label class="field"><span>Wdh. bis</span><input id="x-rmax" type="text" inputmode="numeric" value="${val(ex.repMax)}" placeholder="z. B. 12"></label>
        </div>
        <fieldset class="fs"><legend>Endziel (für Level-Aufstieg)</legend>
          <div class="grid2">
            <label class="field"><span>Wiederholungen</span><input id="x-gr" type="text" inputmode="numeric" value="${val(ex.goalReps)}" placeholder="z. B. 12"></label>
            <label class="field"><span>Gewicht (${esc(u)})</span><input id="x-gw" type="text" inputmode="decimal" value="${val(ex.goalWeight)}" placeholder="z. B. 60"></label>
          </div>
          <p class="hint">Erreicht, sobald ein Satz mindestens dieses Gewicht <i>und</i> diese Wiederholungen schafft. Leer lassen = kein Endziel.</p>
        </fieldset>
        <div class="grid2">
          <label class="field"><span>Satzpause (s oder m:ss)</span><input id="x-sr" type="text" inputmode="numeric" value="${ex.setRest === null ? '' : ex.setRest}" placeholder="Standard (${store.state.settings.defaultSetRest} s)"></label>
          <label class="field"><span>Wdh.-Pause (s)</span><input id="x-rr" type="text" inputmode="numeric" value="${val(ex.repRest)}" placeholder="optional"></label>
        </div>
        <label class="field"><span>Anmerkungen</span><textarea id="x-notes" rows="3" maxlength="500" placeholder="Hinweise zur Ausführung …">${esc(ex.notes)}</textarea></label>
        <p class="field-err" id="x-err" hidden></p>`,
      actions: [
        { label: 'Abbrechen', kind: 'ghost' },
        {
          label: 'Speichern', kind: 'primary',
          onClick: (ctx) => {
            const g = (id) => ctx.el.querySelector(id).value;
            const err = (m) => { const e = ctx.el.querySelector('#x-err'); e.textContent = m; e.hidden = false; ctx.body.scrollTo({ top: ctx.body.scrollHeight, behavior: 'smooth' }); return false; };
            const name = g('#x-name').trim();
            if (!name) return err('Bitte einen Übungsnamen eingeben.');
            const sets = parseNum(g('#x-sets'));
            if (sets === null || !Number.isInteger(sets) || sets < 1 || sets > 50) return err('Sätze: bitte eine ganze Zahl von 1 bis 50 eingeben.');
            const num = (id, label, int = false) => {
              const raw = g(id).trim(); if (raw === '') return { v: null };
              const n = parseNum(raw);
              if (n === null || n < 0 || (int && !Number.isInteger(n))) return { e: `${label}: bitte eine gültige ${int ? 'ganze ' : ''}Zahl ≥ 0 eingeben.` };
              return { v: n };
            };
            const tw = num('#x-tw', 'Zielgewicht'), rmin = num('#x-rmin', 'Wdh. von', true), rmax = num('#x-rmax', 'Wdh. bis', true),
              gr = num('#x-gr', 'Endziel-Wiederholungen', true), gw = num('#x-gw', 'Endziel-Gewicht'), rr = num('#x-rr', 'Wdh.-Pause', true);
            for (const r of [tw, rmin, rmax, gr, gw, rr]) if (r.e) return err(r.e);
            if (rmin.v !== null && rmax.v !== null && rmin.v > rmax.v) return err('Wdh. von darf nicht größer sein als Wdh. bis.');
            let sr = null;
            if (g('#x-sr').trim() !== '') {
              sr = parseDuration(g('#x-sr'));
              if (sr === null || Number.isNaN(sr) || sr < 0 || sr > 3600) return err('Satzpause: bitte Sekunden (z. B. 90) oder m:ss (z. B. 1:30) eingeben, maximal 60 Minuten.');
            }
            Object.assign(ex, {
              name, sets, targetWeight: tw.v, repMin: rmin.v, repMax: rmax.v, goalReps: gr.v, goalWeight: gw.v,
              setRest: sr, repRest: rr.v, notes: g('#x-notes').trim(),
            });
            const list = day.exercises[levelId];
            if (isNew) list.push(ex);
            save(); render();
          },
        },
      ],
    });
  }

  el.addEventListener('click', async (e) => {
    const b = e.target.closest('[data-a]');
    if (!b) return;
    const a = b.dataset.a;
    const eid = b.closest('[data-eid]')?.dataset.eid;
    const list = day.exercises[levelId];
    const idx = eid ? list.findIndex((x) => x.id === eid) : -1;

    if (a === 'level') { levelId = b.dataset.lid; render(); }
    else if (a === 'edit-day') {
      const copy = { ...day };
      const tmp = { name: day.name, weekday: day.weekday, rest: day.rest };
      modal({
        title: 'Workout bearbeiten',
        body: `<label class="field"><span>Name</span><input id="d-name" data-autofocus type="text" maxlength="50" value="${esc(day.name)}"></label>
          <label class="field"><span>Wochentag</span><select id="d-wd"><option value="">Kein fester Wochentag</option>${WEEK_ORDER.map((w) => `<option value="${w}" ${day.weekday === w ? 'selected' : ''}>${WEEKDAY_NAMES[w]}</option>`).join('')}</select></label>
          <p class="field-err" id="d-err" hidden></p>`,
        actions: [{ label: 'Abbrechen', kind: 'ghost' }, {
          label: 'Speichern', kind: 'primary', onClick: (ctx) => {
            const name = ctx.el.querySelector('#d-name').value.trim();
            if (!name) { const er = ctx.el.querySelector('#d-err'); er.textContent = 'Bitte einen Namen eingeben.'; er.hidden = false; return false; }
            const wd = ctx.el.querySelector('#d-wd').value;
            day.name = name; day.weekday = wd === '' ? null : Number(wd);
            save(); render();
          },
        }],
      });
      void copy; void tmp;
    } else if (a === 'make-active') { store.setActiveLevel(plan.id, day.id, levelId); toast('Level aktiviert'); }
    else if (a === 'manual-unlock') {
      const ok = await confirmDialog({ title: 'Level manuell freischalten?', confirmLabel: 'Freischalten', message: 'Das nächste Level wird freigeschaltet, ohne dass alle Endziele erreicht wurden.' });
      if (ok) { const lu = store.unlockNextManually(plan.id, day.id); if (lu) toast(`„${lu.toLevelName}“ freigeschaltet`); }
    } else if (a === 'add-ex') exerciseSheet(newExercise(), true);
    else if (a === 'edit-ex' && idx >= 0) exerciseSheet(list[idx], false);
    else if (a === 'ex-up' || a === 'ex-down') {
      const j = idx + (a === 'ex-up' ? -1 : 1);
      if (idx >= 0 && j >= 0 && j < list.length) { [list[idx], list[j]] = [list[j], list[idx]]; save(); render(); }
    } else if (a === 'ex-dup' && idx >= 0) {
      list.splice(idx + 1, 0, { ...JSON.parse(JSON.stringify(list[idx])), id: newExercise().id }); save(); render();
    } else if (a === 'ex-del' && idx >= 0) {
      const ok = await confirmDialog({ title: 'Übung löschen?', danger: true, confirmLabel: 'Löschen', message: `„${esc(list[idx].name)}“ aus diesem Level entfernen? Bereits gespeicherte Trainings bleiben unverändert.` });
      if (ok) { list.splice(idx, 1); save(); render(); }
    } else if (a === 'copy-from') {
      const others = plan.levels.filter((l) => l.id !== levelId);
      const from = await choiceDialog({ title: 'Übungen kopieren von …', message: 'Wähle das Level, aus dem Übungen in das aktuelle Level übernommen werden.', options: others.map((l) => ({ label: l.name, sub: `${(day.exercises[l.id] || []).length} Übungen`, value: l.id })) });
      if (!from) return;
      const mode = (day.exercises[levelId] || []).length ? await choiceDialog({ title: 'Wie übernehmen?', options: [{ label: 'Bestehende ersetzen', value: 'replace', kind: 'danger' }, { label: 'Hinten anhängen', value: 'append', kind: 'primary' }] }) : 'replace';
      if (!mode) return;
      const n = copyLevelExercises(day, from, levelId, mode === 'replace');
      save(); render(); toast(`${n} Übung${n === 1 ? '' : 'en'} kopiert`);
    } else if (a === 'start') {
      if (ctl.getSession()) { toast('Es läuft bereits ein Training.', { kind: 'warn' }); location.hash = '#/workout'; return; }
      const r = ctl.start(plan.id, day.id, levelId);
      if (r.error) toast(r.error, { kind: 'warn' }); else location.hash = '#/workout';
    }
  });

  render();
  return store.subscribe((t) => { if (t === 'progress' || t === 'reset') render(); });
}
