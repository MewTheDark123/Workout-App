// Datenmodell: Fabriken, Normalisierung, Validierung, Beispielplan
//
// Plan      { id, name, description, levels:[{id,name}], days:[Day], createdAt, updatedAt }
// Day       { id, name, weekday (0=So … 6=Sa | null), rest (Pausentag), exercises:{ [levelId]: Exercise[] } }
// Exercise  { id, name, sets, targetWeight, repMin, repMax, goalReps, goalWeight, setRest, repRest, notes }
// Session   Snapshot eines absolvierten (oder laufenden) Trainings – unabhängig vom Plan (siehe buildSession)
// Progress  { key:"planId:dayId", planId, dayId, unlocked:[levelId], activeLevelId }
// LevelUp   { id, planId, planName, dayId, dayName, fromLevelId/-Name, toLevelId/-Name, at, sessionId }

import { uid } from './utils.js';

export const SCHEMA_VERSION = 1;
export const APP_ID = 'workout-pwa';

export const WEEKDAY_NAMES = ['Sonntag', 'Montag', 'Dienstag', 'Mittwoch', 'Donnerstag', 'Freitag', 'Samstag'];
export const WEEKDAY_SHORT = ['So', 'Mo', 'Di', 'Mi', 'Do', 'Fr', 'Sa'];
export const WEEK_ORDER = [1, 2, 3, 4, 5, 6, 0];

const numOrNull = (v) => (v === null || v === undefined || v === '' || !Number.isFinite(Number(v)) ? null : Number(v));
const intOr = (v, d) => (Number.isFinite(Number(v)) && v !== null && v !== '' ? Math.round(Number(v)) : d);

/* ---------- Fabriken ---------- */

export const newLevel = (name = 'Level 1') => ({ id: uid('l_'), name });

export const newExercise = (p = {}) => ({
  id: uid('e_'), name: '', sets: 3,
  targetWeight: null, repMin: null, repMax: null, goalReps: null, goalWeight: null,
  setRest: null, repRest: null, notes: '', ...p,
});

export function newDay(plan, p = {}) {
  const d = { id: uid('d_'), name: 'Neues Workout', weekday: null, rest: false, exercises: {}, ...p };
  plan.levels.forEach((l) => { if (!d.exercises[l.id]) d.exercises[l.id] = []; });
  return d;
}

export function newPlan(p = {}) {
  const now = Date.now();
  return { id: uid('p_'), name: 'Neuer Trainingsplan', description: '', levels: [newLevel('Level 1')], days: [], createdAt: now, updatedAt: now, ...p };
}

/* ---------- Normalisierung (heilt fehlende/fehlerhafte Felder) ---------- */

export function normalizeExercise(e) {
  return {
    ...e,
    id: String(e.id || uid('e_')),
    name: String(e.name ?? '').trim(),
    sets: Math.min(50, Math.max(1, intOr(e.sets, 3))),
    targetWeight: numOrNull(e.targetWeight),
    repMin: numOrNull(e.repMin),
    repMax: numOrNull(e.repMax),
    goalReps: numOrNull(e.goalReps),
    goalWeight: numOrNull(e.goalWeight),
    setRest: numOrNull(e.setRest),
    repRest: numOrNull(e.repRest),
    notes: String(e.notes ?? ''),
  };
}

