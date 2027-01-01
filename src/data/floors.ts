import type { EnemyClass, EnemyMechanic } from '../types';

export interface FloorEnemySpec {
  name: string;
  enemyClass: EnemyClass;
  count: number;
  mechanic?: EnemyMechanic;
  atkMult?: number;
}

export interface FloorDefinition {
  floor: number;
  area: string;
  recLevel: [number, number];
  firstClearGold: number;
  firstClearGems: number;
  enemies: FloorEnemySpec[];
  specialDesc: string;
}

export const FLOORS: FloorDefinition[] = [
  {
    floor: 1,
    area: 'Gerbang Batu Berlumut',
    recLevel: [1, 2],
    firstClearGold: 120,
    firstClearGems: 100,
    enemies: [
      { name: 'Slime', enemyClass: 'MELEE', count: 2 },
      { name: 'Goblin Scout', enemyClass: 'RANGED', count: 1 },
    ],
    specialDesc: 'Natural tutorial',
  },
  {
    floor: 2,
    area: 'Koridor Tulang',
    recLevel: [3, 4],
    firstClearGold: 160,
    firstClearGems: 100,
    enemies: [
      { name: 'Skeleton Warrior', enemyClass: 'MELEE', count: 2 },
      { name: 'Goblin Archer', enemyClass: 'RANGED', count: 1 },
    ],
    specialDesc: 'Introduces backline Archer',
  },
  {
    floor: 3,
    area: 'Sarang Kelelawar Besi',
    recLevel: [5, 6],
    firstClearGold: 210,
    firstClearGems: 120,
    enemies: [
      { name: 'Dire Bat', enemyClass: 'RANGED', count: 3, atkMult: 0.8 },
      { name: 'Orc Brute', enemyClass: 'MELEE', count: 1 },
    ],
    specialDesc: 'High SPD; tests Tank Aggro',
  },
  {
    floor: 4,
    area: 'Ruang Kultus Gelap',
    recLevel: [7, 8],
    firstClearGold: 270,
    firstClearGems: 130,
    enemies: [
      { name: 'Cultist Mage', enemyClass: 'RANGED', count: 2 },
      { name: 'Skeleton Guard', enemyClass: 'MELEE', count: 2 },
    ],
    specialDesc: 'High magic DMG; tests Healer',
  },
  {
    floor: 5,
    area: 'Menara Penjaga',
    recLevel: [9, 10],
    firstClearGold: 450,
    firstClearGems: 250,
    enemies: [
      { name: 'Iron Sentinel', enemyClass: 'BOSS', count: 1, mechanic: 'CRUSHING_SLAM' },
      { name: 'Archer', enemyClass: 'RANGED', count: 2 },
    ],
    specialDesc:
      'Telegraph → Crushing Slam (55% Max HP + Stun). Aktifkan Formasi Bertahan untuk memangkas ke 18% Max HP, kebal Stun & buat Boss EXPOSED (+15% DMG)!',
  },
  {
    floor: 6,
    area: 'Rawa Racun Abadi',
    recLevel: [11, 12],
    firstClearGold: 350,
    firstClearGems: 150,
    enemies: [
      { name: 'Venom Stalker', enemyClass: 'MELEE', count: 2, mechanic: 'POISON' },
      { name: 'Mire Golem', enemyClass: 'MELEE', count: 2 },
    ],
    specialDesc: 'Poison: -5% Max HP at start of target action (2 actions)',
  },
  {
    floor: 7,
    area: 'Barak Ksatria Gugur',
    recLevel: [13, 14],
    firstClearGold: 420,
    firstClearGems: 160,
    enemies: [
      { name: 'Fallen Knight', enemyClass: 'MELEE', count: 3 },
      { name: 'Dark Cleric', enemyClass: 'RANGED', count: 1, mechanic: 'ENEMY_HEAL' },
    ],
    specialDesc: 'Enemy Healer; tests Fokus Serang',
  },
  {
    floor: 8,
    area: 'Perpustakaan Terlarang',
    recLevel: [15, 16],
    firstClearGold: 500,
    firstClearGems: 180,
    enemies: [
      { name: 'Gargoyle', enemyClass: 'MELEE', count: 2 },
      { name: 'Void Caster', enemyClass: 'RANGED', count: 2, mechanic: 'AOE_2_70PCT' },
    ],
    specialDesc: 'Void Caster hits 2 allies (70% ATK AoE)',
  },
  {
    floor: 9,
    area: 'Jembatan Darah',
    recLevel: [17, 18],
    firstClearGold: 600,
    firstClearGems: 200,
    enemies: [
      { name: 'Blood Berserker', enemyClass: 'MELEE', count: 2, atkMult: 1.2 },
      { name: 'Executioner', enemyClass: 'MELEE', count: 2, atkMult: 1.2 },
    ],
    specialDesc: 'High burst DMG; tests Bertahan & Potion',
  },
  {
    floor: 10,
    area: 'Takhta Sang Warden',
    recLevel: [19, 20],
    firstClearGold: 1000,
    firstClearGems: 500,
    enemies: [
      { name: 'Abyssal Warden', enemyClass: 'BOSS', count: 1, mechanic: 'WARDEN_PHASE2_AOE' },
      { name: 'Shade', enemyClass: 'RANGED', count: 2 },
    ],
    specialDesc:
      'Telegraph → Abyssal Pulse AoE (60% Max HP; 65% di Phase 2 <50% HP). Counter dengan Formasi Bertahan (18% Max HP & Boss EXPOSED +15% DMG)!',
  },
];

export const FLOOR_BY_NUMBER: Record<number, FloorDefinition> = Object.fromEntries(
  FLOORS.map((f) => [f.floor, f]),
);
