// Zentraler Zustand + Persistenz. Alle Änderungen werden sofort in IndexedDB geschrieben.

import * as db from './db.js';
import { uid, deepClone, normName } from './utils.js';
import { normalizePlan, SCHEMA_VERSION, APP_ID, validateBackup } from './model.js';
import { evaluateUnlock, unlockedSet } from './levels.js';

export const DEFAULT_SETTINGS = {
  unit: 'kg',
  weightStep: 2.5,
  defaultSetRest: 90,
  sound: true,
  vibrate: true,
  keepAwake: true,
  notify: false,
  goalMode: 'any', // 'any' | 'all'
  activePlanId: null,
  lastExportAt: null,
};

export const state = {
  ready: false,
  storageMode: 'idb',
  plans: [],
  sessions: [],
  progress: {}, // key -> { key, planId, dayId, unlocked[], activeLevelId }
  levelUps: [],
  settings: { ...DEFAULT_SETTINGS },
};

/* ---------- Events ---------- */
const listeners = new Set();
export const subscribe = (fn) => { listeners.add(fn); return () => listeners.delete(fn); };
const emit = (topic) => listeners.forEach((fn) => { try { fn(topic); } catch (e) { console.error(e); } });

/* ---------- Schreib-Queue (Reihenfolge garantiert) ---------- */
let chain = Promise.resolve();
let errorHandler = null;
export const onSaveError = (fn) => { errorHandler = fn; };
function enqueue(fn) {
  chain = chain.then(fn).catch((err) => {
    console.error('Speichern fehlgeschlagen:', err);
    if (errorHandler) errorHandler(err);
  });
  return chain;
}
export const whenSaved = () => chain;

/* ---------- Laden ---------- */
export async function load() {
  state.storageMode = await db.init();
  const [plans, sessions, progress, levelUps, meta] = await Promise.all(
    ['plans', 'sessions', 'progress', 'levelUps', 'meta'].map((n) => db.getAll(n)),
  );
  state.plans = plans.map(normalizePlan).sort((a, b) => a.createdAt - b.createdAt);
  state.sessions = sessions;
  state.progress = Object.fromEntries(progress.map((p) => [p.key, p]));
  state.levelUps = levelUps;
  const s = meta.find((m) => m.key === 'settings');
  state.settings = { ...DEFAULT_SETTINGS, ...(s?.value || {}) };
  state.ready = true;
  emit('ready');
}

/* ---------- Einstellungen ---------- */
export function updateSettings(patch) {
  Object.assign(state.settings, patch);
  enqueue(() => db.put('meta', { key: 'settings', value: deepClone(state.settings) }));
  emit('settings');
}

/* ---------- Pläne ---------- */
export const getPlan = (id) => state.plans.find((p) => p.id === id) || null;

export function savePlan(plan) {
  plan.updatedAt = Date.now();
  const i = state.plans.findIndex((p) => p.id === plan.id);
  if (i >= 0) state.plans[i] = plan; else state.plans.push(plan);
  enqueue(() => db.put('plans', deepClone(plan)));
  emit('plans');
  return plan;
}

export function deletePlan(id) {
  state.plans = state.plans.filter((p) => p.id !== id);
  const keys = Object.values(state.progress).filter((p) => p.planId === id).map((p) => p.key);
  keys.forEach((k) => { delete state.progress[k]; enqueue(() => db.del('progress', k)); });
  enqueue(() => db.del('plans', id));
  if (state.settings.activePlanId === id) updateSettings({ activePlanId: null });
  emit('plans');
}

export function activePlan() {
  return getPlan(state.settings.activePlanId) || state.plans[0] || null;
}

/* ---------- Trainings (Sessions) ---------- */
export const getSession = (id) => state.sessions.find((s) => s.id === id) || null;
export const runningSession = () => {
  const list = state.sessions.filter((s) => s.status === 'active' || s.status === 'paused');
  return list.sort((a, b) => b.startedAt - a.startedAt)[0] || null;
};
export const doneSessions = () => state.sessions.filter((s) => s.status === 'done').sort((a, b) => b.startedAt - a.startedAt);

function upsertSession(s) {
  const i = state.sessions.findIndex((x) => x.id === s.id);
  if (i >= 0) state.sessions[i] = s; else state.sessions.push(s);
}

/** Speichert und benachrichtigt alle Ansichten. */
export function saveSession(s) {
  upsertSession(s);
  enqueue(() => db.put('sessions', deepClone(s)));
  emit('sessions');
  return s;
}
/** Speichert ohne Benachrichtigung (laufendes Training, Heartbeat). */
export function saveSessionQuiet(s) {
  upsertSession(s);
  enqueue(() => db.put('sessions', deepClone(s)));
  return s;
}
export function deleteSession(id) {
  state.sessions = state.sessions.filter((s) => s.id !== id);
  enqueue(() => db.del('sessions', id));
  emit('sessions');
}

/** Letzte Leistung für eine Übung (nach Name) – für Vorbelegung und Hinweise */
export function lastPerformance(name, excludeId = null) {
  const n = normName(name);
  for (const s of doneSessions()) {
    if (s.id === excludeId) continue;
    const e = s.exercises.find((x) => normName(x.name) === n && x.sets.some((st) => st.done));
    if (e) {
      const sets = e.sets.filter((st) => st.done);
      return { at: s.startedAt, sets, weight: sets[sets.length - 1].weight };
    }
  }
  return null;
}

/* ---------- Level-Fortschritt ---------- */
export const progressKey = (planId, dayId) => `${planId}:${dayId}`;
export const getProgress = (planId, dayId) => state.progress[progressKey(planId, dayId)] || null;

