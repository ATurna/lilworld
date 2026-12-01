/** Province side panel: plain DOM, reads only. Population rows expand to explain their change (D14). */
import type { ProvinceAsset } from '../render/map';
import { formatDate } from '../sim/calendar';
import { lineChart } from './chart';
import {
  formatChange,
  formatPeople,
  formatTechs,
  formatUnrest,
  type RegionRow,
  type RegionSummary,
} from './region';

/** Panel text for a province (pure, testable without a DOM). */
export function provinceSummary(
  p: ProvinceAsset,
  owner?: string,
): { title: string; subtitle: string } {
  const also = p.otherCountries?.length ? `, incl. ${p.otherCountries.join(', ')}` : '';
  const ruled = owner ? ` · ${owner}` : '';
  return { title: p.name, subtitle: `${p.country} (modern${also})${ruled}` };
}

export interface PanelHeading {
  title: string;
  subtitle: string;
}

export interface Panel {
  /**
   * Opens the panel for a province (provinceSummary) or the world view; `intro` (the era summary's
   * buttons and nations) stays above the numbers across updates.
   */
  show(heading: PanelHeading, region: RegionSummary, intro?: HTMLElement): void;
  /** Shows other content (the chronicle) in the panel; `update` leaves it alone. */
  showView(heading: PanelHeading, content: HTMLElement): void;
  /** Refreshes the numbers of the open province, keeping expanded rows open. */
  update(region: RegionSummary): void;
  hide(): void;
}

export function createPanel(root: HTMLElement, onClose: () => void): Panel {
  const el = document.createElement('aside');
  el.className = 'panel';
  el.hidden = true;
  const close = document.createElement('button');
  close.className = 'panel-close';
  close.type = 'button';
  close.setAttribute('aria-label', 'Close');
  close.textContent = '×';
  const title = document.createElement('h2');
  const subtitle = document.createElement('p');
  subtitle.className = 'panel-subtitle';
  const body = document.createElement('div');
  body.className = 'panel-body';
  el.append(close, title, subtitle, body);
  root.appendChild(el);

  // Rows the user expanded, by section and ledger key, kept across monthly refreshes.
  const open = new Set<string>();
  let days: readonly number[] = [];
  const chart = (series: readonly number[]): HTMLElement =>
    lineChart(series, (i) => formatDate(days[i] ?? 0), formatPeople);
  const rowEl = (section: string, r: RegionRow): HTMLElement => {
    const details = document.createElement('details');
    details.className = 'region-row';
    const id = `${section}:${String(r.key)}`;
    details.open = open.has(id);
    details.addEventListener('toggle', () => {
      if (details.open) open.add(id);
      else open.delete(id);
    });
    const summary = document.createElement('summary');
    if (r.color) {
      const swatch = document.createElement('span');
      swatch.className = 'region-swatch';
      swatch.style.background = r.color;
      summary.append(swatch);
    }
    const name = document.createElement('span');
    name.className = 'region-name';
    name.textContent = r.name;
    const people = document.createElement('span');
    people.className = 'region-people';
    people.textContent = formatPeople(r.people);
    const change = document.createElement('span');
    change.className = 'region-change';
    change.textContent = formatChange(r.yearly);
    summary.append(name, people, change);
    const why = document.createElement('p');
    why.className = 'region-why';
    why.textContent = r.causes.length
      ? r.causes.map((c) => `${c.name} ${formatChange(c.yearly).replace('/yr', '')}`).join(' · ')
      : 'No change recorded yet (updates monthly).';
    details.append(summary, why);
    // The total's chart stays visible below it; a culture's chart shows when its row is open.
    if (r.series && section !== 'total') details.append(chart(r.series));
    return details;
  };
  const section = (
    heading: string,
    key: string,
    rows: RegionRow[],
    others?: RegionRow[],
  ): HTMLElement => {
    const sec = document.createElement('section');
    const h = document.createElement('h3');
    h.textContent = heading;
    sec.append(h, ...rows.map((r) => rowEl(key, r)));
    if (others?.length) {
      // The smaller rows sit behind one toggle; like a row, it stays open across refreshes.
      const more = document.createElement('details');
      more.className = 'region-more';
      const id = `${key}:more`;
      more.open = open.has(id);
      more.addEventListener('toggle', () => {
        if (more.open) open.add(id);
        else open.delete(id);
      });
      let people = 0;
      for (const r of others) people += r.people;
      const label = document.createElement('summary');
      label.textContent = `+ ${String(others.length)} smaller, ${formatPeople(people)} people`;
      more.append(label, ...others.map((r) => rowEl(key, r)));
      sec.append(more);
    }
    return sec;
  };
  let intro: HTMLElement | undefined;
  const lead = (): HTMLElement[] => (intro ? [intro] : []);
  const render = (region: RegionSummary): void => {
    days = region.days;
    if (region.total.people < 0.5) {
      const empty = document.createElement('p');
      empty.className = 'region-why';
      empty.textContent = 'Uninhabited.';
      body.replaceChildren(...lead(), empty);
      return;
    }
    const econ = document.createElement('p');
    econ.className = 'region-why region-economy';
    if (region.economy) {
      const pct = (x: number): string => `${String(Math.round(x * 100))}%`;
      econ.textContent = `Harvest ${pct(region.economy.harvest)} · food ${pct(region.economy.food)} of need · goods ${pct(region.economy.goods)} · tax ${pct(region.economy.tax)}${region.economy.relief >= 0.005 ? ` · relief ${pct(region.economy.relief)}` : ''}`;
    }
    const unrest = document.createElement('p');
    unrest.className = 'region-why region-economy';
    if (region.unrest) unrest.textContent = formatUnrest(region.unrest);
    const techs = document.createElement('p');
    techs.className = 'region-why region-economy';
    if (region.techs) techs.textContent = formatTechs(region.techs);
    const works = document.createElement('p');
    works.className = 'region-why region-economy';
    if (region.works) works.textContent = region.works;
    const god = document.createElement('p');
    god.className = 'region-why region-economy';
    if (region.god) god.textContent = region.god;
    body.replaceChildren(
      ...lead(),
      rowEl('total', region.total),
      ...(region.economy ? [econ] : []),
      ...(region.unrest ? [unrest] : []),
      ...(region.techs ? [techs] : []),
      ...(region.works ? [works] : []),
      ...(region.god ? [god] : []),
      chart(region.total.series ?? []),
      section('Cultures', 'culture', region.cultures, region.otherCultures),
      section('Religions', 'religion', region.religions),
      section('Jobs', 'job', region.jobs),
    );
  };

  let custom = false;
  const panel: Panel = {
    show(heading, region, introEl) {
      title.textContent = heading.title;
      subtitle.textContent = heading.subtitle;
      open.clear();
      custom = false;
      intro = introEl;
      render(region);
      el.hidden = false;
    },
    showView(heading, content) {
      title.textContent = heading.title;
      subtitle.textContent = heading.subtitle;
      custom = true;
      body.replaceChildren(content);
      el.hidden = false;
    },
    update(region) {
      if (!el.hidden && !custom) render(region);
    },
    hide() {
      el.hidden = true;
    },
  };
  close.addEventListener('click', onClose);
  window.addEventListener('keydown', (e) => {
    if (e.key === 'Escape' && !el.hidden) onClose();
  });
  return panel;
}
