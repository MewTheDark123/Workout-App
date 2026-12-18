// Steuerung des aktiven Trainings – lebt unabhängig von der Ansicht, damit Timer und
// Trainingszustand beim Wechseln der Seiten weiterlaufen.

import * as store from './store.js';
import { RestTimer, unlockAudio, playNow, vibrate } from './timer.js';
import { buildSession } from './model.js';
import { debounce } from './utils.js';

export const timer = new RestTimer(() => store.state.settings.sound);

const listeners = new Set();
export const on = (fn) => { listeners.add(fn); return () => listeners.delete(fn); };
const emit = (type, payload) => listeners.forEach((fn) => { try { fn(type, payload); } catch (e) { console.error(e); } });

let session = null;
let beatIv = null;
let secIv = null;
let wakeLock = null;

export const getSession = () => session;
export const settings = () => store.state.settings;

export function elapsedMs(s = session) {
  if (!s) return 0;
  return s.accumulatedMs + (s.status === 'active' && s.activeSince ? Date.now() - s.activeSince : 0);
}

/* ---------- Persistenz ---------- */
function persistNow() {
  if (!session) return;
  session.timer = timer.serialize();
  store.saveSessionQuiet(session);
}
const persistSoon = debounce(persistNow, 300);
export const flush = () => { persistSoon.flush(); };
export function persist() { persistNow(); }

/* ---------- Start / Wiederherstellen ---------- */
export function init() {
  stopLoops();
  session = store.runningSession();
  timer.restore(null);
  if (!session) { emit('change'); return; }
  // Lange nicht aktiv gewesen (App geschlossen)? -> automatisch pausieren, ab letztem Lebenszeichen.
  if (session.status === 'active' && Date.now() - (session.lastBeat || session.startedAt) > 15 * 60 * 1000) {
    const beat = session.lastBeat || Date.now();
    session.accumulatedMs += Math.max(0, beat - (session.activeSince || beat));
    session.activeSince = null;
    session.status = 'paused';
    session.timerAutoPaused = false;
    if (session.timer) session.timer = { ...session.timer, running: false, done: true, alarmed: true, remainingMs: 0 };
  }
  if (session.timer) timer.restore(session.timer);
  persistNow();
  startLoops();
  acquireWake();
  emit('change');
}

function startLoops() {
  stopLoops();
  secIv = setInterval(() => emit('tick'), 1000);
  beatIv = setInterval(() => {
    if (session && session.status === 'active') { session.lastBeat = Date.now(); persistNow(); }
  }, 10000);
}
function stopLoops() {
  if (secIv) clearInterval(secIv);
  if (beatIv) clearInterval(beatIv);
  secIv = beatIv = null;
}

export function start(planId, dayId, levelId) {
  if (session) return { error: 'Es läuft bereits ein Training.' };
  const plan = store.getPlan(planId);
  const day = plan?.days.find((d) => d.id === dayId);
  const level = plan?.levels.find((l) => l.id === levelId);
  if (!plan || !day || !level) return { error: 'Plan, Tag oder Level wurde nicht gefunden.' };
  if (day.rest) return { error: 'Das ist ein Pausentag.' };
  if (!(day.exercises[level.id] || []).length) return { error: 'Für dieses Level sind noch keine Übungen angelegt.' };
  unlockAudio();
  const s = buildSession(plan, day, level, (name) => store.lastPerformance(name));
  timer.restore(null);
  session = s;
  store.saveSession(s);
  startLoops();
  acquireWake();
  store.requestPersistence();
  emit('change');
  return { ok: true, session: s };
}

/* ---------- Eingaben ---------- */
export function setField(exIdx, setIdx, field, value) {
  const st = session?.exercises[exIdx]?.sets[setIdx];
  if (!st) return;
  st[field] = value;
  persistSoon();
}

export function setCurrent(exIdx) {
  if (!session || !session.exercises[exIdx]) return;
  session.exIdx = exIdx;
  persistNow();
  emit('change');
}