function writeProgress(rec) {
  state.progress[rec.key] = rec;
  enqueue(() => db.put('progress', deepClone(rec)));
  emit('progress');
}
export function ensureProgress(planId, dayId) {
  return getProgress(planId, dayId) || { key: progressKey(planId, dayId), planId, dayId, unlocked: [], activeLevelId: null };
}
export function setActiveLevel(planId, dayId, levelId) {
  const rec = deepClone(ensureProgress(planId, dayId));
  rec.activeLevelId = levelId;
  writeProgress(rec);
}

function recordLevelUp(plan, day, from, to, sessionId, manual = false) {
  const rec = deepClone(ensureProgress(plan.id, day.id));
  if (!rec.unlocked.includes(to.id)) rec.unlocked.push(to.id);
  rec.activeLevelId = to.id;
  writeProgress(rec);
  const lu = {
    id: uid('lu_'), planId: plan.id, planName: plan.name, dayId: day.id, dayName: day.name,
    fromLevelId: from.id, fromLevelName: from.name, toLevelId: to.id, toLevelName: to.name,
    at: Date.now(), sessionId: sessionId || null, manual,
  };
  state.levelUps.push(lu);
  enqueue(() => db.put('levelUps', deepClone(lu)));
  emit('levelUps');
  return lu;
}

/** Prüft nach einem (bearbeiteten) Training, ob das nächste Level für diesen Tag frei wird. */
export function applyUnlock(session) {
  const plan = getPlan(session.planId);
  const day = plan?.days.find((d) => d.id === session.dayId);
  if (!plan || !day || day.rest) return null;
  const res = evaluateUnlock(plan, day, session.levelId, state.sessions, state.settings.goalMode, getProgress(plan.id, day.id));
  return res ? recordLevelUp(plan, day, res.from, res.to, session.id) : null;
}

/** Manuelle Freischaltung des nächsten Levels (z. B. wenn keine Endziele definiert sind). */
export function unlockNextManually(planId, dayId) {
  const plan = getPlan(planId);
  const day = plan?.days.find((d) => d.id === dayId);
  if (!plan || !day) return null;
  const unlocked = unlockedSet(plan, getProgress(planId, dayId));
  const idx = plan.levels.findIndex((l) => !unlocked.has(l.id));
  if (idx <= 0) return null;
  return recordLevelUp(plan, day, plan.levels[idx - 1], plan.levels[idx], null, true);
}

/** Entfernt Fortschrittsdaten, die auf gelöschte Level/Tage verweisen. */
export function cleanupProgress(plan) {
  for (const rec of Object.values(state.progress).filter((p) => p.planId === plan.id)) {
    const dayOk = plan.days.some((d) => d.id === rec.dayId);
    if (!dayOk) { delete state.progress[rec.key]; enqueue(() => db.del('progress', rec.key)); continue; }
    const ids = new Set(plan.levels.map((l) => l.id));
    const next = deepClone(rec);
    next.unlocked = next.unlocked.filter((id) => ids.has(id));
    if (next.activeLevelId && !ids.has(next.activeLevelId)) next.activeLevelId = null;
    if (next.unlocked.length !== rec.unlocked.length || next.activeLevelId !== rec.activeLevelId) writeProgress(next);
  }
}

/* ---------- Export / Import / Reset ---------- */
export function buildExport() {
  return {
    app: APP_ID,
    schemaVersion: SCHEMA_VERSION,
    exportedAt: new Date().toISOString(),
    data: {
      plans: deepClone(state.plans),
      sessions: deepClone(state.sessions),
      progress: deepClone(Object.values(state.progress)),
      levelUps: deepClone(state.levelUps),
      settings: deepClone(state.settings),
    },
  };
}

export function markExported() { updateSettings({ lastExportAt: Date.now() }); }

export { validateBackup };

/** mode: 'replace' | 'merge' – erwartet bereits validierte Daten (validateBackup().data) */
export async function importData(data, mode = 'replace') {
  let plans, sessions, progress, levelUps, settings;
  if (mode === 'replace') {
    plans = data.plans; sessions = data.sessions; progress = data.progress; levelUps = data.levelUps;
    settings = { ...DEFAULT_SETTINGS, ...data.settings };
  } else {
    const byId = (cur, inc, kp = 'id') => { const m = new Map(cur.map((x) => [x[kp], x])); inc.forEach((x) => m.set(x[kp], x)); return [...m.values()]; };
    plans = byId(state.plans, data.plans);
    sessions = byId(state.sessions, data.sessions);
    progress = byId(Object.values(state.progress), data.progress, 'key');
    levelUps = byId(state.levelUps, data.levelUps);
    settings = state.settings;
  }
  await whenSaved();
  await db.replaceAll({
    plans: deepClone(plans), sessions: deepClone(sessions), progress: deepClone(progress),
    levelUps: deepClone(levelUps), meta: [{ key: 'settings', value: deepClone(settings) }],
  });
  state.plans = plans.map(normalizePlan).sort((a, b) => a.createdAt - b.createdAt);
  state.sessions = sessions;
  state.progress = Object.fromEntries(progress.map((p) => [p.key, p]));
  state.levelUps = levelUps;
  state.settings = { ...DEFAULT_SETTINGS, ...settings };
  emit('reset');
}

export async function resetAll() {
  await whenSaved();
  await db.replaceAll({ plans: [], sessions: [], progress: [], levelUps: [], meta: [] });
  state.plans = []; state.sessions = []; state.progress = {}; state.levelUps = [];
  state.settings = { ...DEFAULT_SETTINGS };
  emit('reset');
}

export const requestPersistence = db.requestPersistence;
