import { describe, expect, it } from 'vitest';
import {
  COMMON_NAMES_1STAR_F,
  COMMON_NAMES_1STAR_M,
  EPIC_NAMES_3STAR,
  MYTHIC_TITLES_4STAR,
  RARE_NAMES_2STAR_F,
  RARE_NAMES_2STAR_M,
  VETERAN_TITLES_3STAR,
  applyVeteranTitle,
  generateHeroName,
} from '../names';

describe('names data & helpers', () => {
  it('provides properly formatted gender-split name pools for 1★, 2★, and 3★ archetypes', () => {
    // 1★ Common: >= 16 unique short first names per gender without commas or surnames
    for (const pool of [COMMON_NAMES_1STAR_M, COMMON_NAMES_1STAR_F]) {
      expect(pool.length).toBeGreaterThanOrEqual(16);
      expect(new Set(pool).size).toBe(pool.length);
      for (const name of pool) {
        expect(name.includes(',')).toBe(false);
        expect(name.trim().split(/\s+/)).toHaveLength(1);
      }
    }
    // No overlap between M and F 1★ pools
    const commonFSet = new Set(COMMON_NAMES_1STAR_F);
    expect(COMMON_NAMES_1STAR_M.some((n) => commonFSet.has(n))).toBe(false);

    // 2★ Rare: >= 13 unique full names (First Last) per gender without commas
    for (const pool of [RARE_NAMES_2STAR_M, RARE_NAMES_2STAR_F]) {
      expect(pool.length).toBeGreaterThanOrEqual(13);
      expect(new Set(pool).size).toBe(pool.length);
      for (const name of pool) {
        expect(name.includes(',')).toBe(false);
        expect(name.trim().split(/\s+/)).toHaveLength(2);
      }
    }
    const rareFSet = new Set(RARE_NAMES_2STAR_F);
    expect(RARE_NAMES_2STAR_M.some((n) => rareFSet.has(n))).toBe(false);

    // 3★ Epic: >= 3 unique titled names per gender for each natural 3★ archetype
    const expectedArchetypes = [
      'aegis_paladin',
      'crimson_knight',
      'arcane_sovereign',
      'saintess_of_ash',
    ];
    for (const archId of expectedArchetypes) {
      const gendered = EPIC_NAMES_3STAR[archId];
      expect(gendered).toBeDefined();
      for (const gender of ['M', 'F'] as const) {
        const pool = gendered[gender];
        expect(pool.length).toBeGreaterThanOrEqual(3);
        expect(new Set(pool).size).toBe(pool.length);
        for (const name of pool) {
          expect(name.trim().split(/\s+/).length).toBeGreaterThanOrEqual(2);
        }
      }
      const fSet = new Set(gendered.F);
      expect(gendered.M.some((n) => fSet.has(n))).toBe(false);
    }
  });

  it('generateHeroName strictly matches gender M and F pools across all rarities (1★–3★)', () => {
    const samples = [0, 0.2, 0.5, 0.8, 0.99];

    for (const r of samples) {
      const commonM = generateHeroName(1, 'footman', 'M', undefined, () => r);
      const commonF = generateHeroName(1, 'footman', 'F', undefined, () => r);
      expect(COMMON_NAMES_1STAR_M).toContain(commonM);
      expect(COMMON_NAMES_1STAR_F).not.toContain(commonM);
      expect(COMMON_NAMES_1STAR_F).toContain(commonF);
      expect(COMMON_NAMES_1STAR_M).not.toContain(commonF);

      const rareM = generateHeroName(2, 'iron_vanguard', 'M', undefined, () => r);
      const rareF = generateHeroName(2, 'iron_vanguard', 'F', undefined, () => r);
      expect(RARE_NAMES_2STAR_M).toContain(rareM);
      expect(RARE_NAMES_2STAR_F).not.toContain(rareM);
      expect(RARE_NAMES_2STAR_F).toContain(rareF);
      expect(RARE_NAMES_2STAR_M).not.toContain(rareF);

      for (const archId of [
        'aegis_paladin',
        'crimson_knight',
        'arcane_sovereign',
        'saintess_of_ash',
      ]) {
        const epicM = generateHeroName(3, archId, 'M', undefined, () => r);
        const epicF = generateHeroName(3, archId, 'F', undefined, () => r);
        expect(EPIC_NAMES_3STAR[archId].M).toContain(epicM);
        expect(EPIC_NAMES_3STAR[archId].F).not.toContain(epicM);
        expect(EPIC_NAMES_3STAR[archId].F).toContain(epicF);
        expect(EPIC_NAMES_3STAR[archId].M).not.toContain(epicF);
      }
    }
  });

  it('generateHeroName avoids duplicates in existingNames and falls back safely when gender pool is exhausted', () => {
    // Leave only 1 unused name in the 1★ F pool
    const lastRemainingF = COMMON_NAMES_1STAR_F[COMMON_NAMES_1STAR_F.length - 1];
    const almostAllUsedF = new Set(COMMON_NAMES_1STAR_F.slice(0, -1));
    const picked = generateHeroName(1, 'footman', 'F', almostAllUsedF, () => 0);
    expect(picked).toBe(lastRemainingF);

    // Exhaust the entire 3★ archetype M pool -> should safely fall back within M pool
    const allPaladinsMUsed = new Set(EPIC_NAMES_3STAR.aegis_paladin.M);
    const fallback = generateHeroName(3, 'aegis_paladin', 'M', allPaladinsMUsed, () => 0.5);
    expect(EPIC_NAMES_3STAR.aegis_paladin.M).toContain(fallback);
  });

  it('applyVeteranTitle upgrades 1★ hero from 3★ veteran title to 4★ mythic title without double-comma', () => {
    // 1★ -> 2★: no title yet
    expect(applyVeteranTitle('Bram', 1, 2, () => 0)).toBe('Bram');

    // 1★ -> 3★: appends veteran title
    const atThreeStar = applyVeteranTitle('Bram', 1, 3, () => 0);
    expect(atThreeStar).toBe(`Bram, ${VETERAN_TITLES_3STAR[0]}`);
    expect(atThreeStar.split(',')).toHaveLength(2);

    // 3★ -> 4★ (origin 1★): replaces 3★ title with 4★ mythic title, no double-comma
    const atFourStar = applyVeteranTitle(atThreeStar, 1, 4, () => 0);
    expect(atFourStar).toBe(`Bram, ${MYTHIC_TITLES_4STAR[0]}`);
    expect(atFourStar.split(',')).toHaveLength(2);
    expect(atFourStar).not.toContain(VETERAN_TITLES_3STAR[0]);
  });

  it('applyVeteranTitle upgrades 2★ hero cleanly and preserves natural 3★ hero iconic titles at 4★', () => {
    // 2★ -> 3★ -> 4★
    const rare3 = applyVeteranTitle('Garrick Vance', 2, 3, () => 0.25);
    expect(rare3.startsWith('Garrick Vance, ')).toBe(true);
    expect(rare3.split(',')).toHaveLength(2);

    const rare4 = applyVeteranTitle(rare3, 2, 4, () => 0.25);
    expect(rare4.startsWith('Garrick Vance, ')).toBe(true);
    expect(rare4.split(',')).toHaveLength(2);
    expect(MYTHIC_TITLES_4STAR.some((t) => rare4.endsWith(t))).toBe(true);

    // Natural 3★ -> 4★: preserve iconic name & title without stacking
    const iconicWithComma = 'Ser Roland, the Iron Aegis';
    expect(applyVeteranTitle(iconicWithComma, 3, 4, () => 0)).toBe(iconicWithComma);

    const iconicNoComma = 'Archmage Malakor';
    expect(applyVeteranTitle(iconicNoComma, 3, 4, () => 0)).toBe(iconicNoComma);
  });
});
