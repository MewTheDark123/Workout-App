// Pausen-Timer auf Zeitstempel-Basis + Audio/Vibration.
//
// Zuverlässigkeit im Hintergrund (Einschränkungen mobiler Browser):
//  - Die Restzeit wird NIE durch Herunterzählen berechnet, sondern aus `endsAt - Date.now()`.
//    Gedrosselte oder pausierte JS-Timer verfälschen die Zeit daher nicht.
//  - Der Alarm wird zusätzlich mit der Web-Audio-Uhr im Voraus eingeplant. Diese läuft auf den meisten
//    Geräten auch dann weiter, wenn setTimeout gedrosselt wird.
//  - Timer-Zustand wird im Training gespeichert und nach Neuladen wiederhergestellt.

/* ================= Audio ================= */
export const audio = { ctx: null, unlocked: false };

/** Muss in einer Nutzeraktion (Tap) aufgerufen werden – iOS erlaubt Audio sonst nicht. */
export function unlockAudio() {
  try {
    if (!audio.ctx) {
      const AC = window.AudioContext || window.webkitAudioContext;
      if (!AC) return;
      audio.ctx = new AC();
    }
    if (audio.ctx.state === 'suspended') audio.ctx.resume();
    const b = audio.ctx.createBuffer(1, 1, 22050);
    const s = audio.ctx.createBufferSource();
    s.buffer = b; s.connect(audio.ctx.destination); s.start(0);
    audio.unlocked = true;
  } catch { /* Audio nicht verfügbar */ }
}

function beep(ctx, bus, t, freq, dur, vol = 0.5) {
  const o = ctx.createOscillator();
  const g = ctx.createGain();
  o.type = 'sine';
  o.frequency.value = freq;
  g.gain.setValueAtTime(0.0001, t);
  g.gain.exponentialRampToValueAtTime(vol, t + 0.015);
  g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
  o.connect(g); g.connect(bus);
  o.start(t); o.stop(t + dur + 0.05);
}

/** Plant einen Alarm `delaySec` Sekunden in der Zukunft auf der Audio-Uhr. */
export function scheduleAlarm(delaySec, kind = 'set') {
  const ctx = audio.ctx;
  if (!ctx) return null;
  const t0 = ctx.currentTime + Math.max(0, delaySec);
  const bus = ctx.createGain();
  bus.gain.value = 1;
  bus.connect(ctx.destination);
  if (kind === 'rep') {
    beep(ctx, bus, t0, 660, 0.14, 0.45);
  } else {
    beep(ctx, bus, t0, 880, 0.18);
    beep(ctx, bus, t0 + 0.28, 880, 0.18);
    beep(ctx, bus, t0 + 0.56, 1175, 0.45);
  }
  return { ctxTime: t0, cancel: () => { try { bus.disconnect(); } catch { /* */ } } };
}

/** Wurde der eingeplante Alarm tatsächlich schon abgespielt? */
const alarmPlayed = (h) => !!(h && audio.ctx && audio.ctx.state === 'running' && audio.ctx.currentTime >= h.ctxTime);

export function playNow(kind = 'set') {
  if (!audio.ctx) return;
  if (audio.ctx.state === 'suspended') audio.ctx.resume();
  scheduleAlarm(0.02, kind);
}
export function vibrate(pattern) {
  try { if (navigator.vibrate) navigator.vibrate(pattern); } catch { /* */ }
}

/* ================= Timer ================= */
export class RestTimer {
  /** @param soundEnabled fn() -> bool */
  constructor(soundEnabled = () => true) {
    this.s = null;
    this.handle = null;
    this.iv = null;
    this.soundEnabled = soundEnabled;
    this.cbs = { tick: [], change: [], alarm: [] };
  }
  on(evt, fn) { this.cbs[evt].push(fn); return () => { this.cbs[evt] = this.cbs[evt].filter((f) => f !== fn); }; }
  _emit(evt, ...a) { this.cbs[evt].forEach((f) => { try { f(...a); } catch (e) { console.error(e); } }); }

  get active() { return !!this.s; }
  get remainingMs() {
    const s = this.s;
    if (!s) return 0;
    if (s.done) return 0;
    return s.running ? Math.max(0, s.endsAt - Date.now()) : s.remainingMs;
  }
  get remainingSec() { return Math.ceil(this.remainingMs / 1000); }
  get progress() { return this.s && this.s.totalMs > 0 ? 1 - Math.min(1, this.remainingMs / this.s.totalMs) : 0; }

  /** Neuen Countdown starten (ersetzt einen laufenden). */
  start(seconds, { kind = 'set', label = '', ref = null } = {}) {
    this._cancelAlarm();
    const ms = Math.max(1000, Math.round(seconds * 1000));
    const now = Date.now();
    this.s = {
      kind, label, ref, totalMs: ms, startedAt: now, endsAt: now + ms, remainingMs: ms,
      running: true, done: false, alarmed: false, pausedMs: 0, pausedAt: null,
    };
    this._arm();
    this._emit('change');
  }

