import type {
  EquipmentEffect,
  EquipmentItem,
  EquipmentSlot,
  EquipmentTier,
} from '../types';

export interface EquipmentTemplate {
  templateId: string;
  name: string;
  slot: EquipmentSlot;
  tier: EquipmentTier;
  bonusHp: number;
  bonusAtk: number;
  bonusDef: number;
  bonusSpd: number;
  effect: EquipmentEffect;
  sellGold: number;
}

export const EQUIPMENT_TIER_LABEL: Record<EquipmentTier, string> = {
  1: 'Tier 1 • Iron',
  2: 'Tier 2 • Steel',
  3: 'Tier 3 • Abyssal',
  4: 'Tier 4 • Relic',
};

export const EQUIPMENT_EFFECT_META: Record<
  EquipmentEffect,
  { label: string; description: string }
> = {
  NONE: {
    label: 'Tanpa Efek',
    description: 'Bonus stat murni tanpa efek pasif khusus.',
  },
  ARMOR_PIERCE_25: {
    label: 'Armor Pierce 25%',
    description: 'Serangan mengabaikan 25% DEF target.',
  },
  PLAGUE_WARD_60: {
    label: 'Plague Ward 60%',
    description: 'Mengurangi damage racun (Poison) sebesar 60%.',
  },
  VAMPIRIC_10: {
    label: 'Vampiric 10%',
    description: 'Memulihkan HP sebesar 10% dari damage serangan.',
  },
  BULWARK_AGGRO: {
    label: 'Bulwark Aggro',
    description: '+25% bobot Aggro & mengurangi incoming damage 10%.',
  },
};

export const EQUIPMENT_TEMPLATES: EquipmentTemplate[] = [
  // === TIER 1: IRON (2 Weapon, 2 Armor) ===
  {
    templateId: 'iron_shortsword',
    name: 'Iron Shortsword',
    slot: 'WEAPON',
    tier: 1,
    bonusHp: 0,
    bonusAtk: 6,
    bonusDef: 0,
    bonusSpd: 1,
    effect: 'NONE',
    sellGold: 35,
  },
  {
    templateId: 'iron_spear',
    name: 'Iron Piercer Spear',
    slot: 'WEAPON',
    tier: 1,
    bonusHp: 12,
    bonusAtk: 5,
    bonusDef: 0,
    bonusSpd: 0,
    effect: 'ARMOR_PIERCE_25',
    sellGold: 45,
  },
  {
    templateId: 'iron_chainmail',
    name: 'Iron Chainmail',
    slot: 'ARMOR',
    tier: 1,
    bonusHp: 25,
    bonusAtk: 0,
    bonusDef: 4,
    bonusSpd: 0,
    effect: 'NONE',
    sellGold: 35,
  },
  {
    templateId: 'iron_buckler_vest',
    name: 'Iron Buckler Vest',
    slot: 'ARMOR',
    tier: 1,
    bonusHp: 20,
    bonusAtk: 0,
    bonusDef: 5,
    bonusSpd: 0,
    effect: 'BULWARK_AGGRO',
    sellGold: 45,
  },

  // === TIER 2: STEEL / TAKTIS (2 Weapon, 2 Armor) ===
  {
    templateId: 'steel_halberd',
    name: 'Steel Halberd',
    slot: 'WEAPON',
    tier: 2,
    bonusHp: 0,
    bonusAtk: 14,
    bonusDef: 2,
    bonusSpd: 0,
    effect: 'ARMOR_PIERCE_25',
    sellGold: 95,
  },
  {
    templateId: 'crimson_saber',
    name: 'Crimson Tactical Saber',
    slot: 'WEAPON',
    tier: 2,
    bonusHp: 0,
    bonusAtk: 12,
    bonusDef: 0,
    bonusSpd: 2,
    effect: 'VAMPIRIC_10',
    sellGold: 105,
  },
  {
    templateId: 'plague_doctor_coat',
    name: 'Plague Ward Coat',
    slot: 'ARMOR',
    tier: 2,
    bonusHp: 50,
    bonusAtk: 0,
    bonusDef: 8,
    bonusSpd: 1,
    effect: 'PLAGUE_WARD_60',
    sellGold: 95,
  },
  {
    templateId: 'tactical_bastion_plate',
    name: 'Tactical Bastion Plate',
    slot: 'ARMOR',
    tier: 2,
    bonusHp: 65,
    bonusAtk: 0,
    bonusDef: 10,
    bonusSpd: 0,
    effect: 'BULWARK_AGGRO',
    sellGold: 110,
  },

  // === TIER 3: ABYSSAL (2 Weapon, 2 Armor) ===
  {
    templateId: 'abyssal_reaver',
    name: 'Abyssal Reaver',
    slot: 'WEAPON',
    tier: 3,
    bonusHp: 0,
    bonusAtk: 24,
    bonusDef: 0,
    bonusSpd: 2,
    effect: 'ARMOR_PIERCE_25',
    sellGold: 220,
  },
  {
    templateId: 'bloodthorn_blade',
    name: 'Abyssal Bloodthorn',
    slot: 'WEAPON',
    tier: 3,
    bonusHp: 30,
    bonusAtk: 22,
    bonusDef: 0,
    bonusSpd: 1,
    effect: 'VAMPIRIC_10',
    sellGold: 240,
  },
  {
    templateId: 'abyssal_aegis',
    name: 'Abyssal Bulwark Aegis',
    slot: 'ARMOR',
    tier: 3,
    bonusHp: 120,
    bonusAtk: 0,
    bonusDef: 18,
    bonusSpd: 0,
    effect: 'BULWARK_AGGRO',
    sellGold: 230,
  },
  {
    templateId: 'veil_of_purity',
    name: 'Abyssal Veil of Purity',
    slot: 'ARMOR',
    tier: 3,
    bonusHp: 95,
    bonusAtk: 0,
    bonusDef: 15,
    bonusSpd: 2,
    effect: 'PLAGUE_WARD_60',
    sellGold: 220,
  },

  // === TIER 4: RELIC (Eksklusif Hidden Boss Rift Sovereign — 2 Weapon, 2 Armor) ===
  {
    templateId: 'relic_riftbreaker_blade',
    name: 'Riftbreaker Greatsword',
    slot: 'WEAPON',
    tier: 4,
    bonusHp: 40,
    bonusAtk: 38,
    bonusDef: 4,
    bonusSpd: 3,
    effect: 'ARMOR_PIERCE_25',
    sellGold: 500,
  },
  {
    templateId: 'relic_sovereign_bloodfang',
    name: 'Sovereign Bloodfang',
    slot: 'WEAPON',
    tier: 4,
    bonusHp: 60,
    bonusAtk: 35,
    bonusDef: 0,
    bonusSpd: 4,
    effect: 'VAMPIRIC_10',
    sellGold: 520,
  },
  {
    templateId: 'relic_aegis_of_the_rift',
    name: 'Aegis of the Rift',
    slot: 'ARMOR',
    tier: 4,
    bonusHp: 190,
    bonusAtk: 0,
    bonusDef: 28,
    bonusSpd: 1,
    effect: 'BULWARK_AGGRO',
    sellGold: 520,
  },
  {
    templateId: 'relic_void_warded_mantle',
    name: 'Void-Warded Mantle',
    slot: 'ARMOR',
    tier: 4,
    bonusHp: 155,
    bonusAtk: 6,
    bonusDef: 24,
    bonusSpd: 3,
    effect: 'PLAGUE_WARD_60',
    sellGold: 500,
  },
];

