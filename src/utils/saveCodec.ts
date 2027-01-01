import { z } from 'zod';
import type { GameState } from '../types';

const RoleSchema = z.enum(['TANK', 'WARRIOR', 'RANGER', 'MAGE', 'HEALER']);
const EnemyClassSchema = z.enum(['MELEE', 'RANGED', 'BOSS']);
const RaritySchema = z.union([z.literal(1), z.literal(2), z.literal(3), z.literal(4)]);

const EquipmentSlotSchema = z.enum(['WEAPON', 'ARMOR']);
const EquipmentTierSchema = z.union([z.literal(1), z.literal(2), z.literal(3)]);
const EquipmentEffectSchema = z.enum([
  'NONE',
  'ARMOR_PIERCE_25',
  'PLAGUE_WARD_60',
  'VAMPIRIC_10',
  'BULWARK_AGGRO',
]);

const EquipmentItemSchema = z.object({
  id: z.string().min(1),
  templateId: z.string().min(1),
  name: z.string().min(1),
  slot: EquipmentSlotSchema,
  tier: EquipmentTierSchema,
  bonusHp: z.number().int().min(0),
  bonusAtk: z.number().int().min(0),
  bonusDef: z.number().int().min(0),
  bonusSpd: z.number().int().min(0),
  effect: EquipmentEffectSchema,
  sellGold: z.number().int().min(0),
});

const HeroEquipmentSchema = z.object({
  weapon: EquipmentItemSchema.nullable().optional(),
  armor: EquipmentItemSchema.nullable().optional(),
});

const EquipmentFateSchema = z.object({
  heroId: z.string().min(1),
  heroName: z.string().min(1),
  item: EquipmentItemSchema,
  status: z.enum(['LOST', 'SAVED']),
});

const CombatOutcomeSnapshotSchema = z.object({
  droppedEquipment: EquipmentItemSchema.nullable(),
  equipmentFates: z.array(EquipmentFateSchema),
});

const TraitModifierSchema = z.object({
  trigger: z.enum([
    'PASSIVE',
    'ON_LOW_HP',
    'ON_ALLY_DIED',
    'ON_KILL',
    'ON_FATAL_HIT',
    'ON_SYNTHESIS',
  ]),
  stat: z.enum(['ATK', 'DEF', 'EXP', 'MORALE_LOSS']).optional(),
  mult: z.number().finite().optional(),
  special: z.string().optional(),
});

const TraitDefinitionSchema = z.object({
  id: z.string().min(1),
  name: z.string().min(1),
  modifiers: z.array(TraitModifierSchema),
  isProcedural: z.boolean().optional(),
});

const HeroSchema = z.object({
  id: z.string().min(1),
  archetypeId: z.string().min(1),
  name: z.string().min(1),
  gender: z.enum(['M', 'F']).optional(),
  rarity: RaritySchema,
  role: RoleSchema,
  level: z.number().int().min(1).max(25),
  exp: z.number().int().min(0),
  currentHp: z.number().int().min(0),
  synthBonusCount: z.number().int().min(0).max(10),
  synthBonusHp: z.number().int().min(0),
  synthBonusAtk: z.number().int().min(0),
  morale: z.number().int().min(0).max(100),
  traits: z.array(z.string().min(1)).min(1).max(2),
  isAnomaly: z.boolean().optional(),
  equipment: HeroEquipmentSchema.optional(),
  status: z.enum(['ALIVE', 'DEAD', 'SYNTHESIZED']),
  killCount: z.number().int().min(0),
  deathInfo: z
    .object({
      floor: z.number().int().min(1).max(10),
      killedBy: z.string().min(1),
      day: z.number().int().min(1),
      locationLabel: z.string().min(1).optional(),
    })
    .optional(),
});

const CombatUnitSnapshotSchema = z.object({
  id: z.string().min(1),
  side: z.enum(['ALLY', 'ENEMY']),
  slotIndex: z.number().int().min(0),
  name: z.string().min(1),
  archetypeId: z.string().min(1),
  role: z.union([RoleSchema, EnemyClassSchema]),
  maxHp: z.number().int().min(1),
  currentHp: z.number().int().min(0),
  atk: z.number().int().min(0),
  def: z.number().int().min(0),
  spd: z.number().int().min(1),
  gauge: z.number().finite(),
  alive: z.boolean(),
  morale: z.number().int().min(0).max(100),
  traits: z.array(z.string()),
  ownActions: z.number().int().min(0),
  stunActionsLeft: z.number().int().min(0),
  poisonActionsLeft: z.number().int().min(0),
  slowActionsLeft: z.number().int().min(0),
  tabahUsed: z.boolean(),
  killsInCombat: z.number().int().min(0).optional(),
  enemyMechanic: z
    .enum(['CRUSHING_SLAM', 'POISON', 'ENEMY_HEAL', 'AOE_2_70PCT', 'WARDEN_PHASE2_AOE'])
    .optional(),
  equipmentEffects: z.array(EquipmentEffectSchema).optional(),
});

