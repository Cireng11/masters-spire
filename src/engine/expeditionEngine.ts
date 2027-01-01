import { ARCHETYPE_BY_ID } from '../data/archetypes';
import { rollEquipmentFromTier } from '../data/equipment';
import {
  ENCOUNTER_PROBABILITIES,
  EXPEDITION_EVENT_DEFINITIONS,
  NORMAL_EXPEDITION_EVENT_IDS,
} from '../data/expeditionEvents';
import {
  EXPEDITION_BY_ID,
  rollRangeInt,
  type ExpeditionZone,
} from '../data/expeditions';
import {
  getActivePartyIds,
  type ActiveCombatState,
  type ActiveExpeditionEvent,
  type EquipmentItem,
  type EquipmentTier,
  type ExpeditionEventId,
  type ExpeditionEventOutcome,
  type GameState,
  type Hero,
} from '../types';
import {
  initExpeditionCombatState,
  initGildedMimicCombatState,
  initRiftSovereignCombatState,
} from './combatEngine';
import { applyExpToHero, computeHeroStats, getTraitStatMult, isHeroOnStrike } from './stats';

export type EncounterRollResult =
  | { kind: 'COMBAT' }
  | { kind: 'EVENT'; eventId: ExpeditionEventId; isAnomaly: false }
  | { kind: 'HIDDEN_BOSS'; eventId: 'HIDDEN_RIFT_SOVEREIGN'; isAnomaly: true }
  | { kind: 'HIDDEN_MIMIC'; isAnomaly: true }
  | { kind: 'HIDDEN_NPC'; eventId: 'HIDDEN_WANDERING_FORGEMASTER'; isAnomaly: true };

export type StartExpeditionResult =
  | {
      ok: true;
      nextState: GameState;
      encounterKind: EncounterRollResult['kind'];
      combat?: ActiveCombatState;
      event?: ActiveExpeditionEvent;
    }
  | { ok: false; reason: string };

export type ResolveEventResult =
  | {
      ok: true;
      nextState: GameState;
      triggeredCombat?: ActiveCombatState;
      outcome?: ExpeditionEventOutcome;
    }
  | { ok: false; reason: string };

export interface BestEquipmentMatch {
  item: EquipmentItem;
  location: 'HERO_WEAPON' | 'HERO_ARMOR' | 'INVENTORY';
  heroId?: string;
  ownerName: string;
}

function nextEventInstanceId(rng?: () => number): string {
  if (!rng && typeof globalThis.crypto?.randomUUID === 'function') {
    return `evt_${globalThis.crypto.randomUUID()}`;
  }
  const r = rng ? rng() : Math.random();
  return `evt_${Date.now().toString(36)}_${Math.floor(r * 1e9).toString(36)}`;
}

/**
 * Rolls Outer Ruins encounter table:
 * - 38% Combat (0.00 - 0.38)
 * - 54% Normal Random Events (0.38 - 0.92; 6 events x 9% each)
 * -  8% Hidden Anomaly (0.92 - 1.00):
 *    - 3% Hidden Boss: Rift Sovereign (0.92 - 0.95)
 *    - 3% Hidden Enemy: Gilded Mimic (0.95 - 0.98)
 *    - 2% Hidden NPC: Wandering Forgemaster (0.98 - 1.00)
 */
