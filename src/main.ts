import './ui/style.css';
import { Application } from 'pixi.js';
import {
  clampPan,
  fitCamera,
  screenToLonLat,
  zoomAt,
  type Camera,
  type ZoomLimits,
} from './render/camera';
import { buildMapView, loadMapAsset, TINT } from './render/map';
import {
  lighten,
  modeColors,
  modeLegend,
  modeReadout,
  ownerLabel,
  type MapMode,
  provinceUnrest,
} from './render/modes';
import { buildPickIndex, pick } from './render/picking';
import { dateOf, ERA_END_DAY, formatDate } from './sim/calendar';
import { loadContent } from './sim/content';
import { issueCommand } from './sim/commands';
import { resetHistory } from './sim/history';
import { resetLedger } from './sim/ledger';
import { parseMap } from './sim/map';
import { deserializeState, serializeState } from './sim/save';
import { foundPolities } from './sim/polities';
import { populate } from './sim/setup';
import { createSystems } from './sim/systems';
import { createState, NO_OWNER } from './sim/state';
import { UNREST_PARTS } from './sim/systems/context';
import { godHarvestFactor } from './sim/systems/harvest';
import { tick } from './sim/tick';
import { createChronicleView } from './ui/chronicleView';
import { createClock, runFrame } from './ui/clock';
import { createGodTools } from './ui/godtools';
import { createHelp, SEEN_KEY } from './ui/help';
import { eraIntro, topNations } from './ui/era';
import { createModeControls } from './ui/modes';
import { createPanel, provinceSummary } from './ui/panel';
import { regionSummary } from './ui/region';
import { worldSummary } from './ui/world';
import { createSaveLoadControls, QUICK_SAVE_KEY } from './ui/saveload';
import { migrateKey } from './ui/storage';
import { createPerfReadout } from './ui/perf';
import { createSpeedControls } from './ui/speed';

const SEA = 0x1d3557;
const MAX_ZOOM = 40; // × the whole-map scale
const PAN_MARGIN = 80; // px of map that must stay on screen
const CLICK_SLOP = 5; // px a pointer may move and still count as a click, not a drag
const SEED = 3500;
const FLASH_MS = 900; // how long a god tool's target stays highlighted
const FLASH = 0xffffff; // fixed until world setup lets the player choose (M3+)

