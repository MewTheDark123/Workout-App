// Statistik-Berechnungen (rein funktional, basieren ausschließlich auf gespeicherten Trainings)

import { normName, startOfWeek, startOfMonth, addDays, addMonths, fmtDateShort, fmtMonthShort, sum } from './utils.js';

/** Filter: { from, to, planId, dayId, levelName, exercise (normName) } – alles optional */
export function filterSessions(sessions, f = {}) {
  return sessions.filter((s) => {
    if (s.status !== 'done') return false;
    if (f.from && s.startedAt < f.from) return false;
    if (f.to && s.startedAt > f.to) return false;
    if (f.planId && s.planId !== f.planId) return false;
    if (f.dayId && s.dayId !== f.dayId) return false;
    if (f.levelName && s.levelName !== f.levelName) return false;
    if (f.exercise && !s.exercises.some((e) => normName(e.name) === f.exercise && e.sets.some((x) => x.done))) return false;
    return true;
  });
}

/** Alle erledigten Sätze (optional nur einer Übung) */
export function doneSets(session, exercise = null) {
  const out = [];
  for (const e of session.exercises) {
    if (exercise && normName(e.name) !== exercise) continue;
    for (const st of e.sets) if (st.done) out.push({ ex: e, set: st });
  }
  return out;
}

export const setVolume = (st) => (st.weight || 0) * (st.reps || 0);
export const est1RM = (st) => (st.weight && st.reps ? st.weight * (1 + st.reps / 30) : 0); // Epley

export function sessionVolume(session, exercise = null) {
  return sum(doneSets(session, exercise), (x) => setVolume(x.set));
}

export function totals(sessions, exercise = null) {
  let sets = 0, reps = 0, volume = 0, duration = 0;
  const workoutKinds = new Set();
  for (const s of sessions) {
    const ds = doneSets(s, exercise);
    sets += ds.length;
    reps += sum(ds, (x) => x.set.reps);
    volume += sum(ds, (x) => setVolume(x.set));
    duration += s.durationSec || 0;
    workoutKinds.add(`${s.planId}:${s.dayId}`);
  }
  return { sessions: sessions.length, workouts: workoutKinds.size, sets, reps, volume, duration };
}

/**
 * Zeitreihe in Wochen- oder Monatsbuckets (leere Buckets inklusive).
 * metric: 'count' | 'volume'. n = Anzahl Buckets, endet im aktuellen Zeitraum.
 */
export function buckets(sessions, unit, n, metric = 'count', exercise = null, now = Date.now()) {
  const startFn = unit === 'week' ? startOfWeek : startOfMonth;
  const step = unit === 'week' ? (t, k) => addDays(t, 7 * k) : (t, k) => addMonths(t, k);
  const first = step(startFn(now), -(n - 1));
  const starts = Array.from({ length: n }, (_, i) => step(first, i));
  const values = starts.map(() => 0);
  for (const s of sessions) {
    const b = startFn(s.startedAt);
    const i = starts.findIndex((st) => st === b);
    if (i < 0) continue;
    values[i] += metric === 'count' ? 1 : sessionVolume(s, exercise);
  }
  const labels = starts.map((t) => (unit === 'week' ? fmtDateShort(t) : fmtMonthShort(t)));
  return { labels, values, starts };
}

/** Index aller Übungen (nach normalisiertem Namen) */
export function exerciseIndex(sessions) {
  const m = new Map();
  for (const s of sessions) {
    if (s.status !== 'done') continue;
    for (const e of s.exercises) {
      const key = normName(e.name);
      if (!key) continue;
      const done = e.sets.filter((x) => x.done);
      if (!done.length) continue;
      if (!m.has(key)) m.set(key, { key, name: e.name, sessions: 0, sets: 0, maxWeight: 0, last: 0 });
      const r = m.get(key);
      r.sessions += 1; r.sets += done.length;
      r.maxWeight = Math.max(r.maxWeight, ...done.map((x) => x.weight || 0));
      r.last = Math.max(r.last, s.startedAt);
      if (s.startedAt >= r.last) r.name = e.name;
    }
  }
  return [...m.values()].sort((a, b) => a.name.localeCompare(b.name, 'de'));
}

/** Verlauf einer Übung: ein Punkt pro Training (chronologisch) */
export function exerciseSeries(sessions, exercise) {
  const pts = [];
  for (const s of [...sessions].sort((a, b) => a.startedAt - b.startedAt)) {
    const ds = doneSets(s, exercise).map((x) => x.set);
    if (!ds.length) continue;
    const maxW = Math.max(...ds.map((x) => x.weight || 0));
    pts.push({
      t: s.startedAt, sessionId: s.id, planName: s.planName, dayName: s.dayName, levelName: s.levelName,
      maxWeight: maxW,
      bestReps: Math.max(...ds.map((x) => x.reps || 0)),
      repsAtMax: Math.max(...ds.filter((x) => (x.weight || 0) === maxW).map((x) => x.reps || 0)),
      totalReps: sum(ds, (x) => x.reps),
      volume: sum(ds, setVolume),
      est1rm: Math.max(...ds.map(est1RM)),
      sets: ds,
    });
  }
  return pts;
}

/** Persönliche Rekorde aus einer Übungsreihe */
export function personalRecords(series) {
  if (!series.length) return null;
  const pick = (fn) => series.reduce((best, p) => (fn(p) > fn(best) ? p : best), series[0]);
  const heaviest = pick((p) => p.maxWeight);
  const bestReps = pick((p) => p.bestReps);
  const bestVolume = pick((p) => p.volume);
  const best1rm = pick((p) => p.est1rm);
  let bestSet = null, bestSetT = 0;
  for (const p of series) for (const st of p.sets) if (setVolume(st) > (bestSet ? setVolume(bestSet) : -1)) { bestSet = st; bestSetT = p.t; }
  return {
    heaviest: { value: heaviest.maxWeight, reps: heaviest.repsAtMax, t: heaviest.t },
    bestReps: { value: bestReps.bestReps, t: bestReps.t },
    bestVolume: { value: bestVolume.volume, t: bestVolume.t },
    best1rm: { value: best1rm.est1rm, t: best1rm.t },
    bestSet: bestSet ? { weight: bestSet.weight, reps: bestSet.reps, t: bestSetT } : null,
  };
}
