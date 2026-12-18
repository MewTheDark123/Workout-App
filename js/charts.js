// Leichtgewichtige SVG-Diagramme (ohne Bibliothek, offlinefähig)

import { esc, fmtCompact } from './utils.js';

const W = 340, H = 190;
const PAD = { l: 38, r: 12, t: 14, b: 28 };

function niceTicks(min, max, n = 4) {
  if (min === max) { max = min + 1; min = Math.max(0, min - 1); }
  const span = max - min;
  const rough = span / n;
  const mag = 10 ** Math.floor(Math.log10(rough));
  const norm = rough / mag;
  const step = (norm < 1.5 ? 1 : norm < 3 ? 2 : norm < 7 ? 5 : 10) * mag;
  const lo = Math.floor(min / step) * step;
  const hi = Math.ceil(max / step) * step;
  const ticks = [];
  for (let v = lo; v <= hi + step / 2; v += step) ticks.push(Math.round(v * 1e6) / 1e6);
  const dec = step >= 1 ? 0 : step >= 0.1 ? 1 : 2;
  return { lo, hi, ticks, fmt: (v) => (Math.abs(v) >= 1000 ? fmtCompact(v) : String(Math.round(v * 10 ** dec) / 10 ** dec).replace('.', ',')) };
}

function xLabels(labels, innerW, xOf) {
  const n = labels.length;
  const maxLabels = Math.max(2, Math.floor(innerW / 52));
  const every = Math.max(1, Math.ceil(n / maxLabels));
  const idx = [];
  for (let i = 0; i < n; i += every) idx.push(i);
  const lastShown = idx[idx.length - 1];
  if (lastShown !== n - 1 && n - 1 - lastShown >= Math.ceil(every / 2)) idx.push(n - 1);
  return idx.map((i) => `<text class="ax-x" x="${xOf(i)}" y="${H - 8}" text-anchor="middle">${esc(labels[i])}</text>`).join('');
}

function empty(msg = 'Noch keine Daten') {
  return `<div class="chart-empty">${esc(msg)}</div>`;
}

/**
 * Liniendiagramm. series: [{ name, values:[number|null], color }]
 * tips: Beschriftungen je Punkt (Array von Arrays je Serie) – erscheinen beim Antippen.
 */
export function lineChart({ labels, series, unit = '', color = 'var(--accent)', zeroBased = false }) {
  const all = series.flatMap((s) => s.values).filter((v) => v !== null && v !== undefined);
  if (!labels.length || !all.length) return empty();
  let min = zeroBased ? 0 : Math.min(...all), max = Math.max(...all);
  const { lo, hi, ticks, fmt } = niceTicks(min, max);
  const innerW = W - PAD.l - PAD.r, innerH = H - PAD.t - PAD.b;
  const n = labels.length;
  const xOf = (i) => PAD.l + (n === 1 ? innerW / 2 : (innerW * i) / (n - 1));
  const yOf = (v) => PAD.t + innerH - ((v - lo) / (hi - lo || 1)) * innerH;

  let g = ticks.map((t) => `<line class="grid" x1="${PAD.l}" x2="${W - PAD.r}" y1="${yOf(t)}" y2="${yOf(t)}"/><text class="ax-y" x="${PAD.l - 6}" y="${yOf(t) + 3.5}" text-anchor="end">${esc(fmt(t))}</text>`).join('');
  g += xLabels(labels, innerW, xOf);

  series.forEach((s, si) => {
    const col = s.color || color;
    const pts = s.values.map((v, i) => (v === null || v === undefined ? null : [xOf(i), yOf(v), v, i]));
    const valid = pts.filter(Boolean);
    if (valid.length > 1) {
      const d = valid.map((p, i) => `${i ? 'L' : 'M'}${p[0].toFixed(1)} ${p[1].toFixed(1)}`).join(' ');
      const area = `${d} L${valid[valid.length - 1][0].toFixed(1)} ${PAD.t + innerH} L${valid[0][0].toFixed(1)} ${PAD.t + innerH} Z`;
      if (series.length === 1) g += `<path d="${area}" fill="${col}" opacity=".12"/>`;
      g += `<path d="${d}" fill="none" stroke="${col}" stroke-width="2.4" stroke-linejoin="round" stroke-linecap="round"/>`;
    }
    valid.forEach((p) => {
      const tip = `${s.name ? s.name + ': ' : ''}${fmtCompactFull(p[2])}${unit ? ' ' + unit : ''} · ${labels[p[3]]}`;
      g += `<circle class="pt" cx="${p[0].toFixed(1)}" cy="${p[1].toFixed(1)}" r="3.6" fill="${col}"/><circle class="hit" cx="${p[0].toFixed(1)}" cy="${p[1].toFixed(1)}" r="14" data-tip="${esc(tip)}"/>`;
    });
  });
  const legend = series.length > 1 ? `<div class="legend">${series.map((s) => `<span><i style="background:${s.color || color}"></i>${esc(s.name)}</span>`).join('')}</div>` : '';
  return `<div class="chart"><svg viewBox="0 0 ${W} ${H}" role="img" preserveAspectRatio="xMidYMid meet">${g}</svg>${legend}<div class="chart-tip" aria-live="polite">Punkt antippen für Details</div></div>`;
}

