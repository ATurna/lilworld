/**
 * Small line chart for population over time (D14, D25): plain SVG, no chart library. One series,
 * so no legend (the heading names it); 2px line, recessive axis labels, hover crosshair + readout.
 */

const W = 260;
const H = 72;
const PAD_TOP = 6;
const PAD_BOTTOM = 4;

export interface ChartScale {
  min: number;
  max: number;
}

/** Y range: the data's min..max with a little headroom (a flat series gets ±1). */
export function chartScale(values: readonly number[]): ChartScale {
  let min = Infinity;
  let max = -Infinity;
  for (const v of values) {
    if (v < min) min = v;
    if (v > max) max = v;
  }
  if (!Number.isFinite(min)) return { min: 0, max: 1 };
  if (max - min < 1) return { min: Math.max(0, min - 1), max: max + 1 };
  const pad = (max - min) * 0.08;
  return { min: Math.max(0, min - pad), max: max + pad };
}

/** x, y of sample i in chart pixels. */
export function chartPoint(
  i: number,
  count: number,
  value: number,
  s: ChartScale,
): [number, number] {
  const x = count <= 1 ? W : (i / (count - 1)) * W;
  const y = PAD_TOP + (1 - (value - s.min) / (s.max - s.min)) * (H - PAD_TOP - PAD_BOTTOM);
  return [x, y];
}

/** SVG path for the series. */
export function linePath(values: readonly number[], s: ChartScale): string {
  const parts: string[] = [];
  values.forEach((v, i) => {
    const [x, y] = chartPoint(i, values.length, v, s);
    parts.push(`${i === 0 ? 'M' : 'L'}${x.toFixed(1)},${y.toFixed(1)}`);
  });
  return parts.join('');
}

const SVG = 'http://www.w3.org/2000/svg';

function svgEl<K extends keyof SVGElementTagNameMap>(
  tag: K,
  attrs: Record<string, string>,
): SVGElementTagNameMap[K] {
  const el = document.createElementNS(SVG, tag);
  for (const [k, v] of Object.entries(attrs)) el.setAttribute(k, v);
  return el;
}

/**
 * A chart element for `values` (one per sample). `label(i)` names sample i (its date) and
 * `format(v)` a value, for the hover readout and axis labels.
 */
export function lineChart(
  values: readonly number[],
  label: (i: number) => string,
  format: (v: number) => string,
): HTMLElement {
  const wrap = document.createElement('figure');
  wrap.className = 'chart';
  if (values.length < 2) {
    const note = document.createElement('figcaption');
    note.className = 'chart-empty';
    note.textContent = 'History builds up yearly.';
    wrap.append(note);
    return wrap;
  }
  const s = chartScale(values);
  const svg = svgEl('svg', { viewBox: `0 0 ${String(W)} ${String(H)}`, role: 'img' });
  svg.setAttribute(
    'aria-label',
    `From ${format(values[0] ?? 0)} to ${format(values[values.length - 1] ?? 0)}`,
  );
  const line = svgEl('path', { d: linePath(values, s), class: 'chart-line' });
  const cross = svgEl('line', { x1: '0', x2: '0', y1: '0', y2: String(H), class: 'chart-cross' });
  const dot = svgEl('circle', { r: '4', class: 'chart-dot' });
  cross.style.display = dot.style.display = 'none';
  svg.append(line, cross, dot);

  const axis = document.createElement('div');
  axis.className = 'chart-axis';
  const lo = document.createElement('span');
  lo.textContent = label(0);
  const hi = document.createElement('span');
  hi.textContent = label(values.length - 1);
  axis.append(lo, hi);
  const readout = document.createElement('figcaption');
  readout.className = 'chart-readout';
  const rest = `${format(s.min)} – ${format(s.max)}`;
  readout.textContent = rest;

  svg.addEventListener('pointermove', (e) => {
    const rect = svg.getBoundingClientRect();
    const t = Math.min(1, Math.max(0, (e.clientX - rect.left) / rect.width));
    const i = Math.round(t * (values.length - 1));
    const [x, y] = chartPoint(i, values.length, values[i] ?? 0, s);
    cross.setAttribute('x1', String(x));
    cross.setAttribute('x2', String(x));
    dot.setAttribute('cx', String(x));
    dot.setAttribute('cy', String(y));
    cross.style.display = dot.style.display = '';
    readout.textContent = `${label(i)}: ${format(values[i] ?? 0)}`;
  });
  svg.addEventListener('pointerleave', () => {
    cross.style.display = dot.style.display = 'none';
    readout.textContent = rest;
  });
  wrap.append(svg, axis, readout);
  return wrap;
}