export const EQUIPMENT_BY_TEMPLATE_ID: Record<string, EquipmentTemplate> = Object.fromEntries(
  EQUIPMENT_TEMPLATES.map((t) => [t.templateId, t]),
);

function nextEquipmentId(rng?: () => number): string {
  if (!rng && typeof globalThis.crypto?.randomUUID === 'function') {
    return `eq_${globalThis.crypto.randomUUID()}`;
  }
  const r = rng ? rng() : Math.random();
  return `eq_${Date.now().toString(36)}_${Math.floor(r * 1e9).toString(36)}`;
}

export function createEquipmentInstance(
  templateId: string,
  rng?: () => number,
): EquipmentItem {
  const tpl = EQUIPMENT_BY_TEMPLATE_ID[templateId];
  if (!tpl) {
    throw new Error(`Unknown equipment template: ${templateId}`);
  }
  return {
    id: nextEquipmentId(rng),
    ...tpl,
  };
}

export function getEquipmentTemplatesByTier(tier: EquipmentTier): EquipmentTemplate[] {
  return EQUIPMENT_TEMPLATES.filter((t) => t.tier === tier);
}

export function rollEquipmentFromTier(
  tier: EquipmentTier,
  rng: () => number = Math.random,
): EquipmentItem {
  const pool = getEquipmentTemplatesByTier(tier);
  const idx = Math.min(pool.length - 1, Math.floor(rng() * pool.length));
  return createEquipmentInstance(pool[idx].templateId, rng);
}

export function formatEquipmentStats(item: EquipmentItem): string {
  const parts: string[] = [];
  if (item.bonusHp > 0) parts.push(`+${item.bonusHp} HP`);
  if (item.bonusAtk > 0) parts.push(`+${item.bonusAtk} ATK`);
  if (item.bonusDef > 0) parts.push(`+${item.bonusDef} DEF`);
  if (item.bonusSpd > 0) parts.push(`+${item.bonusSpd} SPD`);
  return parts.join(' • ') || '—';
}
