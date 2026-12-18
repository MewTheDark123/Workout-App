// Level- und Freischaltlogik (rein funktional, ohne Store-Zugriff)

/** Menge freigeschalteter Level-IDs. Das erste Level ist immer frei. */
export function unlockedSet(plan, progress) {
  const s = new Set();
  if (plan.levels[0]) s.add(plan.levels[0].id);
  (progress?.unlocked || []).forEach((id) => { if (plan.levels.some((l) => l.id === id)) s.add(id); });
  return s;
}

export function highestUnlockedIdx(plan, progress) {
  const s = unlockedSet(plan, progress);
  let h = 0;
  plan.levels.forEach((l, i) => { if (s.has(l.id)) h = i; });
  return h;
}

/** Aktives Level eines Trainingstags (gewähltes, sonst höchstes freigeschaltetes). */
export function activeLevel(plan, progress) {
  const s = unlockedSet(plan, progress);
  const chosen = plan.levels.find((l) => l.id === progress?.activeLevelId && s.has(l.id));
  return chosen || plan.levels[highestUnlockedIdx(plan, progress)];
}

export const hasGoal = (ex) => ex.goalReps !== null && ex.goalReps !== undefined || ex.goalWeight !== null && ex.goalWeight !== undefined;

/** Erfüllt ein abgehakter Satz das Endziel der Übung? */
export function setMeetsGoal(set, ex) {
  if (!set || !set.done || !hasGoal(ex)) return false;
  const hasW = ex.goalWeight !== null && ex.goalWeight !== undefined;
  const hasR = ex.goalReps !== null && ex.goalReps !== undefined;
  if (hasW && !(set.weight !== null && set.weight !== undefined && set.weight >= ex.goalWeight)) return false;
  if (hasR && !(set.reps !== null && set.reps !== undefined && set.reps >= ex.goalReps)) return false;
  return true;
}

/**
 * Wurde das Endziel einer Übung erreicht?
 * mode 'any': mindestens ein Satz erfüllt das Ziel
 * mode 'all': in einem Training erfüllen alle geplanten Sätze das Ziel
 */
export function exerciseGoalReached(ex, sessions, mode = 'any') {
  for (const s of sessions) {
    for (const e of s.exercises) {
      if (e.exerciseId !== ex.id) continue;
      const need = mode === 'all' ? Math.max(1, e.plannedSets ?? e.sets.length) : 1;
      const ok = e.sets.filter((st) => setMeetsGoal(st, ex)).length;
      if (ok >= need) return { reached: true, sessionId: s.id, at: s.endedAt || s.startedAt };
    }
  }
  return { reached: false };
}

/** Bester bisher erreichter Satz (höchstes Gewicht, dann Wiederholungen) – nur zur Anzeige */
export function bestSetFor(ex, sessions) {
  let best = null;
  for (const s of sessions) for (const e of s.exercises) {
    if (e.exerciseId !== ex.id) continue;
    for (const st of e.sets) {
      if (!st.done) continue;
      const w = st.weight ?? 0, r = st.reps ?? 0;
      if (!best || w > best.weight || (w === best.weight && r > best.reps)) best = { weight: w, reps: r };
    }
  }
  return best;
}

/** Status aller Endziele eines Trainingstags auf einem Level */
export function levelStatus(plan, day, levelId, sessions, mode = 'any') {
  const exercises = (day.exercises[levelId] || []).filter(hasGoal);
  const rel = sessions.filter((s) => s.status === 'done' && s.planId === plan.id && s.dayId === day.id && s.levelId === levelId);
  const goals = exercises.map((ex) => ({ ex, ...exerciseGoalReached(ex, rel, mode), best: bestSetFor(ex, rel) }));
  const reached = goals.filter((g) => g.reached).length;
  return { goals, total: goals.length, reached, complete: goals.length > 0 && reached === goals.length };
}

/** Soll durch ein Training auf `levelId` das nächste Level freigeschaltet werden? */
export function evaluateUnlock(plan, day, levelId, sessions, mode, progress) {
  const idx = plan.levels.findIndex((l) => l.id === levelId);
  if (idx < 0) return null;
  const next = plan.levels[idx + 1];
  if (!next) return null;
  if (unlockedSet(plan, progress).has(next.id)) return null;
  const st = levelStatus(plan, day, levelId, sessions, mode);
  if (!st.complete) return null;
  return { from: plan.levels[idx], to: next };
}
