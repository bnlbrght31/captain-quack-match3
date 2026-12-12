import { emptySave, parseSave, serializeSave, type SaveData } from './save';

const KEY = 'cq-save-v1';

/** Minimal key-value storage, so tests (or IndexedDB later) can stand in for localStorage. */
export interface KeyValue {
  get(key: string): string | null;
  set(key: string, value: string): void;
}

/** localStorage, wrapped so a blocked or full store never breaks the game. */
export const localKeyValue: KeyValue = {
  get(key) {
    try {
      return localStorage.getItem(key);
    } catch {
      return null;
    }
  },
  set(key, value) {
    try {
      localStorage.setItem(key, value);
    } catch {
      // Private mode or storage full: the game keeps working, it just won't remember.
    }
  },
};

/** The one copy of the save data in memory, written through to storage on every change. */
export class SaveStore {
  data: SaveData;

  constructor(private kv: KeyValue = localKeyValue) {
    this.data = parseSave(kv.get(KEY));
  }

  update(change: (save: SaveData) => SaveData): SaveData {
    this.data = change(this.data);
    this.kv.set(KEY, serializeSave(this.data));
    return this.data;
  }

  reset(): void {
    this.update(() => emptySave());
  }
}

const DEVICE_KEY = 'cq-device-id';

/**
 * This device's own id, kept outside the save so syncing never copies it. Per-device tallies
 * (boosters used) are filed under it.
 */
export function deviceId(kv: KeyValue = localKeyValue, make: () => string = randomId): string {
  const have = kv.get(DEVICE_KEY);
  if (have) return have;
  const id = make();
  kv.set(DEVICE_KEY, id);
  return id;
}

function randomId(): string {
  try {
    if (crypto.randomUUID) return `d-${crypto.randomUUID()}`;
  } catch {
    // fall through (no https on the phone-on-Wi-Fi dev setup)
  }
  return `d-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`;
}

/**
 * Ask the browser not to clear our storage. Safari can wipe site data that hasn't been used
 * for a while unless the game is installed to the Home Screen (milestone 7).
 */
export function requestPersistentStorage(): void {
  try {
    void navigator.storage?.persist?.();
  } catch {
    // Not supported: nothing to do.
  }
}