export function addSet(exIdx) {
  const ex = session?.exercises[exIdx];
  if (!ex) return;
  const last = ex.sets[ex.sets.length - 1];
  ex.sets.push({ weight: last?.weight ?? null, reps: last?.reps ?? null, done: false, doneAt: null, rest: null });
  persistNow(); emit('change');
}
export function removeSet(exIdx, setIdx) {
  const ex = session?.exercises[exIdx];
  if (!ex || ex.sets.length <= 1) return false;
  ex.sets.splice(setIdx, 1);
  persistNow(); emit('change');
  return true;
}

function nextExerciseWithOpenSets(from) {
  const n = session.exercises.length;
  for (let k = 1; k < n; k++) {
    const i = (from + k) % n;
    if (session.exercises[i].sets.some((s) => !s.done)) return i;
  }
  return null;
}

export const resolveSetRest = (ex) => (ex.setRest !== null && ex.setRest !== undefined ? ex.setRest : store.state.settings.defaultSetRest);

/** Beendet laufenden Timer und protokolliert die tatsächliche Pausenzeit beim zugehörigen Satz. */
function finalizeTimer() {
  if (!timer.active) return;
  const ref = timer.s.ref;
  const kind = timer.s.kind;
  const used = timer.stop();
  if (kind === 'set' && ref) {
    const st = session?.exercises[ref.exIdx]?.sets[ref.setIdx];
    if (st && st.done) st.rest = used;
  }
}
export function dismissTimer() { finalizeTimer(); persistNow(); emit('change'); }

/**
 * Satz abhaken / Haken entfernen. Gibt { error } oder { ok, allDone } zurück.
 */
export function toggleSet(exIdx, setIdx) {
  if (!session || session.status !== 'active') return { error: 'Das Training ist pausiert.' };
  const ex = session.exercises[exIdx];
  const st = ex?.sets[setIdx];
  if (!st) return { error: 'Satz nicht gefunden.' };

  if (st.done) {
    st.done = false; st.doneAt = null; st.rest = null;
    persistNow(); emit('change');
    return { ok: true };
  }
  if (st.reps === null || st.reps === undefined || !(st.reps >= 0)) return { error: 'Bitte die erreichten Wiederholungen eintragen.' };

  unlockAudio();
  finalizeTimer();
  st.done = true; st.doneAt = Date.now();
  session.exIdx = exIdx;

  let allDone = false;
  const exFinished = !ex.sets.some((s) => !s.done);
  let label = `Satzpause · Satz ${setIdx + 1}/${ex.sets.length}`;
  if (exFinished) {
    const nxt = nextExerciseWithOpenSets(exIdx);
    if (nxt === null) allDone = true;
    else { session.exIdx = nxt; label = `Pause vor: ${session.exercises[nxt].name}`; }
  }
  const rest = resolveSetRest(ex);
  if (!allDone && rest > 0) timer.start(rest, { kind: 'set', label, ref: { exIdx, setIdx } });
  persistNow(); emit('change');
  if (allDone) emit('allDone');
  return { ok: true, allDone };
}

/** Wiederholungspause (zwischen einzelnen Wiederholungen) starten */
export function startRepRest(exIdx) {
  const ex = session?.exercises[exIdx];
  if (!ex || !ex.repRest || ex.repRest <= 0) return;
  unlockAudio();
  finalizeTimer();
  timer.start(ex.repRest, { kind: 'rep', label: 'Wiederholungspause' });
  persistNow(); emit('change');
}

/** Übungs-Einstellungen für DIESES Training anpassen (z. B. Satzpause) */
export function setExerciseRest(exIdx, seconds) {
  const ex = session?.exercises[exIdx];
  if (!ex) return;
  ex.setRest = seconds;
  persistNow(); emit('change');
}

export function setNote(text) { if (session) { session.note = text; persistSoon(); } }

/* ---------- Timer-Bedienung ---------- */
export function timerToggle() { unlockAudio(); timer.toggle(); persistNow(); }
export function timerAdjust(sec) { unlockAudio(); timer.adjust(sec); persistNow(); }
export function timerSet(sec) { unlockAudio(); timer.setRemaining(sec); persistNow(); }
export function timerSkip() { dismissTimer(); }

