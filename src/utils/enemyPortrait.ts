export const ENEMY_PORTRAIT_SLUGS = [
  'slime',
  'goblin_scout',
  'skeleton_warrior',
  'goblin_archer',
  'dire_bat',
  'orc_brute',
  'cultist_mage',
  'skeleton_guard',
  'iron_sentinel',
  'archer',
  'venom_stalker',
  'mire_golem',
  'fallen_knight',
  'dark_cleric',
  'gargoyle',
  'void_caster',
  'blood_berserker',
  'executioner',
  'abyssal_warden',
  'shade',
] as const;

export type EnemyPortraitSlug = (typeof ENEMY_PORTRAIT_SLUGS)[number];

const ENEMY_SLUG_ALIASES: Record<string, EnemyPortraitSlug> = {
  tower_archer: 'archer',
};

/**
 * Normalizes an enemy display name (e.g. "Goblin Archer #2", "Iron Sentinel [BOSS]")
 * into the canonical snake_case portrait asset slug.
 */
export function getEnemyPortraitSlug(name: string): string {
  const cleaned = name
    .replace(/\[boss\]/gi, ' ')
    .replace(/#\s*\d+/g, ' ')
    .trim()
    .replace(/(?:[\s_-]+)\d+$/g, '')
    .trim()
    .toLowerCase()
    .replace(/[\s-]+/g, '_')
    .replace(/_+/g, '_')
    .replace(/^_+|_+$/g, '');

  return ENEMY_SLUG_ALIASES[cleaned] ?? cleaned;
}

export function getEnemyPortraitSrc(name: string): string {
  const baseUrl = import.meta.env.BASE_URL.endsWith('/')
    ? import.meta.env.BASE_URL
    : `${import.meta.env.BASE_URL}/`;
  const slug = getEnemyPortraitSlug(name);
  return `${baseUrl}assets/enemies/${slug}.webp`;
}
