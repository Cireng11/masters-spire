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
  {
    id: 'abyssal_executioner',
    name: 'Abyssal Executioner',
    shortDesc: 'Tembus 35% DEF; +60% DMG ke target dengan HP < 35%.',
    description:
      'Serangan mengabaikan 35% DEF target. Jika HP target saat ini < 35% Max HP, damage akhir naik +60%.',
  },
  {
    id: 'iron_retribution',
    name: 'Iron Retribution',
    shortDesc: 'Pantulkan 35% DMG masuk & +5% DEF per hit (maks +25% DEF).',
    description:
      'Setiap kali menerima serangan langsung dari musuh, memantulkan 35% damage masuk ke penyerang dan menambah +5% DEF sampai akhir battle (maks 5 stack = +25% DEF).',
  },
  {
    id: 'scarlet_reaper',
    name: 'Scarlet Reaper',
    shortDesc: '35% Crit (1.75× DMG); tiap kill pulih 20% HP & 1 aksi bonus.',
    description:
      'Memiliki 35% peluang serangan kritikal (1.75× damage). Setiap kali membunuh musuh, memulihkan 20% Max HP diri sendiri dan memicu 1 aksi serangan bonus instan (maks 1×/giliran).',
  },
  {
    id: 'martyrs_vow',
    name: "Martyr's Vow",
    shortDesc: 'Aura sekutu +15% ATK/+10% DEF; saat gugur: +40% HP, Morale 100, +3 CP.',
    description:
      'Selama hidup di battle, semua sekutu lain mendapat +15% ATK dan +10% DEF. Jika gugur dalam battle, seluruh sekutu hidup pulih 40% Max HP, Morale jadi 100, dan Master mendapat +3 CP.',
  },
  {
    id: 'chrono_breaker',
    name: 'Chrono Breaker',
    shortDesc: '+2 CP awal battle; tiap Command Master: +25% ATK & +20% SPD (3 aksi).',
    description:
      'Di awal setiap battle, Master mendapat bonus +2 CP (tidak melebihi maks CP). Setiap kali Master mengaktifkan Command (Fokus, Bertahan, atau Potion), mendapat +25% ATK dan +20% SPD selama 3 aksinya sendiri.',
  },
  {
    id: 'titan_slayer',
    name: 'Titan Slayer',
    shortDesc: '+45% DMG & +4% Max HP musuh ke Boss/Anomali/HP lebih besar; kebal penalti Morale.',
    description:
      'Saat menyerang Boss, Hidden Anomaly, atau musuh dengan Max HP lebih besar, damage naik +45% + bonus 4% Max HP target (maks 2.5× ATK). Kebal terhadap penalti stat dari Morale rendah.',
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
