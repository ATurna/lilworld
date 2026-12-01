/** localStorage key migration for the lilworld → Worldglass rename (D42). */

/** Moves a value from an old key to a new one; an existing new value wins. The old key is removed. */
export function migrateKey(storage: Storage, from: string, to: string): void {
  const old = storage.getItem(from);
  if (old === null) return;
  if (storage.getItem(to) === null) storage.setItem(to, old);
  storage.removeItem(from);
}
