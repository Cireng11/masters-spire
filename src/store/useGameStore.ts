import { create } from 'zustand';
import { createJSONStorage, persist, type StateStorage } from 'zustand/middleware';
import { ARCHETYPE_BY_ID } from '../data/archetypes';
import { EXPEDITION_BY_ID, rollExpeditionDrop } from '../data/expeditions';
import { FLOOR_BY_NUMBER } from '../data/floors';
import {
  initCombatState,
  initExpeditionCombatState,
  issueMasterCommand,
  rollFallenEquipmentFates,
  stepCombat,
  type CommandResult,
  type MasterCommand,
} from '../engine/combatEngine';
import {
  emergencyRecruit as runEmergencyRecruit,
  summonHeroes,
  type SummonResult,
} from '../engine/gachaEngine';
import {
  MAX_LEVEL,
  applyExpToHero,
  canUseDorm,
  computeHeroStats,
  expToNextLevel,
  floorExpPerHero,
  getDormCost,
  getTraitStatMult,
} from '../engine/stats';
import { synthesizeHeroes, type SynthesisResult } from '../engine/synthesis';
import {
  INITIAL_GAME_STATE,
  type ActiveCombatState,
  type CombatOutcomeSnapshot,
  type EquipmentFate,
  type EquipmentItem,
  type EquipmentSlot,
  type GameState,
  type Hero,
} from '../types';
import { decodeSave, encodeSave, extractGameState, type DecodeSaveResult } from '../utils/saveCodec';

export const SAVE_STORAGE_KEY = 'masters-spire-save-v1';

const memoryStorageMap = new Map<string, string>();
const memoryStorage: StateStorage = {
  getItem: (name) => memoryStorageMap.get(name) ?? null,
  setItem: (name, value) => {
    memoryStorageMap.set(name, value);
  },
  removeItem: (name) => {
    memoryStorageMap.delete(name);
  },
};

function getSafeStorage(): StateStorage {
  if (typeof globalThis !== 'undefined' && typeof globalThis.localStorage !== 'undefined') {
    return globalThis.localStorage;
  }
  return memoryStorage;
}

function cloneInitialState(): GameState {
  return {
    ...INITIAL_GAME_STATE,
    resources: { ...INITIAL_GAME_STATE.resources },
    activeRoster: [],
    partyIds: [],
    fallenRoster: [],
    inventory: [],
    activeCombatState: null,
    proceduralTraits: {},
    settings: { ...INITIAL_GAME_STATE.settings },
  };
}

export type ActionResult<T extends object = object> =
  | ({ ok: true } & T)
  | { ok: false; reason: string };

export type ResolveCombatSummary = {
  status: 'VICTORY' | 'DEFEAT' | 'RETREATED';
  floor: number;
  expeditionZoneId?: string;
  isFirstClear: boolean;
  goldGained: number;
  gemsGained: number;
  expPerHero: number;
  fallenIds: string[];
  voucherGranted: boolean;
  droppedEquipment: EquipmentItem | null;
  equipmentFates: EquipmentFate[];
};

export interface GameStore extends GameState {
  // Party management
  setParty: (heroIds: string[]) => ActionResult;
  togglePartyMember: (heroId: string) => ActionResult;

  // Equipment management
  equipItem: (heroId: string, itemId: string) => ActionResult;
  unequipItem: (heroId: string, slot: EquipmentSlot) => ActionResult;
  salvageItem: (itemId: string) => ActionResult<{ goldGained: number }>;

  // Lobby facilities
  summon: (count: 1 | 5, rng?: () => number) => SummonResult;
  emergencyRecruit: (rng?: () => number) => SummonResult;
  trainHero: (heroId: string) => ActionResult<{ expGained: number; goldCost: number }>;
  synthesize: (mainHeroId: string, fodderIds: string[]) => SynthesisResult;
  restAtDorm: () => ActionResult<{ goldCost: number; usedVoucher: boolean }>;

