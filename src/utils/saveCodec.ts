import { z } from 'zod';
import { INITIAL_POTIONS, type GameState, type Parties, type PartyId } from '../types';

const RoleSchema = z.enum(['TANK', 'WARRIOR', 'RANGER', 'MAGE', 'HEALER']);
const EnemyClassSchema = z.enum(['MELEE', 'RANGED', 'BOSS']);
const RaritySchema = z.union([z.literal(1), z.literal(2), z.literal(3), z.literal(4)]);

const EquipmentSlotSchema = z.enum(['WEAPON', 'ARMOR']);
const EquipmentTierSchema = z.union([
  z.literal(1),
  z.literal(2),
  z.literal(3),
  z.literal(4),
]);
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
  isTempered: z.boolean().optional(),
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
  goldGained: z.number().int().min(0).optional(),
  gemsGained: z.number().int().min(0).optional(),
  expPerHero: z.number().int().min(0).optional(),
  potionsGained: z.number().int().min(0).optional(),
  mimicEscaped: z.boolean().optional(),
});

const ExpeditionEventIdSchema = z.enum([
  'LOCKED_CHEST',
  'SHADOW_MERCHANT',
  'ABANDONED_CAMP',
  'BLOOD_ALTAR',
  'FALLEN_ADVENTURER',
  'TOXIC_COLLAPSE',
  'HIDDEN_RIFT_SOVEREIGN',
  'HIDDEN_WANDERING_FORGEMASTER',
]);

const ExpeditionEventOutcomeSchema = z.object({
  choice: z.enum(['A', 'B']),
  title: z.string().min(1),
  description: z.string(),
  goldDelta: z.number().int().optional(),
  gemsDelta: z.number().int().optional(),
  potionsDelta: z.number().int().optional(),
  expPerHero: z.number().int().min(0).optional(),
  moraleDelta: z.number().int().optional(),
  hpSummary: z.string().optional(),
  droppedEquipment: EquipmentItemSchema.nullable().optional(),
  temperedSummary: z
    .object({
      beforeName: z.string().min(1),
      afterItem: EquipmentItemSchema,
      ownerName: z.string().min(1),
    })
    .nullable()
    .optional(),
});

