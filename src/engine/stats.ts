import { ARCHETYPE_BY_ID } from '../data/archetypes';
import { AWAKENING_ATK_MULT, AWAKENING_HP_MULT } from '../data/awakenings';
import { getTraitDefinitions } from '../data/traits';
import type {
  Archetype,
  EnemyClass,
  Hero,
  Rarity,
  TraitDefinition,
  TraitModifier,
} from '../types';

export const STAR_MULT: Record<Rarity, number> = { 1: 1.0, 2: 1.25, 3: 1.55, 4: 1.9 };
export const MAX_LEVEL: Record<Rarity, number> = { 1: 10, 2: 15, 3: 20, 4: 25 };

export const expToNextLevel = (lv: number): number => Math.floor(100 * Math.pow(lv, 1.35));

export const floorExpPerHero = (floor: number, isFirstClear: boolean): number => {
  const base = Math.floor(150 * Math.pow(floor, 1.45));
  if (!isFirstClear) return Math.floor(base * 0.6);
  return floor >= 4 && floor <= 9 ? Math.floor(base * 1.2) : base;
};

export function computeHeroStats(hero: Hero, arch: Archetype) {
  const promoteRatio = STAR_MULT[hero.rarity] / STAR_MULT[arch.baseRarity];
  const lvOffset = hero.level - 1;
  const weapon = hero.equipment?.weapon;
  const armor = hero.equipment?.armor;
  const eqHp = (weapon?.bonusHp ?? 0) + (armor?.bonusHp ?? 0);
  const eqAtk = (weapon?.bonusAtk ?? 0) + (armor?.bonusAtk ?? 0);
  const eqDef = (weapon?.bonusDef ?? 0) + (armor?.bonusDef ?? 0);
  const eqSpd = (weapon?.bonusSpd ?? 0) + (armor?.bonusSpd ?? 0);

  const awakeHpMult = hero.isAwakened ? AWAKENING_HP_MULT : 1;
  const awakeAtkMult = hero.isAwakened ? AWAKENING_ATK_MULT : 1;
  const baseSpd = arch.baseSpd + Math.floor(lvOffset / 3) + (hero.rarity === 4 ? 1 : 0);
  const phantomSpd =
    hero.isAwakened && hero.awakeningPassiveId === 'phantom_tempo'
      ? Math.round(baseSpd * 1.25)
      : baseSpd;

  return {
    maxHp:
      Math.round(arch.baseHp * promoteRatio * (1 + 0.12 * lvOffset) * awakeHpMult) +
      hero.synthBonusHp +
      eqHp,
    atk:
      Math.round(arch.baseAtk * promoteRatio * (1 + 0.1 * lvOffset) * awakeAtkMult) +
      hero.synthBonusAtk +
      eqAtk,
    def: Math.round(arch.baseDef * promoteRatio * (1 + 0.1 * lvOffset)) + eqDef,
    spd: phantomSpd + eqSpd,
  };
}

export function isHeroOnStrike(hero: Pick<Hero, 'strikeUntilDay'>, currentDay: number): boolean {
  return Boolean(hero.strikeUntilDay && currentDay < hero.strikeUntilDay);
}

export function totalCumulativeExp(level: number, currentExp: number): number {
  let total = currentExp;
  for (let lv = 1; lv < level; lv++) total += expToNextLevel(lv);
  return total;
}

export const synthesisTransferExp = (tumbal: Hero): number =>
  50 * tumbal.rarity + Math.floor(0.6 * totalCumulativeExp(tumbal.level, tumbal.exp));

export const TIER_2_FLOOR_START = 6;
export const TIER_2_STAT_MULT = 1.42;
export const BOSS_HP_MULT = 1.15;

export function enemyScaling(floor: number, enemyClass: EnemyClass) {
  const scale = 1 + 0.34 * (floor - 1);
  const tierMult = floor >= TIER_2_FLOOR_START ? TIER_2_STAT_MULT : 1.0;
  const totalMult = scale * tierMult;
  if (enemyClass === 'BOSS') {
    return {
      maxHp: Math.round(320 * BOSS_HP_MULT * totalMult),
      atk: Math.round(30 * totalMult),
      def: Math.round(13 * totalMult),
      spd: 11 + Math.floor(floor / 3),
    };
  }
  if (enemyClass === 'RANGED') {
    return {
      maxHp: Math.round(55 * totalMult),
      atk: Math.round(22 * totalMult),
      def: Math.round(5 * totalMult),
      spd: 12 + Math.floor(floor / 2),
    };
  }
  return {
    maxHp: Math.round(75 * totalMult),
    atk: Math.round(18 * totalMult),
    def: Math.round(7 * totalMult),
    spd: 9 + Math.floor(floor / 2),
  };
}

export function getTraitStatMult(
  traitIds: string[],
  stat: NonNullable<TraitModifier['stat']>,
  activeTriggers: TraitModifier['trigger'][],
  proceduralTraits?: Record<string, TraitDefinition>,
): number {
  let mult = 1;
  for (const trait of getTraitDefinitions(traitIds, proceduralTraits)) {
    for (const mod of trait.modifiers) {
      if (mod.stat === stat && mod.mult !== undefined && activeTriggers.includes(mod.trigger)) {
        mult *= mod.mult;
      }
    }
  }
  return mult;
}

export function hasTraitSpecial(
  traitIds: string[],
  special: string,
  activeTriggers?: TraitModifier['trigger'][],
  proceduralTraits?: Record<string, TraitDefinition>,
): boolean {
  for (const trait of getTraitDefinitions(traitIds, proceduralTraits)) {
    for (const mod of trait.modifiers) {
      if (mod.special === special && (!activeTriggers || activeTriggers.includes(mod.trigger))) {
        return true;
      }
    }
  }
  return false;
}

