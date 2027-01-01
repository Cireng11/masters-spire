import type { Gender, Rarity } from '../types';

/**
 * 1★ Common (Orang Biasa / Rakyat Jelata):
 * Short, grounded single first names without surname or title, split by gender.
 */
export const COMMON_NAMES_1STAR_M: readonly string[] = [
  'Bram',
  'Kael',
  'Toma',
  'Gorn',
  'Jude',
  'Aldo',
  'Varek',
  'Oren',
  'Dax',
  'Milo',
  'Rolf',
  'Cade',
  'Sven',
  'Torin',
  'Orin',
  'Venn',
];

export const COMMON_NAMES_1STAR_F: readonly string[] = [
  'Mira',
  'Elia',
  'Sera',
  'Nori',
  'Rina',
  'Tessa',
  'Lina',
  'Hana',
  'Bryn',
  'Kira',
  'Yara',
  'Nia',
  'Faye',
  'Eda',
  'Jora',
  'Anya',
];

export const COMMON_NAMES_1STAR: readonly string[] = [
  ...COMMON_NAMES_1STAR_M,
  ...COMMON_NAMES_1STAR_F,
];

/**
 * 2★ Rare (Tentara Bayaran / Petualang):
 * Full names with concise surnames (no titles or commas), split by gender.
 */
export const RARE_NAMES_2STAR_M: readonly string[] = [
  'Garrick Vance',
  'Darian Thorne',
  'Rowan Blackwood',
  'Marcus Mercer',
  'Corvus Sterling',
  'Lucian Mercer',
  'Alaric Stone',
  'Gideon Voss',
  'Cyrus Redfield',
  'Dante Hawke',
  'Bastian Cole',
  'Ronan Graves',
  'Evander Shaw',
];

export const RARE_NAMES_2STAR_F: readonly string[] = [
  'Lyra Ashwood',
  'Kestrel Hale',
  'Selene Cross',
  'Vesper Flint',
  'Freya Ironhart',
  'Talia Greymane',
  'Nadia Frost',
  'Elena Ward',
  'Maren Vale',
  'Sylvia Marsh',
  'Astrid Rook',
  'Clara Sterling',
  'Iris Caldwell',
];

export const RARE_NAMES_2STAR: readonly string[] = [
  ...RARE_NAMES_2STAR_M,
  ...RARE_NAMES_2STAR_F,
];

export interface GenderedNamePool {
  readonly M: readonly string[];
  readonly F: readonly string[];
}

/**
 * 3★ Epic / SSR (Tokoh Besar Bergelar):
 * Archetype-specific titled names for each of the 4 natural 3★ archetypes, split by gender.
 */
export const EPIC_NAMES_3STAR: Readonly<Record<string, GenderedNamePool>> = {
  aegis_paladin: {
    M: [
      'Ser Roland, the Iron Aegis',
      'Ser Aldric, the Oathkeeper',
      'Lord Cassian, the Dawnshield',
    ],
    F: [
      'Dame Helena, the Unyielding Bastion',
      'Dame Brienne, the Silver Bulwark',
      'Lady Cordelia, Shield of Dawn',
    ],
  },
  crimson_knight: {
    M: [
      'Kaelen, the Bloodbound',
      'Ser Draven, the Red Tempest',
      'Lord Malrik, the Crimson Reaver',
    ],
    F: [
      'Valeria of the Crimson Fang',
      'Morganna of the Scarlet Blade',
      'Dame Carmilla, the Blood Rose',
    ],
  },
  arcane_sovereign: {
    M: [
      'Archmage Malakor',
      'High Magus Vaelis, the Voidcaller',
      'Archmage Orpheus, the Astral Sovereign',
    ],
    F: [
      'Sovereign Zephyra, the Starweaver',
      'Archmage Lyssandra, the Riftborn',
      'High Magus Nyxara, Voice of the Abyss',
    ],
  },
  saintess_of_ash: {
    M: [
      'Saint Lucien, the Ash-Born',
      'Ascetic Caelum, Voice of Mercy',
      'Hierophant Thaddeus of the Embers',
    ],
    F: [
      'Saintess Isolde, the Ash-Born',
      'Saintess Aurelia, the Cinder Mercy',
      'Matriarch Seraphina of the Embers',
      'Saintess Celeste, the Pale Flame',
    ],
  },
};

