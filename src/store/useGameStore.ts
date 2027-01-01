import { create } from 'zustand';
import { createJSONStorage, persist, type StateStorage } from 'zustand/middleware';
import { ARCHETYPE_BY_ID } from '../data/archetypes';
import { rollEquipmentFromTier } from '../data/equipment';
import {
  EXPEDITION_BY_ID,
  rollExpeditionDrop,
  rollExpeditionGems,
  rollExpeditionPotions,
  rollRangeInt,
} from '../data/expeditions';
import { FLOOR_BY_NUMBER } from '../data/floors';
import {
  initCombatState,
  issueMasterCommand,
  rollFallenEquipmentFates,
  stepCombat,
  type CommandResult,
  type MasterCommand,
} from '../engine/combatEngine';
import {
  getGildedMimicDropTier,
  resolveExpeditionEventChoice,
  startExpeditionEncounter,
  type EncounterRollResult,
} from '../engine/expeditionEngine';
import {
  emergencyRecruit as runEmergencyRecruit,
  summonHeroes,
  type SummonResult,
} from '../engine/gachaEngine';
import {
  findStrikingPartyHeroes,
  maybeTriggerLobbyDrama,
  resolveLobbyDramaChoice,
} from '../engine/lobbyDramaEngine';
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
  INITIAL_POTIONS,
  getActivePartyIds,
  type ActiveCombatState,
  type ActiveExpeditionEvent,
  type CombatOutcomeSnapshot,
  type EquipmentFate,
  type EquipmentItem,
  type EquipmentSlot,
  type ExpeditionEventOutcome,
  type GameState,
  type Hero,
  type LobbyDramaEvent,
  type LobbyDramaOutcome,
  type Parties,
  type PartyId,
} from '../types';
import {
  decodeSave,
  encodeSave,
  extractGameState,
  normalizeParties,
  type DecodeSaveResult,
} from '../utils/saveCodec';

export const SAVE_STORAGE_KEY = 'masters-spire-save-v1';
export const POTION_SHOP_COST = 120;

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
    parties: { 1: [], 2: [] },
    activePartyId: 1,
    potions: INITIAL_POTIONS,
    fallenRoster: [],
    inventory: [],
    activeCombatState: null,
    activeExpeditionEvent: null,
    pendingLobbyEvent: null,
    proceduralTraits: {},
    settings: { ...INITIAL_GAME_STATE.settings },
  };
}

export type ActionResult<T extends object = object> =
  | ({ ok: true } & T)
  | { ok: false; reason: string };

export type ResolveCombatSummary = {
  status: 'VICTORY' | 'DEFEAT' | 'RETREATED' | 'ESCAPED';
  floor: number;
  expeditionZoneId?: string;
  isFirstClear: boolean;
  goldGained: number;
  gemsGained: number;
  expPerHero: number;
  potionsGained: number;
  fallenIds: string[];
  voucherGranted: boolean;
  droppedEquipment: EquipmentItem | null;
  equipmentFates: EquipmentFate[];
  mimicEscaped?: boolean;
};

export interface GameStore extends GameState {
  // Party management
  setActivePartyId: (partyId: PartyId) => void;
  setParty: (heroIds: string[], partyId?: PartyId) => ActionResult;
  assignToParty: (heroId: string, targetPartyId: PartyId) => ActionResult;
  removeFromParty: (heroId: string) => ActionResult;
  togglePartyMember: (heroId: string, partyId?: PartyId) => ActionResult;

  // Equipment management
  equipItem: (heroId: string, itemId: string) => ActionResult;
  unequipItem: (heroId: string, slot: EquipmentSlot) => ActionResult;
  salvageItem: (itemId: string) => ActionResult<{ goldGained: number }>;

  // Lobby facilities
  summon: (count: 1 | 5, rng?: () => number) => SummonResult;
  emergencyRecruit: (rng?: () => number) => SummonResult;
  trainHero: (
    heroId: string,
    rng?: () => number,
  ) => ActionResult<{ expGained: number; goldCost: number }>;
  synthesize: (mainHeroId: string, fodderIds: string[]) => SynthesisResult;
  restAtDorm: () => ActionResult<{ goldCost: number; usedVoucher: boolean }>;
  buyPotion: () => ActionResult<{ goldCost: number; potions: number }>;

