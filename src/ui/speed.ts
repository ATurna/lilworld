/** Time controls: pause/play, speeds 1–5, current day. Plain DOM; changes only the clock. */
import { MAX_SPEED, setSpeed, type Clock } from './clock';

export interface SpeedControls {
  /** Updates the date readout. */
  setDate(text: string): void;
  /** Re-reads the clock (after it was changed elsewhere, e.g. paused on load). */
  refresh(): void;
}

export function createSpeedControls(root: HTMLElement, clock: Clock): SpeedControls {
  const el = document.createElement('div');
  el.className = 'speed';
  const play = document.createElement('button');
  play.type = 'button';
  play.className = 'speed-play';
  const speeds: HTMLButtonElement[] = [];
  const buttons = document.createElement('div');
  buttons.className = 'speed-levels';
  for (let s = 1; s <= MAX_SPEED; s++) {
    const b = document.createElement('button');
    b.type = 'button';
    b.textContent = s === MAX_SPEED ? 'max' : String(s);
    b.title = `Speed ${String(s)} (key ${String(s)})`;
    b.addEventListener('click', () => {
      setSpeed(clock, s);
      refresh();
    });
    speeds.push(b);
    buttons.append(b);
  }
  const date = document.createElement('span');
  date.className = 'speed-date';
  el.append(play, buttons, date);
  root.appendChild(el);

  const refresh = (): void => {
    play.textContent = clock.paused ? '▶' : '⏸';
    play.title = clock.paused ? 'Play (Space)' : 'Pause (Space)';
    play.setAttribute('aria-label', clock.paused ? 'Play' : 'Pause');
    speeds.forEach((b, i) => {
      b.setAttribute('aria-pressed', String(i + 1 === clock.speed));
    });
  };
  const toggle = (): void => {
    clock.paused = !clock.paused;
    refresh();
  };
  play.addEventListener('click', toggle);
  window.addEventListener('keydown', (e) => {
    if (e.ctrlKey || e.metaKey || e.altKey) return;
    if (e.code === 'Space') {
      e.preventDefault();
      toggle();
    } else if (/^[1-5]$/.test(e.key)) {
      setSpeed(clock, Number(e.key));
      refresh();
    }
  });
  refresh();
  return {
    setDate(text) {
      date.textContent = text;
    },
    refresh,
  };
}