export function normalizePlan(p) {
  const plan = { ...p };
  plan.id = String(plan.id || uid('p_'));
  plan.name = String(plan.name ?? 'Plan');
  plan.description = String(plan.description ?? '');
  plan.createdAt = Number(plan.createdAt) || Date.now();
  plan.updatedAt = Number(plan.updatedAt) || plan.createdAt;
  plan.levels = Array.isArray(plan.levels) && plan.levels.length
    ? plan.levels.map((l) => ({ ...l, id: String(l.id || uid('l_')), name: String(l.name ?? 'Level') }))
    : [newLevel('Level 1')];
  plan.days = (Array.isArray(plan.days) ? plan.days : []).map((d) => {
    const day = { ...d };
    day.id = String(day.id || uid('d_'));
    day.name = String(day.name ?? 'Workout');
    day.rest = !!day.rest;
    day.weekday = day.weekday === null || day.weekday === undefined || day.weekday === '' ? null : Number(day.weekday);
    if (day.weekday !== null && !(day.weekday >= 0 && day.weekday <= 6)) day.weekday = null;
    const ex = {};
    plan.levels.forEach((l) => {
      const list = d.exercises && Array.isArray(d.exercises[l.id]) ? d.exercises[l.id] : [];
      ex[l.id] = day.rest ? [] : list.map(normalizeExercise);
    });
    day.exercises = ex;
    return day;
  });
  return plan;
}

/* ---------- Duplizieren ---------- */

export function duplicatePlan(plan) {
  const c = JSON.parse(JSON.stringify(plan));
  const lmap = {};
  c.levels.forEach((l) => { const n = uid('l_'); lmap[l.id] = n; l.id = n; });
  c.days.forEach((d) => {
    d.id = uid('d_');
    const ex = {};
    for (const [lid, list] of Object.entries(d.exercises)) ex[lmap[lid]] = list.map((e) => ({ ...e, id: uid('e_') }));
    d.exercises = ex;
  });
  c.id = uid('p_');
  c.name = `${plan.name} (Kopie)`;
  c.createdAt = c.updatedAt = Date.now();
  return c;
}

export function duplicateDay(plan, dayId) {
  const i = plan.days.findIndex((d) => d.id === dayId);
  if (i < 0) return null;
  const c = JSON.parse(JSON.stringify(plan.days[i]));
  c.id = uid('d_');
  c.name = `${plan.days[i].name} (Kopie)`;
  for (const lid of Object.keys(c.exercises)) c.exercises[lid] = c.exercises[lid].map((e) => ({ ...e, id: uid('e_') }));
  plan.days.splice(i + 1, 0, c);
  return c;
}

/** Kopiert Übungen von einem Level in ein anderes (mit neuen IDs). */
export function copyLevelExercises(day, fromLevelId, toLevelId, replace = true) {
  const src = (day.exercises[fromLevelId] || []).map((e) => ({ ...JSON.parse(JSON.stringify(e)), id: uid('e_') }));
  day.exercises[toLevelId] = replace ? src : [...(day.exercises[toLevelId] || []), ...src];
  return src.length;
}

/* ---------- Training (Session) aufbauen ---------- */

/**
 * @param lastLookup  fn(name) -> { weight } | null  (letztes verwendetes Gewicht)
 */
export function buildSession(plan, day, level, lastLookup) {
  const list = day.exercises[level.id] || [];
  const exercises = list.map((ex) => {
    const last = lastLookup ? lastLookup(ex.name) : null;
    const w = ex.targetWeight ?? last?.weight ?? null;
    const r = ex.repMax ?? ex.goalReps ?? ex.repMin ?? null;
    const n = Math.max(1, ex.sets || 1);
    return {
      exerciseId: ex.id, name: ex.name, notes: ex.notes || '',
      targetWeight: ex.targetWeight, repMin: ex.repMin, repMax: ex.repMax,
      goalReps: ex.goalReps, goalWeight: ex.goalWeight,
      plannedSets: n, setRest: ex.setRest, repRest: ex.repRest,
      sets: Array.from({ length: n }, () => ({ weight: w, reps: r, done: false, doneAt: null, rest: null })),
    };
  });
  const now = Date.now();
  return {
    id: uid('s_'), planId: plan.id, planName: plan.name, dayId: day.id, dayName: day.name,
    levelId: level.id, levelName: level.name, levelIdx: plan.levels.findIndex((l) => l.id === level.id),
    status: 'active', startedAt: now, endedAt: null,
    accumulatedMs: 0, activeSince: now, lastBeat: now, durationSec: 0,
    exIdx: 0, note: '', early: false, timer: null, timerAutoPaused: false, exercises, schema: SCHEMA_VERSION,
  };
}

