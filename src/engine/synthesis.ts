import { ARCHETYPE_BY_ID } from '../data/archetypes';
import { applyVeteranTitle } from '../data/names';
import { getAllPartyHeroIds, type GameState, type Hero, type Rarity } from '../types';
import {
  MAX_LEVEL,
  applyExpToHero,
  computeHeroStats,
  computeMoraleLoss,
  synthesisTransferExp,
} from './stats';

export const MAX_SYNTH_BONUS_COUNT = 10;

export type SynthesisResult =
  | {
      ok: true;
      nextState: GameState;
      promoted: boolean;
      expGained: number;
      previousName: string;
      newName: string;
      newRarity: Rarity;
    }
  | { ok: false; reason: string };

export function synthesizeHeroes(
  state: GameState,
  mainHeroId: string,
  fodderIds: string[],
  rng: () => number = Math.random,
): SynthesisResult {
  const uniqueFodderIds = Array.from(new Set(fodderIds));
  if (uniqueFodderIds.length < 1 || uniqueFodderIds.length > 3) {
    return { ok: false, reason: 'Pilih 1 sampai 3 hero tumbal.' };
  }
  if (uniqueFodderIds.includes(mainHeroId)) {
    return { ok: false, reason: 'Hero utama tidak bisa dijadikan tumbal.' };
  }

  const mainHero = state.activeRoster.find((h) => h.id === mainHeroId && h.status === 'ALIVE');
  if (!mainHero) {
    return { ok: false, reason: 'Hero utama tidak ditemukan.' };
  }

  const allPartyIds = getAllPartyHeroIds(state.parties);
  const fodders: Hero[] = [];
  for (const id of uniqueFodderIds) {
    if (allPartyIds.has(id)) {
      return { ok: false, reason: 'Hero di party aktif tidak boleh dijadikan tumbal.' };
    }
    const fodder = state.activeRoster.find((h) => h.id === id && h.status === 'ALIVE');
    if (!fodder) {
      return { ok: false, reason: 'Hero tumbal tidak valid.' };
    }
    fodders.push(fodder);
  }

  const goldCost = 80 * mainHero.rarity;
  if (state.resources.gold < goldCost) {
    return { ok: false, reason: 'Gold tidak cukup.' };
  }

  const expGained = fodders.reduce((sum, f) => sum + synthesisTransferExp(f), 0);
  let updatedMain = applyExpToHero(mainHero, expGained);

  let bonusCount = updatedMain.synthBonusCount;
  let bonusHp = updatedMain.synthBonusHp;
  let bonusAtk = updatedMain.synthBonusAtk;

  for (const fodder of fodders) {
    if (bonusCount >= MAX_SYNTH_BONUS_COUNT) break;
    bonusCount += 1;
    bonusHp += 2 * fodder.rarity;
    bonusAtk += 1 * fodder.rarity;
  }

  updatedMain = {
    ...updatedMain,
    synthBonusCount: bonusCount,
    synthBonusHp: bonusHp,
    synthBonusAtk: bonusAtk,
  };

  const arch = ARCHETYPE_BY_ID[updatedMain.archetypeId];
  const previousName = mainHero.name;

  // Promote rarity (+1★) if main hero is at MAX_LEVEL and at least 2 same-star fodder sacrificed
  const sameStarCount = fodders.filter((f) => f.rarity === mainHero.rarity).length;
  let promoted = false;
  if (mainHero.level >= MAX_LEVEL[mainHero.rarity] && mainHero.rarity < 4 && sameStarCount >= 2) {
    const newRarity = (mainHero.rarity + 1) as Rarity;
    const baseRarity = arch?.baseRarity ?? mainHero.rarity;
    const promotedName = applyVeteranTitle(updatedMain.name, baseRarity, newRarity, rng);
    updatedMain = {
      ...updatedMain,
      rarity: newRarity,
      name: promotedName,
    };
    promoted = true;
  }

  if (arch) {
    const newStats = computeHeroStats(updatedMain, arch);
    updatedMain = {
      ...updatedMain,
      currentHp: Math.min(newStats.maxHp, updatedMain.currentHp),
    };
  }

  const fodderSet = new Set(uniqueFodderIds);
  const returnedEquipment = fodders.flatMap((f) => {
    const items = [];
    if (f.equipment?.weapon) items.push(f.equipment.weapon);
    if (f.equipment?.armor) items.push(f.equipment.armor);
    return items;
  });

  const remainingRoster = state.activeRoster
    .filter((h) => !fodderSet.has(h.id))
    .map((h) => {
      const hero = h.id === mainHeroId ? updatedMain : h;
      const lossPerTumbal = computeMoraleLoss(5, hero.traits, 'ON_SYNTHESIS', state.proceduralTraits);
      const nextMorale = Math.max(0, hero.morale - lossPerTumbal * fodders.length);
      return { ...hero, morale: nextMorale };
    });

  return {
    ok: true,
    promoted,
    expGained,
    previousName,
    newName: updatedMain.name,
    newRarity: updatedMain.rarity,
    nextState: {
      ...state,
      resources: {
        ...state.resources,
        gold: state.resources.gold - goldCost,
      },
      activeRoster: remainingRoster,
      inventory: [...(state.inventory ?? []), ...returnedEquipment],
    },
  };
}
