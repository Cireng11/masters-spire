export interface Unique3StarPassive {
  archetypeId: 'aegis_paladin' | 'crimson_knight' | 'arcane_sovereign' | 'saintess_of_ash';
  name: string;
  shortDesc: string;
  description: string;
}

export const UNIQUE_3STAR_PASSIVES: Unique3StarPassive[] = [
  {
    archetypeId: 'aegis_paladin',
    name: 'Bastion of the Spire',
    shortDesc: 'Party -10% DMG masuk; 20% blokir serangan (-35% DMG).',
    description:
      'Selama masih hidup di battle, seluruh party menerima -10% damage masuk, dan dirinya sendiri memiliki 20% peluang menahan serangan (-35% damage pada hit tersebut).',
  },
  {
    archetypeId: 'crimson_knight',
    name: 'Bloodlust Momentum',
    shortDesc: 'Tiap kill: +15% ATK (maks 3 stack) & pulih 15% Max HP.',
    description:
      'Setiap kali membunuh musuh, mendapat +15% ATK sampai battle berakhir (maks 3 stack = +45% ATK) dan memulihkan 15% Max HP diri sendiri.',
  },
  {
    archetypeId: 'arcane_sovereign',
    name: "Sovereign's Ruin",
    shortDesc: 'Tiap aksi ke-3: Arcane Burst AoE (75% ATK) & -20% DEF (2 aksi).',
    description:
      'Setiap aksi ke-3 miliknya, serangan berubah menjadi Arcane Burst AoE ke semua musuh hidup (75% ATK) dan menurunkan DEF target -20% selama 2 aksi.',
  },
  {
    archetypeId: 'saintess_of_ash',
    name: 'Ashen Grace',
    shortDesc: 'Heal +5 Morale; 1×/battle Emergency Heal 20% HP jika sekutu <25% HP.',
    description:
      'Setiap heal juga memulihkan +5 Morale target. Selain itu, 1× per battle, jika ada sekutu lain yang HP-nya turun di bawah 25%, otomatis memicu Emergency Heal (20% Max HP) tanpa memakan giliran.',
  },
];

export const UNIQUE_3STAR_PASSIVE_BY_ARCHETYPE: Record<string, Unique3StarPassive> =
  Object.fromEntries(UNIQUE_3STAR_PASSIVES.map((p) => [p.archetypeId, p]));

/**
 * Returns the unique passive for base 3★ archetypes only.
 * Stays active if a base 3★ hero is promoted to 4★,
 * while base 1★/2★ heroes promoted to 3★ do NOT gain these passives.
 */
export function getUnique3StarPassive(archetypeId: string): Unique3StarPassive | null {
  return UNIQUE_3STAR_PASSIVE_BY_ARCHETYPE[archetypeId] ?? null;
}
