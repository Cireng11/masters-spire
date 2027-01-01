import { describe, it, expect } from 'vitest';
import { INITIAL_GAME_STATE, type GameState, type Hero } from '../../types';
import { ARCHETYPE_BY_ID } from '../../data/archetypes';
import { computeHeroStats } from '../stats';
import { synthesizeHeroes } from '../synthesis';

function makeHero(id: string, overrides: Partial<Hero> = {}): Hero {
  return {
    id,
    archetypeId: 'footman',
    name: `Hero ${id}`,
    rarity: 1,
    role: 'WARRIOR',
    level: 1,
    exp: 0,
    currentHp: 95,
    synthBonusCount: 0,
    synthBonusHp: 0,
    synthBonusAtk: 0,
    morale: 75,
    traits: ['Jenius'],
    status: 'ALIVE',
    killCount: 0,
    ...overrides,
  };
}

describe('synthesis', () => {
  it('transfers EXP, caps permanent stat bonuses at 10x, and applies TraitModifier morale penalties', () => {
    const main = makeHero('main', { synthBonusCount: 9, synthBonusHp: 18, synthBonusAtk: 9, traits: ['Jenius'] });
    const penakut = makeHero('bystander_penakut', { traits: ['Penakut'], morale: 75 });
    const loyal = makeHero('bystander_loyal', { traits: ['Loyal'], morale: 75 });
    const egois = makeHero('bystander_egois', { traits: ['Egois'], morale: 75 });
    const fodder1 = makeHero('f1', { rarity: 1, level: 1, exp: 0 });
    const fodder2 = makeHero('f2', { rarity: 2, level: 1, exp: 0 });

    const state: GameState = {
      ...INITIAL_GAME_STATE,
      resources: { gold: 500, gems: 0, pityCounter: 0 },
      activeRoster: [main, penakut, loyal, egois, fodder1, fodder2],
      partyIds: ['main'],
    };

    const res = synthesizeHeroes(state, 'main', ['f1', 'f2']);
    expect(res.ok).toBe(true);
    if (!res.ok) return;

    const updatedMain = res.nextState.activeRoster.find((h) => h.id === 'main')!;
    // Total EXP transferred: 50 (1★) + 100 (2★) = 150 -> lv1 needs 100 -> lv2 with 50 exp
    expect(updatedMain.level).toBe(2);
    expect(updatedMain.exp).toBe(50);

    // synthBonusCount started at 9, cap is 10 -> only 1 fodder (f1, 1★) grants bonus (+2 HP, +1 ATK)
    expect(updatedMain.synthBonusCount).toBe(10);
    expect(updatedMain.synthBonusHp).toBe(20);
    expect(updatedMain.synthBonusAtk).toBe(10);

    // Gold cost: 80 * 1 = 80
    expect(res.nextState.resources.gold).toBe(420);

    // Morale penalties for 2 tumbal: normal -10, Penakut -16 (-8/tumbal), Loyal 0, Egois 0
    expect(updatedMain.morale).toBe(65);
    expect(res.nextState.activeRoster.find((h) => h.id === 'bystander_penakut')!.morale).toBe(59);
    expect(res.nextState.activeRoster.find((h) => h.id === 'bystander_loyal')!.morale).toBe(75);
    expect(res.nextState.activeRoster.find((h) => h.id === 'bystander_egois')!.morale).toBe(75);
  });

  it('promotes rarity (+1 star) when main hero is at MAX_LEVEL with 2 same-star fodder using ratio scaling', () => {
    const main = makeHero('main', {
      archetypeId: 'aegis_paladin',
      role: 'TANK',
      rarity: 3,
      level: 20, // MAX_LEVEL[3]
      currentHp: 500,
    });
    const f1 = makeHero('f1', { rarity: 3 });
    const f2 = makeHero('f2', { rarity: 3 });

    const state: GameState = {
      ...INITIAL_GAME_STATE,
      resources: { gold: 500, gems: 0, pityCounter: 0 },
      activeRoster: [main, f1, f2],
      partyIds: ['main'],
    };

    const res = synthesizeHeroes(state, 'main', ['f1', 'f2']);
    expect(res.ok).toBe(true);
    if (!res.ok) return;

    const promoted = res.nextState.activeRoster.find((h) => h.id === 'main')!;
    expect(promoted.rarity).toBe(4);
    expect(res.promoted).toBe(true);

    const arch = ARCHETYPE_BY_ID['aegis_paladin'];
    const stats = computeHeroStats(promoted, arch);
    const expectedAtk = Math.round(arch.baseAtk * (1.9 / 1.55) * (1 + 0.1 * 19)) + promoted.synthBonusAtk;
    expect(stats.atk).toBe(expectedAtk);
  });

  it('rejects sacrificing a hero that is in active partyIds', () => {
    const main = makeHero('main');
    const inParty = makeHero('f1');
    const state: GameState = {
      ...INITIAL_GAME_STATE,
      resources: { gold: 500, gems: 0, pityCounter: 0 },
      activeRoster: [main, inParty],
      partyIds: ['main', 'f1'],
    };

    const res = synthesizeHeroes(state, 'main', ['f1']);
    expect(res.ok).toBe(false);
  });
});