export function getMoraleModifiers(morale: number) {
  if (morale >= 80) return { atkMult: 1.1, defMult: 1.0, critBonus: 0.05, skipChance: 0 };
  if (morale >= 40) return { atkMult: 1.0, defMult: 1.0, critBonus: 0, skipChance: 0 };
  if (morale >= 15) return { atkMult: 0.9, defMult: 0.9, critBonus: 0, skipChance: 0 };
  return { atkMult: 0.8, defMult: 1.0, critBonus: 0, skipChance: 0.2 };
}

export function computeMoraleLoss(
  baseLoss: number,
  traitIds: string[],
  trigger: 'ON_SYNTHESIS' | 'ON_ALLY_DIED' | 'PASSIVE',
  proceduralTraits?: Record<string, TraitDefinition>,
): number {
  const triggers: TraitModifier['trigger'][] =
    trigger === 'PASSIVE' ? ['PASSIVE'] : ['PASSIVE', trigger];
  const mult = getTraitStatMult(traitIds, 'MORALE_LOSS', triggers, proceduralTraits);
  return Math.round(baseLoss * mult);
}

export function applyExpToHero(hero: Hero, gainedExp: number): Hero {
  const maxLv = MAX_LEVEL[hero.rarity];
  let level = hero.level;
  let exp = hero.exp + Math.max(0, Math.floor(gainedExp));

  while (level < maxLv) {
    const needed = expToNextLevel(level);
    if (exp < needed) break;
    exp -= needed;
    level += 1;
  }
  if (level >= maxLv) exp = 0;

  return { ...hero, level, exp };
}

export function canUseDorm(activeRoster: Hero[]): boolean {
  return activeRoster.some((hero) => {
    if (hero.status !== 'ALIVE') return false;
    const arch = ARCHETYPE_BY_ID[hero.archetypeId];
    if (!arch) return false;
    const { maxHp } = computeHeroStats(hero, arch);
    return hero.currentHp < maxHp || hero.morale < 100;
  });
}

export interface DormMoraleRecoveryResult {
  heroId: string;
  heroName: string;
  baseRecovery: number;
  finalRecovery: number;
  actualGain: number;
  beforeMorale: number;
  afterMorale: number;
  reasons: string[];
}

const POSITIVE_DORM_TRAITS = new Set([
  'Loyal',
  'Tabah',
  'Setia',
  'Disiplin',
  'Optimis',
  'Tenang',
]);
const COWARD_DORM_TRAITS = new Set(['Penakut', 'Pengecut']);
const STUBBORN_DORM_TRAITS = new Set(['Egois', 'Nekat']);

export function isBarracksMourning(fallenRoster: Hero[], currentDay: number): boolean {
  return fallenRoster.some(
    (hero) =>
      typeof hero.deathInfo?.day === 'number' &&
      currentDay - hero.deathInfo.day >= 0 &&
      currentDay - hero.deathInfo.day <= 1,
  );
}

export function computeDormMoraleRecovery(
  hero: Hero,
  maxHp: number,
  isMourning: boolean,
): DormMoraleRecoveryResult {
  const reasons: string[] = [];

  const stubbornTrait = hero.traits.find((t) => STUBBORN_DORM_TRAITS.has(t));
  const cowardTrait = hero.traits.find((t) => COWARD_DORM_TRAITS.has(t));
  const positiveTrait = hero.traits.find((t) => POSITIVE_DORM_TRAITS.has(t));

  let baseRecovery = 18;
  if (stubbornTrait) {
    baseRecovery = 10;
    reasons.push(stubbornTrait);
  } else if (cowardTrait) {
    baseRecovery = 12;
    reasons.push(cowardTrait);
  } else if (positiveTrait) {
    baseRecovery = 26;
    reasons.push(positiveTrait);
  }

  let recovery = baseRecovery;

  const hasFriction = (hero.frictionBattles ?? 0) > 0;
  const isWounded = maxHp > 0 && hero.currentHp < maxHp * 0.5;
  if (hasFriction || isWounded) {
    recovery -= 5;
    if (hasFriction) reasons.push('Friksi');
    if (isWounded) reasons.push('Luka Berat');
  }

  const bondRuns = hero.partyBondRuns ?? 0;
  if (bondRuns >= 7) {
    recovery += 5;
    reasons.push(bondRuns >= 12 ? 'Sumpah Darah' : 'Sejiwa');
  }

  if (isMourning) {
    recovery = Math.floor(recovery * 0.5);
    reasons.push('Berduka');
  }

  const finalRecovery = Math.max(5, recovery);
  const afterMorale = Math.min(100, hero.morale + finalRecovery);
  const actualGain = afterMorale - hero.morale;

  return {
    heroId: hero.id,
    heroName: hero.name,
    baseRecovery,
    finalRecovery,
    actualGain,
    beforeMorale: hero.morale,
    afterMorale,
    reasons,
  };
}

export function getDormCost(activeRoster: Hero[], useVoucher = false): number {
  if (useVoucher) return 0;
  const injuredCount = activeRoster.filter((hero) => {
    if (hero.status !== 'ALIVE') return false;
    const arch = ARCHETYPE_BY_ID[hero.archetypeId];
    if (!arch) return false;
    return hero.currentHp < computeHeroStats(hero, arch).maxHp;
  }).length;
  return 50 + 30 * injuredCount;
}

export type RunRank = 'S' | 'A' | 'B' | 'C';

export function computeRunRank(dayCount: number, fallenCount = 0): RunRank {
  if (dayCount <= 30 && fallenCount <= 8) return 'S';
  if (dayCount <= 40 && fallenCount <= 15) return 'A';
  if (dayCount <= 50) return 'B';
  return 'C';
}
