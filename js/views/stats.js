// Statistiken: Übersicht, Übungen, Level – mit Filtern

import * as store from '../store.js';
import { activeLevel, unlockedSet, levelStatus } from '../levels.js';
import {
  filterSessions, totals, buckets, exerciseIndex, exerciseSeries, personalRecords, doneSets, setVolume, sessionVolume,
} from '../stats.js';
import { lineChart, barChart, bindChartTips } from '../charts.js';
import {
  esc, fmtNum, fmtCompact, fmtDuration, fmtDate, fmtDateShort, fmtTime, fromDateInput, toDateInput, startOfDay, addDays, normName, sum,
} from '../utils.js';
import { icon, emptyState, pageHead, progressBar } from '../ui.js';

const view = { tab: 'overview', range: '90', from: '', to: '', planId: '', dayId: '', levelName: '', exercise: '', exSel: '', bucket: 'week' };

export function mount(el) {
  bindChartTips(el);

  function range() {
    if (view.range === 'custom') return { from: fromDateInput(view.from), to: fromDateInput(view.to, true) };
    if (view.range === 'all') return { from: null, to: null };
    return { from: startOfDay(addDays(Date.now(), -Number(view.range))), to: null };
  }

  function filters() {
    const r = range();
    return { from: r.from, to: r.to, planId: view.planId, dayId: view.dayId, levelName: view.levelName, exercise: view.exercise };
  }

  function renderFilters(allDone) {
    const plans = [...new Map(allDone.map((s) => [s.planId, s.planName])).entries()];
    const inPlan = view.planId ? allDone.filter((s) => s.planId === view.planId) : allDone;
    const days = [...new Map(inPlan.map((s) => [s.dayId, s.dayName])).entries()];
    const levels = [...new Set(inPlan.map((s) => s.levelName))];
    const exs = exerciseIndex(inPlan);
    const opt = (v, cur, label) => `<option value="${esc(v)}" ${cur === v ? 'selected' : ''}>${esc(label)}</option>`;
    const active = [view.planId, view.dayId, view.levelName, view.exercise].filter(Boolean).length + (view.range !== '90' ? 1 : 0);
    return `
      <details class="filters" ${active ? 'open' : ''}>
        <summary>${icon('flag')}Filter${active ? ` <span class="tag">${active}</span>` : ''}</summary>
        <div class="filter-grid">
          <label class="field"><span>Zeitraum</span><select data-k="range">
            ${opt('30', view.range, 'Letzte 30 Tage')}${opt('90', view.range, 'Letzte 90 Tage')}${opt('180', view.range, 'Letzte 6 Monate')}${opt('365', view.range, 'Letztes Jahr')}${opt('all', view.range, 'Gesamte Zeit')}${opt('custom', view.range, 'Eigener Zeitraum …')}
          </select></label>
          ${view.range === 'custom' ? `<label class="field"><span>Von</span><input type="date" data-k="from" value="${esc(view.from)}"></label><label class="field"><span>Bis</span><input type="date" data-k="to" value="${esc(view.to)}"></label>` : ''}
          <label class="field"><span>Trainingsplan</span><select data-k="planId"><option value="">Alle</option>${plans.map(([id, n]) => opt(id, view.planId, n)).join('')}</select></label>
          <label class="field"><span>Trainingstag</span><select data-k="dayId"><option value="">Alle</option>${days.map(([id, n]) => opt(id, view.dayId, n)).join('')}</select></label>
          <label class="field"><span>Level</span><select data-k="levelName"><option value="">Alle</option>${levels.map((n) => opt(n, view.levelName, n)).join('')}</select></label>
          <label class="field"><span>Übung</span><select data-k="exercise"><option value="">Alle</option>${exs.map((x) => opt(x.key, view.exercise, x.name)).join('')}</select></label>
        </div>
        ${active ? '<button class="btn ghost sm" data-a="reset-filter">Filter zurücksetzen</button>' : ''}
      </details>`;
  }

  /* ---------- Übersicht ---------- */
  function overview(list) {
    const u = store.state.settings.unit;
    const t = totals(list, view.exercise || null);
    const n = view.bucket === 'week' ? 12 : 12;
    const bc = buckets(list, view.bucket, n, 'count', view.exercise || null);
    const bv = buckets(list, view.bucket, n, 'volume', view.exercise || null);
    const trend = [...list].sort((a, b) => a.startedAt - b.startedAt).map((s) => ({ t: s.startedAt, v: sessionVolume(s, view.exercise || null) })).filter((x) => x.v > 0);
    const perWeek = (() => { if (!list.length) return 0; const first = Math.min(...list.map((s) => s.startedAt)); const weeks = Math.max(1, (Date.now() - Math.max(first, range().from || first)) / (7 * 864e5)); return list.length / weeks; })();
    return `
      <div class="stat-grid cols2">
        <div class="stat"><b>${t.sessions}</b><span>Trainingseinheiten</span></div>
        <div class="stat"><b>${t.workouts}</b><span>Verschiedene Workouts</span></div>
        <div class="stat"><b>${fmtNum(t.sets, 0)}</b><span>Sätze gesamt</span></div>
        <div class="stat"><b>${fmtNum(t.reps, 0)}</b><span>Wiederholungen gesamt</span></div>
        <div class="stat"><b>${fmtCompact(t.volume)}</b><span>Volumen (${esc(u)})</span></div>
        <div class="stat"><b>${fmtNum(perWeek, 1)}</b><span>Ø Trainings / Woche</span></div>
        <div class="stat"><b>${fmtDuration(t.duration)}</b><span>Trainingszeit gesamt</span></div>
        <div class="stat"><b>${t.sessions ? fmtDuration(t.duration / t.sessions) : '–'}</b><span>Ø Dauer</span></div>
      </div>

      <section class="card"><div class="between"><h3>Trainingshäufigkeit</h3>
        <div class="seg small"><button class="seg-btn ${view.bucket === 'week' ? 'on' : ''}" data-a="bucket" data-v="week">Woche</button><button class="seg-btn ${view.bucket === 'month' ? 'on' : ''}" data-a="bucket" data-v="month">Monat</button></div></div>
        ${barChart({ labels: bc.labels, values: bc.values, unit: 'Trainings' })}
        <p class="muted center">Trainings pro ${view.bucket === 'week' ? 'Woche (Start Montag)' : 'Monat'} · letzte ${n}</p></section>

      <section class="card"><h3>Trainingsvolumen</h3>
        ${barChart({ labels: bv.labels, values: bv.values.map((v) => Math.round(v)), unit: u, color: 'var(--accent-2)' })}
        <p class="muted center">Gewicht × Wiederholungen pro ${view.bucket === 'week' ? 'Woche' : 'Monat'}</p></section>

      <section class="card"><h3>Volumen pro Training</h3>
        ${lineChart({ labels: trend.map((x) => fmtDateShort(x.t)), series: [{ name: 'Volumen', values: trend.map((x) => Math.round(x.v)) }], unit: u, zeroBased: true })}</section>

      ${list.length ? '' : '<p class="muted center">Keine Trainings für diese Filter.</p>'}`;
  }

  /* ---------- Übungen ---------- */
  function exercises(list) {
    const u = store.state.settings.unit;
    const idx = exerciseIndex(list);
    if (!idx.length) return emptyState('Keine Übungsdaten', 'Für die gewählten Filter gibt es keine abgeschlossenen Sätze.');
    if (!idx.some((x) => x.key === view.exSel)) view.exSel = (view.exercise && idx.some((x) => x.key === view.exercise)) ? view.exercise : idx[0].key;
    const series = exerciseSeries(list, view.exSel);
    const pr = personalRecords(series);
    const cur = idx.find((x) => x.key === view.exSel);
    const labels = series.map((p) => fmtDateShort(p.t));
    const hist = [...series].reverse();
    return `
      <label class="field"><span>Übung</span><select data-k="exSel">${idx.map((x) => `<option value="${esc(x.key)}" ${x.key === view.exSel ? 'selected' : ''}>${esc(x.name)} (${x.sessions}×)</option>`).join('')}</select></label>

      ${pr ? `<section class="card pr-card"><h3>${icon('trophy')}Persönliche Rekorde</h3>
        <div class="pr-grid">
          <div><span>Höchstes Gewicht</span><b>${fmtNum(pr.heaviest.value)} ${esc(u)}</b><small>${pr.heaviest.reps ? '× ' + pr.heaviest.reps + ' · ' : ''}${fmtDateShort(pr.heaviest.t)}</small></div>
          <div><span>Beste Wdh. (Satz)</span><b>${fmtNum(pr.bestReps.value, 0)}</b><small>${fmtDateShort(pr.bestReps.t)}</small></div>
          <div><span>Bestes Satz-Volumen</span><b>${pr.bestSet ? fmtNum(pr.bestSet.weight) + ' × ' + pr.bestSet.reps : '–'}</b><small>${pr.bestSet ? fmtDateShort(pr.bestSet.t) : ''}</small></div>
          <div><span>Bestes Volumen (Training)</span><b>${fmtNum(pr.bestVolume.value, 0)} ${esc(u)}</b><small>${fmtDateShort(pr.bestVolume.t)}</small></div>
          <div><span>Geschätztes 1RM</span><b>${fmtNum(pr.best1rm.value, 1)} ${esc(u)}</b><small>Epley · ${fmtDateShort(pr.best1rm.t)}</small></div>
          <div><span>Trainings</span><b>${series.length}</b><small>${cur.sets} Sätze</small></div>
        </div></section>` : ''}

      <section class="card"><h3>Gewichtsentwicklung</h3>
        ${lineChart({ labels, series: [{ name: 'Höchstgewicht', values: series.map((p) => p.maxWeight) }], unit: u })}
        <p class="muted center">Höchstes verwendetes Gewicht pro Training</p></section>
      <section class="card"><h3>Wiederholungen</h3>
        ${lineChart({ labels, series: [{ name: 'Beste Wdh.', values: series.map((p) => p.bestReps), color: 'var(--accent-2)' }, { name: 'Wdh. gesamt', values: series.map((p) => p.totalReps), color: 'var(--accent-3)' }], unit: 'Wdh.' })}</section>
      <section class="card"><h3>Volumen</h3>
        ${lineChart({ labels, series: [{ name: 'Volumen', values: series.map((p) => Math.round(p.volume)), color: 'var(--accent-3)' }], unit: u, zeroBased: true })}</section>

      <section class="section"><div class="section-head"><h2>Historische Daten</h2></div>
        <div class="card list">${hist.map((p) => `
          <a class="list-row" href="#/history/${p.sessionId}">
            <div class="grow"><b>${esc(fmtDate(p.t))}</b><p class="muted">${esc(p.dayName)} · ${esc(p.levelName)}</p>
              <p class="sets-inline">${p.sets.map((x) => `${x.weight === null || x.weight === undefined ? '–' : fmtNum(x.weight)}×${x.reps ?? '–'}`).join(' · ')}</p></div>
            <span class="chev">${icon('right')}</span></a>`).join('')}</div></section>`;
  }

  /* ---------- Level ---------- */
  function levels() {
    const { plans, settings } = store.state;
    const plan = view.planId ? store.getPlan(view.planId) : store.activePlan();
    if (!plans.length || !plan) return emptyState('Noch kein Plan', 'Level-Statistiken erscheinen, sobald du einen Trainingsplan angelegt hast.', '<a class="btn primary" href="#/plans">Zu den Plänen</a>');
    const lus = store.state.levelUps.filter((l) => l.planId === plan.id).sort((a, b) => b.at - a.at);
    const days = plan.days.filter((d) => !d.rest && (!view.dayId || d.id === view.dayId));
    return `
      ${plans.length > 1 ? `<label class="field"><span>Trainingsplan</span><select data-k="planId"><option value="">Aktiver Plan (${esc(store.activePlan().name)})</option>${plans.map((p) => `<option value="${p.id}" ${p.id === view.planId ? 'selected' : ''}>${esc(p.name)}</option>`).join('')}</select></label>` : ''}
      ${days.map((d) => {
        const prog = store.getProgress(plan.id, d.id);
        const un = unlockedSet(plan, prog);
        const act = activeLevel(plan, prog);
        const cur = levelStatus(plan, d, act.id, store.state.sessions, settings.goalMode);
        const u = settings.unit;
        return `<section class="card">
          <div class="between"><h3>${esc(d.name)}</h3><span class="lvl-pill big">L${plan.levels.indexOf(act) + 1} ${esc(act.name)}</span></div>
          <div class="lvl-track">${plan.levels.map((l, i) => `<div class="lvl-node ${un.has(l.id) ? 'open' : ''} ${l.id === act.id ? 'cur' : ''}"><i>${un.has(l.id) ? (l.id === act.id ? i + 1 : icon('check')) : icon('lock')}</i><span>${esc(l.name)}</span></div>`).join('<b class="lvl-line"></b>')}</div>
          ${cur.total ? `<p class="muted">Fortschritt bis zum nächsten Level: <b>${cur.reached}/${cur.total}</b> Endziele</p>${progressBar(cur.reached / cur.total)}
            <ul class="goal-list">${cur.goals.map((g) => `<li class="${g.reached ? 'ok' : ''}">${g.reached ? icon('check') : '<span class="dot"></span>'}<span><b>${esc(g.ex.name)}</b> <small>Ziel: ${g.ex.goalReps != null ? fmtNum(g.ex.goalReps, 0) + ' Wdh.' : ''}${g.ex.goalReps != null && g.ex.goalWeight != null ? ' bei ' : ''}${g.ex.goalWeight != null ? fmtNum(g.ex.goalWeight) + ' ' + esc(u) : ''}</small>${g.reached ? `<small class="ok-text"> · erreicht am ${fmtDateShort(g.at)}</small>` : g.best ? `<small class="muted"> · Bestwert ${fmtNum(g.best.weight)} ${esc(u)} × ${g.best.reps}</small>` : '<small class="muted"> · noch nicht trainiert</small>'}</span></li>`).join('')}</ul>`
            : '<p class="muted">Auf diesem Level sind keine Endziele definiert.</p>'}
        </section>`;
      }).join('')}
      <section class="section"><div class="section-head"><h2>Historie der Levelaufstiege</h2></div>
        ${lus.length ? `<div class="card list">${lus.map((l) => `<div class="list-row"><span class="badge gold">${icon('trophy')}</span><div class="grow"><b>${esc(l.dayName)}: ${esc(l.fromLevelName)} → ${esc(l.toLevelName)}</b><p class="muted">${esc(fmtDate(l.at))}, ${esc(fmtTime(l.at))}${l.manual ? ' · manuell' : ''}</p></div></div>`).join('')}</div>` : '<div class="card"><p class="muted">Noch keine Levelaufstiege.</p></div>'}
      </section>`;
  }

  function render() {
    const all = store.doneSessions();
    const list = filterSessions(all, filters());
    const tabs = [['overview', 'Übersicht'], ['exercises', 'Übungen'], ['levels', 'Level']];
    let body = '';
    if (!all.length && view.tab !== 'levels') body = emptyState('Noch keine Daten', 'Statistiken basieren auf deinen abgeschlossenen Trainings. Starte dein erstes Workout!', '<a class="btn primary" href="#/workout">Training starten</a>');
    else body = view.tab === 'overview' ? overview(list) : view.tab === 'exercises' ? exercises(list) : levels();
    const scrollY = window.scrollY;
    el.innerHTML = `
      ${pageHead('Statistiken')}
      <div class="seg" role="tablist">${tabs.map(([k, l]) => `<button class="seg-btn ${view.tab === k ? 'on' : ''}" data-a="tab" data-v="${k}" role="tab">${l}</button>`).join('')}</div>
      ${all.length && view.tab !== 'levels' ? renderFilters(all) : ''}
      ${body}`;
    window.scrollTo({ top: scrollY });
  }

  el.addEventListener('click', (e) => {
    const b = e.target.closest('[data-a]');
    if (!b) return;
    if (b.dataset.a === 'tab') { view.tab = b.dataset.v; render(); window.scrollTo({ top: 0 }); }
    else if (b.dataset.a === 'bucket') { view.bucket = b.dataset.v; render(); }
    else if (b.dataset.a === 'reset-filter') { Object.assign(view, { range: '90', from: '', to: '', planId: '', dayId: '', levelName: '', exercise: '' }); render(); }
  });
  el.addEventListener('change', (e) => {
    const k = e.target.dataset?.k;
    if (!k) return;
    view[k] = e.target.value;
    if (k === 'planId') { view.dayId = ''; view.exercise = ''; view.levelName = ''; }
    if (k === 'range' && e.target.value === 'custom' && !view.from) { view.from = toDateInput(addDays(Date.now(), -30)); view.to = toDateInput(Date.now()); }
    render();
  });

  render();
  return store.subscribe((t) => { if (['sessions', 'progress', 'plans', 'reset', 'levelUps'].includes(t)) render(); });
}
