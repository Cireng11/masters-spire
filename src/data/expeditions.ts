import type { EquipmentItem, EquipmentTier } from '../types';
import { rollEquipmentFromTier } from './equipment';
import type { FloorEnemySpec } from './floors';

export interface ExpeditionZone {
  id: string;
  code: string;
  name: string;
  subtitle: string;
  unlockFloor: number;
  recLevel: [number, number];
  scaleFloor: number;
  goldReward: number;
  expPerHero: number;
  dropTier: EquipmentTier;
  dropChance: number; // 0.30 | 0.35 | 0.40
  enemies: FloorEnemySpec[];
  description: string;
}

export const EXPEDITION_ZONES: ExpeditionZone[] = [
  {
    id: 'outer_outskirts',
    code: 'ZONA I',
    name: 'Reruntuhan Pinggiran',
    subtitle: 'Skala F1–F3 • Iron Salvage',
    unlockFloor: 0,
    recLevel: [2, 5],
    scaleFloor: 2,
    goldReward: 95,
    expPerHero: 220,
    dropTier: 1,
    dropChance: 0.3,
    enemies: [
      { name: 'Skeleton Warrior', enemyClass: 'MELEE', count: 2 },
      { name: 'Goblin Archer', enemyClass: 'RANGED', count: 1 },
      { name: 'Dire Bat', enemyClass: 'RANGED', count: 1, atkMult: 0.8 },
    ],
    description:
      'Puing gerbang luar Menara. Cocok untuk grind EXP awal & berburu Equipment Tier 1 (Iron).',
  },
  {
    id: 'abandoned_armory',
    code: 'ZONA II',
    name: 'Gudang Senjata Terbengkalai',
    subtitle: 'Skala F6–F7 • Steel & Taktis',
    unlockFloor: 5,
    recLevel: [9, 14],
    scaleFloor: 6,
    goldReward: 210,
    expPerHero: 1250,
    dropTier: 2,
    dropChance: 0.35,
    enemies: [
      { name: 'Venom Stalker', enemyClass: 'MELEE', count: 2, mechanic: 'POISON' },
      { name: 'Fallen Knight', enemyClass: 'MELEE', count: 1 },
      { name: 'Dark Cleric', enemyClass: 'RANGED', count: 1, mechanic: 'ENEMY_HEAL' },
    ],
    description:
      'Bekas barak persenjataan yang dipenuhi racun & prajurit gugur. Sumber Equipment Tier 2 (Steel).',
  },
  {
    id: 'abyssal_rift',
    code: 'ZONA III',
    name: 'Celah Abyssal',
    subtitle: 'Skala F8–F9 • Relik Abyssal',
    unlockFloor: 8,
    recLevel: [15, 19],
    scaleFloor: 8,
    goldReward: 380,
    expPerHero: 2900,
    dropTier: 3,
    dropChance: 0.4,
    enemies: [
      { name: 'Gargoyle', enemyClass: 'MELEE', count: 2 },
      { name: 'Void Caster', enemyClass: 'RANGED', count: 1, mechanic: 'AOE_2_70PCT' },
      { name: 'Executioner', enemyClass: 'MELEE', count: 1, atkMult: 1.1 },
    ],
    description:
      'Retakan berenergi gelap di pinggir jurang Menara. Risiko tinggi, peluang tertinggi untuk Equipment Tier 3 (Abyssal).',
  },
];

export const EXPEDITION_BY_ID: Record<string, ExpeditionZone> = Object.fromEntries(
  EXPEDITION_ZONES.map((z) => [z.id, z]),
);

export function rollExpeditionDrop(
  zone: ExpeditionZone,
  rng: () => number = Math.random,
): EquipmentItem | null {
  if (rng() < zone.dropChance) {
    return rollEquipmentFromTier(zone.dropTier, rng);
  }
  return null;
}
