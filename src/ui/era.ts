/**
 * 3000 BCE era summary (DESIGN Setting, D5, D36): the game pauses and the side panel shows the
 * biggest nations, a link to the chronicle and the world demographics view (D26).
 */
import { NO_OWNER, type SimState } from '../sim/state';
import { formatPeople } from './region';

/** Nations listed in the summary. */
export const ERA_TOP_NATIONS = 10;

export interface NationRow {
  polity: number;
  name: string;
  people: number;
  provinces: number;
  capital: number;
}

/** Nations that own land, by people living in their provinces, biggest first (ties by id). */
export function topNations(state: SimState, n = ERA_TOP_NATIONS): NationRow[] {
  const count = state.polities.name.length;
  const people = new Float64Array(count);
  const provinces = new Int32Array(count);
  const owners = state.provinces.ownerId;
  for (let p = 0; p < owners.length; p++) {
    const o = owners[p] ?? NO_OWNER;
    if (o !== NO_OWNER) provinces[o] = (provinces[o] ?? 0) + 1;
  }
  const pops = state.pops;
  for (let id = 0; id < pops.length; id++) {
    if (pops.alive[id] !== 1) continue;
    const o = owners[pops.province[id] ?? 0] ?? NO_OWNER;
    if (o !== NO_OWNER) people[o] = (people[o] ?? 0) + (pops.size[id] ?? 0);
  }
  const rows: NationRow[] = [];
  for (let i = 0; i < count; i++) {
    if ((provinces[i] ?? 0) === 0) continue;
    rows.push({
      polity: i,
      name: state.polities.name[i] ?? '?',
      people: people[i] ?? 0,
      provinces: provinces[i] ?? 0,
      capital: state.polities.capital[i] ?? 0,
    });
  }
  rows.sort((a, b) => b.people - a.people || a.polity - b.polity);
  return rows.slice(0, n);
}

export interface EraActions {
  onContinue: () => void;
  onStop: () => void;
  onChronicle: () => void;
  /** Selects a province on the map (a nation's capital). */
  onProvince: (province: number) => void;
}

/** The part of the summary above the world view: buttons and the nations table. */
export function eraIntro(
  nations: readonly NationRow[],
  provinceName: (id: number) => string,
  actions: EraActions,
): HTMLElement {
  const el = document.createElement('div');
  el.className = 'era';
  const button = (text: string, cls: string, onClick: () => void): HTMLButtonElement => {
    const b = document.createElement('button');
    b.type = 'button';
    b.className = cls;
    b.textContent = text;
    b.addEventListener('click', onClick);
    return b;
  };
  const buttons = document.createElement('div');
  buttons.className = 'era-buttons';
  buttons.append(
    button('Continue', 'era-continue', actions.onContinue),
    button('Stop', 'era-stop', actions.onStop),
    button('Open chronicle', 'era-chronicle', actions.onChronicle),
  );
  const note = document.createElement('p');
  note.className = 'region-why';
  note.textContent =
    'Five centuries have passed. Continue to keep the world running, or stop here (the game stays paused; you can still play on later).';

  const h = document.createElement('h3');
  h.textContent = 'Biggest nations';
  const table = document.createElement('table');
  table.className = 'era-nations';
  const head = document.createElement('tr');
  for (const t of ['Nation', 'People', 'Provinces', 'Capital']) {
    const th = document.createElement('th');
    th.textContent = t;
    head.append(th);
  }
  table.append(head);
  for (const n of nations) {
    const tr = document.createElement('tr');
    const cell = (text: string): HTMLTableCellElement => {
      const td = document.createElement('td');
      td.textContent = text;
      return td;
    };
    const capital = document.createElement('td');
    capital.append(
      button(provinceName(n.capital), 'chronicle-link', () => {
        actions.onProvince(n.capital);
      }),
    );
    tr.append(cell(n.name), cell(formatPeople(n.people)), cell(String(n.provinces)), capital);
    table.append(tr);
  }
  const world = document.createElement('h3');
  world.textContent = 'World';
  el.append(buttons, note, h, nations.length ? table : plainNote('No nations remain.'), world);
  return el;
}

function plainNote(text: string): HTMLElement {
  const p = document.createElement('p');
  p.className = 'region-why';
  p.textContent = text;
  return p;
}