const fmtCompactFull = (v) => String(Math.round(v * 100) / 100).replace('.', ',');

/** Balkendiagramm. values: number[] */
export function barChart({ labels, values, unit = '', color = 'var(--accent)' }) {
  if (!labels.length || !values.some((v) => v > 0)) return empty();
  const max = Math.max(...values, 1);
  const { hi, ticks, fmt } = niceTicks(0, max);
  const innerW = W - PAD.l - PAD.r, innerH = H - PAD.t - PAD.b;
  const n = labels.length;
  const slot = innerW / n;
  const bw = Math.min(26, slot * 0.66);
  const xOf = (i) => PAD.l + slot * i + slot / 2;
  const yOf = (v) => PAD.t + innerH - (v / (hi || 1)) * innerH;
  let g = ticks.map((t) => `<line class="grid" x1="${PAD.l}" x2="${W - PAD.r}" y1="${yOf(t)}" y2="${yOf(t)}"/><text class="ax-y" x="${PAD.l - 6}" y="${yOf(t) + 3.5}" text-anchor="end">${esc(fmt(t))}</text>`).join('');
  g += xLabels(labels, innerW, xOf);
  values.forEach((v, i) => {
    const h = Math.max(v > 0 ? 2 : 0, PAD.t + innerH - yOf(v));
    const tip = `${fmtCompactFull(v)}${unit ? ' ' + unit : ''} · ${labels[i]}`;
    g += `<rect class="bar" x="${(xOf(i) - bw / 2).toFixed(1)}" y="${(PAD.t + innerH - h).toFixed(1)}" width="${bw.toFixed(1)}" height="${h.toFixed(1)}" rx="4" fill="${color}"/>`;
    g += `<rect class="hit" x="${(xOf(i) - slot / 2).toFixed(1)}" y="${PAD.t}" width="${slot.toFixed(1)}" height="${innerH}" fill="transparent" data-tip="${esc(tip)}"/>`;
  });
  return `<div class="chart"><svg viewBox="0 0 ${W} ${H}" role="img" preserveAspectRatio="xMidYMid meet">${g}</svg><div class="chart-tip" aria-live="polite">Balken antippen für Details</div></div>`;
}

/** Einmalig pro Container aufrufen: zeigt beim Antippen eines Datenpunktes den Tooltip-Text. */
export function bindChartTips(root) {
  root.addEventListener('click', (e) => {
    const hit = e.target.closest('[data-tip]');
    if (!hit) return;
    const chart = hit.closest('.chart');
    if (!chart) return;
    chart.querySelector('.chart-tip').textContent = hit.getAttribute('data-tip');
    chart.querySelectorAll('.sel').forEach((x) => x.classList.remove('sel'));
    hit.previousElementSibling?.classList.add('sel');
    hit.classList.add('sel');
  });
}