/* ---------- Beispielplan ---------- */

export function buildExamplePlan() {
  const plan = newPlan({
    name: 'Push / Pull / Legs (Beispiel)',
    description: 'Beispielplan mit drei Leveln. Passe Übungen, Gewichte und Endziele nach Belieben an.',
  });
  plan.levels = [newLevel('Einsteiger'), newLevel('Fortgeschritten'), newLevel('Experte')];
  const round = (x) => Math.round(x / 2.5) * 2.5;

  const mkDay = (name, weekday, defs) => {
    const day = newDay(plan, { name, weekday });
    plan.levels.forEach((lvl, i) => {
      day.exercises[lvl.id] = defs.map((d) => {
        const w = round(d.base * (1 + 0.15 * i));
        return newExercise({
          name: d.name, sets: d.sets + (i === 2 ? 1 : 0), targetWeight: w,
          repMin: 8, repMax: 12, goalReps: 12, goalWeight: w,
          setRest: d.rest ?? 90, repRest: d.repRest ?? null, notes: d.notes || '',
        });
      });
    });
    plan.days.push(day);
  };
  mkDay('Push', 1, [
    { name: 'Bankdrücken', base: 40, sets: 3, rest: 120, notes: 'Schulterblätter zusammenziehen, Füße fest am Boden.' },
    { name: 'Schrägbankdrücken (Kurzhantel)', base: 16, sets: 3 },
    { name: 'Schulterdrücken', base: 20, sets: 3 },
    { name: 'Trizepsdrücken am Kabel', base: 20, sets: 3, rest: 60 },
  ]);
  mkDay('Pull', 2, [
    { name: 'Latzug', base: 45, sets: 3, rest: 90 },
    { name: 'Rudern am Kabel', base: 40, sets: 3 },
    { name: 'Face Pulls', base: 15, sets: 3, rest: 60 },
    { name: 'Bizeps-Curls (Kurzhantel)', base: 10, sets: 3, rest: 60 },
  ]);
  mkDay('Legs', 3, [
    { name: 'Kniebeugen', base: 50, sets: 3, rest: 150, notes: 'Knie in Richtung der Zehen, Rücken gerade.' },
    { name: 'Beinpresse', base: 100, sets: 3, rest: 120 },
    { name: 'Rumänisches Kreuzheben', base: 50, sets: 3, rest: 120 },
    { name: 'Wadenheben', base: 40, sets: 3, rest: 60, repRest: 2, notes: 'Oben kurz halten (Wiederholungspause 2 s).' },
  ]);
  plan.days.push(newDay(plan, { name: 'Pause', weekday: 4, rest: true }));
  return plan;
}

/* ---------- Backup-Validierung ---------- */

const isObj = (x) => x && typeof x === 'object' && !Array.isArray(x);
const isStr = (x) => typeof x === 'string' && x.length > 0;
const isNumOrNull = (x) => x === null || x === undefined || (typeof x === 'number' && Number.isFinite(x));