timer.on('change', () => { if (session) { session.timer = timer.serialize(); persistSoon(); } emit('timer'); });
timer.on('tick', () => emit('timerTick'));
timer.on('alarm', (s, audioPlayed) => {
  const cfg = store.state.settings;
  if (cfg.sound && !audioPlayed) playNow(s.kind);
  if (cfg.vibrate) vibrate(s.kind === 'rep' ? [120] : [250, 120, 250, 120, 400]);
  if (document.hidden && cfg.notify && 'Notification' in window && Notification.permission === 'granted') {
    const title = s.kind === 'rep' ? 'Wiederholungspause vorbei' : 'Pause vorbei – weiter geht’s!';
    navigator.serviceWorker?.ready.then((reg) => reg.showNotification(title, {
      body: s.label || 'Nächster Satz', tag: 'rest-timer', renotify: true, vibrate: [200, 100, 200], icon: 'icons/icon-192.png',
    })).catch(() => {});
  }
});

/* ---------- Training pausieren / fortsetzen ---------- */
export function pause() {
  if (!session || session.status !== 'active') return;
  const now = Date.now();
  session.accumulatedMs += now - (session.activeSince || now);
  session.activeSince = null;
  session.status = 'paused';
  if (timer.s && timer.s.running) { timer.pause(); session.timerAutoPaused = true; }
  persistNow(); releaseWake(); emit('change');
}
export function resume() {
  if (!session || session.status !== 'paused') return;
  unlockAudio();
  session.status = 'active';
  session.activeSince = Date.now(); session.lastBeat = Date.now();
  if (session.timerAutoPaused && timer.s && !timer.s.running && !timer.s.done) timer.resume();
  session.timerAutoPaused = false;
  persistNow(); acquireWake(); emit('change');
}

/* ---------- Abschließen / Verwerfen ---------- */
export const progressCounts = (s = session) => {
  const total = s.exercises.reduce((a, e) => a + e.sets.length, 0);
  const done = s.exercises.reduce((a, e) => a + e.sets.filter((x) => x.done).length, 0);
  return { total, done };
};

/** Speichert das Training. Nicht abgehakte Sätze werden verworfen. */
export function finish() {
  if (!session) return null;
  const { done, total } = progressCounts();
  if (done === 0) return { error: 'Es wurde noch kein Satz abgeschlossen.' };
  finalizeTimer();
  const now = Date.now();
  const s = session;
  if (s.status === 'active') s.accumulatedMs += now - (s.activeSince || now);
  s.activeSince = null; s.endedAt = now;
  s.durationSec = Math.round(s.accumulatedMs / 1000);
  s.status = 'done'; s.timer = null; s.timerAutoPaused = false;
  s.early = done < total;
  s.exercises = s.exercises
    .map((e) => ({ ...e, sets: e.sets.filter((x) => x.done) }))
    .filter((e) => e.sets.length > 0);
  store.saveSession(s);
  const levelUp = store.applyUnlock(s);
  session = null;
  stopLoops(); releaseWake();
  timer.restore(null);
  emit('change');
  emit('finished', { session: s, levelUp });
  return { ok: true, session: s, levelUp };
}

export function discard() {
  if (!session) return;
  const id = session.id;
  timer.restore(null);
  session = null;
  stopLoops(); releaseWake();
  store.deleteSession(id);
  emit('change');
}

/* ---------- Bildschirm wach halten ---------- */
async function acquireWake() {
  if (!store.state.settings.keepAwake || !('wakeLock' in navigator)) return;
  if (!session || session.status !== 'active' || wakeLock) return;
  try {
    wakeLock = await navigator.wakeLock.request('screen');
    wakeLock.addEventListener('release', () => { wakeLock = null; });
  } catch { wakeLock = null; }
}
function releaseWake() { try { wakeLock?.release(); } catch { /* */ } wakeLock = null; }

document.addEventListener('visibilitychange', () => {
  if (document.visibilityState === 'visible') {
    timer.sync();
    acquireWake();
    emit('tick'); emit('timer');
  } else {
    flush();
    if (session) persistNow();
  }
});
window.addEventListener('pagehide', () => { flush(); if (session) persistNow(); });

store.subscribe((topic) => {
  if (topic === 'reset') init();
  if (topic === 'settings') { if (!store.state.settings.keepAwake) releaseWake(); else acquireWake(); }
});