export function rollExpeditionEncounter(
  rng: () => number = Math.random,
): EncounterRollResult {
  const r = rng();
  const combatEnd = ENCOUNTER_PROBABILITIES.COMBAT; // 0.38
  const eventsEnd = combatEnd + ENCOUNTER_PROBABILITIES.NORMAL_EVENTS; // 0.92
  const bossEnd = eventsEnd + ENCOUNTER_PROBABILITIES.HIDDEN_BOSS; // 0.95
  const mimicEnd = bossEnd + ENCOUNTER_PROBABILITIES.HIDDEN_MIMIC; // 0.98

  if (r < combatEnd) {
    return { kind: 'COMBAT' };
  }

  if (r < eventsEnd) {
    const normalized = (r - combatEnd) / ENCOUNTER_PROBABILITIES.NORMAL_EVENTS;
    const idx = Math.min(
      NORMAL_EXPEDITION_EVENT_IDS.length - 1,
      Math.floor(normalized * NORMAL_EXPEDITION_EVENT_IDS.length),
    );
    return {
      kind: 'EVENT',
      eventId: NORMAL_EXPEDITION_EVENT_IDS[idx],
      isAnomaly: false,
    };
  }

  if (r < bossEnd) {
    return {
      kind: 'HIDDEN_BOSS',
      eventId: 'HIDDEN_RIFT_SOVEREIGN',
      isAnomaly: true,
    };
  }

  if (r < mimicEnd) {
    return {
      kind: 'HIDDEN_MIMIC',
      isAnomaly: true,
    };
  }

  return {
    kind: 'HIDDEN_NPC',
    eventId: 'HIDDEN_WANDERING_FORGEMASTER',
    isAnomaly: true,
  };
}

function getHeroMaxHp(hero: Hero): number {
  const arch = ARCHETYPE_BY_ID[hero.archetypeId];
  return arch ? computeHeroStats(hero, arch).maxHp : Math.max(1, hero.currentHp);
}

function updatePartyHeroes(
  roster: Hero[],
  partyIds: string[],
  updater: (hero: Hero) => Hero,
): Hero[] {
  const partySet = new Set(partyIds);
  return roster.map((h) => {
    if (h.status !== 'ALIVE' || !partySet.has(h.id)) return h;
    return updater(h);
  });
}

function applyExpToParty(
  state: GameState,
  baseExp: number,
): Hero[] {
  if (baseExp <= 0) return state.activeRoster;
  return updatePartyHeroes(state.activeRoster, getActivePartyIds(state), (hero) => {
    const expMult = getTraitStatMult(
      hero.traits,
      'EXP',
      ['PASSIVE'],
      state.proceduralTraits,
    );
    let updated = applyExpToHero(hero, Math.floor(baseExp * expMult));
    const maxHp = getHeroMaxHp(updated);
    updated = { ...updated, currentHp: Math.min(maxHp, updated.currentHp) };
    return updated;
  });
}

function applyMoraleToParty(
  roster: Hero[],
  partyIds: string[],
  delta: number,
): Hero[] {
  if (delta === 0) return roster;
  return updatePartyHeroes(roster, partyIds, (hero) => ({
    ...hero,
    morale: Math.max(0, Math.min(100, hero.morale + delta)),
  }));
}

function applyHpPercentDeltaToHeroes(
  roster: Hero[],
  targetHeroIds: Set<string>,
  pctDelta: number,
): Hero[] {
  return roster.map((hero) => {
    if (hero.status !== 'ALIVE' || !targetHeroIds.has(hero.id)) return hero;
    const maxHp = getHeroMaxHp(hero);
    const delta = Math.round(maxHp * pctDelta);
    const nextHp =
      pctDelta < 0
        ? Math.max(1, hero.currentHp + delta)
        : Math.min(maxHp, hero.currentHp + delta);
    return { ...hero, currentHp: nextHp };
  });
}

function equipmentPowerScore(item: EquipmentItem): number {
  return (
    item.tier * 1000 +
    item.bonusAtk * 5 +
    item.bonusDef * 4 +
    item.bonusHp * 1 +
    item.bonusSpd * 10
  );
}

