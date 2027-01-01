import { describe, expect, it } from 'vitest';
import { INITIAL_GAME_STATE, type GameState, type Hero } from '../../types';
import { GameStateSchema, decodeSave, encodeSave } from '../saveCodec';

function toBase64(utf8: string): string {
  const bytes = new TextEncoder().encode(utf8);
  let binary = '';
  for (const b of bytes) binary += String.fromCharCode(b);
  return btoa(binary);
}

describe('saveCodec backward compatibility & gender validation', () => {
  it('accepts legacy saves where heroes do not have a gender field', () => {
    const legacyHero = {
      id: 'hero_legacy_1',
      archetypeId: 'footman',
      name: 'Bram',
      rarity: 1 as const,
      role: 'WARRIOR' as const,
      level: 3,
      exp: 40,
      currentHp: 90,
      synthBonusCount: 0,
      synthBonusHp: 0,
      synthBonusAtk: 0,
      morale: 75,
      traits: ['Loyal'],
      status: 'ALIVE' as const,
      killCount: 2,
    };

    const legacyFallenHero = {
      ...legacyHero,
      id: 'hero_legacy_2',
      archetypeId: 'saintess_of_ash',
      name: 'Saintess Isolde, the Ash-Born',
      rarity: 3 as const,
      role: 'HEALER' as const,
      currentHp: 0,
      morale: 0,
      status: 'DEAD' as const,
      deathInfo: { floor: 4, killedBy: 'Goblin Shaman', day: 6 },
    };

    const legacyState: GameState = {
      ...INITIAL_GAME_STATE,
      activeRoster: [legacyHero],
      partyIds: [legacyHero.id],
      fallenRoster: [legacyFallenHero],
    };

    const parsed = GameStateSchema.safeParse(legacyState);
    expect(parsed.success).toBe(true);

    const decoded = decodeSave(toBase64(JSON.stringify(legacyState)));
    expect(decoded.ok).toBe(true);
    if (!decoded.ok) return;

    expect(decoded.state.activeRoster[0].gender).toBeUndefined();
    expect(decoded.state.fallenRoster[0].gender).toBeUndefined();
  });

  it('round-trips heroes with gender M and F and rejects invalid gender values', () => {
    const heroM: Hero = {
      id: 'hero_m',
      archetypeId: 'aegis_paladin',
      name: 'Ser Roland, the Iron Aegis',
      gender: 'M',
      rarity: 3,
      role: 'TANK',
      level: 5,
      exp: 10,
      currentHp: 180,
      synthBonusCount: 1,
      synthBonusHp: 4,
      synthBonusAtk: 2,
      morale: 85,
      traits: ['Loyal', 'Tabah'],
      status: 'ALIVE',
      killCount: 5,
    };

    const heroF: Hero = {
      id: 'hero_f',
      archetypeId: 'crimson_knight',
      name: 'Valeria of the Crimson Fang',
      gender: 'F',
      rarity: 3,
      role: 'WARRIOR',
      level: 5,
      exp: 20,
      currentHp: 150,
      synthBonusCount: 0,
      synthBonusHp: 0,
      synthBonusAtk: 0,
      morale: 80,
      traits: ['Nekat', 'Jenius'],
      status: 'ALIVE',
      killCount: 8,
    };

    const state: GameState = {
      ...INITIAL_GAME_STATE,
      activeRoster: [heroM, heroF],
      partyIds: ['hero_m', 'hero_f'],
    };

    const encoded = encodeSave(state);
    const decoded = decodeSave(encoded);
    expect(decoded.ok).toBe(true);
    if (!decoded.ok) return;

    expect(decoded.state.activeRoster[0].gender).toBe('M');
    expect(decoded.state.activeRoster[1].gender).toBe('F');

    // Invalid gender should fail Zod validation
    const invalidPayload = {
      ...state,
      activeRoster: [{ ...heroM, gender: 'X' }],
    };
    const invalidRes = decodeSave(toBase64(JSON.stringify(invalidPayload)));
    expect(invalidRes.ok).toBe(false);
  });
});