  // Combat & Anti-F5 persistence
  startFloor: (floor: number) => ActionResult<{ combat: ActiveCombatState }>;
  startExpedition: (zoneId: string) => ActionResult<{ combat: ActiveCombatState }>;
  stepCombatAction: (rng?: () => number) => ActionResult<{ combat: ActiveCombatState }>;
  executeMasterCommand: (cmd: MasterCommand, rng?: () => number) => CommandResult;
  resolveCombat: (rng?: () => number) => ActionResult<{ summary: ResolveCombatSummary }>;

  // Settings & Save/Load
  updateSettings: (partial: Partial<GameState['settings']>) => void;
  exportSave: () => string;
  importSave: (raw: string) => DecodeSaveResult;
  resetGame: () => void;
}

function buildCombatOutcome(
  combat: ActiveCombatState,
  activeRoster: Hero[],
  rng: () => number = Math.random,
): CombatOutcomeSnapshot {
  const zone = combat.expeditionZoneId ? EXPEDITION_BY_ID[combat.expeditionZoneId] : undefined;
  const droppedEquipment =
    combat.status === 'VICTORY' && zone ? rollExpeditionDrop(zone, rng) : null;

  const fallenUnitIds = new Set(
    combat.units
      .filter((u) => u.side === 'ALLY' && (!u.alive || u.currentHp <= 0))
      .map((u) => u.id),
  );
  const fallenHeroes = activeRoster.filter((h) => fallenUnitIds.has(h.id));
  const equipmentFates = rollFallenEquipmentFates(fallenHeroes, rng);

  return { droppedEquipment, equipmentFates };
}

function finalizeCombatOutcomeIfEnded(
  combat: ActiveCombatState,
  activeRoster: Hero[],
  rng: () => number = Math.random,
): ActiveCombatState {
  if (!combat.status || combat.status === 'ONGOING' || combat.outcome) {
    return combat;
  }
  return {
    ...combat,
    outcome: buildCombatOutcome(combat, activeRoster, rng),
  };
}

function findKillerName(combat: ActiveCombatState, heroName: string): string {
  const prefix = `${heroName} gugur oleh `;
  for (let i = combat.logs.length - 1; i >= 0; i--) {
    const log = combat.logs[i];
    if (log.type === 'DEATH' && log.text.startsWith(prefix)) {
      return log.text.slice(prefix.length).replace(/!$/, '') || `Musuh Lantai ${combat.floor}`;
    }
  }
  return `Musuh Lantai ${combat.floor}`;
}