const ALL_EPIC_NAMES_3STAR_M: readonly string[] = Object.values(EPIC_NAMES_3STAR).flatMap(
  (pool) => pool.M,
);

const ALL_EPIC_NAMES_3STAR_F: readonly string[] = Object.values(EPIC_NAMES_3STAR).flatMap(
  (pool) => pool.F,
);

/**
 * Veteran titles granted when a low-rarity hero (baseRarity <= 2) promotes to 3★.
 */
export const VETERAN_TITLES_3STAR: readonly string[] = [
  'the Survivor',
  'the Spire-Forged',
  'the Iron-Willed',
  'the Relentless',
  'the Scarred',
  'the Steadfast',
];

/**
 * Mythic titles granted when a low-rarity hero (baseRarity <= 2) promotes to 4★.
 * Replaces any previous 3★ veteran title.
 */
export const MYTHIC_TITLES_4STAR: readonly string[] = [
  'the Unbroken',
  'Ascendant of the Spire',
  'the Living Legend',
  'Bane of the Warden',
  'the Immortal',
];

function pickRandom<T>(items: readonly T[], rng: () => number): T {
  return items[Math.min(items.length - 1, Math.floor(rng() * items.length))];
}

/**
 * Generates a natural hero name tiered by rarity (and archetype for 3★),
 * strictly matching the hero's gender.
 * Prioritizes names not currently present in `existingNames`, with a safe
 * fallback to the full gender-matched pool if all names in the pool are taken.
 */
export function generateHeroName(
  rarity: Rarity,
  archetypeId: string,
  gender: Gender,
  existingNames?: Set<string>,
  rng: () => number = Math.random,
): string {
  let pool: readonly string[];
  if (rarity === 1) {
    pool = gender === 'F' ? COMMON_NAMES_1STAR_F : COMMON_NAMES_1STAR_M;
  } else if (rarity === 2) {
    pool = gender === 'F' ? RARE_NAMES_2STAR_F : RARE_NAMES_2STAR_M;
  } else {
    pool =
      EPIC_NAMES_3STAR[archetypeId]?.[gender] ??
      (gender === 'F' ? ALL_EPIC_NAMES_3STAR_F : ALL_EPIC_NAMES_3STAR_M);
  }

  const unused = existingNames ? pool.filter((name) => !existingNames.has(name)) : pool;
  const candidates = unused.length > 0 ? unused : pool;
  return pickRandom(candidates, rng);
}

/**
 * Applies or upgrades a veteran/mythic title when a hero is promoted via Synthesis.
 * - baseRarity <= 2 promoted to 3★: appends a 3★ veteran title ("Bram, the Spire-Forged").
 * - baseRarity <= 2 promoted to 4★: replaces any existing comma-separated title with a 4★ mythic title ("Bram, the Unbroken").
 * - baseRarity === 3 promoted to 4★: preserves the hero's iconic original name & title.
 */
export function applyVeteranTitle(
  currentName: string,
  baseRarity: Rarity,
  newRarity: Rarity,
  rng: () => number = Math.random,
): string {
  if (baseRarity >= 3) {
    return currentName;
  }

  const baseName = currentName.split(',')[0].trim();

  if (newRarity === 3) {
    const title = pickRandom(VETERAN_TITLES_3STAR, rng);
    return `${baseName}, ${title}`;
  }

  if (newRarity === 4) {
    const title = pickRandom(MYTHIC_TITLES_4STAR, rng);
    return `${baseName}, ${title}`;
  }

  return currentName;
}