const CombatLogEntrySchema = z.object({
  id: z.string().min(1),
  turn: z.number().int().min(0),
  text: z.string(),
  type: z.enum(['ATTACK', 'HEAL', 'DEATH', 'COMMAND', 'SYSTEM', 'DIALOGUE']),
});

const ActiveCombatStateSchema = z.object({
  floor: z.number().int().min(1).max(10),
  isFirstClear: z.boolean(),
  expeditionZoneId: z.string().min(1).optional(),
  allyActionCount: z.number().int().min(0),
  cp: z.number().int().min(0).max(3),
  commandCooldownActionsLeft: z.number().int().min(0),
  focusTargetEnemyId: z.string().nullable(),
  focusActionsLeft: z.number().int().min(0),
  defendActionsLeft: z.number().int().min(0),
  units: z.array(CombatUnitSnapshotSchema),
  logs: z.array(CombatLogEntrySchema),
  status: z.enum(['ONGOING', 'VICTORY', 'DEFEAT', 'RETREATED']).optional(),
  outcome: CombatOutcomeSnapshotSchema.optional(),
});

export const GameStateSchema = z.object({
  version: z.string().min(1),
  mode: z.enum(['NORMAL', 'HARDCORE']),
  dayCount: z.number().int().min(1),
  resources: z.object({
    gold: z.number().int().min(0),
    gems: z.number().int().min(0),
    pityCounter: z.number().int().min(0).max(10),
  }),
  highestFloorCleared: z.number().int().min(0).max(10),
  dormFreeVoucher: z.boolean(),
  activeRoster: z.array(HeroSchema).max(20),
  partyIds: z.array(z.string().min(1)).max(4),
  fallenRoster: z.array(HeroSchema),
  inventory: z.array(EquipmentItemSchema).optional(),
  activeCombatState: ActiveCombatStateSchema.nullable(),
  proceduralTraits: z.record(z.string(), TraitDefinitionSchema).optional(),
  settings: z.object({
    combatSpeed: z.union([z.literal(1), z.literal(2)]),
    soundEnabled: z.boolean(),
  }),
});

export function extractGameState(state: GameState): GameState {
  return {
    version: state.version,
    mode: state.mode,
    dayCount: state.dayCount,
    resources: { ...state.resources },
    highestFloorCleared: state.highestFloorCleared,
    dormFreeVoucher: state.dormFreeVoucher,
    activeRoster: state.activeRoster,
    partyIds: state.partyIds,
    fallenRoster: state.fallenRoster,
    inventory: state.inventory ?? [],
    activeCombatState: state.activeCombatState,
    proceduralTraits: state.proceduralTraits ?? {},
    settings: { ...state.settings },
  };
}

function toBase64(utf8: string): string {
  const bytes = new TextEncoder().encode(utf8);
  let binary = '';
  for (const b of bytes) binary += String.fromCharCode(b);
  return btoa(binary);
}

function fromBase64(b64: string): string {
  const binary = atob(b64);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i);
  return new TextDecoder().decode(bytes);
}

export function encodeSave(state: GameState): string {
  const validated = GameStateSchema.parse(extractGameState(state));
  return toBase64(JSON.stringify(validated));
}

export type DecodeSaveResult =
  | { ok: true; state: GameState }
  | { ok: false; error: string };

export function decodeSave(raw: string): DecodeSaveResult {
  const trimmed = raw.trim();
  if (!trimmed) {
    return { ok: false, error: 'Save string kosong.' };
  }

  let jsonText: string;
  try {
    jsonText = fromBase64(trimmed);
  } catch {
    return { ok: false, error: 'Format Base64 tidak valid.' };
  }

  let parsed: unknown;
  try {
    parsed = JSON.parse(jsonText);
  } catch {
    return { ok: false, error: 'Data JSON di dalam save korup.' };
  }

  const result = GameStateSchema.safeParse(parsed);
  if (!result.success) {
    const firstIssue = result.error.issues[0];
    const path = firstIssue?.path.join('.') || 'root';
    return {
      ok: false,
      error: `Validasi save gagal pada ${path}: ${firstIssue?.message ?? 'format tidak sesuai'}`,
    };
  }

  const state: GameState = {
    ...result.data,
    inventory: result.data.inventory ?? [],
    proceduralTraits: result.data.proceduralTraits ?? {},
  };
  return { ok: true, state };
}
