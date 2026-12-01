/**
 * Help overlay (D41): what Worldglass is and every control. Opens by itself on a first visit, then
 * from the "?" button or key. While open it swallows other keys so nothing acts behind it. Plain DOM.
 */
import { MAP_MODES } from '../render/modes';
import { formatDate } from '../sim/calendar';
import { TOOLS } from './godtools';
import { CHRONICLE_KEY, LABELS, WORLD_KEY } from './modes';
import { PERF_KEY_LABEL } from './perf';

export const SEEN_KEY = 'worldglass.helpSeen';
export const HELP_KEY = '?';

export interface HelpLine {
  /** Keys or mouse actions, as shown; empty for plain text. */
  keys: string[];
  text: string;
}

export interface HelpSection {
  title: string;
  lines: HelpLine[];
}

const upper = (k: string): string => k.toUpperCase();

/** Overlay content (pure, testable without a DOM); key lists come from the controls themselves. */
export function helpSections(): HelpSection[] {
  return [
    {
      title: 'What is this?',
      lines: [
        {
          keys: [],
          text: `A world of invented peoples on the real map, from ${formatDate(0)}. Farmers, herders, priests and warriors grow, starve, migrate, convert and revolt; city-states rise and fall. You do not rule anyone: you watch, and now and then you meddle.`,
        },
      ],
    },
    {
      title: 'Time',
      lines: [
        { keys: ['Space'], text: 'pause / play (the world starts paused)' },
        { keys: ['1–5'], text: 'speed (5 is as fast as your machine allows)' },
      ],
    },
    {
      title: 'Map',
      lines: [
        { keys: ['Drag', 'Wheel'], text: 'pan and zoom' },
        { keys: ['Click'], text: 'a province: its people, nation and history' },
        {
          keys: MAP_MODES.map((m) => upper(LABELS[m].key)),
          text: `map modes: ${MAP_MODES.map((m) => LABELS[m].label).join(', ')}`,
        },
      ],
    },
    {
      title: 'Panels',
      lines: [
        { keys: [upper(WORLD_KEY)], text: 'World: demographics of everyone alive' },
        { keys: [upper(CHRONICLE_KEY)], text: 'Chronicle: wars, revolts, famines and more' },
        { keys: ['Esc'], text: 'close the side panel' },
      ],
    },
    {
      title: 'Meddle (god tools)',
      lines: [
        ...TOOLS.map((t) => ({ keys: [upper(t.key)], text: `${t.label}: ${t.help}` })),
        {
          keys: [],
          text: 'Press a tool’s key or button, then click provinces. It stays armed until Esc or its button again. Each act is written in the chronicle.',
        },
      ],
    },
    {
      title: 'Save',
      lines: [
        {
          keys: [],
          text: 'Save / Load use a file; Quick save / Quick load keep one save in this browser.',
        },
        { keys: [HELP_KEY], text: 'show this help again' },
        { keys: [PERF_KEY_LABEL], text: 'debug readout: frame rate and sim speed' },
      ],
    },
  ];
}

function seen(): boolean {
  try {
    return localStorage.getItem(SEEN_KEY) !== null;
  } catch {
    return false;
  }
}

function markSeen(): void {
  try {
    localStorage.setItem(SEEN_KEY, '1');
  } catch {
    // Private mode or storage full: the overlay just shows again next visit.
  }
}

/** Create before other controls: its capture listener must run first to swallow their keys. */
export function createHelp(root: HTMLElement): void {
  const backdrop = document.createElement('div');
  backdrop.className = 'help-backdrop';
  backdrop.hidden = true;
  const dialog = document.createElement('div');
  dialog.className = 'help';
  dialog.setAttribute('role', 'dialog');
  dialog.setAttribute('aria-modal', 'true');
  dialog.setAttribute('aria-labelledby', 'help-title');
  const title = document.createElement('h2');
  title.id = 'help-title';
  title.textContent = 'Worldglass';
  const close = document.createElement('button');
  close.type = 'button';
  close.className = 'panel-close';
  close.textContent = '×';
  close.setAttribute('aria-label', 'Close help');
  const body = document.createElement('div');
  body.className = 'help-body';
  dialog.append(title, close, body);
  for (const s of helpSections()) {
    const section = document.createElement('section');
    const h = document.createElement('h3');
    h.textContent = s.title;
    const list = document.createElement('dl');
    for (const line of s.lines) {
      const dt = document.createElement('dt');
      for (const k of line.keys) {
        const kbd = document.createElement('kbd');
        kbd.textContent = k;
        dt.append(kbd);
      }
      const dd = document.createElement('dd');
      dd.textContent = line.text;
      list.append(dt, dd);
    }
    section.append(h, list);
    body.append(section);
  }
  const start = document.createElement('button');
  start.type = 'button';
  start.className = 'help-start';
  start.textContent = 'Start watching';
  dialog.append(start);
  backdrop.append(dialog);

  const open = document.createElement('button');
  open.type = 'button';
  open.className = 'help-open';
  open.textContent = '?';
  open.title = 'Help (key ?)';
  open.setAttribute('aria-label', 'Help');
  root.append(open, backdrop);

  const show = (): void => {
    backdrop.hidden = false;
    start.focus();
  };
  const hide = (): void => {
    backdrop.hidden = true;
    markSeen();
    open.focus();
  };
  open.addEventListener('click', show);
  close.addEventListener('click', hide);
  start.addEventListener('click', hide);
  backdrop.addEventListener('click', (e) => {
    if (e.target === backdrop) hide();
  });
  window.addEventListener(
    'keydown',
    (e) => {
      if (backdrop.hidden) {
        if (e.key === HELP_KEY && !e.ctrlKey && !e.metaKey && !e.altKey) show();
        return;
      }
      if (e.key === 'Escape' || e.key === HELP_KEY) hide();
      // Tab/Enter still reach the dialog's buttons; nothing else acts behind the overlay.
      if (e.key !== 'Tab' && e.key !== 'Enter') {
        e.stopImmediatePropagation();
        if (e.key === ' ') e.preventDefault();
      }
    },
    { capture: true },
  );
  if (!seen()) show();
}