async function start(root: HTMLElement): Promise<void> {
  const content = loadContent();
  const app = new Application();
  await app.init({
    resizeTo: window,
    background: SEA,
    antialias: true,
    autoDensity: true,
    resolution: window.devicePixelRatio,
  });
  root.appendChild(app.canvas);
  try {
    migrateKey(localStorage, 'lilworld.helpSeen', SEEN_KEY);
    migrateKey(localStorage, 'lilworld.quicksave', QUICK_SAVE_KEY);
  } catch {
    // Storage unavailable: nothing to migrate.
  }
  createHelp(root); // first, so its key listener runs before every other control's (D41)

  const asset = await loadMapAsset(`${import.meta.env.BASE_URL}map/provinces.json`);
  const map = buildMapView(asset);
  app.stage.addChild(map.container);

  const view = (): { w: number; h: number } => ({ w: app.screen.width, h: app.screen.height });
  const fit = fitCamera(map.bounds, view().w, view().h);
  const cam: Camera = { ...fit };
  const limits: ZoomLimits = { min: fit.scale, max: fit.scale * MAX_ZOOM };

  const apply = (): void => {
    const { w, h } = view();
    clampPan(cam, map.bounds, w, h, PAN_MARGIN);
    map.container.position.set(cam.x, cam.y);
    map.container.scale.set(cam.scale);
  };
  apply();

  // Hover and selection only change one or two tints; geometry is never rebuilt.
  const index = buildPickIndex(asset.provinces);
  let hovered = -1;
  let selected = -1;
  let flashed = -1; // province just hit by a god tool
  // Map mode colours per province; tints change only where a colour changed.
  let mode: MapMode = 'plain';
  const colors = new Uint32Array(asset.provinces.length).fill(TINT.land);
  const nextColors = new Uint32Array(asset.provinces.length);
  const setTint = (id: number): void => {
    const g = map.provinceGraphics[id];
    if (!g) return;
    const base = colors[id] ?? TINT.land;
    if (id === flashed) {
      g.tint = FLASH;
    } else if (mode === 'plain') {
      g.tint = id === selected ? TINT.selected : id === hovered ? TINT.hover : base;
    } else {
      g.tint = id === selected ? lighten(base, 0.55) : id === hovered ? lighten(base, 0.3) : base;
    }
  };
  // Set once the sim exists (below); hover before that shows nothing.
  let showReadout = (): void => {};
  const setHovered = (id: number): void => {
    if (id === hovered) return;
    const prev = hovered;
    hovered = id;
    setTint(prev);
    setTint(id);
    showReadout();
  };
  const select = (id: number): void => {
    const prev = selected;
    selected = id;
    setTint(prev);
    setTint(id);
    const province = asset.provinces[id];
    worldOpen = false;
    chronicleOpen = false;
    if (province) {
      panel.show(provinceSummary(province, ownerLabel(state, content, id)), region(id));
    } else panel.hide();
  };
  // The side panel shows the selected province or, instead, the world view.
  let worldOpen = false;
  let chronicleOpen = false;
  const panel = createPanel(root, () => {
    select(-1);
  });
  const region = (id: number) => {
    const people = economy.people[id] ?? 0;
    const owned = (state.provinces.ownerId[id] ?? NO_OWNER) !== NO_OWNER;
    const parts = economy.unrestParts.subarray(id * UNREST_PARTS, (id + 1) * UNREST_PARTS);
    return regionSummary(
      state,
      content,
      ledger,
      history,
      id,
      {
        harvest: (state.provinces.harvest[id] ?? 1) * godHarvestFactor(state, id),
        food: economy.foodRatio[id] ?? 0,
        goods: economy.goodsRatio[id] ?? 0,
        tax: people > 0 ? (economy.tax[id] ?? 0) / people : 0,
        relief: people > 0 ? (economy.relief[id] ?? 0) / people : 0,
      },
      owned ? { level: provinceUnrest(state, id), parts: Array.from(parts) } : undefined,
    );
  };
  // Clicking a place in the chronicle selects it (and so closes the chronicle).
  const chronicle = createChronicleView(
    (id) => {
      select(id);
    },
    content.tech.techs.map((t) => t.name),
  );
  const openChronicle = (): void => {
    // Opened from a province, it shows that province's nation.
    const owner = selected >= 0 ? (state.provinces.ownerId[selected] ?? NO_OWNER) : NO_OWNER;
    select(-1);
    chronicleOpen = true;
    chronicle.setPolity(owner);
    chronicle.update(state, simMap);
    panel.showView(
      { title: 'Chronicle', subtitle: 'Notable events, newest first' },
      chronicle.element,
    );
  };
  const world = () => worldSummary(state, content, ledger, history, asset.provinces.length);
  const openWorld = (): void => {
    select(-1);
    worldOpen = true;
    panel.show({ title: 'World', subtitle: 'All provinces on the map' }, world());
  };
  // The era summary (D5, D36) is the world view with buttons and the biggest nations above it.
  const openEra = (): void => {
    select(-1);
    worldOpen = true;
    const intro = eraIntro(topNations(state), (id) => asset.provinces[id]?.name ?? '?', {
      onContinue: () => {
        select(-1);
        clock.paused = false;
        controls.refresh();
      },
      onStop: () => {
        select(-1);
      },
      onChronicle: openChronicle,
      onProvince: select,
    });
    panel.show(
      { title: 'Era summary', subtitle: `${formatDate(state.day)}: five centuries of history` },
      world(),
      intro,
    );
  };

  const canvas = app.canvas;
  const provinceAt = (e: PointerEvent): number => {
    const rect = canvas.getBoundingClientRect();
    const [lon, lat] = screenToLonLat(cam, e.clientX - rect.left, e.clientY - rect.top);
    return pick(index, lon, lat);
  };
  let dragging = false;
  let moved = false;
  let downX = 0;
  let downY = 0;
  let lastX = 0;
  let lastY = 0;
  canvas.addEventListener('pointerdown', (e) => {
    dragging = true;
    moved = false;
    downX = lastX = e.clientX;
    downY = lastY = e.clientY;
    canvas.setPointerCapture(e.pointerId);
  });
  canvas.addEventListener('pointermove', (e) => {
    if (!dragging) {
      setHovered(provinceAt(e));
      return;
    }
    if (Math.hypot(e.clientX - downX, e.clientY - downY) > CLICK_SLOP) {
      moved = true;
      setHovered(-1);
    }
    cam.x += e.clientX - lastX;
    cam.y += e.clientY - lastY;
    lastX = e.clientX;
    lastY = e.clientY;
    apply();
  });
  canvas.addEventListener('pointerup', (e) => {
    dragging = false;
    if (moved) return;
    const id = provinceAt(e);
    if (godTools.armed === undefined)
      select(id); // clicking the sea closes the panel
    else if (id >= 0) smite(id);
  });
  canvas.addEventListener('pointercancel', () => {
    dragging = false;
  });
  canvas.addEventListener('pointerleave', () => {
    setHovered(-1);
  });
  canvas.addEventListener(
    'wheel',
    (e) => {
      e.preventDefault();
      const rect = canvas.getBoundingClientRect();
      zoomAt(
        cam,
        e.clientX - rect.left,
        e.clientY - rect.top,
        Math.exp(-e.deltaY * 0.0015),
        limits,
      );
      apply();
    },
    { passive: false },
  );
  window.addEventListener('resize', apply);

  // Sim clock: ticks run from the frame loop but at a rate set by the clock, not the frame rate.
  const simMap = parseMap(asset);
  const { systems, ledger, history, economy, context } = createSystems(content);
  let state = createState(simMap, SEED);
  populate(state, simMap, content);
  foundPolities(state, simMap, content);
  const clock = createClock();
  const controls = createSpeedControls(root, clock);
  let shownMonth = -1;
  const recolor = (): void => {
    modeColors(mode, state, simMap, content, nextColors);
    for (let id = 0; id < colors.length; id++) {
      if (nextColors[id] === colors[id]) continue;
      colors[id] = nextColors[id] ?? TINT.land;
      setTint(id);
    }
    showReadout();
    if (chronicleOpen) chronicle.update(state, simMap);
    else if (worldOpen) panel.update(world());
    else if (selected >= 0) panel.update(region(selected));
  };
  showReadout = () => {
    modeControls.setReadout(hovered < 0 ? '' : modeReadout(mode, state, simMap, content, hovered));
  };
  const modeControls = createModeControls(root, mode, openWorld, openChronicle, (next) => {
    mode = next;
    modeControls.setLegend(modeLegend(mode, content));
    for (let id = 0; id < colors.length; id++) setTint(id);
    recolor();
  });
  const showDate = (): void => {
    controls.setDate(formatDate(state.day));
    // Pop systems run monthly, so the map only needs recolouring when the month changes.
    const d = dateOf(state.day);
    const month = d.year * 12 + d.month;
    if (month !== shownMonth) {
      shownMonth = month;
      recolor();
    }
  };
  showDate();
  createSaveLoadControls(root, {
    save: () => serializeState(state),
    load: (json) => {
      state = deserializeState(json, simMap, content);
      // Ledger and history describe the old game; they refill from here (not saved yet).
      resetLedger(ledger);
      resetHistory(history);
      clock.paused = true;
      clock.carry = 0;
      controls.refresh();
      shownMonth = -1;
      showDate();
    },
    fileName: () => `worldglass ${formatDate(state.day)}`.replaceAll(' ', '-'),
  });
  // God tools (D39): while one is armed, a map click issues its command on that province.
  const godTools = createGodTools(root, (tool) => {
    canvas.style.cursor = tool === undefined ? '' : 'crosshair';
  });
  let flashTimer: ReturnType<typeof setTimeout> | undefined;
  const smite = (id: number): void => {
    const type = godTools.armed;
    if (type === undefined) return;
    issueCommand(state, simMap, context, { type, province: id });
    const prev = flashed;
    flashed = id;
    setTint(prev);
    setTint(id);
    clearTimeout(flashTimer);
    flashTimer = setTimeout(() => {
      flashed = -1;
      setTint(id);
    }, FLASH_MS);
    recolor();
  };
  let eraReached = false;
  const perf = createPerfReadout(root, new URLSearchParams(location.search).has('debug'));
  let tickMs = 0;
  const step = (): void => {
    const t0 = performance.now();
    tick(state, simMap, systems);
    tickMs += performance.now() - t0;
    if (state.day === ERA_END_DAY) {
      clock.paused = true; // ends this frame's ticks (runFrame)
      eraReached = true;
    }
  };
  const now = (): number => performance.now();
  app.ticker.add((t) => {
    tickMs = 0;
    const ticks = runFrame(clock, t.deltaMS, step, now);
    perf.frame(t.deltaMS, ticks, tickMs);
    if (ticks > 0) showDate();
    if (eraReached) {
      eraReached = false;
      controls.refresh();
      openEra();
    }
  });
}

const root = document.querySelector<HTMLDivElement>('#app');
if (root) {
  start(root).catch((err: unknown) => {
    root.textContent = `Could not start the map: ${err instanceof Error ? err.message : String(err)}`;
    root.classList.add('error');
  });
}
