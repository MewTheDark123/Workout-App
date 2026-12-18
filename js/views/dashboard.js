// Dashboard: Status, heutiges Workout, nächste Workouts, Level-Übersicht

import * as store from '../store.js';
import * as ctl from '../workout-ctl.js';
import { activeLevel, levelStatus } from '../levels.js';
import { WEEKDAY_NAMES, WEEKDAY_SHORT } from '../model.js';
import { totals, sessionVolume } from '../stats.js';
import { esc, fmtNum, fmtDuration, fmtDateLong, fmtDate, fmtTime, startOfWeek, fmtCompact } from '../utils.js';
import { icon, emptyState, pageHead, progressBar, toast } from '../ui.js';

export function mount(el) {
  function render() {
    const { plans, settings } = store.state;
    const plan = store.activePlan();
    const run = ctl.getSession();
    const done = store.doneSessions();
    const now = Date.now();
    const weekStart = startOfWeek(now);
    const week = done.filter((s) => s.startedAt >= weekStart);
    const wt = totals(week);
    const all = totals(done);
    const today = new Date().getDay();
    const hello = new Date().getHours() < 11 ? 'Guten Morgen' : new Date().getHours() < 18 ? 'Hallo' : 'Guten Abend';

    let html = pageHead(hello, esc(fmtDateLong(now)));

    if (run) {
      const { done: d, total } = ctl.progressCounts(run);
      html += `
        <a class="card resume-card" href="#/workout">
          <div class="pulse"></div>
          <div class="grow"><p class="eyebrow">${run.status === 'paused' ? 'Training pausiert' : 'Training läuft'}</p>
          <h3>${esc(run.dayName)} · ${esc(run.levelName)}</h3>
          <p class="muted">${d} von ${total} Sätzen erledigt</p>${progressBar(total ? d / total : 0)}</div>
          <span class="btn primary sm">Fortsetzen</span>
        </a>`;
    }

    if (!plans.length) {
      el.innerHTML = html + emptyState('Willkommen!', 'Erstelle deinen ersten Trainingsplan oder lade den Beispielplan, um direkt loszulegen.',
        `<div class="stack"><a class="btn primary block" href="#/plans">${icon('plus')}Trainingsplan erstellen</a><button class="btn ghost block" data-a="example">Beispielplan laden</button></div>`);
      return;
    }

    /* Heute / Nächste */
    const days = plan.days;
    const todays = days.filter((d) => d.weekday === today);
    const cardFor = (d) => {
      const prog = store.getProgress(plan.id, d.id);
      const lvl = activeLevel(plan, prog);
      if (d.rest) return `<div class="today-rest">${icon('clock')}<div><b>${esc(d.name)}</b><p class="muted">Heute ist Erholung angesagt.</p></div></div>`;
      return `<div class="today-item"><div class="grow"><h3>${esc(d.name)}</h3><p class="muted">${esc(plan.name)} · <span class="lvl-pill">L${plan.levels.indexOf(lvl) + 1} ${esc(lvl.name)}</span> · ${(d.exercises[lvl.id] || []).length} Übungen</p></div>
        ${run ? '' : `<button class="btn primary" data-a="start" data-did="${d.id}" data-lid="${lvl.id}">${icon('play')}Start</button>`}</div>`;
    };
    html += `<section class="card hero"><p class="eyebrow">Heute</p>${todays.length ? todays.map(cardFor).join('') : `<p class="muted">Für heute ist kein Workout im Plan „${esc(plan.name)}“ eingetragen.</p><a class="btn ghost sm" href="#/workout">Anderes Workout wählen</a>`}</section>`;

    const upcoming = [];
    for (let k = 1; k <= 7 && upcoming.length < 5; k++) {
      const wd = (today + k) % 7;
      days.filter((d) => d.weekday === wd).forEach((d) => upcoming.push({ d, k, wd }));
    }
    if (upcoming.length) {
      html += `<section class="section"><div class="section-head"><h2>Nächste Workouts</h2></div><div class="card list">${upcoming.map(({ d, k, wd }) => {
        const lvl = activeLevel(plan, store.getProgress(plan.id, d.id));
        return `<div class="list-row"><span class="wd">${WEEKDAY_SHORT[wd]}</span><div class="grow"><b>${esc(d.name)}</b><p class="muted">${k === 1 ? 'Morgen' : WEEKDAY_NAMES[wd]}${d.rest ? ' · Pause' : ` · L${plan.levels.indexOf(lvl) + 1} ${esc(lvl.name)}`}</p></div></div>`;
      }).join('')}</div></section>`;
    }

    /* Level pro Trainingstag */
    const workouts = days.filter((d) => !d.rest);
    if (workouts.length) {
      html += `<section class="section"><div class="section-head"><h2>Level pro Trainingstag</h2><a class="link" href="#/stats">Details</a></div><div class="stack">${workouts.map((d) => {
        const prog = store.getProgress(plan.id, d.id);
        const lvl = activeLevel(plan, prog);
        const idx = plan.levels.indexOf(lvl);
        const st = levelStatus(plan, d, lvl.id, store.state.sessions, settings.goalMode);
        const last = idx === plan.levels.length - 1;
        return `<a class="card lvl-card" href="#/plans/${plan.id}/day/${d.id}">
          <div class="between"><h3>${esc(d.name)}</h3><span class="lvl-pill big">L${idx + 1} ${esc(lvl.name)}</span></div>
          <div class="lvl-steps">${plan.levels.map((l, i) => `<i class="${i < idx ? 'past' : i === idx ? 'cur' : ''}"></i>`).join('')}</div>
          <p class="muted">${st.total ? `${st.reached}/${st.total} Endziele erreicht${last && st.complete ? ' · Höchstes Level geschafft 🏆' : ''}` : 'Noch keine Endziele definiert'}</p>
          ${st.total ? progressBar(st.reached / st.total) : ''}
        </a>`;
      }).join('')}</div></section>`;
    }

    /* Zahlen */
    html += `<section class="section"><div class="section-head"><h2>Überblick</h2><a class="link" href="#/stats">Statistiken</a></div>
      <div class="stat-grid">
        <div class="stat"><b>${week.length}</b><span>Trainings diese Woche</span></div>
        <div class="stat"><b>${fmtCompact(wt.volume)}</b><span>Volumen Woche (${esc(settings.unit)})</span></div>
        <div class="stat"><b>${all.sessions}</b><span>Trainings gesamt</span></div>
      </div></section>`;

    const last = done[0];
    if (last) {
      html += `<section class="section"><div class="section-head"><h2>Zuletzt</h2><a class="link" href="#/history">Historie</a></div>
        <a class="card hist-item" href="#/history/${last.id}"><div class="grow"><h3>${esc(last.dayName)} · ${esc(last.levelName)}</h3><p class="muted">${esc(fmtDate(last.startedAt))}, ${esc(fmtTime(last.startedAt))} · ${fmtDuration(last.durationSec)} · ${last.exercises.reduce((a, e) => a + e.sets.length, 0)} Sätze</p></div><span class="chev">${icon('right')}</span></a></section>`;
    }

    /* Backup-Erinnerung */
    const stale = !settings.lastExportAt || now - settings.lastExportAt > 14 * 864e5;
    if (done.length >= 3 && stale) {
      html += `<div class="card notice"><p><b>Datensicherung empfohlen.</b> Deine Daten liegen nur auf diesem Gerät. ${settings.lastExportAt ? 'Das letzte Backup ist älter als 14 Tage.' : 'Du hast noch kein Backup erstellt.'}</p><a class="btn ghost sm" href="#/settings">Zu den Einstellungen</a></div>`;
    }
    el.innerHTML = html;
  }

  el.addEventListener('click', (e) => {
    const b = e.target.closest('[data-a]');
    if (!b) return;
    if (b.dataset.a === 'example') {
      import('../model.js').then(({ buildExamplePlan }) => {
        const p = buildExamplePlan();
        store.savePlan(p);
        if (!store.state.settings.activePlanId) store.updateSettings({ activePlanId: p.id });
        toast('Beispielplan hinzugefügt');
      });
    } else if (b.dataset.a === 'start') {
      const plan = store.activePlan();
      const r = ctl.start(plan.id, b.dataset.did, b.dataset.lid);
      if (r.error) toast(r.error, { kind: 'warn' }); else location.hash = '#/workout';
    }
  });

  render();
  const offS = store.subscribe((t) => { if (t !== 'settings' || true) render(); });
  const offC = ctl.on((t) => { if (t === 'change') render(); });
  return () => { offS(); offC(); };
}
