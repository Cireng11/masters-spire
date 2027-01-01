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
      parties: { 1: ['main'], 2: [] },
      activePartyId: 1,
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
      parties: { 1: ['main'], 2: [] },
      activePartyId: 1,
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

  it('rejects sacrificing a hero that is in Party 1 or Party 2', () => {
    const main = makeHero('main');
    const inParty1 = makeHero('f1');
    const inParty2 = makeHero('f2');
    const state: GameState = {
      ...INITIAL_GAME_STATE,
      resources: { gold: 500, gems: 0, pityCounter: 0 },
      activeRoster: [main, inParty1, inParty2],
      parties: { 1: ['main', 'f1'], 2: ['f2'] },
      activePartyId: 1,
    };

    expect(synthesizeHeroes(state, 'main', ['f1']).ok).toBe(false);
    expect(synthesizeHeroes(state, 'main', ['f2']).ok).toBe(false);
  });

  it('applies and upgrades veteran titles when a 1★ hero promotes to 3★ and then 4★, while keeping natural 3★ names intact', () => {
    // 1★ Footman currently at 2★ Lv.15 promoting to 3★
    const lowMain = makeHero('low_main', {
      archetypeId: 'footman',
      name: 'Bram',
      rarity: 2,
      level: 15, // MAX_LEVEL[2]
    });
    const f1 = makeHero('f1', { rarity: 2 });
    const f2 = makeHero('f2', { rarity: 2 });

    const stateTo3: GameState = {
      ...INITIAL_GAME_STATE,
      resources: { gold: 1000, gems: 0, pityCounter: 0 },
      activeRoster: [lowMain, f1, f2],
      parties: { 1: ['low_main'], 2: [] },
      activePartyId: 1,
    };

    const res3 = synthesizeHeroes(stateTo3, 'low_main', ['f1', 'f2'], () => 0);
    expect(res3.ok).toBe(true);
    if (!res3.ok) return;
    expect(res3.promoted).toBe(true);
    expect(res3.previousName).toBe('Bram');
    expect(res3.newName.startsWith('Bram, ')).toBe(true);
    expect(res3.newName.split(',')).toHaveLength(2);

    // Now promote the same hero from 3★ Lv.20 to 4★
    const promoted3 = res3.nextState.activeRoster.find((h) => h.id === 'low_main')!;
    const readyFor4: Hero = { ...promoted3, level: 20 }; // MAX_LEVEL[3]
    const f3 = makeHero('f3', { rarity: 3 });
    const f4 = makeHero('f4', { rarity: 3 });

    const stateTo4: GameState = {
      ...INITIAL_GAME_STATE,
      resources: { gold: 1000, gems: 0, pityCounter: 0 },
      activeRoster: [readyFor4, f3, f4],
      parties: { 1: ['low_main'], 2: [] },
      activePartyId: 1,
    };

    const res4 = synthesizeHeroes(stateTo4, 'low_main', ['f3', 'f4'], () => 0);
    expect(res4.ok).toBe(true);
    if (!res4.ok) return;
    expect(res4.promoted).toBe(true);
    expect(res4.newName.startsWith('Bram, ')).toBe(true);
    expect(res4.newName).not.toBe(res3.newName);
    expect(res4.newName.split(',')).toHaveLength(2);

    // Natural 3★ Aegis Paladin promoting to 4★ keeps iconic name
    const nat3 = makeHero('nat3', {
      archetypeId: 'aegis_paladin',
      role: 'TANK',
      name: 'Ser Roland, the Iron Aegis',
      rarity: 3,
      level: 20,
    });
    const f5 = makeHero('f5', { rarity: 3 });
    const f6 = makeHero('f6', { rarity: 3 });
    const resNat = synthesizeHeroes(
      {
        ...INITIAL_GAME_STATE,
        resources: { gold: 1000, gems: 0, pityCounter: 0 },
        activeRoster: [nat3, f5, f6],
        parties: { 1: ['nat3'], 2: [] },
        activePartyId: 1,
      },
      'nat3',
      ['f5', 'f6'],
      () => 0,
    );
    expect(resNat.ok).toBe(true);
    if (!resNat.ok) return;
    expect(resNat.promoted).toBe(true);
    expect(resNat.newName).toBe('Ser Roland, the Iron Aegis');
  });
});