  pause() {
    const s = this.s;
    if (!s || !s.running || s.done) return;
    s.remainingMs = Math.max(0, s.endsAt - Date.now());
    s.running = false; s.pausedAt = Date.now();
    this._cancelAlarm(); this._clearIv();
    this._emit('change');
  }
  resume() {
    const s = this.s;
    if (!s || s.running || s.done) return;
    const now = Date.now();
    s.pausedMs += s.pausedAt ? now - s.pausedAt : 0; s.pausedAt = null;
    s.running = true; s.endsAt = now + s.remainingMs;
    this._arm(); this._emit('change');
  }
  toggle() { if (this.s?.running) this.pause(); else if (this.s && !this.s.done) this.resume(); }

  /** Verlängert/verkürzt die Restzeit (auch nach Ablauf: startet erneut). */
  adjust(deltaSec) {
    const s = this.s;
    if (!s) return;
    const d = deltaSec * 1000;
    const now = Date.now();
    if (s.done) {
      if (d <= 0) return;
      s.done = false; s.alarmed = false; s.running = true;
      s.totalMs = d; s.endsAt = now + d; s.remainingMs = d;
    } else if (s.running) {
      s.endsAt = Math.max(now + 1000, s.endsAt + d);
      s.totalMs = Math.max(1000, s.totalMs + d);
    } else {
      s.remainingMs = Math.max(1000, s.remainingMs + d);
      s.totalMs = Math.max(1000, s.totalMs + d);
    }
    this._arm(); this._emit('change');
  }
  /** Setzt die Restzeit auf einen festen Wert. */
  setRemaining(sec) {
    const s = this.s;
    if (!s) return;
    const ms = Math.max(1000, Math.round(sec * 1000));
    const now = Date.now();
    s.done = false; s.alarmed = false;
    s.totalMs = ms; s.remainingMs = ms;
    if (s.running || s.pausedAt === null) { s.running = true; s.endsAt = now + ms; }
    this._arm(); this._emit('change');
  }

  /** Beendet den Timer und liefert die tatsächlich genutzte Pausenzeit in Sekunden. */
  stop() {
    const s = this.s;
    if (!s) return 0;
    const now = Date.now();
    let used = now - s.startedAt - s.pausedMs - (s.pausedAt ? now - s.pausedAt : 0);
    used = Math.min(3600, Math.max(0, Math.round(used / 1000)));
    this._cancelAlarm(); this._clearIv();
    this.s = null;
    this._emit('change');
    return used;
  }

  serialize() { return this.s ? JSON.parse(JSON.stringify(this.s)) : null; }

  /** Stellt einen gespeicherten Zustand wieder her (nach Neuladen). */
  restore(saved) {
    this._cancelAlarm(); this._clearIv();
    this.s = saved ? { ...saved } : null;
    const s = this.s;
    if (!s) return;
    if (s.running && !s.done && s.endsAt <= Date.now()) {
      s.running = false; s.done = true; s.alarmed = true; s.remainingMs = 0; // still abgelaufen
    } else if (s.running && !s.done) {
      this._arm();
    }
    this._emit('change');
  }

  /** Nach Rückkehr in den Vordergrund: Anzeige korrigieren, Alarm neu einplanen. */
  sync() {
    if (!this.s) return;
    this._tick();
    if (this.s && this.s.running && !this.s.done) this._arm();
  }

  /* --- intern --- */
  _arm() {
    this._cancelAlarm(); this._clearIv();
    const s = this.s;
    if (!s || !s.running || s.done) return;
    this.iv = setInterval(() => this._tick(), 250);
    if (this.soundEnabled() && audio.unlocked && audio.ctx && audio.ctx.state === 'running') {
      this.handle = scheduleAlarm((s.endsAt - Date.now()) / 1000, s.kind);
    }
  }
  _cancelAlarm() { if (this.handle) { this.handle.cancel(); this.handle = null; } }
  _clearIv() { if (this.iv) { clearInterval(this.iv); this.iv = null; } }

  _tick() {
    const s = this.s;
    if (!s) return;
    if (s.running && !s.done && s.endsAt - Date.now() <= 0) { this._finish(); return; }
    this._emit('tick');
  }

  _finish() {
    const s = this.s;
    if (!s || s.done) return;
    s.running = false; s.done = true; s.remainingMs = 0; s.finishedAt = Date.now();
    this._clearIv();
    const played = alarmPlayed(this.handle);
    if (!played) this._cancelAlarm(); // verhindert doppeltes Piepen, falls Audio später fortgesetzt wird
    this.handle = null;
    if (!s.alarmed) { s.alarmed = true; this._emit('alarm', s, played); }
    this._emit('change');
    this._emit('tick');
  }
}
