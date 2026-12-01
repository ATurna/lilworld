/** Save/load controls (DESIGN §11, D18): download/upload a JSON file, plus one quick-save slot. */
export const QUICK_SAVE_KEY = 'worldglass.quicksave';
const STATUS_MS = 3000;

export interface SaveLoadHooks {
  /** Current state as save JSON. */
  save(): string;
  /** Replaces the running game with a save; throws if the save is invalid. */
  load(json: string): void;
  /** Name for downloaded files, without extension. */
  fileName(): string;
}

export function createSaveLoadControls(root: HTMLElement, hooks: SaveLoadHooks): void {
  const el = document.createElement('div');
  el.className = 'saveload';
  const status = document.createElement('span');
  status.className = 'saveload-status';
  status.setAttribute('role', 'status');
  let statusTimer = 0;
  const say = (text: string, error = false): void => {
    status.textContent = text;
    status.classList.toggle('error', error);
    window.clearTimeout(statusTimer);
    statusTimer = window.setTimeout(() => {
      status.textContent = '';
    }, STATUS_MS);
  };
  const tryLoad = (json: string, what: string): void => {
    try {
      hooks.load(json);
      say(`Loaded ${what}`);
    } catch (err) {
      say(`Load failed: ${err instanceof Error ? err.message : String(err)}`, true);
    }
  };
  const button = (label: string, title: string, onClick: () => void): HTMLButtonElement => {
    const b = document.createElement('button');
    b.type = 'button';
    b.textContent = label;
    b.title = title;
    b.addEventListener('click', onClick);
    return b;
  };

  const picker = document.createElement('input');
  picker.type = 'file';
  picker.accept = '.json,application/json';
  picker.hidden = true;
  picker.addEventListener('change', () => {
    const file = picker.files?.[0];
    picker.value = '';
    if (!file) return;
    file.text().then(
      (text) => {
        tryLoad(text, file.name);
      },
      () => {
        say(`Could not read ${file.name}`, true);
      },
    );
  });

  el.append(
    button('Save', 'Download save file', () => {
      const url = URL.createObjectURL(new Blob([hooks.save()], { type: 'application/json' }));
      const a = document.createElement('a');
      a.href = url;
      a.download = `${hooks.fileName()}.json`;
      a.click();
      URL.revokeObjectURL(url);
    }),
    button('Load', 'Load save file', () => {
      picker.click();
    }),
    button('Quick save', 'Save in this browser', () => {
      try {
        localStorage.setItem(QUICK_SAVE_KEY, hooks.save());
        say('Saved');
      } catch {
        say('Quick save failed (browser storage full?); use Save instead', true);
      }
    }),
    button('Quick load', 'Load the browser save', () => {
      const json = localStorage.getItem(QUICK_SAVE_KEY);
      if (json === null) say('No quick save yet', true);
      else tryLoad(json, 'quick save');
    }),
    picker,
    status,
  );
  root.appendChild(el);
}
