export const PREFERENCES_STORAGE_KEY = 'masters_spire_preferences';
export const BASE_COMBAT_TICK_MS = 850;

export interface UserPreferences {
  combatSpeed: 1 | 2;
  soundEnabled: boolean;
  soundVolume: number; // 0 to 100
}

export const DEFAULT_PREFERENCES: UserPreferences = {
  combatSpeed: 1,
  soundEnabled: true,
  soundVolume: 100,
};

export interface PrefStorageLike {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
}

function getDefaultStorage(): PrefStorageLike | null {
  if (typeof globalThis !== 'undefined' && typeof globalThis.localStorage !== 'undefined') {
    return globalThis.localStorage;
  }
  return null;
}

export function clampVolume(volume: number): number {
  if (!Number.isFinite(volume)) return DEFAULT_PREFERENCES.soundVolume;
  return Math.max(0, Math.min(100, Math.round(volume)));
}

export function getCombatTickDelayMs(speed: 1 | 2): number {
  return speed === 2 ? Math.round(BASE_COMBAT_TICK_MS * 0.5) : BASE_COMBAT_TICK_MS;
}

export function loadPreferences(
  storage: PrefStorageLike | null = getDefaultStorage(),
): UserPreferences {
  if (!storage) return { ...DEFAULT_PREFERENCES };
  try {
    const raw = storage.getItem(PREFERENCES_STORAGE_KEY);
    if (!raw) return { ...DEFAULT_PREFERENCES };
    const parsed = JSON.parse(raw) as Partial<UserPreferences>;
    return {
      combatSpeed: parsed.combatSpeed === 2 ? 2 : 1,
      soundEnabled: typeof parsed.soundEnabled === 'boolean' ? parsed.soundEnabled : true,
      soundVolume:
        typeof parsed.soundVolume === 'number'
          ? clampVolume(parsed.soundVolume)
          : DEFAULT_PREFERENCES.soundVolume,
    };
  } catch {
    return { ...DEFAULT_PREFERENCES };
  }
}

export function savePreferences(
  partial: Partial<UserPreferences>,
  storage: PrefStorageLike | null = getDefaultStorage(),
): UserPreferences {
  const current = loadPreferences(storage);
  const next: UserPreferences = {
    combatSpeed:
      partial.combatSpeed !== undefined
        ? partial.combatSpeed === 2
          ? 2
          : 1
        : current.combatSpeed,
    soundEnabled:
      typeof partial.soundEnabled === 'boolean' ? partial.soundEnabled : current.soundEnabled,
    soundVolume:
      typeof partial.soundVolume === 'number'
        ? clampVolume(partial.soundVolume)
        : current.soundVolume,
  };
  if (storage) {
    try {
      storage.setItem(PREFERENCES_STORAGE_KEY, JSON.stringify(next));
    } catch {
      // ignore storage quota errors
    }
  }
  return next;
}
