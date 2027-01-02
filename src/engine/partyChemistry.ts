import type { Hero, NewcomerRejectionInfo, PartyId } from '../types';

export type PartyChemistryTier = 'NONE' | 'KOMPAK' | 'SEJIWA' | 'SUMPAH_DARAH';

export interface PartyChemistryInfo {
  tier: PartyChemistryTier;
  label: string;
  runs: number;
  atkBonus: number;
  defBonus: number;
  spdBonus: number;
}

export const VETERAN_MIN_BOND_RUNS = 3;
export const NEWCOMER_REJECTION_BASE_CHANCE = 0.25;
export const NEWCOMER_REJECTION_ELEVATED_CHANCE = 0.5;
export const FRICTION_DURATION_BATTLES = 3;
export const FRICTION_TRUST_MORALE_BONUS = 15;

export function getPartyChemistryInfo(partyBondRuns = 0): PartyChemistryInfo {
  const runs = Math.max(0, Math.floor(partyBondRuns));
  if (runs >= 12) {
    return {
      tier: 'SUMPAH_DARAH',
      label: 'Sumpah Darah',
      runs,
      atkBonus: 0.15,
      defBonus: 0.15,
      spdBonus: 0.1,
    };
  }
  if (runs >= 7) {
    return {
      tier: 'SEJIWA',
      label: 'Sejiwa',
      runs,
      atkBonus: 0.1,
      defBonus: 0.1,
      spdBonus: 0.05,
    };
  }
  if (runs >= 3) {
    return {
      tier: 'KOMPAK',
      label: 'Kompak',
      runs,
      atkBonus: 0.05,
      defBonus: 0.05,
      spdBonus: 0,
    };
  }
  return {
    tier: 'NONE',
    label: '',
    runs,
    atkBonus: 0,
    defBonus: 0,
    spdBonus: 0,
  };
}

export function getFrictionStatModifiers(unit: {
  frictionBattles?: number;
  frictionRole?: 'rejected' | 'rejector' | null;
}): { atkMult: number; defMult: number } {
  const remaining = unit.frictionBattles ?? 0;
  if (remaining <= 0) return { atkMult: 1, defMult: 1 };
  if (unit.frictionRole === 'rejected') {
    return { atkMult: 0.85, defMult: 0.85 };
  }
  if (unit.frictionRole === 'rejector') {
    return { atkMult: 0.9, defMult: 1 };
  }
  return { atkMult: 1, defMult: 1 };
}

export function evaluateNewcomerRejectionChance(
  newcomer: Hero,
  targetPartyHeroes: Hero[],
): { chance: number; rejector: Hero | null } {
  if ((newcomer.partyBondRuns ?? 0) !== 0) {
    return { chance: 0, rejector: null };
  }

  const veterans = targetPartyHeroes.filter(
    (h) => h.status === 'ALIVE' && h.id !== newcomer.id && (h.partyBondRuns ?? 0) >= VETERAN_MIN_BOND_RUNS,
  );
  if (veterans.length < 2) {
    return { chance: 0, rejector: null };
  }

  const sortedVeterans = [...veterans].sort((a, b) => {
    const aEgois = a.traits.includes('Egois') ? 0 : 1;
    const bEgois = b.traits.includes('Egois') ? 0 : 1;
    if (aEgois !== bEgois) return aEgois - bEgois;
    const aHigherStar = a.rarity > newcomer.rarity ? 0 : 1;
    const bHigherStar = b.rarity > newcomer.rarity ? 0 : 1;
    if (aHigherStar !== bHigherStar) return aHigherStar - bHigherStar;
    return (b.partyBondRuns ?? 0) - (a.partyBondRuns ?? 0);
  });

  const rejector = sortedVeterans[0];
  const hasEgoisVeteran = veterans.some((v) => v.traits.includes('Egois'));
  const lowerRarity = newcomer.rarity < rejector.rarity;
  const chance =
    hasEgoisVeteran || lowerRarity
      ? NEWCOMER_REJECTION_ELEVATED_CHANCE
      : NEWCOMER_REJECTION_BASE_CHANCE;

  return { chance, rejector };
}

export function rollNewcomerRejection(
  newcomer: Hero,
  targetPartyHeroes: Hero[],
  targetPartyId: PartyId,
  rng: () => number = Math.random,
): NewcomerRejectionInfo | null {
  const { chance, rejector } = evaluateNewcomerRejectionChance(newcomer, targetPartyHeroes);
  if (chance <= 0 || !rejector) return null;
  if (rng() >= chance) return null;

  return {
    newcomerId: newcomer.id,
    newcomerName: newcomer.name,
    rejectorId: rejector.id,
    rejectorName: rejector.name,
    targetPartyId,
    chance,
  };
}
