/**
 * Chronicle view (DESIGN §9, D33): type checkboxes, a nation filter (set by clicking a nation, or
 * the selected province's owner when opened) and the entries, newest first. Plain DOM; shown in the
 * side panel.
 */
import type { MapData } from '../sim/map';
import { NO_OWNER, type SimState } from '../sim/state';
import { formatDate } from '../sim/calendar';
import {
  CHRONICLE_TYPE_NAMES,
  CHRONICLE_TYPES,
  chronicleEntries,
  type ChronicleLine,
  type ChronicleType,
} from './chronicle';

/** Entries rendered at first; "Show more" adds this many again. */
const PAGE = 300;

export interface ChronicleView {
  element: HTMLElement;
  /** Re-reads the events (monthly while open). */
  update(state: SimState, map: MapData): void;
  /** Sets the nation filter (NO_OWNER = all) and shows the first page. */
  setPolity(polity: number): void;
}

export function createChronicleView(
  onProvince: (province: number) => void,
  techNames: readonly string[],
): ChronicleView {
  const element = document.createElement('div');
  element.className = 'chronicle';
  const types = new Set<ChronicleType>(CHRONICLE_TYPES);
  let polity = NO_OWNER;
  let shown = PAGE;
  let last: { state: SimState; map: MapData } | undefined;

  const filters = document.createElement('div');
  filters.className = 'chronicle-filters';
  for (const t of CHRONICLE_TYPES) {
    const label = document.createElement('label');
    const box = document.createElement('input');
    box.type = 'checkbox';
    box.checked = true;
    box.addEventListener('change', () => {
      if (box.checked) types.add(t);
      else types.delete(t);
      shown = PAGE;
      render();
    });
    label.append(box, ` ${CHRONICLE_TYPE_NAMES[t]}`);
    filters.append(label);
  }
  const nation = document.createElement('p');
  nation.className = 'chronicle-nation region-why';
  const list = document.createElement('ol');
  list.className = 'chronicle-list';
  const more = document.createElement('button');
  more.type = 'button';
  more.className = 'chronicle-more';
  more.textContent = 'Show more';
  more.addEventListener('click', () => {
    shown += PAGE;
    render();
  });
  element.append(filters, nation, list, more);

  const setPolity = (p: number): void => {
    polity = p;
    shown = PAGE;
    render();
  };
  const lineEl = (line: ChronicleLine, tag: 'span' | 'li'): HTMLElement => {
    const el = document.createElement(tag);
    const date = document.createElement('span');
    date.className = 'chronicle-date';
    date.textContent = formatDate(line.day);
    el.append(date, ' ');
    for (const part of line.parts) {
      if (typeof part === 'string') {
        el.append(part);
        continue;
      }
      const link = document.createElement('button');
      link.type = 'button';
      link.className = 'chronicle-link';
      link.textContent = part.text;
      if ('province' in part) {
        link.title = 'Show on map';
        link.addEventListener('click', () => {
          onProvince(part.province);
        });
      } else {
        link.title = 'Only this nation';
        link.addEventListener('click', () => {
          setPolity(part.polity);
        });
      }
      el.append(link);
    }
    return el;
  };
  function render(): void {
    if (!last) return;
    const { state, map } = last;
    nation.replaceChildren();
    if (polity !== NO_OWNER) {
      const clear = document.createElement('button');
      clear.type = 'button';
      clear.className = 'chronicle-link';
      clear.textContent = 'show all';
      clear.addEventListener('click', () => {
        setPolity(NO_OWNER);
      });
      nation.append(`Only ${state.polities.name[polity] ?? '?'} · `, clear);
    }
    nation.hidden = polity === NO_OWNER;
    const entries = chronicleEntries(state, map, { types, polity }, techNames);
    list.replaceChildren(
      ...entries.slice(0, shown).map((e) => {
        if (e.details.length === 0) return lineEl(e, 'li');
        const li = document.createElement('li');
        const details = document.createElement('details');
        const summary = document.createElement('summary');
        summary.append(lineEl(e, 'span'));
        const sub = document.createElement('ol');
        sub.append(...e.details.map((d) => lineEl(d, 'li')));
        details.append(summary, sub);
        li.append(details);
        return li;
      }),
    );
    if (entries.length === 0) {
      const none = document.createElement('li');
      none.className = 'region-why';
      none.textContent = 'Nothing recorded yet.';
      list.append(none);
    }
    more.hidden = entries.length <= shown;
  }

  return {
    element,
    update(state, map) {
      last = { state, map };
      render();
    },
    setPolity,
  };
}
