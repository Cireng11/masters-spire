export const DEATH_AWAKENING_CHANCE = 0.025; // 2.5% pure luck, no pity
export const AWAKENING_HP_MULT = 1.15;
export const AWAKENING_ATK_MULT = 1.15;
export const AWAKENING_REVIVE_HP_PCT = 0.35;

export interface AwakeningPassiveDefinition {
  id: string;
  name: string;
  shortDesc: string;
  description: string;
}

export const AWAKENING_PASSIVES: AwakeningPassiveDefinition[] = [
  {
    id: 'defier_of_fate',
    name: 'Defier of Fate',
    shortDesc: '1×/battle kebal mati (15% HP) + counter 150% ATK.',
    description:
      '1× per battle, kebal kematian (selamat dengan 15% Max HP + langsung counter-attack 150% ATK ke penyerang).',
  },
  {
    id: 'sovereigns_wrath',
    name: "Sovereign's Wrath",
    shortDesc: '+8% ATK per 10% HP hilang (maks +64%) + Lifesteal 15%.',
    description:
      'Setiap kehilangan 10% HP, ATK naik +8% (maks +64% ATK) + setiap serangan memiliki Lifesteal 15%.',
  },
  {
    id: 'phantom_tempo',
    name: 'Phantom Tempo',
    shortDesc: '+25% SPD permanen & 25% peluang beraksi 2× berturut-turut.',
    description:
      '+25% SPD permanen dan 25% peluang beraksi/menyerang 2× berturut-turut dalam 1 giliran.',
  },
  {
    id: 'spires_chosen',
    name: "Spire's Chosen",
    shortDesc: '-20% DMG masuk, pulih 5% HP/aksi, +1 CP tiap 4 aksi.',
    description:
      '-20% semua damage masuk, pulih 5% Max HP tiap aksinya sendiri, dan +1 CP setiap 4 aksinya sendiri.',
  },
];

export const AWAKENING_PASSIVE_BY_ID: Record<string, AwakeningPassiveDefinition> =
  Object.fromEntries(AWAKENING_PASSIVES.map((p) => [p.id, p]));

export function getAwakeningPassive(id?: string | null): AwakeningPassiveDefinition | null {
  if (!id) return null;
  return AWAKENING_PASSIVE_BY_ID[id] ?? null;
}

export function rollRandomAwakeningPassive(
  rng: () => number = Math.random,
): AwakeningPassiveDefinition {
  const idx = Math.min(
    AWAKENING_PASSIVES.length - 1,
    Math.max(0, Math.floor(rng() * AWAKENING_PASSIVES.length)),
  );
  return AWAKENING_PASSIVES[idx];
}
