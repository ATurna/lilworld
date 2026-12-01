/**
 * Map mode controls: mode buttons (keys M/L/P/C/R/U/X), legend, a hover readout, and the World view
 * (key W) and Chronicle (key H) buttons. Plain DOM.
 */
import { MAP_MODES, type LegendItem, type MapMode } from '../render/modes';

export const LABELS: Record<MapMode, { label: string; key: string }> = {
  plain: { label: 'Map', key: 'm' },
  political: { label: 'Political', key: 'l' },
  population: { label: 'Population', key: 'p' },
  culture: { label: 'Culture', key: 'c' },
  religion: { label: 'Religion', key: 'r' },
  unrest: { label: 'Unrest', key: 'u' },
  plague: { label: 'Plague', key: 'x' },
};

/** Keys for the World view and the Chronicle. */
export const WORLD_KEY = 'w';
export const CHRONICLE_KEY = 'h';

export interface ModeControls {
  setLegend(items: readonly LegendItem[]): void;
  setReadout(text: string): void;
}

export function createModeControls(
  root: HTMLElement,
  initial: MapMode,
  onWorld: () => void,
  onChronicle: () => void,
  onChange: (mode: MapMode) => void,
): ModeControls {
  const el = document.createElement('div');
  el.className = 'modes';
  const buttons = document.createElement('div');
  buttons.className = 'modes-buttons';
  buttons.setAttribute('role', 'group');
  buttons.setAttribute('aria-label', 'Map mode');
  const legend = document.createElement('ul');
  legend.className = 'modes-legend';
  const readout = document.createElement('p');
  readout.className = 'modes-readout';
  el.append(buttons, legend, readout);
  root.appendChild(el);

  let mode = initial;
  const byMode = new Map<MapMode, HTMLButtonElement>();
  const select = (next: MapMode): void => {
    mode = next;
    for (const [m, b] of byMode) b.setAttribute('aria-pressed', String(m === mode));
    onChange(mode);
  };
  for (const m of MAP_MODES) {
    const b = document.createElement('button');
    b.type = 'button';
    b.textContent = LABELS[m].label;
    b.title = `${LABELS[m].label} map (key ${LABELS[m].key.toUpperCase()})`;
    b.addEventListener('click', () => {
      select(m);
    });
    byMode.set(m, b);
    buttons.append(b);
  }
  const worldButton = document.createElement('button');
  worldButton.type = 'button';
  worldButton.className = 'modes-world';
  worldButton.textContent = 'World';
  worldButton.title = 'World demographics (key W)';
  worldButton.addEventListener('click', onWorld);
  const chronicleButton = document.createElement('button');
  chronicleButton.type = 'button';
  chronicleButton.className = 'modes-world';
  chronicleButton.textContent = 'Chronicle';
  chronicleButton.title = 'Chronicle of events (key H)';
  chronicleButton.addEventListener('click', onChronicle);
  buttons.append(worldButton, chronicleButton);
  window.addEventListener('keydown', (e) => {
    if (e.ctrlKey || e.metaKey || e.altKey) return;
    if (e.key.toLowerCase() === WORLD_KEY) {
      onWorld();
      return;
    }
    if (e.key.toLowerCase() === CHRONICLE_KEY) {
      onChronicle();
      return;
    }
    const m = MAP_MODES.find((x) => LABELS[x].key === e.key.toLowerCase());
    if (m) select(m);
  });
  for (const [m, b] of byMode) b.setAttribute('aria-pressed', String(m === mode));

  return {
    setLegend(items) {
      legend.replaceChildren(
        ...items.map((item) => {
          const li = document.createElement('li');
          if (item.sub) li.className = 'modes-sub';
          const swatch = document.createElement('span');
          swatch.className = 'modes-swatch';
          swatch.style.background = `#${item.color.toString(16).padStart(6, '0')}`;
          li.append(swatch, item.label);
          return li;
        }),
      );
      legend.hidden = items.length === 0;
    },
    setReadout(text) {
      readout.textContent = text;
    },
  };
}
