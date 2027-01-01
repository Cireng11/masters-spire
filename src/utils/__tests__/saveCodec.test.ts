import { describe, expect, it } from 'vitest';
import { createEquipmentInstance } from '../../data/equipment';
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

    const legacyState = {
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
      parties: { 1: ['hero_m', 'hero_f'], 2: [] },
      activePartyId: 1,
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

  it('accepts legacy saves without equipment or inventory fields and round-trips new equipment saves', () => {
    const legacyRawState = {
      version: '1.5.0',
      mode: 'NORMAL' as const,
      dayCount: 4,
      resources: { gold: 300, gems: 200, pityCounter: 2 },
      highestFloorCleared: 2,
      dormFreeVoucher: false,
      activeRoster: [
        {
          id: 'old_hero',
          archetypeId: 'footman',
          name: 'Old Hero',
          rarity: 1 as const,
          role: 'WARRIOR' as const,
          level: 4,
          exp: 10,
          currentHp: 100,
          synthBonusCount: 0,
          synthBonusHp: 0,
          synthBonusAtk: 0,
          morale: 75,
          traits: ['Loyal'],
          status: 'ALIVE' as const,
          killCount: 3,
        },
      ],
      partyIds: ['old_hero'],
      fallenRoster: [],
      activeCombatState: null,
      settings: { combatSpeed: 1 as const, soundEnabled: true },
    };

    const legacyDecoded = decodeSave(toBase64(JSON.stringify(legacyRawState)));
    expect(legacyDecoded.ok).toBe(true);
    if (!legacyDecoded.ok) return;
    expect(legacyDecoded.state.inventory).toEqual([]);
    expect(legacyDecoded.state.activeRoster[0].equipment).toBeUndefined();
    // v1.2 migration: legacy partyIds -> parties[1], parties[2] = [], activePartyId = 1, potions = 3
    expect(legacyDecoded.state.parties).toEqual({ 1: ['old_hero'], 2: [] });
    expect(legacyDecoded.state.activePartyId).toBe(1);
    expect(legacyDecoded.state.potions).toBe(3);

    // Round-trip save containing hero equipment and inventory
    const weapon = createEquipmentInstance('abyssal_reaver', () => 0.1);
    const armor = createEquipmentInstance('plague_doctor_coat', () => 0.2);
    const invItem = createEquipmentInstance('iron_shortsword', () => 0.3);

    const modernState: GameState = {
      ...legacyDecoded.state,
      activeRoster: [
        {
          ...legacyDecoded.state.activeRoster[0],
          equipment: { weapon, armor },
        },
      ],
      inventory: [invItem],
    };

    const encoded = encodeSave(modernState);
    const decoded = decodeSave(encoded);
    expect(decoded.ok).toBe(true);
    if (!decoded.ok) return;
    expect(decoded.state.activeRoster[0].equipment?.weapon?.templateId).toBe('abyssal_reaver');
    expect(decoded.state.activeRoster[0].equipment?.armor?.templateId).toBe('plague_doctor_coat');
    expect(decoded.state.inventory).toHaveLength(1);
    expect(decoded.state.inventory?.[0].templateId).toBe('iron_shortsword');
  });
});
