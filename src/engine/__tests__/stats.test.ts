import { describe, it, expect } from 'vitest';
import { ARCHETYPE_BY_ID } from '../../data/archetypes';
import type { Hero } from '../../types';
import {
  expToNextLevel,
  floorExpPerHero,
  computeHeroStats,
  totalCumulativeExp,
  synthesisTransferExp,
  enemyScaling,
  getDormCost,
  canUseDorm,
  computeRunRank,
} from '../stats';

function makeHero(overrides: Partial<Hero> = {}): Hero {
  return {
    id: 'h1',
    archetypeId: 'aegis_paladin',
    name: 'Aegis Paladin',
    rarity: 3,
    role: 'TANK',
    level: 1,
    exp: 0,
    currentHp: 215,
    synthBonusCount: 0,
    synthBonusHp: 0,
    synthBonusAtk: 0,
    morale: 75,
    traits: ['Loyal', 'Tabah'],
    status: 'ALIVE',
    killCount: 0,
    ...overrides,
  };
}

describe('stats formulas', () => {
  it('computes expToNextLevel and floorExpPerHero with +20% First Clear boost on F4-F9 (re-run unchanged)', () => {
    expect(expToNextLevel(1)).toBe(100);
    expect(expToNextLevel(2)).toBe(Math.floor(100 * Math.pow(2, 1.35)));
    expect(floorExpPerHero(1, true)).toBe(150);
    expect(floorExpPerHero(2, true)).toBe(Math.floor(150 * Math.pow(2, 1.45)));
    const baseF5 = Math.floor(150 * Math.pow(5, 1.45));
    expect(floorExpPerHero(5, true)).toBe(Math.floor(baseF5 * 1.2));
    expect(floorExpPerHero(5, false)).toBe(Math.floor(baseF5 * 0.6));
    expect(floorExpPerHero(10, true)).toBe(Math.floor(150 * Math.pow(10, 1.45)));
  });

  it('prevents double-scaling when promoting a 3-star hero to 4-star (1.90/1.55 ratio)', () => {
    const arch = ARCHETYPE_BY_ID['aegis_paladin']; // 3★ base: 215 HP, 22 ATK, 24 DEF, 10 SPD
    const hero3 = makeHero({ rarity: 3, level: 1 });
    const hero4 = makeHero({ rarity: 4, level: 1 });

    const stats3 = computeHeroStats(hero3, arch);
    const stats4 = computeHeroStats(hero4, arch);

    expect(stats3).toEqual({ maxHp: 215, atk: 22, def: 24, spd: 10 });
    const ratio = 1.9 / 1.55;
    expect(stats4.maxHp).toBe(Math.round(215 * ratio)); // 264, NOT 409 (215 * 1.90)
    expect(stats4.atk).toBe(Math.round(22 * ratio));
    expect(stats4.def).toBe(Math.round(24 * ratio));
    expect(stats4.spd).toBe(11); // +1 SPD at 4★
  });

  it('adds level growth and synth bonuses accurately', () => {
    const arch = ARCHETYPE_BY_ID['footman']; // 1★ base: 95 HP, 18 ATK, 8 DEF, 11 SPD
    const hero = makeHero({
      archetypeId: 'footman',
      rarity: 1,
      role: 'WARRIOR',
      level: 4, // lvOffset = 3 -> +36% HP, +30% ATK/DEF, +1 SPD
      synthBonusHp: 6,
      synthBonusAtk: 3,
    });
    const stats = computeHeroStats(hero, arch);
    expect(stats.maxHp).toBe(Math.round(95 * 1.36) + 6);
    expect(stats.atk).toBe(Math.round(18 * 1.3) + 3);
    expect(stats.def).toBe(Math.round(8 * 1.3));
    expect(stats.spd).toBe(12);
  });

  it('guarantees Lv.1 fodder gives base sacrifice EXP (never 0)', () => {
    expect(totalCumulativeExp(1, 0)).toBe(0);
    expect(totalCumulativeExp(3, 25)).toBe(expToNextLevel(1) + expToNextLevel(2) + 25);

    const lv1Fodder = makeHero({ rarity: 1, level: 1, exp: 0 });
    expect(synthesisTransferExp(lv1Fodder)).toBe(50);

    const lv3Fodder = makeHero({ rarity: 2, level: 3, exp: 20 });
    const expected = 100 + Math.floor(0.6 * (expToNextLevel(1) + expToNextLevel(2) + 20));
    expect(synthesisTransferExp(lv3Fodder)).toBe(expected);
  });

  it('scales enemy stats per floor and class, applying 1.46x Tier 2 spike at F6+ and +15% Boss HP', () => {
    const f1Melee = enemyScaling(1, 'MELEE');
    expect(f1Melee).toEqual({ maxHp: 75, atk: 18, def: 7, spd: 9 });

    const f5Boss = enemyScaling(5, 'BOSS');
    const scale5 = 1 + 0.34 * 4;
    expect(f5Boss).toEqual({
      maxHp: Math.round(320 * 1.15 * scale5),
      atk: Math.round(30 * scale5),
      def: Math.round(13 * scale5),
      spd: 11 + Math.floor(5 / 3),
    });

    // Floor 5 (Tier I: 1.00x) vs Floor 6 (Tier II: 1.42x)
    const f5Melee = enemyScaling(5, 'MELEE');
    const f6Melee = enemyScaling(6, 'MELEE');
    const scale6 = 1 + 0.34 * 5;
    expect(f6Melee).toEqual({
      maxHp: Math.round(75 * scale6 * 1.42),
      atk: Math.round(18 * scale6 * 1.42),
      def: Math.round(7 * scale6 * 1.42),
      spd: 9 + Math.floor(6 / 2),
    });
    expect(f6Melee.maxHp / f5Melee.maxHp).toBeGreaterThan(1.55);
    expect(f6Melee.atk / f5Melee.atk).toBeGreaterThan(1.55);
    expect(f6Melee.def / f5Melee.def).toBeGreaterThan(1.55);

    const f10Boss = enemyScaling(10, 'BOSS');
    const scale10 = 1 + 0.34 * 9;
    expect(f10Boss).toEqual({
      maxHp: Math.round(320 * 1.15 * scale10 * 1.42),
      atk: Math.round(30 * scale10 * 1.42),
      def: Math.round(13 * scale10 * 1.42),
      spd: 11 + Math.floor(10 / 3),
    });
  });

  it('calculates Dorm cost (50 + 30 * injuredCount) and disables when all 100% HP & 100 Morale', () => {
    const arch = ARCHETYPE_BY_ID['footman'];
    const fullHero = makeHero({
      id: 'f1',
      archetypeId: 'footman',
      rarity: 1,
      role: 'WARRIOR',
      level: 1,
      currentHp: arch.baseHp,
      morale: 100,
    });
    const tiredHero = makeHero({
      id: 'f2',
      archetypeId: 'footman',
      rarity: 1,
      role: 'WARRIOR',
      level: 1,
      currentHp: arch.baseHp,
      morale: 75,
    });
    const injuredHero = makeHero({
      id: 'f3',
      archetypeId: 'footman',
      rarity: 1,
      role: 'WARRIOR',
      level: 1,
      currentHp: 50,
      morale: 75,
    });

    expect(canUseDorm([fullHero])).toBe(false);
    expect(canUseDorm([fullHero, tiredHero])).toBe(true);
    expect(getDormCost([fullHero, tiredHero])).toBe(50);
    expect(getDormCost([fullHero, injuredHero, { ...injuredHero, id: 'f4' }])).toBe(110);
    expect(getDormCost([injuredHero], true)).toBe(0); // dormFreeVoucher
  });

  it('computes F10 Master Rank S-C accurately across dayCount and fallenCount boundaries', () => {
    // S: <= 30 days AND <= 8 fallen
    expect(computeRunRank(1, 0)).toBe('S');
    expect(computeRunRank(30, 8)).toBe('S');
    // Exceeding fallen limit drops S -> A or B
    expect(computeRunRank(25, 9)).toBe('A');
    expect(computeRunRank(30, 15)).toBe('A');
    expect(computeRunRank(30, 16)).toBe('B');
    // A: <= 40 days AND <= 15 fallen
    expect(computeRunRank(31, 0)).toBe('A');
    expect(computeRunRank(40, 15)).toBe('A');
    expect(computeRunRank(40, 16)).toBe('B');
    // B: <= 50 days (any fallen)
    expect(computeRunRank(41, 0)).toBe('B');
    expect(computeRunRank(50, 99)).toBe('B');
    // C: > 50 days
    expect(computeRunRank(51, 0)).toBe('C');
    expect(computeRunRank(100, 20)).toBe('C');
  });
});