export const useGameStore = create<GameStore>()(
  persist(
    (set, get) => ({
      ...cloneInitialState(),

      setParty: (heroIds) => {
        const state = get();
        if (state.activeCombatState) {
          return { ok: false, reason: 'Tidak bisa mengubah party saat bertarung.' };
        }
        const unique = Array.from(new Set(heroIds));
        if (unique.length > 4) {
          return { ok: false, reason: 'Maksimal 4 hero dalam party.' };
        }
        const aliveIds = new Set(
          state.activeRoster.filter((h) => h.status === 'ALIVE').map((h) => h.id),
        );
        if (unique.some((id) => !aliveIds.has(id))) {
          return { ok: false, reason: 'Ada hero yang tidak valid atau sudah gugur.' };
        }
        set({ partyIds: unique });
        return { ok: true };
      },

      togglePartyMember: (heroId) => {
        const state = get();
        if (state.partyIds.includes(heroId)) {
          return get().setParty(state.partyIds.filter((id) => id !== heroId));
        }
        return get().setParty([...state.partyIds, heroId]);
      },

      equipItem: (heroId, itemId) => {
        const state = get();
        if (state.activeCombatState) {
          return { ok: false, reason: 'Tidak bisa mengganti equipment saat bertarung.' };
        }
        const hero = state.activeRoster.find((h) => h.id === heroId && h.status === 'ALIVE');
        if (!hero) {
          return { ok: false, reason: 'Hero tidak ditemukan.' };
        }
        const inv = state.inventory ?? [];
        const item = inv.find((i) => i.id === itemId);
        if (!item) {
          return { ok: false, reason: 'Item tidak ditemukan di inventory.' };
        }

        const slotKey = item.slot === 'WEAPON' ? 'weapon' : 'armor';
        const previousItem = hero.equipment?.[slotKey] ?? null;

        let updatedHero: Hero = {
          ...hero,
          equipment: {
            weapon: hero.equipment?.weapon ?? null,
            armor: hero.equipment?.armor ?? null,
            [slotKey]: item,
          },
        };

        const arch = ARCHETYPE_BY_ID[updatedHero.archetypeId];
        if (arch) {
          const { maxHp } = computeHeroStats(updatedHero, arch);
          updatedHero = { ...updatedHero, currentHp: Math.min(maxHp, updatedHero.currentHp) };
        }

        const nextInventory = inv.filter((i) => i.id !== itemId);
        if (previousItem) {
          nextInventory.push(previousItem);
        }

        set({
          activeRoster: state.activeRoster.map((h) => (h.id === heroId ? updatedHero : h)),
          inventory: nextInventory,
        });
        return { ok: true };
      },

      unequipItem: (heroId, slot) => {
        const state = get();
        if (state.activeCombatState) {
          return { ok: false, reason: 'Tidak bisa melepas equipment saat bertarung.' };
        }
        const hero = state.activeRoster.find((h) => h.id === heroId && h.status === 'ALIVE');
        if (!hero) {
          return { ok: false, reason: 'Hero tidak ditemukan.' };
        }

        const slotKey = slot === 'WEAPON' ? 'weapon' : 'armor';
        const equippedItem = hero.equipment?.[slotKey] ?? null;
        if (!equippedItem) {
          return { ok: false, reason: 'Slot equipment sudah kosong.' };
        }

        let updatedHero: Hero = {
          ...hero,
          equipment: {
            weapon: hero.equipment?.weapon ?? null,
            armor: hero.equipment?.armor ?? null,
            [slotKey]: null,
          },
        };

        const arch = ARCHETYPE_BY_ID[updatedHero.archetypeId];
        if (arch) {
          const { maxHp } = computeHeroStats(updatedHero, arch);
          updatedHero = { ...updatedHero, currentHp: Math.min(maxHp, updatedHero.currentHp) };
        }

        set({
          activeRoster: state.activeRoster.map((h) => (h.id === heroId ? updatedHero : h)),
          inventory: [...(state.inventory ?? []), equippedItem],
        });
        return { ok: true };
      },

      salvageItem: (itemId) => {
        const state = get();
        if (state.activeCombatState) {
          return { ok: false, reason: 'Tidak bisa menjual item saat bertarung.' };
        }
        const inv = state.inventory ?? [];
        const item = inv.find((i) => i.id === itemId);
        if (!item) {
          return { ok: false, reason: 'Item tidak ditemukan di inventory.' };
        }

        set({
          resources: {
            ...state.resources,
            gold: state.resources.gold + item.sellGold,
          },
          inventory: inv.filter((i) => i.id !== itemId),
        });
        return { ok: true, goldGained: item.sellGold };
      },

      summon: (count, rng) => {
        const state = get();
        if (state.activeCombatState) {
          return { ok: false, reason: 'Selesaikan pertarungan terlebih dahulu.' };
        }
        const res = summonHeroes(extractGameState(state), count, rng);
        if (!res.ok) return res;
        set({
          resources: res.nextState.resources,
          activeRoster: res.nextState.activeRoster,
        });
        return res;
      },

      emergencyRecruit: (rng) => {
        const state = get();
        if (state.activeCombatState) {
          return { ok: false, reason: 'Selesaikan pertarungan terlebih dahulu.' };
        }
        const res = runEmergencyRecruit(extractGameState(state), rng);
        if (!res.ok) return res;
        set({
          dayCount: res.nextState.dayCount,
          activeRoster: res.nextState.activeRoster,
          partyIds: res.pulled.map((h) => h.id),
        });
        return res;
      },

      trainHero: (heroId) => {
        const state = get();
        if (state.activeCombatState) {
          return { ok: false, reason: 'Tidak bisa latihan saat bertarung.' };
        }
        const hero = state.activeRoster.find((h) => h.id === heroId && h.status === 'ALIVE');
        if (!hero) {
          return { ok: false, reason: 'Hero tidak ditemukan.' };
        }
        if (hero.level >= MAX_LEVEL[hero.rarity]) {
          return { ok: false, reason: 'Hero sudah mencapai level maksimum.' };
        }
        const goldCost = 50 * hero.level;
        if (state.resources.gold < goldCost) {
          return { ok: false, reason: 'Gold tidak cukup untuk latihan.' };
        }

        const expMult = getTraitStatMult(hero.traits, 'EXP', ['PASSIVE'], state.proceduralTraits);
        const expGained = Math.floor(expToNextLevel(hero.level) * 0.4 * expMult);
        let updatedHero = applyExpToHero(hero, expGained);

        const arch = ARCHETYPE_BY_ID[updatedHero.archetypeId];
        if (arch) {
          const { maxHp } = computeHeroStats(updatedHero, arch);
          updatedHero = { ...updatedHero, currentHp: Math.min(maxHp, updatedHero.currentHp) };
        }

        set({
          dayCount: state.dayCount + 1,
          resources: {
            ...state.resources,
            gold: state.resources.gold - goldCost,
          },
          activeRoster: state.activeRoster.map((h) => (h.id === heroId ? updatedHero : h)),
        });

        return { ok: true, expGained, goldCost };
      },

      synthesize: (mainHeroId, fodderIds) => {
        const state = get();
        if (state.activeCombatState) {
          return { ok: false, reason: 'Tidak bisa sintesis saat bertarung.' };
        }
        const res = synthesizeHeroes(extractGameState(state), mainHeroId, fodderIds);
        if (!res.ok) return res;
        set({
          resources: res.nextState.resources,
          activeRoster: res.nextState.activeRoster,
          inventory: res.nextState.inventory ?? state.inventory ?? [],
        });
        return res;
      },

      restAtDorm: () => {
        const state = get();
        if (state.activeCombatState) {
          return { ok: false, reason: 'Tidak bisa istirahat saat bertarung.' };
        }
        if (!canUseDorm(state.activeRoster)) {
          return { ok: false, reason: 'Semua hero sudah bugar (100% HP & 100 Morale).' };
        }

        const usedVoucher = state.dormFreeVoucher;
        const goldCost = getDormCost(state.activeRoster, usedVoucher);
        if (state.resources.gold < goldCost) {
          return { ok: false, reason: 'Gold tidak cukup untuk istirahat di Dorm.' };
        }

        const restoredRoster = state.activeRoster.map((hero) => {
          if (hero.status !== 'ALIVE') return hero;
          const arch = ARCHETYPE_BY_ID[hero.archetypeId];
          const maxHp = arch ? computeHeroStats(hero, arch).maxHp : hero.currentHp;
          return {
            ...hero,
            currentHp: maxHp,
            morale: Math.min(100, hero.morale + 20),
          };
        });

        set({
          resources: {
            ...state.resources,
            gold: state.resources.gold - goldCost,
          },
          dormFreeVoucher: usedVoucher ? false : state.dormFreeVoucher,
          activeRoster: restoredRoster,
        });

        return { ok: true, goldCost, usedVoucher };
      },

      startFloor: (floor) => {
        const state = get();
        if (state.activeCombatState) {
          return { ok: false, reason: 'Masih ada pertarungan yang berlangsung.' };
        }
        const floorDef = FLOOR_BY_NUMBER[floor];
        if (!floorDef) {
          return { ok: false, reason: 'Lantai tidak valid.' };
        }
        if (floor > state.highestFloorCleared + 1) {
          return { ok: false, reason: `Lantai ${floor} belum terbuka.` };
        }

        const party = state.partyIds
          .map((id) => state.activeRoster.find((h) => h.id === id && h.status === 'ALIVE'))
          .filter((h): h is Hero => Boolean(h));

        if (party.length === 0) {
          return { ok: false, reason: 'Pilih minimal 1 hero hidup ke dalam party.' };
        }

        const isFirstClear = floor > state.highestFloorCleared;
        const combat = initCombatState(floor, party, isFirstClear);

        set({
          dayCount: state.dayCount + 1,
          activeCombatState: combat,
        });

        return { ok: true, combat };
      },

      startExpedition: (zoneId) => {
        const state = get();
        if (state.activeCombatState) {
          return { ok: false, reason: 'Masih ada pertarungan yang berlangsung.' };
        }
        const zone = EXPEDITION_BY_ID[zoneId];
        if (!zone) {
          return { ok: false, reason: 'Zona ekspedisi tidak valid.' };
        }
        if (state.highestFloorCleared < zone.unlockFloor) {
          return {
            ok: false,
            reason: `Selesaikan Lantai ${zone.unlockFloor} terlebih dahulu untuk membuka ${zone.name}.`,
          };
        }

        const party = state.partyIds
          .map((id) => state.activeRoster.find((h) => h.id === id && h.status === 'ALIVE'))
          .filter((h): h is Hero => Boolean(h));

        if (party.length === 0) {
          return { ok: false, reason: 'Pilih minimal 1 hero hidup ke dalam party.' };
        }

        const combat = initExpeditionCombatState(zone.id, party);

        set({
          dayCount: state.dayCount + 1,
          activeCombatState: combat,
        });

        return { ok: true, combat };
      },

      stepCombatAction: (rng) => {
        const state = get();
        if (!state.activeCombatState) {
          return { ok: false, reason: 'Tidak ada pertarungan aktif.' };
        }
        const stepped = stepCombat(state.activeCombatState, rng, state.proceduralTraits);
        const nextCombat = finalizeCombatOutcomeIfEnded(stepped, state.activeRoster, rng);
        set({ activeCombatState: nextCombat });
        return { ok: true, combat: nextCombat };
      },

      executeMasterCommand: (cmd, rng) => {
        const state = get();
        if (!state.activeCombatState) {
          return { ok: false, reason: 'Tidak ada pertarungan aktif.' };
        }
        const res = issueMasterCommand(state.activeCombatState, cmd, rng, state.proceduralTraits);
        if (!res.ok) return res;
        const finalized = finalizeCombatOutcomeIfEnded(res.state, state.activeRoster, rng);
        set({ activeCombatState: finalized });
        return { ok: true, state: finalized };
      },

      resolveCombat: (rng) => {
        const state = get();
        const rawCombat = state.activeCombatState;
        if (!rawCombat) {
          return { ok: false, reason: 'Tidak ada pertarungan aktif untuk diselesaikan.' };
        }
        if (!rawCombat.status || rawCombat.status === 'ONGOING') {
          return { ok: false, reason: 'Pertarungan belum berakhir.' };
        }
        const finalStatus = rawCombat.status;

        const combat = finalizeCombatOutcomeIfEnded(rawCombat, state.activeRoster, rng);
        const outcome = combat.outcome ?? { droppedEquipment: null, equipmentFates: [] };
        const zone = combat.expeditionZoneId
          ? EXPEDITION_BY_ID[combat.expeditionZoneId]
          : undefined;
        const floorDef = FLOOR_BY_NUMBER[combat.floor];
        const isVictory = finalStatus === 'VICTORY';

        const goldGained = isVictory
          ? zone
            ? zone.goldReward
            : combat.isFirstClear
              ? floorDef.firstClearGold
              : Math.floor(floorDef.firstClearGold * 0.3)
          : 0;
        const gemsGained =
          !zone && isVictory && combat.isFirstClear ? floorDef.firstClearGems : 0;
        const baseExp = isVictory
          ? zone
            ? zone.expPerHero
            : floorExpPerHero(combat.floor, combat.isFirstClear)
          : 0;

        const allyUnitMap = new Map(
          combat.units.filter((u) => u.side === 'ALLY').map((u) => [u.id, u]),
        );

        const nextActiveRoster: Hero[] = [];
        const newlyFallen: Hero[] = [];

        for (const hero of state.activeRoster) {
          const unit = allyUnitMap.get(hero.id);
          if (!unit) {
            nextActiveRoster.push(hero);
            continue;
          }

          if (!unit.alive || unit.currentHp <= 0) {
            newlyFallen.push({
              ...hero,
              currentHp: 0,
              morale: 0,
              equipment: undefined,
              killCount: hero.killCount + (unit.killsInCombat ?? 0),
              status: 'DEAD',
              deathInfo: {
                floor: combat.floor,
                killedBy: findKillerName(combat, hero.name),
                day: state.dayCount,
                ...(zone ? { locationLabel: `${zone.code}: ${zone.name}` } : {}),
              },
            });
            continue;
          }

          let updated: Hero = {
            ...hero,
            currentHp: unit.currentHp,
            morale: isVictory ? Math.min(100, unit.morale + 10) : unit.morale,
            killCount: hero.killCount + (unit.killsInCombat ?? 0),
          };

          if (isVictory && baseExp > 0) {
            const expMult = getTraitStatMult(
              updated.traits,
              'EXP',
              ['PASSIVE'],
              state.proceduralTraits,
            );
            updated = applyExpToHero(updated, Math.floor(baseExp * expMult));
            const arch = ARCHETYPE_BY_ID[updated.archetypeId];
            if (arch) {
              const { maxHp } = computeHeroStats(updated, arch);
              updated = { ...updated, currentHp: Math.min(maxHp, updated.currentHp) };
            }
          }

          nextActiveRoster.push(updated);
        }

        const savedItems = outcome.equipmentFates
          .filter((f) => f.status === 'SAVED')
          .map((f) => f.item);
        const nextInventory: EquipmentItem[] = [
          ...(state.inventory ?? []),
          ...savedItems,
          ...(outcome.droppedEquipment ? [outcome.droppedEquipment] : []),
        ];

        const fallenIdSet = new Set(newlyFallen.map((h) => h.id));
        const nextPartyIds = state.partyIds.filter((id) => !fallenIdSet.has(id));
        const nextHighestFloor =
          !zone && isVictory
            ? Math.max(state.highestFloorCleared, combat.floor)
            : state.highestFloorCleared;
        const voucherGranted =
          !zone && isVictory && combat.isFirstClear && combat.floor === 5;

        set({
          resources: {
            ...state.resources,
            gold: state.resources.gold + goldGained,
            gems: state.resources.gems + gemsGained,
          },
          highestFloorCleared: nextHighestFloor,
          dormFreeVoucher: state.dormFreeVoucher || voucherGranted,
          activeRoster: nextActiveRoster,
          partyIds: nextPartyIds,
          fallenRoster: [...state.fallenRoster, ...newlyFallen],
          inventory: nextInventory,
          activeCombatState: null,
        });

        return {
          ok: true,
          summary: {
            status: finalStatus,
            floor: combat.floor,
            expeditionZoneId: combat.expeditionZoneId,
            isFirstClear: combat.isFirstClear,
            goldGained,
            gemsGained,
            expPerHero: baseExp,
            fallenIds: newlyFallen.map((h) => h.id),
            voucherGranted,
            droppedEquipment: outcome.droppedEquipment,
            equipmentFates: outcome.equipmentFates,
          },
        };
      },

      updateSettings: (partial) => {
        set((state) => ({
          settings: { ...state.settings, ...partial },
        }));
      },

      exportSave: () => encodeSave(extractGameState(get())),

      importSave: (raw) => {
        const res = decodeSave(raw);
        if (!res.ok) return res;
        set({ ...res.state });
        return res;
      },

      resetGame: () => {
        set({ ...cloneInitialState() });
      },
    }),
    {
      name: SAVE_STORAGE_KEY,
      storage: createJSONStorage(() => getSafeStorage()),
      partialize: (state) => extractGameState(state),
    },
  ),
);
