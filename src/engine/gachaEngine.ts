import { ARCHETYPES } from '../data/archetypes';
import { generateHeroName } from '../data/names';
import { TRAITS } from '../data/traits';
import {
  TRAIT_CONFLICTS,
  type Archetype,
  type GameState,
  type Gender,
  type Hero,
  type Rarity,
} from '../types';

export const MAX_ROSTER_SIZE = 20;
export const SUMMON_COST_1X = 100;
export const SUMMON_COST_5X = 450;

let heroSeq = 1;

function pickRandom<T>(items: T[], rng: () => number): T {
  return items[Math.min(items.length - 1, Math.floor(rng() * items.length))];
}

export function hasTraitConflict(a: string, b: string): boolean {
  if (a === b) return true;
  return TRAIT_CONFLICTS.some(([x, y]) => (x === a && y === b) || (x === b && y === a));
}

export function rollTraitsForRarity(rarity: Rarity, rng: () => number = Math.random): string[] {
  const pool = TRAITS.map((t) => t.id);
  const first = pickRandom(pool, rng);
  const wantsTwo = rarity >= 3 || (rarity === 2 && rng() < 0.5);
  if (!wantsTwo) return [first];

  const validSecond = pool.filter((id) => !hasTraitConflict(first, id));
  return [first, pickRandom(validSecond, rng)];
}

export function createHeroFromArchetype(
  arch: Archetype,
  rng: () => number = Math.random,
  existingNames?: Set<string>,
): Hero {
  const id = `hero_${Date.now()}_${heroSeq++}`;
  const gender: Gender = rng() < 0.5 ? 'M' : 'F';
  return {
    id,
    archetypeId: arch.id,
    name: generateHeroName(arch.baseRarity, arch.id, gender, existingNames, rng),
    gender,
    rarity: arch.baseRarity,
    role: arch.role,
    level: 1,
    exp: 0,
    currentHp: arch.baseHp,
    synthBonusCount: 0,
    synthBonusHp: 0,
    synthBonusAtk: 0,
    morale: 75,
    traits: rollTraitsForRarity(arch.baseRarity, rng),
    status: 'ALIVE',
    killCount: 0,
  };
}

export function canSummon(rosterLength: number, count: 1 | 5): boolean {
  return MAX_ROSTER_SIZE - rosterLength >= count;
}

export type SummonResult =
  | { ok: true; pulled: Hero[]; nextState: GameState }
  | { ok: false; reason: string };

export function summonHeroes(
  state: GameState,
  count: 1 | 5,
  rng: () => number = Math.random,
): SummonResult {
  const cost = count === 1 ? SUMMON_COST_1X : SUMMON_COST_5X;
  if (!canSummon(state.activeRoster.length, count)) {
    return { ok: false, reason: 'Slot roster tidak cukup (maks 20).' };
  }
  if (state.resources.gems < cost) {
    return { ok: false, reason: 'Gem tidak cukup.' };
  }

  let pityCounter = state.resources.pityCounter;
  const existingNames = new Set(state.activeRoster.map((h) => h.name));
  const pulled: Hero[] = [];

  for (let i = 0; i < count; i++) {
    let rarity: Rarity;
    if (pityCounter >= 9) {
      // Pity 10x guarantees 2★+ (preserve 5:25 ratio between 3★ and 2★)
      rarity = rng() < 5 / 30 ? 3 : 2;
    } else {
      const roll = rng();
      rarity = roll < 0.05 ? 3 : roll < 0.3 ? 2 : 1;
    }

    pityCounter = rarity >= 2 ? 0 : pityCounter + 1;
    const candidates = ARCHETYPES.filter((a) => a.baseRarity === rarity);
    const hero = createHeroFromArchetype(pickRandom(candidates, rng), rng, existingNames);
    existingNames.add(hero.name);
    pulled.push(hero);
  }

  return {
    ok: true,
    pulled,
    nextState: {
      ...state,
      resources: {
        ...state.resources,
        gems: state.resources.gems - cost,
        pityCounter,
      },
      activeRoster: [...state.activeRoster, ...pulled],
    },
  };
}

export function canEmergencyRecruit(state: GameState): boolean {
  return state.activeRoster.length === 0 && state.resources.gems < SUMMON_COST_1X;
}

export function emergencyRecruit(
  state: GameState,
  rng: () => number = Math.random,
): SummonResult {
  if (!canEmergencyRecruit(state)) {
    return { ok: false, reason: 'Emergency Recruit hanya aktif saat roster kosong dan Gem < 100.' };
  }

  const oneStar = ARCHETYPES.filter((a) => a.baseRarity === 1);
  const tank = pickRandom(oneStar.filter((a) => a.role === 'TANK'), rng);
  const warrior = pickRandom(oneStar.filter((a) => a.role === 'WARRIOR'), rng);
  const backline = pickRandom(
    oneStar.filter((a) => a.role === 'RANGER' || a.role === 'MAGE' || a.role === 'HEALER'),
    rng,
  );

  const existingNames = new Set(state.activeRoster.map((h) => h.name));
  const pulled: Hero[] = [];
  for (const arch of [tank, warrior, backline]) {
    const hero = createHeroFromArchetype(arch, rng, existingNames);
    existingNames.add(hero.name);
    pulled.push(hero);
  }

  return {
    ok: true,
    pulled,
    nextState: {
      ...state,
      dayCount: state.dayCount + 5,
      activeRoster: pulled,
    },
  };
}
