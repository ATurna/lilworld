/** Province side panel: plain DOM, reads only. */
import type { ProvinceAsset } from '../render/map';

/** Panel text for a province (pure, testable without a DOM). */
export function provinceSummary(p: ProvinceAsset): { title: string; subtitle: string } {
  const also = p.otherCountries?.length ? `, incl. ${p.otherCountries.join(', ')}` : '';
  return { title: p.name, subtitle: `${p.country} (modern${also})` };
}

export interface Panel {
  show(province: ProvinceAsset): void;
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
  el.append(close, title, subtitle);
  root.appendChild(el);

  const panel: Panel = {
    show(province) {
      const s = provinceSummary(province);
      title.textContent = s.title;
      subtitle.textContent = s.subtitle;
      el.hidden = false;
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
