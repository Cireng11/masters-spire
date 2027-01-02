export type Role = 'TANK' | 'WARRIOR' | 'RANGER' | 'MAGE' | 'HEALER';
export type Rarity = 1 | 2 | 3 | 4;
export type Gender = 'M' | 'F';
export type PartyId = 1 | 2;
export type Parties = { 1: string[]; 2: string[] };

export const INITIAL_POTIONS = 3;

export type EquipmentSlot = 'WEAPON' | 'ARMOR';
export type EquipmentTier = 1 | 2 | 3 | 4;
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
  isTempered?: boolean;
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
  goldGained?: number;
  gemsGained?: number;
  expPerHero?: number;
  potionsGained?: number;
  mimicEscaped?: boolean;
}

export type ExpeditionEventId =
  | 'LOCKED_CHEST'
  | 'SHADOW_MERCHANT'
  | 'ABANDONED_CAMP'
  | 'BLOOD_ALTAR'
  | 'FALLEN_ADVENTURER'
  | 'TOXIC_COLLAPSE'
  | 'HIDDEN_RIFT_SOVEREIGN'
  | 'HIDDEN_WANDERING_FORGEMASTER';

export interface ExpeditionEventOutcome {
  choice: 'A' | 'B';
  title: string;
  description: string;
  goldDelta?: number;
  gemsDelta?: number;
  potionsDelta?: number;
  expPerHero?: number;
  moraleDelta?: number;
  hpSummary?: string;
  droppedEquipment?: EquipmentItem | null;
  temperedSummary?: {
    beforeName: string;
    afterItem: EquipmentItem;
    ownerName: string;
  } | null;
}

export interface ActiveExpeditionEvent {
  id: string;
  zoneId: string;
  eventId: ExpeditionEventId;
  isAnomaly: boolean;
  title: string;
  description: string;
  portraitSlug?: string;
  initialEffectApplied?: boolean;
  initialEffectSummary?: string;
  outcome?: ExpeditionEventOutcome | null;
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
  isAwakened?: boolean;
  awakeningPassiveId?: string | null;
  strikeUntilDay?: number;
  partyBondRuns?: number;
  frictionBattles?: number;
  frictionRole?: 'rejected' | 'rejector' | null;
  equipment?: HeroEquipment;
  status: 'ALIVE' | 'DEAD' | 'SYNTHESIZED';
  killCount: number;
  deathInfo?: { floor: number; killedBy: string; day: number; locationLabel?: string };
}

export interface NewcomerRejectionInfo {
  newcomerId: string;
  newcomerName: string;
  rejectorId: string;
  rejectorName: string;
  targetPartyId: PartyId;
  chance: number;
}

export type LobbyDramaType = 'brawl' | 'strike' | 'sudden_brawl' | 'sudden_duel';

export interface LobbyDramaOutcome {
  option: 1 | 2 | 3;
  title: string;
  description: string;
  goldDelta?: number;
  fallenHeroName?: string;
  equipmentFates?: EquipmentFate[];
  summaryTags?: string[];
}

export interface LobbyDramaEvent {
  id: string;
  type: LobbyDramaType;
  day: number;
  instigatorId: string;
  targetId?: string;
  affectedHeroIds: string[];
  title: string;
  description: string;
  isSudden?: boolean;
  duelChronicle?: string[];
  canSuspendInstigator?: boolean;
  instigatorSuspended?: boolean;
  outcome?: LobbyDramaOutcome | null;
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
  bloodlustStacks?: number;
  ashenGraceUsed?: boolean;
  defBreakActionsLeft?: number;
  isAwakened?: boolean;
  awakeningPassiveId?: string | null;
  defierUsed?: boolean;
  awakenedThisCombat?: boolean;
  ironRetributionStacks?: number;
  chronoBuffActionsLeft?: number;
  partyBondRuns?: number;
  amarahSaudaraActive?: boolean;
  frictionBattles?: number;
  frictionRole?: 'rejected' | 'rejector' | null;
  enemyMechanic?: EnemyMechanic;
  equipmentEffects?: EquipmentEffect[];
  isCharging?: boolean;
  exposedActionsLeft?: number;
  fleeAfterAllyActions?: number;
  isHiddenBoss?: boolean;
}

export interface CombatLogEntry {
  id: string;
  turn: number;
  text: string;
  type: 'ATTACK' | 'HEAL' | 'DEATH' | 'COMMAND' | 'SYSTEM' | 'DIALOGUE' | 'AWAKENING';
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
  guardFatigueStacks: number;
  activeDefendBonusPct?: number;
  units: CombatUnitSnapshot[];
  logs: CombatLogEntry[];
  status?: 'ONGOING' | 'VICTORY' | 'DEFEAT' | 'RETREATED' | 'ESCAPED';
  outcome?: CombatOutcomeSnapshot;
  fleeAfterAllyActions?: number;
  isHiddenBoss?: boolean;
  isGildedMimic?: boolean;
  dropBonus?: number;
}

export interface GameState {
  version: string;
  mode: 'NORMAL' | 'HARDCORE'; // Locked to 'NORMAL' in MVP
  dayCount: number;
  resources: { gold: number; gems: number; pityCounter: number };
  highestFloorCleared: number;
  dormFreeVoucher: boolean;
  activeRoster: Hero[];
  parties: Parties;
  activePartyId: PartyId;
  potions: number;
  fallenRoster: Hero[];
  inventory?: EquipmentItem[];
  activeCombatState: ActiveCombatState | null;
  activeExpeditionEvent?: ActiveExpeditionEvent | null;
  pendingLobbyEvent?: LobbyDramaEvent | null;
  expeditionRunCount?: number;
  proceduralTraits?: Record<string, TraitDefinition>; // Backlog v1.1 save-safe map
  settings: { combatSpeed: 1 | 2; soundEnabled: boolean; soundVolume?: number };
}

export const INITIAL_GAME_STATE: GameState = {
  version: '1.5.0',
  mode: 'NORMAL',
  dayCount: 1,
  resources: { gold: 150, gems: 450, pityCounter: 0 },
  highestFloorCleared: 0,
  dormFreeVoucher: false,
  activeRoster: [],
  parties: { 1: [], 2: [] },
  activePartyId: 1,
  potions: INITIAL_POTIONS,
  fallenRoster: [],
  inventory: [],
  activeCombatState: null,
  activeExpeditionEvent: null,
  pendingLobbyEvent: null,
  expeditionRunCount: 0,
  proceduralTraits: {},
  settings: { combatSpeed: 1, soundEnabled: true, soundVolume: 100 },
};

export function getActivePartyIds(state: Pick<GameState, 'parties' | 'activePartyId'>): string[] {
  return state.parties[state.activePartyId] ?? [];
}

export function getAllPartyHeroIds(parties: Parties): Set<string> {
  return new Set([...parties[1], ...parties[2]]);
}

export type DialogueTrigger =
  | 'ON_ENTER_FLOOR'
  | 'ON_LOW_HP'
  | 'ON_ALLY_DIED'
  | 'ON_SYNTHESIS_SACRIFICE'
  | 'ON_VICTORY';
