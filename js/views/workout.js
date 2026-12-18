// Workout-Modus: Auswahl + aktives Training

import * as store from '../store.js';
import * as ctl from '../workout-ctl.js';
import { activeLevel, unlockedSet } from '../levels.js';
import { WEEKDAY_NAMES, WEEKDAY_SHORT } from '../model.js';
import { esc, parseNum, parseDuration, fmtNum, fmtClock, fmtElapsed, fmtDuration, fmtDate, fmtTime, clamp } from '../utils.js';
import { icon, modal, toast, confirmDialog, emptyState, pageHead, progressBar, choiceDialog, promptDialog } from '../ui.js';

let pickerPlanId = null;

export function mount(el) {
  let offCtl = null;
  let offStore = null;

  const unit = () => store.state.settings.unit;
  const fieldVal = (v) => (v === null || v === undefined ? '' : String(v).replace('.', ','));

  /* ================= Auswahl ================= */
  function renderPicker() {
    const plans = store.state.plans;
    if (!plans.length) {
      el.innerHTML = `${pageHead('Workout')}${emptyState('Noch kein Trainingsplan', 'Lege zuerst einen Plan mit Workouts und Übungen an.', '<a class="btn primary" href="#/plans">Zu den Trainingsplänen</a>')}`;
      return;
    }
    const plan = store.getPlan(pickerPlanId) || store.activePlan();
    pickerPlanId = plan.id;
    const today = new Date().getDay();
    const days = plan.days.filter((d) => !d.rest);
    el.innerHTML = `
      ${pageHead('Workout', 'Wähle ein Workout und starte dein Training.')}
      ${plans.length > 1 ? `<label class="field"><span>Trainingsplan</span><select id="pick-plan">${plans.map((p) => `<option value="${p.id}" ${p.id === plan.id ? 'selected' : ''}>${esc(p.name)}</option>`).join('')}</select></label>` : `<p class="muted">Plan: <b>${esc(plan.name)}</b></p>`}
      ${days.length ? `<div class="stack">${days.map((d) => {
        const prog = store.getProgress(plan.id, d.id);
        const unlocked = unlockedSet(plan, prog);
        const act = activeLevel(plan, prog);
        const count = (lid) => (d.exercises[lid] || []).length;
        const isToday = d.weekday === today;
        return `
        <article class="card pick-card ${isToday ? 'is-today' : ''}" data-did="${d.id}">
          <div class="between">
            <div><h3>${esc(d.name)} ${isToday ? '<span class="tag ok">heute</span>' : ''}</h3>
              <p class="muted">${d.weekday !== null ? WEEKDAY_NAMES[d.weekday] : 'Kein fester Tag'}</p></div>
            <span class="wd ${d.weekday === null ? 'none' : ''}">${d.weekday === null ? '–' : WEEKDAY_SHORT[d.weekday]}</span>
          </div>
          <label class="field inline"><span>Level</span>
            <select data-lvl>${plan.levels.map((l, i) => unlocked.has(l.id) ? `<option value="${l.id}" ${l.id === act.id ? 'selected' : ''}>L${i + 1} · ${esc(l.name)} (${count(l.id)} Übungen)</option>` : '').join('')}</select>
          </label>
          <button class="btn primary block lg" data-a="start">${icon('play')}Training starten</button>
        </article>`;
      }).join('')}</div>` : `<div class="card"><p class="muted">Dieser Plan enthält noch keine Workouts. Lege Trainingstage mit Übungen an.</p><a class="btn primary" href="#/plans/${plan.id}">Plan bearbeiten</a></div>`}
      `;
  }

  /* ================= Aktives Training ================= */
  function lastHint(ex, s) {
    const last = store.lastPerformance(ex.name, s.id);
    if (!last) return '';
    const txt = last.sets.map((x) => `${fieldVal(x.weight) || '–'}×${x.reps ?? '–'}`).join(', ');
    return `<p class="last-hint">${icon('clock')}Letztes Mal (${new Date(last.at).toLocaleDateString('de-DE', { day: '2-digit', month: '2-digit' })}): ${esc(txt)}</p>`;
  }

  function renderSession() {
    const s = ctl.getSession();
    const { done, total } = ctl.progressCounts(s);
    const ex = s.exercises[s.exIdx] || s.exercises[0];
    const exIdx = s.exercises.indexOf(ex);
    const openIdx = ex.sets.findIndex((x) => !x.done);
    const paused = s.status === 'paused';
    const u = unit();
    const rest = ctl.resolveSetRest(ex);

    el.innerHTML = `
      <div class="wk ${paused ? 'is-paused' : ''}">
        <header class="wk-head">
          <div class="grow">
            <p class="wk-sub">${esc(s.planName)} · <span class="lvl-pill">L${s.levelIdx + 1} ${esc(s.levelName)}</span></p>
            <h1>${esc(s.dayName)}</h1>
          </div>
          <div class="wk-clock"><span id="wk-elapsed">${fmtElapsed(ctl.elapsedMs())}</span></div>
        </header>
        <div class="wk-progress">${progressBar(total ? done / total : 0)}<span class="muted">${done}/${total} Sätze</span></div>
        <div class="wk-actions">
          <button class="btn ghost sm" data-a="${paused ? 'resume' : 'pause'}">${icon(paused ? 'play' : 'pause')}${paused ? 'Fortsetzen' : 'Pausieren'}</button>
          <button class="btn ghost sm" data-a="finish">${icon('flag')}Beenden</button>
        </div>

        <div class="ex-chips scroll-x">
          ${s.exercises.map((e, i) => {
            const d = e.sets.filter((x) => x.done).length;
            const cls = d === e.sets.length ? 'done' : i === exIdx ? 'cur' : '';
            return `<button class="ex-chip ${cls}" data-a="goto" data-i="${i}"><span class="n">${d === e.sets.length ? icon('check') : i + 1}</span><span class="t">${esc(e.name)}</span><small>${d}/${e.sets.length}</small></button>`;
          }).join('')}
        </div>

        ${paused ? `<div class="card paused-card"><h3>Training pausiert</h3><p class="muted">Die Zeit läuft nicht. Setze das Training fort, wenn du weitermachst.</p><button class="btn primary block lg" data-a="resume">${icon('play')}Fortsetzen</button></div>` : ''}

        <section class="card ex-card" data-ex="${exIdx}">
          <div class="between top">
            <div>
              <p class="ex-count">Übung ${exIdx + 1} von ${s.exercises.length}</p>
              <h2>${esc(ex.name)}</h2>
            </div>
            <div class="nav-mini">
              <button class="icon-btn" data-a="prev" aria-label="Vorherige Übung" ${exIdx === 0 ? 'disabled' : ''}>${icon('left')}</button>
              <button class="icon-btn" data-a="next" aria-label="Nächste Übung" ${exIdx === s.exercises.length - 1 ? 'disabled' : ''}>${icon('right')}</button>
            </div>
          </div>
          <div class="chips">
            ${ex.targetWeight !== null ? `<span class="chip">Zielgewicht ${fmtNum(ex.targetWeight)} ${u}</span>` : ''}
            ${ex.repMin !== null || ex.repMax !== null ? `<span class="chip">Ziel ${ex.repMin !== null && ex.repMax !== null && ex.repMin !== ex.repMax ? `${fmtNum(ex.repMin, 0)}–${fmtNum(ex.repMax, 0)}` : fmtNum(ex.repMax ?? ex.repMin, 0)} Wdh.</span>` : ''}
            ${ex.goalReps !== null || ex.goalWeight !== null ? `<span class="chip goal">${icon('flag')}Endziel ${ex.goalReps !== null ? fmtNum(ex.goalReps, 0) + ' Wdh.' : ''}${ex.goalReps !== null && ex.goalWeight !== null ? ' bei ' : ''}${ex.goalWeight !== null ? fmtNum(ex.goalWeight) + ' ' + u : ''}</span>` : ''}
            <button class="chip btn-chip" data-a="edit-rest" aria-label="Satzpause ändern">${icon('clock')}Pause ${rest > 0 ? fmtClock(rest) : 'aus'}</button>
          </div>
          ${ex.notes ? `<p class="note">${esc(ex.notes)}</p>` : ''}
          ${lastHint(ex, s)}

          <div class="sets">
            <div class="sets-head"><span>Satz</span><span>Gewicht (${esc(u)})</span><span>Wdh.</span><span></span></div>
            ${ex.sets.map((st, i) => `
              <div class="set-row ${st.done ? 'done' : ''} ${i === openIdx ? 'next' : ''}" data-set="${i}">
                <span class="set-no">${i + 1}</span>
                <div class="stepper"><button data-a="step" data-f="weight" data-d="-1" aria-label="Gewicht verringern">−</button><input data-f="weight" type="text" inputmode="decimal" value="${fieldVal(st.weight)}" aria-label="Gewicht Satz ${i + 1}" placeholder="–"><button data-a="step" data-f="weight" data-d="1" aria-label="Gewicht erhöhen">+</button></div>
                <div class="stepper"><button data-a="step" data-f="reps" data-d="-1" aria-label="Wiederholungen verringern">−</button><input data-f="reps" type="text" inputmode="numeric" value="${fieldVal(st.reps)}" aria-label="Wiederholungen Satz ${i + 1}" placeholder="–"><button data-a="step" data-f="reps" data-d="1" aria-label="Wiederholungen erhöhen">+</button></div>
                <button class="check ${st.done ? 'on' : ''}" data-a="toggle" aria-label="Satz ${i + 1} ${st.done ? 'zurücknehmen' : 'abschließen'}" ${paused ? 'disabled' : ''}>${icon('check')}</button>
                ${st.done && st.rest !== null && st.rest !== undefined ? `<span class="rest-note">Pause ${fmtClock(st.rest)}</span>` : ''}
              </div>`).join('')}
          </div>
          <div class="btn-row wrap">
            <button class="btn ghost sm" data-a="add-set">${icon('plus')}Satz</button>
            <button class="btn ghost sm" data-a="del-set" ${ex.sets.length <= 1 ? 'disabled' : ''}>${icon('minus')}Letzten Satz</button>
            ${ex.repRest ? `<button class="btn ghost sm" data-a="rep-rest" ${paused ? 'disabled' : ''}>${icon('repeat')}Wdh.-Pause (${fmtNum(ex.repRest, 0)} s)</button>` : ''}
          </div>
        </section>

        <label class="field"><span>Notiz zum Training</span><textarea id="wk-note" rows="2" maxlength="500" placeholder="Wie lief’s? (optional)">${esc(s.note)}</textarea></label>
      </div>`;
  }

  function render() {
    if (ctl.getSession()) renderSession(); else renderPicker();
  }

  /* ================= Ereignisse ================= */
  async function openFinish() {
    const s = ctl.getSession();
    if (!s) return;
    const { done, total } = ctl.progressCounts(s);
    if (done === 0) {
      const c = await choiceDialog({ title: 'Noch kein Satz abgeschlossen', message: 'Du kannst weitertrainieren oder das Training verwerfen.', options: [{ label: 'Weitertrainieren', value: 'continue', kind: 'primary' }, { label: 'Training verwerfen', value: 'discard', kind: 'danger' }], cancelLabel: 'Zurück' });
      if (c === 'discard') await doDiscard();
      return;
    }
    const complete = done === total;
    const c = await choiceDialog({
      title: complete ? 'Training abschließen' : 'Training vorzeitig beenden',
      message: complete ? `Alle ${total} Sätze sind erledigt. Das Training wird gespeichert.` : `${done} von ${total} Sätzen erledigt. Nicht abgehakte Sätze werden nicht gespeichert.`,
      options: [
        { label: complete ? 'Speichern & abschließen' : 'Speichern & beenden', value: 'save', kind: 'primary' },
        { label: 'Weitertrainieren', value: 'continue' },
        { label: 'Training verwerfen', value: 'discard', kind: 'danger' },
      ],
      cancelLabel: 'Zurück',
    });
    if (c === 'save') {
      ctl.flush();
      const res = ctl.finish();
      if (res?.error) toast(res.error, { kind: 'warn' });
    } else if (c === 'discard') await doDiscard();
  }
  async function doDiscard() {
    const ok = await confirmDialog({ title: 'Training verwerfen?', danger: true, confirmLabel: 'Verwerfen', message: 'Alle Eingaben dieses Trainings gehen verloren. Das kann nicht rückgängig gemacht werden.' });
    if (ok) { ctl.discard(); toast('Training verworfen'); }
  }

  function showResult({ session: s, levelUp }) {
    const { done } = { done: s.exercises.reduce((a, e) => a + e.sets.length, 0) };
    const vol = s.exercises.reduce((a, e) => a + e.sets.reduce((b, x) => b + (x.weight || 0) * (x.reps || 0), 0), 0);
    modal({
      title: levelUp ? '🎉 Level aufgestiegen!' : 'Training gespeichert',
      body: `
        ${levelUp ? `<div class="levelup"><div class="levelup-ic">${icon('trophy')}</div><p><b>${esc(levelUp.dayName)}</b> ist jetzt auf<br><b class="big">${esc(levelUp.toLevelName)}</b></p><p class="muted">Alle Endziele von „${esc(levelUp.fromLevelName)}“ sind erreicht.</p></div>` : ''}
        <div class="stat-grid">
          <div class="stat"><b>${fmtDuration(s.durationSec)}</b><span>Dauer</span></div>
          <div class="stat"><b>${done}</b><span>Sätze</span></div>
          <div class="stat"><b>${fmtNum(vol, 0)}</b><span>Volumen (${esc(unit())})</span></div>
        </div>
        ${s.early ? '<p class="hint">Vorzeitig beendet – nur abgeschlossene Sätze wurden gespeichert.</p>' : ''}`,
      actions: [
        { label: 'Zur Historie', kind: 'ghost', onClick: () => { location.hash = `#/history/${s.id}`; } },
        { label: 'Fertig', kind: 'primary' },
      ],
    });
  }

  function targetSet(btn) {
    const row = btn.closest('[data-set]');
    const card = btn.closest('[data-ex]');
    if (!row || !card) return null;
    return { exIdx: Number(card.dataset.ex), setIdx: Number(row.dataset.set), row };
  }

  el.addEventListener('click', async (e) => {
    const b = e.target.closest('[data-a]');
    if (!b) return;
    const a = b.dataset.a;

    /* --- Auswahl --- */
    if (a === 'start') {
      const card = b.closest('[data-did]');
      const lvl = card.querySelector('[data-lvl]').value;
      const r = ctl.start(pickerPlanId, card.dataset.did, lvl);
      if (r.error) toast(r.error, { kind: 'warn' });
      return;
    }

    /* --- Training --- */
    const s = ctl.getSession();
    if (!s) return;
    if (a === 'pause') ctl.pause();
    else if (a === 'resume') ctl.resume();
    else if (a === 'finish') openFinish();
    else if (a === 'goto') ctl.setCurrent(Number(b.dataset.i));
    else if (a === 'prev') ctl.setCurrent(Math.max(0, s.exIdx - 1));
    else if (a === 'next') ctl.setCurrent(Math.min(s.exercises.length - 1, s.exIdx + 1));
    else if (a === 'add-set') ctl.addSet(s.exIdx);
    else if (a === 'del-set') {
      const ex = s.exercises[s.exIdx];
      const idx = ex.sets.length - 1;
      if (ex.sets[idx].done) { const ok = await confirmDialog({ title: 'Satz entfernen?', message: 'Der letzte Satz ist bereits abgeschlossen. Trotzdem entfernen?', danger: true, confirmLabel: 'Entfernen' }); if (!ok) return; }
      ctl.removeSet(s.exIdx, idx);
    } else if (a === 'rep-rest') ctl.startRepRest(s.exIdx);
    else if (a === 'edit-rest') {
      const ex = s.exercises[s.exIdx];
      const v = await promptDialog({
        title: 'Satzpause für diese Übung', label: 'Sekunden oder m:ss (0 = kein Timer)', value: String(ctl.resolveSetRest(ex)), inputmode: 'numeric', confirmLabel: 'Übernehmen',
        validate: (x) => { const n = parseDuration(x); return n === null || Number.isNaN(n) || n < 0 || n > 3600 ? 'Bitte 0 bis 3600 Sekunden eingeben.' : null; },
      });
      if (v !== null) { ctl.setExerciseRest(s.exIdx, parseDuration(v)); toast('Pause angepasst (nur für dieses Training)'); }
    } else if (a === 'step') {
      const t = targetSet(b);
      if (!t) return;
      const f = b.dataset.f, d = Number(b.dataset.d);
      const st = s.exercises[t.exIdx].sets[t.setIdx];
      const step = f === 'weight' ? store.state.settings.weightStep : 1;
      let cur = st[f];
      if (cur === null || cur === undefined) cur = f === 'weight' ? (s.exercises[t.exIdx].targetWeight ?? 0) : 0;
      let next = Math.max(0, Math.round((cur + d * step) * 100) / 100);
      ctl.setField(t.exIdx, t.setIdx, f, next);
      t.row.querySelector(`input[data-f="${f}"]`).value = fieldVal(next);
    } else if (a === 'toggle') {
      const t = targetSet(b);
      if (!t) return;
      const res = ctl.toggleSet(t.exIdx, t.setIdx);
      if (res.error) { toast(res.error, { kind: 'warn' }); t.row.querySelector('input[data-f="reps"]').focus(); }
    }
  });

  el.addEventListener('input', (e) => {
    const inp = e.target;
    if (inp.id === 'wk-note') { ctl.setNote(inp.value); return; }
    if (!inp.matches('input[data-f]')) return;
    const row = inp.closest('[data-set]'), card = inp.closest('[data-ex]');
    if (!row || !card) return;
    const n = parseNum(inp.value);
    const f = inp.dataset.f;
    const valid = inp.value.trim() === '' || (n !== null && n >= 0);
    inp.classList.toggle('invalid', !valid);
    if (!valid) return;
    ctl.setField(Number(card.dataset.ex), Number(row.dataset.set), f, inp.value.trim() === '' ? null : (f === 'reps' ? Math.round(n) : n));
  });

  el.addEventListener('change', (e) => {
    if (e.target.id === 'pick-plan') { pickerPlanId = e.target.value; render(); }
  });
  el.addEventListener('focusin', (e) => { if (e.target.matches('input[data-f]')) e.target.select?.(); });

  /* ================= Abos ================= */
  offCtl = ctl.on((type, payload) => {
    if (type === 'change') render();
    else if (type === 'tick') {
      const t = el.querySelector('#wk-elapsed');
      if (t && ctl.getSession()) t.textContent = fmtElapsed(ctl.elapsedMs());
    } else if (type === 'allDone') {
      setTimeout(() => { if (ctl.getSession()) openFinish(); }, 350);
    } else if (type === 'finished') showResult(payload);
  });
  offStore = store.subscribe((t) => { if (!ctl.getSession() && ['plans', 'progress', 'ready', 'reset', 'settings'].includes(t)) render(); });

  render();
  return () => { offCtl?.(); offStore?.(); };
}
