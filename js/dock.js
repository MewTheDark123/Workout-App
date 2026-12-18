// Globale Timer-Anzeige (über der Navigationsleiste, auf allen Seiten sichtbar)

import * as ctl from './workout-ctl.js';
import { fmtClock, esc, parseDuration } from './utils.js';
import { icon, promptDialog, toast } from './ui.js';

const dock = () => document.getElementById('timer-dock');
let built = false;

function build() {
  const el = dock();
  el.innerHTML = `
    <div class="dock-bar"><i></i></div>
    <div class="dock-main">
      <div class="dock-info">
        <span class="dock-label"></span>
        <button class="dock-time" data-d="edit" aria-label="Zeit festlegen">0:00</button>
      </div>
      <div class="dock-btns">
        <button class="dbtn" data-d="minus" aria-label="15 Sekunden weniger">−15</button>
        <button class="dbtn play" data-d="toggle" aria-label="Pausieren oder fortsetzen"></button>
        <button class="dbtn" data-d="plus" aria-label="15 Sekunden mehr">+15</button>
        <button class="dbtn skip" data-d="skip" aria-label="Timer überspringen">${icon('skip')}</button>
      </div>
    </div>`;
  el.addEventListener('click', async (e) => {
    const b = e.target.closest('[data-d]');
    if (!b) return;
    const a = b.dataset.d;
    if (a === 'minus') ctl.timerAdjust(-15);
    else if (a === 'plus') ctl.timerAdjust(ctl.timer.s?.done ? 30 : 15);
    else if (a === 'toggle') ctl.timerToggle();
    else if (a === 'skip') ctl.timerSkip();
    else if (a === 'ok') ctl.dismissTimer();
    else if (a === 'edit') {
      if (!ctl.timer.s || ctl.timer.s.done) return;
      const v = await promptDialog({
        title: 'Restzeit festlegen', label: 'Sekunden oder m:ss (z. B. 90 oder 1:30)',
        value: String(ctl.timer.remainingSec), inputmode: 'numeric', confirmLabel: 'Übernehmen',
        validate: (x) => { const n = parseDuration(x); return Number.isNaN(n) || n === null || n < 1 || n > 3600 ? 'Bitte 1 bis 3600 Sekunden eingeben.' : null; },
      });
      if (v !== null) { ctl.timerSet(parseDuration(v)); toast('Timer angepasst'); }
    }
  });
  built = true;
}

export function update() {
  const el = dock();
  const t = ctl.timer;
  if (!t.active) {
    el.hidden = true;
    document.body.classList.remove('has-dock');
    return;
  }
  if (!built) build();
  const s = t.s;
  el.hidden = false;
  document.body.classList.add('has-dock');
  el.classList.toggle('done', s.done);
  el.classList.toggle('paused', !s.running && !s.done);
  el.querySelector('.dock-label').textContent = s.done
    ? (s.kind === 'rep' ? 'Wiederholungspause vorbei!' : 'Pause vorbei – weiter geht’s!')
    : `${s.label || 'Pause'}${!s.running ? ' · pausiert' : ''}`;
  el.querySelector('.dock-time').textContent = s.done ? '0:00' : fmtClock(t.remainingSec);
  el.querySelector('.dock-bar i').style.width = `${Math.round((s.done ? 1 : t.progress) * 100)}%`;
  const play = el.querySelector('[data-d="toggle"]');
  play.innerHTML = s.running ? icon('pause') : icon('play');
  play.hidden = s.done;
  el.querySelector('[data-d="minus"]').hidden = s.done;
  const skip = el.querySelector('.dbtn.skip');
  skip.innerHTML = s.done ? `${icon('check')}<span>Weiter</span>` : icon('skip');
  skip.dataset.d = s.done ? 'ok' : 'skip';
  skip.setAttribute('aria-label', s.done ? 'Weiter zum nächsten Satz' : 'Timer überspringen');
  el.querySelector('[data-d="plus"]').textContent = s.done ? '+30 s' : '+15';
}

export function initDock() {
  ctl.on((type) => { if (type === 'timer' || type === 'timerTick' || type === 'change' || type === 'tick') update(); });
  update();
}