export function findBestUntemperedEquipment(state: GameState): BestEquipmentMatch | null {
  const candidates: BestEquipmentMatch[] = [];
  const partySet = new Set(getActivePartyIds(state));

  // Check active roster (party heroes get a small tie-breaker preference via order)
  const orderedHeroes = [
    ...state.activeRoster.filter((h) => h.status === 'ALIVE' && partySet.has(h.id)),
    ...state.activeRoster.filter((h) => h.status === 'ALIVE' && !partySet.has(h.id)),
  ];

  for (const hero of orderedHeroes) {
    if (hero.equipment?.weapon && !hero.equipment.weapon.isTempered) {
      candidates.push({
        item: hero.equipment.weapon,
        location: 'HERO_WEAPON',
        heroId: hero.id,
        ownerName: hero.name,
      });
    }
    if (hero.equipment?.armor && !hero.equipment.armor.isTempered) {
      candidates.push({
        item: hero.equipment.armor,
        location: 'HERO_ARMOR',
        heroId: hero.id,
        ownerName: hero.name,
      });
    }
  }

  for (const item of state.inventory ?? []) {
    if (!item.isTempered) {
      candidates.push({
        item,
        location: 'INVENTORY',
        ownerName: 'Inventory',
      });
    }
  }

  if (candidates.length === 0) return null;

  candidates.sort((a, b) => equipmentPowerScore(b.item) - equipmentPowerScore(a.item));
  return candidates[0];
}

export function temperEquipmentItem(item: EquipmentItem): EquipmentItem {
  return {
    ...item,
    name: item.name.startsWith('[Tempered] ') ? item.name : `[Tempered] ${item.name}`,
    bonusHp: Math.round(item.bonusHp * 1.35),
    bonusAtk: Math.round(item.bonusAtk * 1.35),
    bonusDef: Math.round(item.bonusDef * 1.35),
    bonusSpd: Math.round(item.bonusSpd * 1.35),
    sellGold: Math.round(item.sellGold * 1.35),
    isTempered: true,
  };
}

