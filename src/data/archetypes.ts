import type { Archetype } from '../types';

export const ARCHETYPES: Archetype[] = [
  { id: 'militia_guard', name: 'Militia Guard', role: 'TANK', baseRarity: 1, baseHp: 120, baseAtk: 12, baseDef: 12, baseSpd: 8, passiveDesc: '+10% Aggro Weight (60 -> 66)' },
  { id: 'iron_vanguard', name: 'Iron Vanguard', role: 'TANK', baseRarity: 2, baseHp: 165, baseAtk: 16, baseDef: 18, baseSpd: 9, passiveDesc: 'Reduce incoming DMG by 20%' },
  { id: 'aegis_paladin', name: 'Aegis Paladin', role: 'TANK', baseRarity: 3, baseHp: 215, baseAtk: 22, baseDef: 24, baseSpd: 10, passiveDesc: 'Every 3 own actions: self-heal 12% Max HP' },
  { id: 'footman', name: 'Footman', role: 'WARRIOR', baseRarity: 1, baseHp: 95, baseAtk: 18, baseDef: 8, baseSpd: 11, passiveDesc: 'Balanced attack, no penalty' },
  { id: 'rusty_berserker', name: 'Rusty Berserker', role: 'WARRIOR', baseRarity: 1, baseHp: 90, baseAtk: 22, baseDef: 5, baseSpd: 12, passiveDesc: '+15% ATK when HP < 50%' },
  { id: 'mercenary_blade', name: 'Mercenary Blade', role: 'WARRIOR', baseRarity: 2, baseHp: 125, baseAtk: 26, baseDef: 11, baseSpd: 13, passiveDesc: '+10% Crit Chance' },
  { id: 'crimson_knight', name: 'Crimson Knight', role: 'WARRIOR', baseRarity: 3, baseHp: 160, baseAtk: 35, baseDef: 15, baseSpd: 14, passiveDesc: 'Lifesteal 15% of DMG dealt' },
  { id: 'slinger', name: 'Slinger', role: 'RANGER', baseRarity: 1, baseHp: 68, baseAtk: 20, baseDef: 5, baseSpd: 14, passiveDesc: 'High early SPD' },
  { id: 'novice_pyromancer', name: 'Novice Pyromancer', role: 'MAGE', baseRarity: 1, baseHp: 65, baseAtk: 23, baseDef: 4, baseSpd: 13, passiveDesc: 'Ignore 15% target DEF' },
  { id: 'shadow_archer', name: 'Shadow Archer', role: 'RANGER', baseRarity: 2, baseHp: 85, baseAtk: 31, baseDef: 7, baseSpd: 17, passiveDesc: '+20% DMG to enemies with HP < 40%' },
  { id: 'frost_weaver', name: 'Frost Weaver', role: 'MAGE', baseRarity: 2, baseHp: 82, baseAtk: 29, baseDef: 6, baseSpd: 15, passiveDesc: '25% chance to reduce target SPD 20% (2 target actions)' },
  { id: 'arcane_sovereign', name: 'Arcane Sovereign', role: 'MAGE', baseRarity: 3, baseHp: 105, baseAtk: 44, baseDef: 9, baseSpd: 16, passiveDesc: 'Hits 2 random enemies (75% ATK each)' },
  { id: 'field_medic', name: 'Field Medic', role: 'HEALER', baseRarity: 1, baseHp: 78, baseAtk: 11, baseDef: 6, baseSpd: 11, passiveDesc: 'Heal = 1.6x ATK' },
  { id: 'cleric_of_dawn', name: 'Cleric of Dawn', role: 'HEALER', baseRarity: 2, baseHp: 102, baseAtk: 16, baseDef: 9, baseSpd: 12, passiveDesc: 'Heal = 1.8x ATK + restore +3 target Morale' },
  { id: 'saintess_of_ash', name: 'Saintess of Ash', role: 'HEALER', baseRarity: 3, baseHp: 130, baseAtk: 22, baseDef: 12, baseSpd: 14, passiveDesc: 'Heal 2 lowest-%HP allies simultaneously (1.5x ATK)' },
];

export const ARCHETYPE_BY_ID: Record<string, Archetype> = Object.fromEntries(
  ARCHETYPES.map((a) => [a.id, a]),
);
