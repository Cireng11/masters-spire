import { computeRunRank, type RunRank } from '../engine/stats';

export const BEST_RUN_STORAGE_KEY = 'masters_spire_best_run';

export interface BestRunRecord {
  bestDays: number;
  fewestDeaths: number;
  bestRank: RunRank;
  completedAt: string;
}

const RANK_ORDER: Record<RunRank, number> = {
  S: 4,
  A: 3,
  B: 2,
  C: 1,
};

export interface StorageLike {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
  removeItem?(key: string): void;
}

function getDefaultStorage(): StorageLike | null {
  if (typeof globalThis !== 'undefined' && typeof globalThis.localStorage !== 'undefined') {
    return globalThis.localStorage;
  }
  return null;
}

export function isBetterRank(candidate: RunRank, current: RunRank): boolean {
  return RANK_ORDER[candidate] > RANK_ORDER[current];
}

function isValidRank(value: unknown): value is RunRank {
  return value === 'S' || value === 'A' || value === 'B' || value === 'C';
}

export function loadBestRun(storage: StorageLike | null = getDefaultStorage()): BestRunRecord | null {
  if (!storage) return null;
  try {
    const raw = storage.getItem(BEST_RUN_STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<BestRunRecord>;
    if (
      typeof parsed.bestDays !== 'number' ||
      !Number.isFinite(parsed.bestDays) ||
      parsed.bestDays < 1 ||
      typeof parsed.fewestDeaths !== 'number' ||
      !Number.isFinite(parsed.fewestDeaths) ||
      parsed.fewestDeaths < 0 ||
      !isValidRank(parsed.bestRank) ||
      typeof parsed.completedAt !== 'string' ||
      !parsed.completedAt
    ) {
      return null;
    }
    return {
      bestDays: Math.floor(parsed.bestDays),
      fewestDeaths: Math.floor(parsed.fewestDeaths),
      bestRank: parsed.bestRank,
      completedAt: parsed.completedAt,
    };
  } catch {
    return null;
  }
}

export function saveBestRun(
  record: BestRunRecord,
  storage: StorageLike | null = getDefaultStorage(),
): void {
  if (!storage) return;
  try {
    storage.setItem(BEST_RUN_STORAGE_KEY, JSON.stringify(record));
  } catch {
    // ignore storage quota errors
  }
}

export function recordCompletedRun(
  dayCount: number,
  fallenCount: number,
  nowIso: string = new Date().toISOString(),
  storage: StorageLike | null = getDefaultStorage(),
): BestRunRecord {
  const safeDays = Math.max(1, Math.floor(dayCount));
  const safeDeaths = Math.max(0, Math.floor(fallenCount));
  const currentRank = computeRunRank(safeDays, safeDeaths);
  const prev = loadBestRun(storage);

  const next: BestRunRecord = prev
    ? {
        bestDays: Math.min(prev.bestDays, safeDays),
        fewestDeaths: Math.min(prev.fewestDeaths, safeDeaths),
        bestRank: isBetterRank(currentRank, prev.bestRank) ? currentRank : prev.bestRank,
        completedAt:
          safeDays < prev.bestDays ||
          safeDeaths < prev.fewestDeaths ||
          isBetterRank(currentRank, prev.bestRank)
            ? nowIso
            : prev.completedAt,
      }
    : {
        bestDays: safeDays,
        fewestDeaths: safeDeaths,
        bestRank: currentRank,
        completedAt: nowIso,
      };

  saveBestRun(next, storage);
  return next;
}