export function startExpeditionEncounter(
  state: GameState,
  zoneId: string,
  rng: () => number = Math.random,
): StartExpeditionResult {
  if (state.activeCombatState) {
    return { ok: false, reason: 'Masih ada pertarungan yang berlangsung.' };
  }
  if (state.activeExpeditionEvent) {
    return { ok: false, reason: 'Selesaikan event Reruntuhan Luar yang sedang aktif terlebih dahulu.' };
  }
  if (state.pendingLobbyEvent) {
    return { ok: false, reason: 'Selesaikan drama di Lobby terlebih dahulu.' };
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

  const activePartyIds = getActivePartyIds(state);
  const party = activePartyIds
    .map((id) => state.activeRoster.find((h) => h.id === id && h.status === 'ALIVE'))
    .filter((h): h is Hero => Boolean(h));

  if (party.length === 0) {
    return { ok: false, reason: 'Pilih minimal 1 hero hidup ke dalam party.' };
  }

  const striking = party.filter((h) => isHeroOnStrike(h, state.dayCount));
  if (striking.length > 0) {
    const otherPartyId = state.activePartyId === 1 ? 2 : 1;
    const names = striking.map((h) => h.name).join(', ');
    return {
      ok: false,
      reason: `${names} sedang MOGOK hari ini! Ganti anggota party atau gunakan Party ${otherPartyId}.`,
    };
  }

  const roll = rollExpeditionEncounter(rng);
  const nextDay = state.dayCount + 1;

  if (roll.kind === 'COMBAT') {
    const combat = initExpeditionCombatState(zone.id, party);
    return {
      ok: true,
      encounterKind: 'COMBAT',
      combat,
      nextState: {
        ...state,
        dayCount: nextDay,
        activeCombatState: combat,
        activeExpeditionEvent: null,
      },
    };
  }

  if (roll.kind === 'HIDDEN_MIMIC') {
    const combat = initGildedMimicCombatState(zone.id, party);
    return {
      ok: true,
      encounterKind: 'HIDDEN_MIMIC',
      combat,
      nextState: {
        ...state,
        dayCount: nextDay,
        activeCombatState: combat,
        activeExpeditionEvent: null,
      },
    };
  }

  const def = EXPEDITION_EVENT_DEFINITIONS[roll.eventId];
  let nextRoster = state.activeRoster;
  let initialEffectApplied = false;
  let initialEffectSummary: string | undefined;

  // TOXIC_COLLAPSE immediately applies -15% Max HP (min 1 HP) & -10 Morale on spawn (anti-F5!)
  if (roll.eventId === 'TOXIC_COLLAPSE') {
    const partySet = new Set(party.map((h) => h.id));
    nextRoster = applyHpPercentDeltaToHeroes(nextRoster, partySet, -0.15);
    nextRoster = applyMoraleToParty(nextRoster, activePartyIds, -10);
    initialEffectApplied = true;
    initialEffectSummary = 'Seluruh party terkena -15% Max HP (min 1 HP) & -10 Morale!';
  }

  const event: ActiveExpeditionEvent = {
    id: nextEventInstanceId(rng),
    zoneId: zone.id,
    eventId: roll.eventId,
    isAnomaly: roll.isAnomaly,
    title: def.title,
    description: def.description,
    portraitSlug: def.portraitSlug,
    initialEffectApplied,
    initialEffectSummary,
    outcome: null,
  };

  return {
    ok: true,
    encounterKind: roll.kind,
    event,
    nextState: {
      ...state,
      dayCount: nextDay,
      activeRoster: nextRoster,
      activeExpeditionEvent: event,
    },
  };
}

function getZoneGemReward(zone: ExpeditionZone, rng: () => number): number {
  return rollRangeInt(zone.gemRewardRange[0], zone.gemRewardRange[1], rng);
}

export function resolveExpeditionEventChoice(
  state: GameState,
  choice: 'A' | 'B',
  rng: () => number = Math.random,
): ResolveEventResult {
  const activeEvent = state.activeExpeditionEvent;
  if (!activeEvent) {
    return { ok: false, reason: 'Tidak ada event Reruntuhan Luar yang aktif.' };
  }
  if (activeEvent.outcome) {
    return { ok: false, reason: 'Event ini sudah diselesaikan.' };
  }

  const zone = EXPEDITION_BY_ID[activeEvent.zoneId];
  if (!zone) {
    return { ok: false, reason: 'Zona ekspedisi tidak ditemukan.' };
  }

  const activePartyIds = getActivePartyIds(state);
  const party = activePartyIds
    .map((id) => state.activeRoster.find((h) => h.id === id && h.status === 'ALIVE'))
    .filter((h): h is Hero => Boolean(h));
  const partySet = new Set(party.map((h) => h.id));

  let nextRoster = state.activeRoster;
  let nextGold = state.resources.gold;
  let nextGems = state.resources.gems;
  let nextPotions = state.potions;
  let nextInventory = [...(state.inventory ?? [])];
  let outcome: ExpeditionEventOutcome;

  switch (activeEvent.eventId) {
    case 'LOCKED_CHEST': {
      if (choice === 'A') {
        const roll = rng();
        if (roll < 0.5) {
          // 50% Equipment Tier Zona or Gem + 1 Potion
          nextPotions += 1;
          if (rng() < 0.5) {
            const item = rollEquipmentFromTier(zone.dropTier, rng);
            nextInventory.push(item);
            outcome = {
              choice: 'A',
              title: 'Peti Berhasil Dibongkar!',
              description: `Gembok patah dengan mulus. Party menemukan ${item.name} dan +1 Potion di dalamnya!`,
              potionsDelta: 1,
              droppedEquipment: item,
            };
          } else {
            const gems = getZoneGemReward(zone, rng);
            nextGems += gems;
            outcome = {
              choice: 'A',
              title: 'Kantong Permata & Suplai Ditemukan!',
              description: `Peti berisi kantong permata berkilau (+${gems} Gems) dan +1 Potion.`,
              gemsDelta: gems,
              potionsDelta: 1,
            };
          }
        } else {
          // 50% Trap: -25% Max HP to 1-2 party heroes (min 1 HP), -10 Morale
          const victimCount = party.length <= 1 ? 1 : rng() < 0.5 ? 1 : 2;
          const shuffled = [...party].sort(() => rng() - 0.5);
          const victims = shuffled.slice(0, victimCount);
          const victimIds = new Set(victims.map((v) => v.id));
          nextRoster = applyHpPercentDeltaToHeroes(nextRoster, victimIds, -0.25);
          nextRoster = applyMoraleToParty(nextRoster, activePartyIds, -10);
          outcome = {
            choice: 'A',
            title: 'Jebakan Peti Meledak!',
            description: `Jarum beracun melesat keluar! ${victims.map((v) => v.name).join(' & ')} terkena -25% Max HP dan moral party turun.`,
            moraleDelta: -10,
            hpSummary: `${victims.map((v) => v.name).join(', ')} (-25% Max HP)`,
          };
        }
      } else {
        const exp = Math.round(zone.expPerHero * 0.35);
        nextRoster = applyExpToParty({ ...state, activeRoster: nextRoster }, exp);
        nextRoster = applyMoraleToParty(nextRoster, activePartyIds, 5);
        outcome = {
          choice: 'B',
          title: 'Keputusan Bijak',
          description: 'Party memilih tidak mengambil risiko dan memetakan jalur sekitar dengan tenang.',
          expPerHero: exp,
          moraleDelta: 5,
        };
      }
      break;
    }

    case 'SHADOW_MERCHANT': {
      if (choice === 'A') {
        if (nextGold < zone.merchantCost) {
          return {
            ok: false,
            reason: `Gold tidak cukup (butuh ${zone.merchantCost} Gold).`,
          };
        }
        nextGold -= zone.merchantCost;
        if (rng() < 0.65) {
          const item = rollEquipmentFromTier(zone.dropTier, rng);
          nextInventory.push(item);
          outcome = {
            choice: 'A',
            title: 'Transaksi Menguntungkan!',
            description: `Peti misteri ternyata berisi ${item.name} asli berkualitas tinggi!`,
            goldDelta: -zone.merchantCost,
            droppedEquipment: item,
          };
        } else {
          nextRoster = applyMoraleToParty(nextRoster, activePartyIds, -5);
          outcome = {
            choice: 'A',
            title: 'Peti Palsu!',
            description:
              'Saat dibuka, peti hanya berisi batu bata berdebu. Pedagang Bayangan sudah lenyap dalam kabut!',
            goldDelta: -zone.merchantCost,
            moraleDelta: -5,
          };
        }
      } else {
        const gold = Math.round(zone.goldReward * 0.4);
        const exp = Math.round(zone.expPerHero * 0.35);
        nextGold += gold;
        nextRoster = applyExpToParty({ ...state, activeRoster: nextRoster }, exp);
        outcome = {
          choice: 'B',
          title: 'Pertukaran Informasi',
          description: 'Pedagang membayar informasi rute monster dan memberi petunjuk taktis bagi party.',
          goldDelta: gold,
          expPerHero: exp,
        };
      }
      break;
    }

    case 'ABANDONED_CAMP': {
      if (choice === 'A') {
        nextRoster = applyHpPercentDeltaToHeroes(nextRoster, partySet, 0.3);
        nextRoster = applyMoraleToParty(nextRoster, activePartyIds, 10);
        outcome = {
          choice: 'A',
          title: 'Istirahat di Perkemahan',
          description: 'Party menghangatkan diri di dekat api unggun. Luka ringan terobati dan semangat pulih.',
          moraleDelta: 10,
          hpSummary: 'Seluruh party pulih +30% Max HP',
        };
      } else {
        if (rng() < 0.5) {
          const gems = getZoneGemReward(zone, rng);
          const gold = Math.round(zone.goldReward * 0.6);
          const potions = rollRangeInt(1, 2, rng);
          nextGems += gems;
          nextGold += gold;
          nextPotions += potions;
          outcome = {
            choice: 'B',
            title: 'Perbekalan Berharga Ditemukan!',
            description: `Ransel ekspedisi lama menyimpan +${gold} Gold, +${gems} Gems, dan +${potions} Potion!`,
            goldDelta: gold,
            gemsDelta: gems,
            potionsDelta: potions,
          };
        } else {
          const combat = initExpeditionCombatState(zone.id, party);
          return {
            ok: true,
            triggeredCombat: combat,
            nextState: {
              ...state,
              activeCombatState: combat,
              activeExpeditionEvent: null,
            },
          };
        }
      }
      break;
    }

    case 'BLOOD_ALTAR': {
      if (choice === 'A') {
        nextRoster = applyHpPercentDeltaToHeroes(nextRoster, partySet, -0.2);
        const exp = Math.round(zone.expPerHero * 1.5);
        nextRoster = applyExpToParty({ ...state, activeRoster: nextRoster }, exp);
        const gotGems = rng() < 0.45 ? getZoneGemReward(zone, rng) : 0;
        nextGems += gotGems;
        outcome = {
          choice: 'A',
          title: 'Energi Altar Merasuk!',
          description:
            gotGems > 0
              ? `Pengorbanan darah membangkitkan kekuatan tempur besar (+${exp} EXP/Hero) dan memunculkan +${gotGems} Gems!`
              : `Pengorbanan darah membangkitkan kekuatan tempur besar (+${exp} EXP/Hero) bagi seluruh party!`,
          expPerHero: exp,
          gemsDelta: gotGems > 0 ? gotGems : undefined,
          hpSummary: 'Seluruh party -20% Max HP (min 1 HP)',
        };
      } else {
        nextRoster = applyMoraleToParty(nextRoster, activePartyIds, 5);
        outcome = {
          choice: 'B',
          title: 'Menghindari Sihir Gelap',
          description: 'Party melewati altar tanpa menyentuhnya. Hati mereka lebih tenang.',
          moraleDelta: 5,
        };
      }
      break;
    }

    case 'FALLEN_ADVENTURER': {
      if (choice === 'A') {
        const roll = rng();
        if (roll < 0.4) {
          const item = rollEquipmentFromTier(zone.dropTier, rng);
          nextInventory.push(item);
          outcome = {
            choice: 'A',
            title: 'Perlengkapan Petualang Diambil',
            description: `Party menemukan ${item.name} yang masih utuh di sisi jasad petualang.`,
            droppedEquipment: item,
          };
        } else if (roll < 0.7) {
          const gold = Math.round(zone.goldReward * 0.75);
          const exp = Math.round(zone.expPerHero * 0.5);
          nextGold += gold;
          nextRoster = applyExpToParty({ ...state, activeRoster: nextRoster }, exp);
          outcome = {
            choice: 'A',
            title: 'Catatan & Kantong Koin',
            description: `Party menemukan jurnal pertarungan (+${exp} EXP/Hero) dan +${gold} Gold.`,
            goldDelta: gold,
            expPerHero: exp,
          };
        } else {
          const combat = initExpeditionCombatState(zone.id, party);
          return {
            ok: true,
            triggeredCombat: combat,
            nextState: {
              ...state,
              activeCombatState: combat,
              activeExpeditionEvent: null,
            },
          };
        }
      } else {
        const exp = Math.round(zone.expPerHero * 0.35);
        nextRoster = applyExpToParty({ ...state, activeRoster: nextRoster }, exp);
        nextRoster = applyMoraleToParty(nextRoster, activePartyIds, 12);
        outcome = {
          choice: 'B',
          title: 'Pemakaman Terhormat',
          description:
            'Party menguburkan petualang gugur dengan layak. Solidaritas dan tekad mereka menguat.',
          moraleDelta: 12,
          expPerHero: exp,
        };
      }
      break;
    }

    case 'TOXIC_COLLAPSE': {
      if (choice === 'A') {
        const combat = initExpeditionCombatState(zone.id, party, { dropBonus: 0.15 });
        return {
          ok: true,
          triggeredCombat: combat,
          nextState: {
            ...state,
            activeCombatState: combat,
            activeExpeditionEvent: null,
          },
        };
      }
      outcome = {
        choice: 'B',
        title: 'Mundur dari Reruntuhan',
        description: 'Party memilih mundur ke permukaan dengan tangan kosong demi menghindari korban jiwa.',
      };
      break;
    }

    case 'HIDDEN_RIFT_SOVEREIGN': {
      if (choice === 'A') {
        const combat = initRiftSovereignCombatState(zone.id, party);
        return {
          ok: true,
          triggeredCombat: combat,
          nextState: {
            ...state,
            activeCombatState: combat,
            activeExpeditionEvent: null,
          },
        };
      }
      nextRoster = applyMoraleToParty(nextRoster, activePartyIds, -5);
      outcome = {
        choice: 'B',
        title: 'Lolos dari Penguasa Celah',
        description:
          'Party berhasil mundur sebelum retakan dimensi menutup. Semua selamat tanpa luka, meski rasa gentar masih tersisa.',
        moraleDelta: -5,
      };
      break;
    }

    case 'HIDDEN_WANDERING_FORGEMASTER': {
      if (choice === 'A') {
        const best = findBestUntemperedEquipment(state);
        if (!best) {
          return {
            ok: false,
            reason: 'Belum ada Equipment yang belum ditempa ([Tempered]).',
          };
        }
        const tempered = temperEquipmentItem(best.item);
        if (best.location === 'INVENTORY') {
          nextInventory = nextInventory.map((i) => (i.id === best.item.id ? tempered : i));
        } else if (best.heroId) {
          const slotKey = best.location === 'HERO_WEAPON' ? 'weapon' : 'armor';
          nextRoster = nextRoster.map((hero) => {
            if (hero.id !== best.heroId) return hero;
            const updated: Hero = {
              ...hero,
              equipment: {
                weapon: hero.equipment?.weapon ?? null,
                armor: hero.equipment?.armor ?? null,
                [slotKey]: tempered,
              },
            };
            const maxHp = getHeroMaxHp(updated);
            return { ...updated, currentHp: Math.min(maxHp, updated.currentHp) };
          });
        }

        outcome = {
          choice: 'A',
          title: 'Tempaan Legendaris Selesai!',
          description: `Sang Forgemaster menempa ulang ${best.item.name} (${best.ownerName}) menjadi ${tempered.name} (+35% semua bonus stat permanen)!`,
          temperedSummary: {
            beforeName: best.item.name,
            afterItem: tempered,
            ownerName: best.ownerName,
          },
        };
      } else {
        nextRoster = updatePartyHeroes(nextRoster, activePartyIds, (hero) => ({
          ...hero,
          currentHp: getHeroMaxHp(hero),
          morale: 100,
        }));
        nextGems += 100;
        outcome = {
          choice: 'B',
          title: 'Berkah Sang Penempa',
          description:
            'Api tungku keemasan memulihkan 100% HP & 100% Morale seluruh party serta menghadiahkan +100 Gems!',
          gemsDelta: 100,
          hpSummary: '100% HP & 100% Morale seluruh party',
        };
      }
      break;
    }
  }

  const resolvedEvent: ActiveExpeditionEvent = {
    ...activeEvent,
    outcome,
  };

  return {
    ok: true,
    outcome,
    nextState: {
      ...state,
      resources: {
        ...state.resources,
        gold: nextGold,
        gems: nextGems,
      },
      potions: nextPotions,
      activeRoster: nextRoster,
      inventory: nextInventory,
      activeExpeditionEvent: resolvedEvent,
    },
  };
}

export function getGildedMimicDropTier(zone: ExpeditionZone): EquipmentTier {
  return Math.min(3, zone.dropTier + 1) as EquipmentTier;
}
