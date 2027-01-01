import { describe, it, expect } from 'vitest';
import { INITIAL_GAME_STATE, TRAIT_CONFLICTS, type GameState } from '../../types';
import {
  rollTraitsForRarity,
  canSummon,
  summonHeroes,
  canEmergencyRecruit,
  emergencyRecruit,
} from '../gachaEngine';

function isConflict(a: string, b: string): boolean {
  return TRAIT_CONFLICTS.some(([x, y]) => (x === a && y === b) || (x === b && y === a));
}

describe('gachaEngine', () => {
  it('never rolls duplicate traits or TRAIT_CONFLICTS pairs on 2-trait heroes', () => {
    for (let i = 0; i < 500; i++) {
      const traits = rollTraitsForRarity(3);
      expect(traits).toHaveLength(2);
      expect(traits[0]).not.toBe(traits[1]);
      expect(isConflict(traits[0], traits[1])).toBe(false);
    }
  });

  it('enforces 10x pity (min 2-star) and resets pityCounter on 2-star+ pull', () => {
    // Always roll 0.99 -> normally 1★ (0.05..0.30 is 2★, >0.30 is 1★), except pity forces >=2★
    const state: GameState = {
      ...INITIAL_GAME_STATE,
      resources: { gold: 150, gems: 500, pityCounter: 9 },
    };
    const res = summonHeroes(state, 1, () => 0.99);
    expect(res.ok).toBe(true);
    if (!res.ok) return;
    expect(res.pulled).toHaveLength(1);
    expect(res.pulled[0].rarity).toBeGreaterThanOrEqual(2);
    expect(res.nextState.resources.pityCounter).toBe(0);
    expect(res.nextState.resources.gems).toBe(400);
  });

  it('enforces roster slot guards (max 20) for 1x and 5x summons', () => {
    expect(canSummon(20, 1)).toBe(false);
    expect(canSummon(19, 1)).toBe(true);
    expect(canSummon(16, 5)).toBe(false);
    expect(canSummon(15, 5)).toBe(true);
  });

  it('allows Emergency Recruit ONLY when activeRoster is empty and gems < 100, granting 3x 1-star heroes and +5 days', () => {
    const blockedByGems: GameState = {
      ...INITIAL_GAME_STATE,
      resources: { gold: 0, gems: 100, pityCounter: 0 },
      activeRoster: [],
    };
    expect(canEmergencyRecruit(blockedByGems)).toBe(false);

    const eligible: GameState = {
      ...INITIAL_GAME_STATE,
      dayCount: 3,
      resources: { gold: 0, gems: 50, pityCounter: 0 },
      activeRoster: [],
    };
    expect(canEmergencyRecruit(eligible)).toBe(true);

    const res = emergencyRecruit(eligible);
    expect(res.ok).toBe(true);
    if (!res.ok) return;
    expect(res.nextState.dayCount).toBe(8); // +5 days
    expect(res.nextState.activeRoster).toHaveLength(3);
    expect(res.nextState.activeRoster.every((h) => h.rarity === 1 && h.level === 1)).toBe(true);

    const roles = res.nextState.activeRoster.map((h) => h.role);
    expect(roles).toContain('TANK');
    expect(roles).toContain('WARRIOR');
    expect(['RANGER', 'MAGE', 'HEALER']).toContain(roles[2]);

    // No longer eligible once roster is non-empty
    expect(canEmergencyRecruit(res.nextState)).toBe(false);
  });
});