const ActiveExpeditionEventSchema = z.object({
  id: z.string().min(1),
  zoneId: z.string().min(1),
  eventId: ExpeditionEventIdSchema,
  isAnomaly: z.boolean(),
  title: z.string().min(1),
  description: z.string(),
  portraitSlug: z.string().optional(),
  initialEffectApplied: z.boolean().optional(),
  initialEffectSummary: z.string().optional(),
  outcome: ExpeditionEventOutcomeSchema.nullable().optional(),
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
  isAwakened: z.boolean().optional(),
  awakeningPassiveId: z.string().min(1).nullable().optional(),
  strikeUntilDay: z.number().int().min(1).optional(),
  partyBondRuns: z.number().int().min(0).optional(),
  frictionBattles: z.number().int().min(0).optional(),
  frictionRole: z.enum(['rejected', 'rejector']).nullable().optional(),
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

const LobbyDramaOutcomeSchema = z.object({
  option: z.union([z.literal(1), z.literal(2), z.literal(3)]),
  title: z.string().min(1),
  description: z.string(),
  goldDelta: z.number().int().optional(),
  fallenHeroName: z.string().min(1).optional(),
  equipmentFates: z.array(EquipmentFateSchema).optional(),
  summaryTags: z.array(z.string()).optional(),
});

const LobbyDramaEventSchema = z.object({
  id: z.string().min(1),
  type: z.enum(['brawl', 'strike', 'sudden_brawl', 'sudden_duel']),
  day: z.number().int().min(1),
  instigatorId: z.string().min(1),
  targetId: z.string().min(1).optional(),
  affectedHeroIds: z.array(z.string().min(1)),
  title: z.string().min(1),
  description: z.string(),
  isSudden: z.boolean().optional(),
  duelChronicle: z.array(z.string()).optional(),
  canSuspendInstigator: z.boolean().optional(),
  instigatorSuspended: z.boolean().optional(),
  outcome: LobbyDramaOutcomeSchema.nullable().optional(),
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
  bloodlustStacks: z.number().int().min(0).max(3).optional(),
  ashenGraceUsed: z.boolean().optional(),
  defBreakActionsLeft: z.number().int().min(0).optional(),
  isAwakened: z.boolean().optional(),
  awakeningPassiveId: z.string().min(1).nullable().optional(),
  defierUsed: z.boolean().optional(),
  awakenedThisCombat: z.boolean().optional(),
  ironRetributionStacks: z.number().int().min(0).max(5).optional(),
  chronoBuffActionsLeft: z.number().int().min(0).max(3).optional(),
  partyBondRuns: z.number().int().min(0).optional(),
  amarahSaudaraActive: z.boolean().optional(),
  frictionBattles: z.number().int().min(0).optional(),
  frictionRole: z.enum(['rejected', 'rejector']).nullable().optional(),
  enemyMechanic: z
    .enum(['CRUSHING_SLAM', 'POISON', 'ENEMY_HEAL', 'AOE_2_70PCT', 'WARDEN_PHASE2_AOE'])
    .optional(),
  equipmentEffects: z.array(EquipmentEffectSchema).optional(),
  isCharging: z.boolean().optional(),
  exposedActionsLeft: z.number().int().min(0).optional(),
  fleeAfterAllyActions: z.number().int().min(1).optional(),
  isHiddenBoss: z.boolean().optional(),
});

const CombatLogEntrySchema = z.object({
  id: z.string().min(1),
  turn: z.number().int().min(0),
  text: z.string(),
  type: z.enum(['ATTACK', 'HEAL', 'DEATH', 'COMMAND', 'SYSTEM', 'DIALOGUE', 'AWAKENING']),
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
  guardFatigueStacks: z.number().int().min(0).optional(),
  activeDefendBonusPct: z.number().int().min(0).max(100).optional(),
  units: z.array(CombatUnitSnapshotSchema),
  logs: z.array(CombatLogEntrySchema),
  status: z.enum(['ONGOING', 'VICTORY', 'DEFEAT', 'RETREATED', 'ESCAPED']).optional(),
  outcome: CombatOutcomeSnapshotSchema.optional(),
  fleeAfterAllyActions: z.number().int().min(1).optional(),
  isHiddenBoss: z.boolean().optional(),
  isGildedMimic: z.boolean().optional(),
  dropBonus: z.number().finite().min(0).max(1).optional(),
});

const PartiesSchema = z.object({
  1: z.array(z.string().min(1)).max(4),
  2: z.array(z.string().min(1)).max(4),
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
  parties: PartiesSchema.optional(),
  activePartyId: z.union([z.literal(1), z.literal(2)]).optional(),
  partyIds: z.array(z.string().min(1)).max(4).optional(), // Legacy save migration support
  potions: z.number().int().min(0).optional(),
  fallenRoster: z.array(HeroSchema),
  inventory: z.array(EquipmentItemSchema).optional(),
  activeCombatState: ActiveCombatStateSchema.nullable(),
  activeExpeditionEvent: ActiveExpeditionEventSchema.nullable().optional(),
  pendingLobbyEvent: LobbyDramaEventSchema.nullable().optional(),
  expeditionRunCount: z.number().int().min(0).optional(),
  proceduralTraits: z.record(z.string(), TraitDefinitionSchema).optional(),
  settings: z.object({
    combatSpeed: z.union([z.literal(1), z.literal(2)]),
    soundEnabled: z.boolean(),
    soundVolume: z.number().min(0).max(100).optional(),
  }),
});

export function normalizeParties(
  rawParties?: Partial<Record<1 | 2, string[]>> | null,
  legacyPartyIds?: string[] | null,
): Parties {
  const source1 = Array.isArray(rawParties?.[1])
    ? rawParties[1]
    : Array.isArray(legacyPartyIds)
      ? legacyPartyIds
      : [];
  const source2 = Array.isArray(rawParties?.[2]) ? rawParties[2] : [];

  const p1 = Array.from(new Set(source1)).slice(0, 4);
  const p1Set = new Set(p1);
  const p2 = Array.from(new Set(source2))
    .filter((id) => !p1Set.has(id))
    .slice(0, 4);

  return { 1: p1, 2: p2 };
}

export function extractGameState(state: GameState): GameState {
  return {
    version: state.version,
    mode: state.mode,
    dayCount: state.dayCount,
    resources: { ...state.resources },
    highestFloorCleared: state.highestFloorCleared,
    dormFreeVoucher: state.dormFreeVoucher,
    activeRoster: state.activeRoster,
    parties: { 1: [...state.parties[1]], 2: [...state.parties[2]] },
    activePartyId: state.activePartyId,
    potions: state.potions,
    fallenRoster: state.fallenRoster,
    inventory: state.inventory ?? [],
    activeCombatState: state.activeCombatState,
    activeExpeditionEvent: state.activeExpeditionEvent ?? null,
    pendingLobbyEvent: state.pendingLobbyEvent ?? null,
    expeditionRunCount: state.expeditionRunCount ?? 0,
    proceduralTraits: state.proceduralTraits ?? {},
    settings: {
      combatSpeed: state.settings.combatSpeed,
      soundEnabled: state.settings.soundEnabled,
      soundVolume: state.settings.soundVolume ?? 100,
    },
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

  const { partyIds: legacyPartyIds, parties: rawParties, activePartyId, potions, activeCombatState, ...rest } =
    result.data;

  const state: GameState = {
    ...rest,
    activeRoster: rest.activeRoster.map((h) => ({
      ...h,
      partyBondRuns: h.partyBondRuns ?? 0,
      frictionBattles: h.frictionBattles ?? 0,
      frictionRole: h.frictionRole ?? null,
    })),
    parties: normalizeParties(rawParties, legacyPartyIds),
    activePartyId: (activePartyId ?? 1) as PartyId,
    potions: typeof potions === 'number' ? potions : INITIAL_POTIONS,
    inventory: rest.inventory ?? [],
    activeCombatState: activeCombatState
      ? {
          ...activeCombatState,
          guardFatigueStacks: activeCombatState.guardFatigueStacks ?? 0,
        }
      : null,
    activeExpeditionEvent: rest.activeExpeditionEvent ?? null,
    pendingLobbyEvent: rest.pendingLobbyEvent ?? null,
    expeditionRunCount: rest.expeditionRunCount ?? 0,
    proceduralTraits: rest.proceduralTraits ?? {},
    settings: {
      combatSpeed: rest.settings.combatSpeed,
      soundEnabled: rest.settings.soundEnabled,
      soundVolume: rest.settings.soundVolume ?? 100,
    },
  };
  return { ok: true, state };
}