  // Lobby Drama events
  resolveLobbyDrama: (
    option: 1 | 2 | 3,
    rng?: () => number,
  ) => ActionResult<{ outcome: LobbyDramaOutcome }>;
  dismissLobbyDrama: () => void;

  // Combat & Anti-F5 persistence
  startFloor: (floor: number) => ActionResult<{ combat: ActiveCombatState }>;
  startExpedition: (
    zoneId: string,
    rng?: () => number,
  ) => ActionResult<{
    encounterKind: EncounterRollResult['kind'];
    combat?: ActiveCombatState;
    event?: ActiveExpeditionEvent;
  }>;
  resolveExpeditionEvent: (
    choice: 'A' | 'B',
    rng?: () => number,
  ) => ActionResult<{
    triggeredCombat?: ActiveCombatState;
    outcome?: ExpeditionEventOutcome;
  }>;
  dismissExpeditionEvent: (rng?: () => number) => void;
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
  const floorDef = FLOOR_BY_NUMBER[combat.floor];
  const isVictory = combat.status === 'VICTORY';
  const isEscaped = combat.status === 'ESCAPED';

  let droppedEquipment: EquipmentItem | null = null;
  let goldGained = 0;
  let gemsGained = 0;
  let expPerHero = 0;
  let potionsGained = 0;
  let mimicEscaped = false;

  if (zone) {
    if (combat.isHiddenBoss && isVictory) {
      // 100% Guaranteed Tier 4 Relic + 120-200 Gems + large EXP
      droppedEquipment = rollEquipmentFromTier(4, rng);
      gemsGained = rollRangeInt(120, 200, rng);
      goldGained = Math.round(zone.goldReward * 1.5);
      expPerHero = Math.round(zone.expPerHero * 2.2);
      potionsGained = rollExpeditionPotions(rng);
    } else if (combat.isGildedMimic && isVictory) {
      // 500-800 Gold + 80-120 Gems + 80% drop 1 Tier above zone (max Tier 3)
      goldGained = rollRangeInt(500, 800, rng);
      gemsGained = rollRangeInt(80, 120, rng);
      droppedEquipment =
        rng() < 0.8 ? rollEquipmentFromTier(getGildedMimicDropTier(zone), rng) : null;
      expPerHero = zone.expPerHero;
      potionsGained = rollExpeditionPotions(rng);
    } else if (combat.isGildedMimic && isEscaped) {
      // Mimic fled: 0 loot, party safe, small EXP
      goldGained = 0;
      gemsGained = 0;
      droppedEquipment = null;
      expPerHero = Math.round(zone.expPerHero * 0.25);
      mimicEscaped = true;
    } else if (isVictory) {
      const bonus = combat.dropBonus ?? 0;
      droppedEquipment = rollExpeditionDrop(zone, rng, bonus);
      gemsGained = rollExpeditionGems(zone, rng, bonus);
      goldGained = zone.goldReward;
      expPerHero = zone.expPerHero;
      potionsGained = rollExpeditionPotions(rng);
    }
  } else if (isVictory) {
    goldGained = combat.isFirstClear
      ? floorDef.firstClearGold
      : Math.floor(floorDef.firstClearGold * 0.3);
    gemsGained = combat.isFirstClear ? floorDef.firstClearGems : 0;
    expPerHero = floorExpPerHero(combat.floor, combat.isFirstClear);
  }

  const fallenUnitIds = new Set(
    combat.units
      .filter((u) => u.side === 'ALLY' && (!u.alive || u.currentHp <= 0))
      .map((u) => u.id),
  );
  const fallenHeroes = activeRoster.filter((h) => fallenUnitIds.has(h.id));
  const equipmentFates = rollFallenEquipmentFates(fallenHeroes, rng);

  return {
    droppedEquipment,
    equipmentFates,
    goldGained,
    gemsGained,
    expPerHero,
    ...(potionsGained > 0 ? { potionsGained } : {}),
    ...(mimicEscaped ? { mimicEscaped: true } : {}),
  };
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

      setActivePartyId: (partyId) => {
        const state = get();
        if (state.activeCombatState || state.activeExpeditionEvent) return;
        set({ activePartyId: partyId });
      },

