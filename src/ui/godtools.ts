/**
 * God tools toolbar (DESIGN §10, D39): one button per command, keys F/B/D/E/I. A tool stays armed
 * until Esc or its button is pressed again; while armed, map clicks use it. Plain DOM.
 */
import type { Command } from '../sim/commands';

type Tool = Command['type'];

export const TOOLS: readonly { type: Tool; label: string; key: string; help: string }[] = [
  { type: 'famine', label: 'Famine', key: 'f', help: 'the harvest fails for a year' },
  { type: 'bumper', label: 'Bumper harvest', key: 'b', help: 'the harvest swells for a year' },
  { type: 'plague', label: 'Plague', key: 'd', help: 'kills for months and spreads to neighbours' },
  {
    type: 'migrationWave',
    label: 'Migration wave',
    key: 'e',
    help: 'many leave for neighbours at once',
  },
  {
    type: 'inciteRevolt',
    label: 'Incite revolt',
    key: 'i',
    help: 'the people rise against their rulers',
  },
];

export interface GodTools {
  /** The armed tool, or undefined. */
  readonly armed: Tool | undefined;
}

export function createGodTools(
  root: HTMLElement,
  onArm: (tool: Tool | undefined) => void,
): GodTools {
  const el = document.createElement('div');
  el.className = 'godtools';
  el.setAttribute('role', 'group');
  el.setAttribute('aria-label', 'God tools');
  root.appendChild(el);

  let armed: Tool | undefined;
  const buttons = new Map<Tool, HTMLButtonElement>();
  const arm = (tool: Tool | undefined): void => {
    armed = tool;
    for (const [t, b] of buttons) b.setAttribute('aria-pressed', String(t === armed));
    onArm(armed);
  };
  for (const t of TOOLS) {
    const b = document.createElement('button');
    b.type = 'button';
    b.textContent = t.label;
    b.title = `${t.label}: ${t.help}. Click a province (key ${t.key.toUpperCase()}, Esc to stop)`;
    b.setAttribute('aria-pressed', 'false');
    b.addEventListener('click', () => {
      arm(armed === t.type ? undefined : t.type);
    });
    buttons.set(t.type, b);
    el.append(b);
  }
  // Capture phase, so Esc while armed only disarms and doesn't also close the side panel.
  window.addEventListener(
    'keydown',
    (e) => {
      if (e.ctrlKey || e.metaKey || e.altKey) return;
      if (e.key === 'Escape') {
        if (armed === undefined) return;
        e.stopImmediatePropagation();
        arm(undefined);
        return;
      }
      const t = TOOLS.find((x) => x.key === e.key.toLowerCase());
      if (t) arm(armed === t.type ? undefined : t.type);
    },
    { capture: true },
  );

  return {
    get armed() {
      return armed;
    },
  };
}
