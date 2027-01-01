import { describe, expect, it } from 'vitest';
import { FLOORS } from '../../data/floors';
import {
  ENEMY_PORTRAIT_SLUGS,
  getEnemyPortraitSlug,
  getEnemyPortraitSrc,
} from '../enemyPortrait';

describe('enemyPortrait', () => {
  const validSlugs = new Set<string>(ENEMY_PORTRAIT_SLUGS);

  it('maps every enemy across FLOORS (F1-F10) to one of the 20 valid portrait slugs', () => {
    expect(ENEMY_PORTRAIT_SLUGS).toHaveLength(20);

    const mappedSlugs = new Set<string>();

    for (const floor of FLOORS) {
      for (const spec of floor.enemies) {
        const baseSlug = getEnemyPortraitSlug(spec.name);
        expect(validSlugs.has(baseSlug), `Unexpected slug "${baseSlug}" for "${spec.name}"`).toBe(
          true,
        );
        mappedSlugs.add(baseSlug);

        // Also verify runtime instance names (e.g. "Slime #1", "Iron Sentinel [BOSS]")
        for (let i = 1; i <= spec.count; i++) {
          const instanceName = spec.count > 1 ? `${spec.name} #${i}` : spec.name;
          expect(getEnemyPortraitSlug(instanceName)).toBe(baseSlug);
        }

        if (spec.enemyClass === 'BOSS') {
          expect(getEnemyPortraitSlug(`${spec.name} [BOSS]`)).toBe(baseSlug);
        }
      }
    }

    // All 20 canonical enemy slugs are covered by Floors 1-10
    expect(mappedSlugs.size).toBe(20);
  });

  it('normalizes tags, instance suffixes, hyphens, and aliases cleanly', () => {
    expect(getEnemyPortraitSlug('Iron Sentinel [BOSS]')).toBe('iron_sentinel');
    expect(getEnemyPortraitSlug('Abyssal Warden [boss]')).toBe('abyssal_warden');
    expect(getEnemyPortraitSlug('Goblin Archer #2')).toBe('goblin_archer');
    expect(getEnemyPortraitSlug('Dire Bat 3')).toBe('dire_bat');
    expect(getEnemyPortraitSlug('  Blood-Berserker #1  ')).toBe('blood_berserker');
    expect(getEnemyPortraitSlug('Tower Archer')).toBe('archer');
    expect(getEnemyPortraitSlug('Tower Archer #2')).toBe('archer');
  });

  it('builds a BASE_URL-safe webp asset path', () => {
    const src = getEnemyPortraitSrc('Iron Sentinel [BOSS]');
    expect(src.endsWith('assets/enemies/iron_sentinel.webp')).toBe(true);
  });
});