      setParty: (heroIds, partyId) => {
        const state = get();
        if (state.activeCombatState) {
          return { ok: false, reason: 'Tidak bisa mengubah party saat bertarung.' };
        }
        const targetId: PartyId = partyId ?? state.activePartyId;
        const otherId: PartyId = targetId === 1 ? 2 : 1;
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
        const otherSet = new Set(state.parties[otherId]);
        if (unique.some((id) => otherSet.has(id))) {
          return {
            ok: false,
            reason: `Hero sudah berada di Party ${otherId}. Satu hero hanya boleh di 1 party.`,
          };
        }
        set({
          parties: {
            ...state.parties,
            [targetId]: unique,
          },
        });
        return { ok: true };
      },

      assignToParty: (heroId, targetPartyId) => {
        const state = get();
        if (state.activeCombatState) {
          return { ok: false, reason: 'Tidak bisa mengubah party saat bertarung.' };
        }
        const hero = state.activeRoster.find((h) => h.id === heroId && h.status === 'ALIVE');
        if (!hero) {
          return { ok: false, reason: 'Hero tidak valid atau sudah gugur.' };
        }
        const otherId: PartyId = targetPartyId === 1 ? 2 : 1;
        if (state.parties[targetPartyId].includes(heroId)) {
          return { ok: true };
        }
        if (state.parties[targetPartyId].length >= 4) {
          return { ok: false, reason: `Party ${targetPartyId} sudah penuh (maksimal 4 hero).` };
        }
        set({
          parties: {
            ...state.parties,
            [otherId]: state.parties[otherId].filter((id) => id !== heroId),
            [targetPartyId]: [...state.parties[targetPartyId], heroId],
          },
        });
        return { ok: true };
      },

      removeFromParty: (heroId) => {
        const state = get();
        if (state.activeCombatState) {
          return { ok: false, reason: 'Tidak bisa mengubah party saat bertarung.' };
        }
        set({
          parties: {
            1: state.parties[1].filter((id) => id !== heroId),
            2: state.parties[2].filter((id) => id !== heroId),
          },
        });
        return { ok: true };
      },

