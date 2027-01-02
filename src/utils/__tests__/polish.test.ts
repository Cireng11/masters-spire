import { beforeEach, describe, expect, it } from 'vitest';
import { computeRunRank } from '../../engine/stats';
import { useGameStore } from '../../store/useGameStore';
import { INITIAL_GAME_STATE, type GameState } from '../../types';
import {
  BEST_RUN_STORAGE_KEY,
  isBetterRank,
  loadBestRun,
  recordCompletedRun,
  type StorageLike,
} from '../bestRun';
import {
  BASE_COMBAT_TICK_MS,
  PREFERENCES_STORAGE_KEY,
  clampVolume,
  getCombatTickDelayMs,
  loadPreferences,
  savePreferences,
} from '../preferences';
import { decodeSave, encodeSave } from '../saveCodec';
import { soundManager } from '../soundManager';

function createMemoryStorage(): StorageLike & { store: Map<string, string> } {
  const store = new Map<string, string>();
  return {
    store,
    getItem: (key) => store.get(key) ?? null,
    setItem: (key, value) => {
      store.set(key, value);
    },
    removeItem: (key) => {
      store.delete(key);
    },
  };
}

describe('Pre-Release Polish: F10 Master Rank, Best Run, SaveCodec, Audio & Speed Preferences', () => {
  beforeEach(() => {
    useGameStore.getState().resetGame();
  });

  it('computes Master Rank S/A/B/C strictly from dayCount and fallenCount', () => {
    expect(computeRunRank(20, 4)).toBe('S');
    expect(computeRunRank(30, 8)).toBe('S');
    expect(computeRunRank(30, 9)).toBe('A');
    expect(computeRunRank(40, 15)).toBe('A');
    expect(computeRunRank(40, 16)).toBe('B');
    expect(computeRunRank(45, 0)).toBe('B');
    expect(computeRunRank(50, 40)).toBe('B');
    expect(computeRunRank(51, 0)).toBe('C');

    expect(isBetterRank('S', 'A')).toBe(true);
    expect(isBetterRank('A', 'B')).toBe(true);
    expect(isBetterRank('B', 'C')).toBe(true);
    expect(isBetterRank('C', 'S')).toBe(false);
  });

  it('persists Best Run in masters_spire_best_run, keeps best metrics, and survives resetGame', () => {
    const storage = createMemoryStorage();
    expect(loadBestRun(storage)).toBeNull();

    // First clear: 42 days, 12 deaths -> Rank B
    const first = recordCompletedRun(42, 12, '2027-01-01T10:00:00.000Z', storage);
    expect(first).toEqual({
      bestDays: 42,
      fewestDeaths: 12,
      bestRank: 'B',
      completedAt: '2027-01-01T10:00:00.000Z',
    });
    expect(storage.store.has(BEST_RUN_STORAGE_KEY)).toBe(true);

    // Second clear: slower days (48) but fewer deaths (5) -> keeps bestDays=42, updates fewestDeaths=5
    const second = recordCompletedRun(48, 5, '2027-01-02T10:00:00.000Z', storage);
    expect(second.bestDays).toBe(42);
    expect(second.fewestDeaths).toBe(5);
    expect(second.bestRank).toBe('B');

    // Third clear: 28 days, 6 deaths -> Rank S, updates bestDays=28, bestRank=S, keeps fewestDeaths=5
    const third = recordCompletedRun(28, 6, '2027-01-03T10:00:00.000Z', storage);
    expect(third).toEqual({
      bestDays: 28,
      fewestDeaths: 5,
      bestRank: 'S',
      completedAt: '2027-01-03T10:00:00.000Z',
    });

    // Resetting the game store does NOT wipe Best Run storage
    useGameStore.getState().resetGame();
    expect(loadBestRun(storage)).toEqual(third);

    // Corrupt JSON in storage returns null safely
    storage.setItem(BEST_RUN_STORAGE_KEY, '{corrupt');
    expect(loadBestRun(storage)).toBeNull();
  });

  it('round-trips Export/Import saveCodec including expeditionRunCount & soundVolume, and rejects broken strings', () => {
    const state: GameState = {
      ...INITIAL_GAME_STATE,
      dayCount: 19,
      highestFloorCleared: 7,
      expeditionRunCount: 6,
      resources: { gold: 820, gems: 310, pityCounter: 4 },
      settings: { combatSpeed: 2, soundEnabled: false, soundVolume: 65 },
    };

    const code = encodeSave(state);
    const decoded = decodeSave(code);
    expect(decoded.ok).toBe(true);
    if (!decoded.ok) return;

    expect(decoded.state.dayCount).toBe(19);
    expect(decoded.state.highestFloorCleared).toBe(7);
    expect(decoded.state.expeditionRunCount).toBe(6);
    expect(decoded.state.settings).toEqual({
      combatSpeed: 2,
      soundEnabled: false,
      soundVolume: 65,
    });

    // Store importSave applies valid save and rejects invalid save
    const storeImportOk = useGameStore.getState().importSave(code);
    expect(storeImportOk.ok).toBe(true);
    expect(useGameStore.getState().dayCount).toBe(19);
    expect(useGameStore.getState().expeditionRunCount).toBe(6);

    const storeImportErr = useGameStore.getState().importSave('%%%invalid-save%%%');
    expect(storeImportErr.ok).toBe(false);
    // Previous state stays intact on failed import
    expect(useGameStore.getState().dayCount).toBe(19);
  });

  it('persists combat speed (1x / 2x with exact 0.5x delay) and audio mute/volume preferences', () => {
    expect(getCombatTickDelayMs(1)).toBe(BASE_COMBAT_TICK_MS);
    expect(getCombatTickDelayMs(2)).toBe(Math.round(BASE_COMBAT_TICK_MS * 0.5));
    expect(clampVolume(-20)).toBe(0);
    expect(clampVolume(150)).toBe(100);
    expect(clampVolume(45.4)).toBe(45);

    const storage = createMemoryStorage();
    expect(loadPreferences(storage)).toEqual({
      combatSpeed: 1,
      soundEnabled: true,
      soundVolume: 100,
    });

    savePreferences({ combatSpeed: 2, soundEnabled: false, soundVolume: 40 }, storage);
    expect(storage.store.has(PREFERENCES_STORAGE_KEY)).toBe(true);
    expect(loadPreferences(storage)).toEqual({
      combatSpeed: 2,
      soundEnabled: false,
      soundVolume: 40,
    });

    // Store updateSettings syncs directly to soundManager
    useGameStore.getState().updateSettings({ soundEnabled: false, soundVolume: 35, combatSpeed: 2 });
    expect(soundManager.isMuted()).toBe(true);
    expect(soundManager.getVolume()).toBe(35);
    expect(useGameStore.getState().settings.combatSpeed).toBe(2);

    useGameStore.getState().updateSettings({ soundEnabled: true, soundVolume: 80, combatSpeed: 1 });
    expect(soundManager.isMuted()).toBe(false);
    expect(soundManager.getVolume()).toBe(80);
    expect(useGameStore.getState().settings.combatSpeed).toBe(1);
  });
});