/** Prüft ein geparstes Backup. Liefert { ok, errors, data } (data = bereinigte Datensätze). */
export function validateBackup(obj) {
  const errors = [];
  const err = (m) => { if (errors.length < 12) errors.push(m); };

  if (!isObj(obj)) return { ok: false, errors: ['Die Datei enthält kein gültiges Backup-Objekt.'], data: null };
  if (obj.app !== APP_ID) err('Die Datei stammt nicht aus dieser App (Feld "app" fehlt oder ist falsch).');
  if (typeof obj.schemaVersion !== 'number') err('Schema-Version fehlt.');
  else if (obj.schemaVersion > SCHEMA_VERSION) err(`Das Backup stammt aus einer neueren App-Version (Schema ${obj.schemaVersion}).`);
  if (!isObj(obj.data)) { err('Abschnitt "data" fehlt.'); return { ok: false, errors, data: null }; }

  const d = obj.data;
  for (const k of ['plans', 'sessions', 'progress', 'levelUps']) {
    if (d[k] !== undefined && !Array.isArray(d[k])) err(`"${k}" muss eine Liste sein.`);
  }
  if (d.settings !== undefined && !isObj(d.settings)) err('"settings" muss ein Objekt sein.');
  if (errors.length) return { ok: false, errors, data: null };

  const plans = d.plans || [], sessions = d.sessions || [], progress = d.progress || [], levelUps = d.levelUps || [];

  plans.forEach((p, i) => {
    const w = `Plan ${i + 1}`;
    if (!isObj(p) || !isStr(p.id) || typeof p.name !== 'string') return err(`${w}: id/name fehlt.`);
    if (!Array.isArray(p.levels) || !p.levels.length || !p.levels.every((l) => isObj(l) && isStr(l.id))) return err(`${w} ("${p.name}"): Level ungültig.`);
    if (!Array.isArray(p.days)) return err(`${w} ("${p.name}"): Trainingstage fehlen.`);
    p.days.forEach((day, j) => {
      if (!isObj(day) || !isStr(day.id) || typeof day.name !== 'string') return err(`${w}: Tag ${j + 1} ungültig.`);
      if (day.exercises !== undefined && !isObj(day.exercises)) return err(`${w}: Übungen von Tag "${day.name}" ungültig.`);
      for (const list of Object.values(day.exercises || {})) {
        if (!Array.isArray(list)) return err(`${w}: Übungsliste von Tag "${day.name}" ungültig.`);
        list.forEach((e) => {
          if (!isObj(e) || !isStr(e.id) || typeof e.name !== 'string') err(`${w}: Eine Übung in "${day.name}" ist ungültig.`);
          else if (![e.targetWeight, e.repMin, e.repMax, e.goalReps, e.goalWeight, e.setRest, e.repRest, e.sets].every(isNumOrNull)) err(`${w}: Zahlenfelder der Übung "${e.name}" ungültig.`);
        });
      }
    });
  });

  sessions.forEach((s, i) => {
    const w = `Training ${i + 1}`;
    if (!isObj(s) || !isStr(s.id)) return err(`${w}: id fehlt.`);
    if (typeof s.startedAt !== 'number' || !Number.isFinite(s.startedAt)) return err(`${w}: Startzeit fehlt.`);
    if (!['active', 'paused', 'done'].includes(s.status)) return err(`${w}: Status ungültig.`);
    if (!Array.isArray(s.exercises)) return err(`${w}: Übungen fehlen.`);
    s.exercises.forEach((e) => {
      if (!isObj(e) || typeof e.name !== 'string' || !Array.isArray(e.sets)) return err(`${w}: Übung ungültig.`);
      e.sets.forEach((st) => {
        if (!isObj(st) || !isNumOrNull(st.weight) || !isNumOrNull(st.reps)) err(`${w}: Satzdaten in "${e.name}" ungültig.`);
      });
    });
  });

  progress.forEach((p, i) => {
    if (!isObj(p) || !isStr(p.key) || !isStr(p.planId) || !isStr(p.dayId) || !Array.isArray(p.unlocked)) err(`Fortschritt ${i + 1} ungültig.`);
  });
  levelUps.forEach((l, i) => {
    if (!isObj(l) || !isStr(l.id) || !isStr(l.planId) || typeof l.at !== 'number') err(`Levelaufstieg ${i + 1} ungültig.`);
  });

  if (errors.length) return { ok: false, errors, data: null };
  return {
    ok: true, errors: [],
    data: {
      plans: plans.map(normalizePlan), sessions, progress, levelUps,
      settings: d.settings || {},
    },
  };
}
