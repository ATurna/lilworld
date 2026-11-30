import './ui/style.css';
import { Application } from 'pixi.js';
import { clampPan, fitCamera, zoomAt, type Camera, type ZoomLimits } from './render/camera';
import { buildMapView, loadMapAsset } from './render/map';

const SEA = 0x1d3557;
const MAX_ZOOM = 40; // × the whole-map scale
const PAN_MARGIN = 80; // px of map that must stay on screen

async function start(root: HTMLElement): Promise<void> {
  const app = new Application();
  await app.init({
    resizeTo: window,
    background: SEA,
    antialias: true,
    autoDensity: true,
    resolution: window.devicePixelRatio,
  });
  root.appendChild(app.canvas);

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

  const canvas = app.canvas;
  let dragging = false;
  let lastX = 0;
  let lastY = 0;
  canvas.addEventListener('pointerdown', (e) => {
    dragging = true;
    lastX = e.clientX;
    lastY = e.clientY;
    canvas.setPointerCapture(e.pointerId);
  });
  canvas.addEventListener('pointermove', (e) => {
    if (!dragging) return;
    cam.x += e.clientX - lastX;
    cam.y += e.clientY - lastY;
    lastX = e.clientX;
    lastY = e.clientY;
    apply();
  });
  const endDrag = (): void => {
    dragging = false;
  };
  canvas.addEventListener('pointerup', endDrag);
  canvas.addEventListener('pointercancel', endDrag);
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
}

const root = document.querySelector<HTMLDivElement>('#app');
if (root) {
  start(root).catch((err: unknown) => {
    root.textContent = `Could not start the map: ${err instanceof Error ? err.message : String(err)}`;
    root.classList.add('error');
  });
}
