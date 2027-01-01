export type Role = 'TANK' | 'WARRIOR' | 'RANGER' | 'MAGE' | 'HEALER';
export type Rarity = 1 | 2 | 3 | 4;
export type Gender = 'M' | 'F';

export type EquipmentSlot = 'WEAPON' | 'ARMOR';
export type EquipmentTier = 1 | 2 | 3;
export type EquipmentEffect =
  | 'NONE'
  | 'ARMOR_PIERCE_25'
  | 'PLAGUE_WARD_60'
  | 'VAMPIRIC_10'
  | 'BULWARK_AGGRO';

export interface EquipmentItem {
  id: string;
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

export interface HeroEquipment {
  weapon?: EquipmentItem | null;
  armor?: EquipmentItem | null;
}

export interface EquipmentFate {
  heroId: string;
  heroName: string;
  item: EquipmentItem;
  status: 'LOST' | 'SAVED';
}

export interface CombatOutcomeSnapshot {
  droppedEquipment: EquipmentItem | null;
  equipmentFates: EquipmentFate[];
}

// Mutually exclusive trait pairs enforced in gachaEngine.ts (also forbid duplicate trait1 === trait2)
export const TRAIT_CONFLICTS: [string, string][] = [
  ['Penakut', 'Nekat'],
  ['Loyal', 'Egois'],
  ['Loyal', 'Penakut'],
];

export interface TraitModifier {
  trigger: 'PASSIVE' | 'ON_LOW_HP' | 'ON_ALLY_DIED' | 'ON_KILL' | 'ON_FATAL_HIT' | 'ON_SYNTHESIS';
  stat?: 'ATK' | 'DEF' | 'EXP' | 'MORALE_LOSS';
  mult?: number;
  special?: string;
}

export interface TraitDefinition {
  id: string;
  name: string;
  modifiers: TraitModifier[];
  isProcedural?: boolean; // Future-proof Backlog v1.1
}

export interface Archetype {
  id: string;
  name: string;
  role: Role;
  baseRarity: Rarity;
  baseHp: number;
  baseAtk: number;
  baseDef: number;
  baseSpd: number;
  passiveDesc: string;
}

export interface Hero {
  id: string;
  archetypeId: string;
  name: string;
  gender?: Gender;
  rarity: Rarity;
  role: Role;
  level: number;
  exp: number;
  currentHp: number;
  synthBonusCount: number; // Max 10
  synthBonusHp: number;
  synthBonusAtk: number;
  morale: number; // 0–100 (default on recruit: 75)
  traits: string[]; // 1–2 Trait IDs (no duplicates, no TRAIT_CONFLICTS)
  isAnomaly?: boolean; // Future-proof Backlog v1.1
  equipment?: HeroEquipment;
  status: 'ALIVE' | 'DEAD' | 'SYNTHESIZED';
  killCount: number;
  deathInfo?: { floor: number; killedBy: string; day: number; locationLabel?: string };
}

export type EnemyClass = 'MELEE' | 'RANGED' | 'BOSS';
export type EnemyMechanic =
  | 'CRUSHING_SLAM'
  | 'POISON'
  | 'ENEMY_HEAL'
  | 'AOE_2_70PCT'
  | 'WARDEN_PHASE2_AOE';

export interface CombatUnitSnapshot {
  id: string;
  side: 'ALLY' | 'ENEMY';
  slotIndex: number;
  name: string;
  archetypeId: string;
  role: Role | EnemyClass;
  maxHp: number;
  currentHp: number;
  atk: number;
  def: number;
  spd: number;
  gauge: number;
  alive: boolean;
  morale: number;
  traits: string[];
  ownActions: number;
  stunActionsLeft: number;
  poisonActionsLeft: number;
  slowActionsLeft: number;
  tabahUsed: boolean;
  killsInCombat?: number;
  enemyMechanic?: EnemyMechanic;
  equipmentEffects?: EquipmentEffect[];
  isCharging?: boolean;
  exposedActionsLeft?: number;
}

export interface CombatLogEntry {
  id: string;
  turn: number;
  text: string;
  type: 'ATTACK' | 'HEAL' | 'DEATH' | 'COMMAND' | 'SYSTEM' | 'DIALOGUE';
}

export interface ActiveCombatState {
  floor: number;
  isFirstClear: boolean;
  expeditionZoneId?: string;
  allyActionCount: number;
  cp: number;
  commandCooldownActionsLeft: number;
  focusTargetEnemyId: string | null;
  focusActionsLeft: number;
  defendActionsLeft: number;
  units: CombatUnitSnapshot[];
  logs: CombatLogEntry[];
  status?: 'ONGOING' | 'VICTORY' | 'DEFEAT' | 'RETREATED';
  outcome?: CombatOutcomeSnapshot;
}

export interface GameState {
  version: string;
  mode: 'NORMAL' | 'HARDCORE'; // Locked to 'NORMAL' in MVP
  dayCount: number;
  resources: { gold: number; gems: number; pityCounter: number };
  highestFloorCleared: number;
  dormFreeVoucher: boolean;
  activeRoster: Hero[];
  partyIds: string[];
  fallenRoster: Hero[];
  inventory?: EquipmentItem[];
  activeCombatState: ActiveCombatState | null;
  proceduralTraits?: Record<string, TraitDefinition>; // Backlog v1.1 save-safe map
  settings: { combatSpeed: 1 | 2; soundEnabled: boolean };
}

export const INITIAL_GAME_STATE: GameState = {
  version: '1.5.0',
  mode: 'NORMAL',
  dayCount: 1,
  resources: { gold: 150, gems: 450, pityCounter: 0 },
  highestFloorCleared: 0,
  dormFreeVoucher: false,
  activeRoster: [],
  partyIds: [],
  fallenRoster: [],
  inventory: [],
  activeCombatState: null,
  proceduralTraits: {},
  settings: { combatSpeed: 1, soundEnabled: true },
};

export type DialogueTrigger =
  | 'ON_ENTER_FLOOR'
  | 'ON_LOW_HP'
  | 'ON_ALLY_DIED'
  | 'ON_SYNTHESIS_SACRIFICE'
  | 'ON_VICTORY';
