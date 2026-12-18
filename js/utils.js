// Allgemeine Hilfsfunktionen (ohne Abhängigkeiten, auch in Node testbar)

export const uid = (prefix = '') =>
  prefix + Date.now().toString(36) + Math.random().toString(36).slice(2, 9);

const ESC = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' };
export const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ESC[c]);

export const clamp = (n, lo, hi) => Math.min(hi, Math.max(lo, n));
export const sum = (arr, fn = (x) => x) => arr.reduce((a, b) => a + (Number(fn(b)) || 0), 0);
export const deepClone = (o) => JSON.parse(JSON.stringify(o));

export function debounce(fn, ms) {
  let t = null;
  const wrapped = (...a) => {
    clearTimeout(t);
    t = setTimeout(() => { t = null; fn(...a); }, ms);
  };
  wrapped.flush = (...a) => { if (t) { clearTimeout(t); t = null; fn(...a); } };
  wrapped.pending = () => t !== null;
  return wrapped;
}

/* ---------- Zahlen ---------- */

/** Parst Eingaben wie "12,5" oder "12.5". Leer/ungültig -> null */
export function parseNum(v) {
  if (v === null || v === undefined) return null;
  const s = String(v).trim().replace(',', '.');
  if (s === '') return null;
  const n = Number(s);
  return Number.isFinite(n) ? n : null;
}

/** Sekunden aus "90", "1:30", "90s" */
export function parseDuration(v) {
  if (v === null || v === undefined) return null;
  const s = String(v).trim().toLowerCase();
  if (s === '') return null;
  let m;
  if ((m = s.match(/^(\d+):(\d{1,2})$/))) return Number(m[1]) * 60 + Number(m[2]);
  if ((m = s.match(/^(\d+)(?:[.,]\d+)?\s*(?:s|sek|sec)?$/))) return Number(m[1]);
  if ((m = s.match(/^(\d+)\s*(?:m|min)$/))) return Number(m[1]) * 60;
  return NaN;
}

export function fmtNum(n, dec = 2) {
  if (n === null || n === undefined || Number.isNaN(n)) return '–';
  const f = 10 ** dec;
  return String(Math.round(n * f) / f).replace('.', ',');
}
export const fmtCompact = (n) => {
  if (n === null || n === undefined || Number.isNaN(n)) return '–';
  const a = Math.abs(n);
  if (a >= 10000) return fmtNum(n / 1000, 0) + 'k';
  if (a >= 1000) return fmtNum(n / 1000, 1) + 'k';
  return fmtNum(n, a < 10 ? 1 : 0);
};
export const fmtWeight = (w, unit = 'kg') => (w === null || w === undefined ? '–' : `${fmtNum(w, 2)} ${unit}`);

/** m:ss */
export function fmtClock(sec) {
  sec = Math.max(0, Math.round(sec || 0));
  return `${Math.floor(sec / 60)}:${String(sec % 60).padStart(2, '0')}`;
}
/** Lesbare Dauer: "45 Min." / "1 Std. 05 Min." */
export function fmtDuration(sec) {
  sec = Math.max(0, Math.round(sec || 0));
  const h = Math.floor(sec / 3600);
  const m = Math.floor((sec % 3600) / 60);
  if (h > 0) return `${h} Std. ${String(m).padStart(2, '0')} Min.`;
  if (m === 0) return sec < 10 ? '–' : '<1 Min.';
  return `${m} Min.`;
}
/** h:mm:ss für Live-Anzeige */
export function fmtElapsed(ms) {
  const t = Math.max(0, Math.floor(ms / 1000));
  const h = Math.floor(t / 3600), m = Math.floor((t % 3600) / 60), s = t % 60;
  const mm = String(m).padStart(2, '0'), ss = String(s).padStart(2, '0');
  return h > 0 ? `${h}:${mm}:${ss}` : `${m}:${ss}`;
}

/* ---------- Datum ---------- */

export const fmtDate = (ts) =>
  new Date(ts).toLocaleDateString('de-DE', { weekday: 'short', day: '2-digit', month: '2-digit', year: 'numeric' });
export const fmtDateShort = (ts) =>
  new Date(ts).toLocaleDateString('de-DE', { day: '2-digit', month: '2-digit' });
export const fmtDateLong = (ts) =>
  new Date(ts).toLocaleDateString('de-DE', { weekday: 'long', day: 'numeric', month: 'long' });
export const fmtTime = (ts) =>
  new Date(ts).toLocaleTimeString('de-DE', { hour: '2-digit', minute: '2-digit' });
export const fmtMonth = (ts) =>
  new Date(ts).toLocaleDateString('de-DE', { month: 'long', year: 'numeric' });
export const fmtMonthShort = (ts) =>
  new Date(ts).toLocaleDateString('de-DE', { month: 'short', year: '2-digit' });

const pad2 = (n) => String(n).padStart(2, '0');
export function toLocalInput(ts) {
  const d = new Date(ts);
  return `${d.getFullYear()}-${pad2(d.getMonth() + 1)}-${pad2(d.getDate())}T${pad2(d.getHours())}:${pad2(d.getMinutes())}`;
}
export function fromLocalInput(str) {
  const t = new Date(str).getTime();
  return Number.isFinite(t) ? t : null;
}
export function toDateInput(ts) {
  const d = new Date(ts);
  return `${d.getFullYear()}-${pad2(d.getMonth() + 1)}-${pad2(d.getDate())}`;
}
export function fromDateInput(str, endOfDay = false) {
  if (!str) return null;
  const [y, m, d] = str.split('-').map(Number);
  if (!y) return null;
  return endOfDay ? new Date(y, m - 1, d, 23, 59, 59, 999).getTime() : new Date(y, m - 1, d, 0, 0, 0, 0).getTime();
}

export function startOfDay(ts) { const d = new Date(ts); d.setHours(0, 0, 0, 0); return d.getTime(); }
/** Wochenstart Montag */
export function startOfWeek(ts) {
  const d = new Date(ts); d.setHours(0, 0, 0, 0);
  d.setDate(d.getDate() - ((d.getDay() + 6) % 7));
  return d.getTime();
}
export function startOfMonth(ts) { const d = new Date(ts); d.setHours(0, 0, 0, 0); d.setDate(1); return d.getTime(); }
export function addDays(ts, n) { const d = new Date(ts); d.setDate(d.getDate() + n); return d.getTime(); }
export function addMonths(ts, n) { const d = new Date(ts); d.setMonth(d.getMonth() + n); return d.getTime(); }

/* ---------- Sonstiges ---------- */

export function groupBy(arr, keyFn) {
  const m = new Map();
  for (const x of arr) { const k = keyFn(x); if (!m.has(k)) m.set(k, []); m.get(k).push(x); }
  return m;
}
export const normName = (s) => String(s || '').trim().toLowerCase().replace(/\s+/g, ' ');

export function downloadFile(filename, text, mime = 'application/json') {
  const blob = new Blob([text], { type: mime });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url; a.download = filename;
  document.body.appendChild(a); a.click();
  setTimeout(() => { URL.revokeObjectURL(url); a.remove(); }, 1500);
}