      togglePartyMember: (heroId, partyId) => {
        const state = get();
        const targetId: PartyId = partyId ?? state.activePartyId;
        if (state.parties[targetId].includes(heroId)) {
          return get().removeFromParty(heroId);
        }
        return get().assignToParty(heroId, targetId);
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
          parties: { 1: res.pulled.map((h) => h.id), 2: [] },
          activePartyId: 1,
        });
        return res;
      },

      trainHero: (heroId, rng) => {
        const state = get();
        if (state.activeCombatState) {
          return { ok: false, reason: 'Tidak bisa latihan saat bertarung.' };
        }
        if (state.pendingLobbyEvent) {
          return { ok: false, reason: 'Selesaikan drama di Lobby terlebih dahulu.' };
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

        const nextRoster = state.activeRoster.map((h) => (h.id === heroId ? updatedHero : h));
        const nextDay = state.dayCount + 1;
        const snapshotForDrama: GameState = {
          ...extractGameState(state),
          dayCount: nextDay,
          resources: {
            ...state.resources,
            gold: state.resources.gold - goldCost,
          },
          activeRoster: nextRoster,
        };
        const triggeredDrama: LobbyDramaEvent | null = maybeTriggerLobbyDrama(snapshotForDrama, rng);

        set({
          dayCount: nextDay,
          resources: snapshotForDrama.resources,
          activeRoster: nextRoster,
          pendingLobbyEvent: triggeredDrama,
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

      buyPotion: () => {
        const state = get();
        if (state.activeCombatState) {
          return { ok: false, reason: 'Tidak bisa membeli suplai saat bertarung.' };
        }
        if (state.resources.gold < POTION_SHOP_COST) {
          return {
            ok: false,
            reason: `Gold tidak cukup (butuh ${POTION_SHOP_COST} Gold).`,
          };
        }
        const nextPotions = state.potions + 1;
        set({
          resources: {
            ...state.resources,
            gold: state.resources.gold - POTION_SHOP_COST,
          },
          potions: nextPotions,
        });
        return { ok: true, goldCost: POTION_SHOP_COST, potions: nextPotions };
      },

      resolveLobbyDrama: (option, rng) => {
        const state = get();
        const res = resolveLobbyDramaChoice(extractGameState(state), option, rng);
        if (!res.ok) return res;
        set({
          resources: res.nextState.resources,
          activeRoster: res.nextState.activeRoster,
          parties: res.nextState.parties,
          fallenRoster: res.nextState.fallenRoster,
          inventory: res.nextState.inventory ?? state.inventory ?? [],
          pendingLobbyEvent: res.nextState.pendingLobbyEvent ?? null,
        });
        return { ok: true, outcome: res.outcome };
      },

      dismissLobbyDrama: () => {
        set({ pendingLobbyEvent: null });
      },

      startFloor: (floor) => {
        const state = get();
        if (state.activeCombatState) {
          return { ok: false, reason: 'Masih ada pertarungan yang berlangsung.' };
        }
        if (state.activeExpeditionEvent) {
          return { ok: false, reason: 'Selesaikan event Reruntuhan Luar terlebih dahulu.' };
        }
        if (state.pendingLobbyEvent) {
          return { ok: false, reason: 'Selesaikan drama di Lobby terlebih dahulu.' };
        }
        const floorDef = FLOOR_BY_NUMBER[floor];
        if (!floorDef) {
          return { ok: false, reason: 'Lantai tidak valid.' };
        }
        if (floor > state.highestFloorCleared + 1) {
          return { ok: false, reason: `Lantai ${floor} belum terbuka.` };
        }

        const party = getActivePartyIds(state)
          .map((id) => state.activeRoster.find((h) => h.id === id && h.status === 'ALIVE'))
          .filter((h): h is Hero => Boolean(h));

        if (party.length === 0) {
          return { ok: false, reason: 'Pilih minimal 1 hero hidup ke dalam party.' };
        }

        const striking = findStrikingPartyHeroes(state);
        if (striking.length > 0) {
          const otherPartyId = state.activePartyId === 1 ? 2 : 1;
          const names = striking.map((h) => h.name).join(', ');
          return {
            ok: false,
            reason: `${names} sedang MOGOK hari ini! Ganti anggota party atau gunakan Party ${otherPartyId}.`,
          };
        }

        const isFirstClear = floor > state.highestFloorCleared;
        const combat = initCombatState(floor, party, isFirstClear);

        set({
          dayCount: state.dayCount + 1,
          activeCombatState: combat,
        });

        return { ok: true, combat };
      },

      startExpedition: (zoneId, rng) => {
        const state = get();
        const res = startExpeditionEncounter(extractGameState(state), zoneId, rng);
        if (!res.ok) return res;

        set({
          dayCount: res.nextState.dayCount,
          activeRoster: res.nextState.activeRoster,
          activeCombatState: res.nextState.activeCombatState,
          activeExpeditionEvent: res.nextState.activeExpeditionEvent ?? null,
        });

        return {
          ok: true,
          encounterKind: res.encounterKind,
          combat: res.combat,
          event: res.event,
        };
      },

      resolveExpeditionEvent: (choice, rng) => {
        const state = get();
        const res = resolveExpeditionEventChoice(extractGameState(state), choice, rng);
        if (!res.ok) return res;

        set({
          resources: res.nextState.resources,
          potions: res.nextState.potions,
          activeRoster: res.nextState.activeRoster,
          inventory: res.nextState.inventory ?? state.inventory ?? [],
          activeCombatState: res.nextState.activeCombatState,
          activeExpeditionEvent: res.nextState.activeExpeditionEvent ?? null,
        });

        return {
          ok: true,
          triggeredCombat: res.triggeredCombat,
          outcome: res.outcome,
        };
      },

      dismissExpeditionEvent: (rng) => {
        const state = get();
        const snapshot: GameState = {
          ...extractGameState(state),
          activeExpeditionEvent: null,
        };
        const triggeredDrama = maybeTriggerLobbyDrama(snapshot, rng);
        set({
          activeExpeditionEvent: null,
          pendingLobbyEvent: state.pendingLobbyEvent ?? triggeredDrama,
        });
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
        if (cmd.type === 'POTION' && state.potions <= 0) {
          return { ok: false, reason: 'Stok Potion habis!' };
        }
        const res = issueMasterCommand(state.activeCombatState, cmd, rng, state.proceduralTraits);
        if (!res.ok) return res;
        const finalized = finalizeCombatOutcomeIfEnded(res.state, state.activeRoster, rng);
        const nextPotions = cmd.type === 'POTION' ? Math.max(0, state.potions - 1) : state.potions;
        set({ activeCombatState: finalized, potions: nextPotions });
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
        const isEscaped = finalStatus === 'ESCAPED';

        const goldGained =
          outcome.goldGained ??
          (isVictory
            ? zone
              ? zone.goldReward
              : combat.isFirstClear
                ? floorDef.firstClearGold
                : Math.floor(floorDef.firstClearGold * 0.3)
            : 0);
        const gemsGained =
          outcome.gemsGained ??
          (!zone && isVictory && combat.isFirstClear ? floorDef.firstClearGems : 0);
        const baseExp =
          outcome.expPerHero ??
          (isVictory
            ? zone
              ? zone.expPerHero
              : floorExpPerHero(combat.floor, combat.isFirstClear)
            : 0);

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
            ...(unit.isAwakened
              ? {
                  isAwakened: true,
                  awakeningPassiveId: unit.awakeningPassiveId ?? hero.awakeningPassiveId ?? null,
                }
              : {}),
          };

          if ((isVictory || isEscaped) && baseExp > 0) {
            const expMult = getTraitStatMult(
              updated.traits,
              'EXP',
              ['PASSIVE'],
              state.proceduralTraits,
            );
            updated = applyExpToHero(updated, Math.floor(baseExp * expMult));
          }

          const arch = ARCHETYPE_BY_ID[updated.archetypeId];
          if (arch) {
            const { maxHp } = computeHeroStats(updated, arch);
            updated = { ...updated, currentHp: Math.min(maxHp, updated.currentHp) };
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
        const nextParties: Parties = {
          1: state.parties[1].filter((id) => !fallenIdSet.has(id)),
          2: state.parties[2].filter((id) => !fallenIdSet.has(id)),
        };
        const potionsGained = outcome.potionsGained ?? 0;
        const nextHighestFloor =
          !zone && isVictory
            ? Math.max(state.highestFloorCleared, combat.floor)
            : state.highestFloorCleared;
        const voucherGranted =
          !zone && isVictory && combat.isFirstClear && combat.floor === 5;

        const postCombatSnapshot: GameState = {
          ...extractGameState(state),
          resources: {
            ...state.resources,
            gold: state.resources.gold + goldGained,
            gems: state.resources.gems + gemsGained,
          },
          potions: state.potions + potionsGained,
          highestFloorCleared: nextHighestFloor,
          dormFreeVoucher: state.dormFreeVoucher || voucherGranted,
          activeRoster: nextActiveRoster,
          parties: nextParties,
          fallenRoster: [...state.fallenRoster, ...newlyFallen],
          inventory: nextInventory,
          activeCombatState: null,
        };
        const triggeredDrama = maybeTriggerLobbyDrama(postCombatSnapshot, rng);

        set({
          resources: postCombatSnapshot.resources,
          potions: postCombatSnapshot.potions,
          highestFloorCleared: nextHighestFloor,
          dormFreeVoucher: postCombatSnapshot.dormFreeVoucher,
          activeRoster: nextActiveRoster,
          parties: nextParties,
          fallenRoster: postCombatSnapshot.fallenRoster,
          inventory: nextInventory,
          activeCombatState: null,
          pendingLobbyEvent: state.pendingLobbyEvent ?? triggeredDrama,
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
            potionsGained,
            fallenIds: newlyFallen.map((h) => h.id),
            voucherGranted,
            droppedEquipment: outcome.droppedEquipment,
            equipmentFates: outcome.equipmentFates,
            ...(outcome.mimicEscaped ? { mimicEscaped: true } : {}),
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
      merge: (persistedState, currentState) => {
        if (!persistedState || typeof persistedState !== 'object') {
          return currentState;
        }
        const raw = persistedState as Partial<GameState> & { partyIds?: string[] };
        const { partyIds: legacyPartyIds, parties: rawParties, activePartyId, potions, activeCombatState, ...rest } =
          raw;
        return {
          ...currentState,
          ...rest,
          parties: normalizeParties(rawParties, legacyPartyIds),
          activePartyId: activePartyId === 2 ? 2 : 1,
          potions: typeof potions === 'number' ? potions : INITIAL_POTIONS,
          activeCombatState: activeCombatState
            ? {
                ...activeCombatState,
                guardFatigueStacks: activeCombatState.guardFatigueStacks ?? 0,
              }
            : null,
        };
      },
    },
  ),
);
