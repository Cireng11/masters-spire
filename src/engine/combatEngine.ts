import { ARCHETYPE_BY_ID } from '../data/archetypes';
import {
  AWAKENING_ATK_MULT,
  AWAKENING_HP_MULT,
  AWAKENING_REVIVE_HP_PCT,
  DEATH_AWAKENING_CHANCE,
  rollRandomAwakeningPassive,
} from '../data/awakenings';
import { EXPEDITION_BY_ID } from '../data/expeditions';
import { FLOOR_BY_NUMBER, type FloorEnemySpec } from '../data/floors';
import type {
  ActiveCombatState,
  CombatLogEntry,
  CombatUnitSnapshot,
  EquipmentEffect,
  EquipmentFate,
  Hero,
  TraitDefinition,
} from '../types';
import {
  computeHeroStats,
  computeMoraleLoss,
  enemyScaling,
  getMoraleModifiers,
  getTraitStatMult,
  hasTraitSpecial,
} from './stats';
import { getFrictionStatModifiers, getPartyChemistryInfo } from './partyChemistry';

export type MasterCommand =
  | { type: 'FOCUS'; targetId: string }
  | { type: 'DEFEND' }
  | { type: 'POTION'; targetId: string }
  | { type: 'RETREAT' };

export type CommandResult =
  | { ok: true; state: ActiveCombatState }
  | { ok: false; reason: string };

export const MAX_CP = 3;

export function getGuardDefBonusPct(guardFatigueStacks: number): number {
  return Math.max(10, 40 - guardFatigueStacks * 10);
}

function hasAwakeningPassive(unit: CombatUnitSnapshot, passiveId: string): boolean {
  return Boolean(
    unit.side === 'ALLY' && unit.isAwakened && unit.awakeningPassiveId === passiveId,
  );
}

function getEffectiveMoraleModifiers(unit: CombatUnitSnapshot) {
  if (unit.side !== 'ALLY') {
    return { atkMult: 1, defMult: 1, critBonus: 0, skipChance: 0 };
  }
  const mod = getMoraleModifiers(unit.morale);
  if (hasAwakeningPassive(unit, 'titan_slayer') && unit.morale < 40) {
    return { atkMult: 1.0, defMult: 1.0, critBonus: 0, skipChance: 0 };
  }
  return mod;
}

function applyChronoBreakerBattleStart(
  units: CombatUnitSnapshot[],
  baseCp: number,
  logs: CombatLogEntry[],
): number {
  const chronoHeroes = units.filter((u) => u.alive && hasAwakeningPassive(u, 'chrono_breaker'));
  if (chronoHeroes.length === 0) return Math.min(MAX_CP, baseCp);
  const nextCp = Math.min(MAX_CP, baseCp + 2);
  logs.push({
    id: nextLogId(),
    turn: 0,
    text: `⏱️ ${chronoHeroes.map((h) => h.name).join(', ')} (Chrono Breaker) mengisi Command Point di awal battle (+2 CP, maks ${MAX_CP} CP)!`,
    type: 'AWAKENING',
  });
  return nextCp;
}

function triggerChronoBreakerCommandBuff(state: ActiveCombatState) {
  for (const ally of state.units) {
    if (ally.alive && hasAwakeningPassive(ally, 'chrono_breaker')) {
      ally.chronoBuffActionsLeft = 3;
      pushLog(
        state,
        `⏱️ ${ally.name} memicu Chrono Breaker (+25% ATK & +20% SPD selama 3 aksi)!`,
        'AWAKENING',
      );
    }
  }
}

function nextLogId(): string {
  if (typeof globalThis.crypto?.randomUUID === 'function') {
    return `log_${globalThis.crypto.randomUUID()}`;
  }
  return `log_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 10)}`;
}

function pushLog(state: ActiveCombatState, text: string, type: CombatLogEntry['type']) {
  state.logs.push({
    id: nextLogId(),
    turn: state.allyActionCount,
    text,
    type,
  });
  if (state.logs.length > 30) state.logs = state.logs.slice(-30);
}

function cloneCombat(state: ActiveCombatState): ActiveCombatState {
  return {
    ...state,
    units: state.units.map((u) => ({
      ...u,
      traits: [...u.traits],
      equipmentEffects: u.equipmentEffects ? [...u.equipmentEffects] : undefined,
    })),
    logs: [...state.logs],
  };
}

function getHeroEquipmentEffects(hero: Hero): EquipmentEffect[] {
  const effects: EquipmentEffect[] = [];
  if (hero.equipment?.weapon?.effect && hero.equipment.weapon.effect !== 'NONE') {
    effects.push(hero.equipment.weapon.effect);
  }
  if (hero.equipment?.armor?.effect && hero.equipment.armor.effect !== 'NONE') {
    effects.push(hero.equipment.armor.effect);
  }
  return effects;
}

function hasEquipmentEffect(unit: CombatUnitSnapshot, effect: EquipmentEffect): boolean {
  return Boolean(unit.equipmentEffects?.includes(effect));
}

function buildCombatUnits(
  party: Hero[],
  scaleFloor: number,
  enemySpecs: FloorEnemySpec[],
  enemyIdPrefix: string,
): CombatUnitSnapshot[] {
  const units: CombatUnitSnapshot[] = [];

  party.forEach((hero, idx) => {
    const arch = ARCHETYPE_BY_ID[hero.archetypeId];
    const stats = computeHeroStats(hero, arch);
    const equipmentEffects = getHeroEquipmentEffects(hero);
    units.push({
      id: hero.id,
      side: 'ALLY',
      slotIndex: idx,
      name: hero.name,
      archetypeId: hero.archetypeId,
      role: hero.role,
      maxHp: stats.maxHp,
      currentHp: Math.min(stats.maxHp, hero.currentHp),
      atk: stats.atk,
      def: stats.def,
      spd: stats.spd,
      gauge: 0,
      alive: hero.status === 'ALIVE' && hero.currentHp > 0,
      morale: hero.morale,
      traits: [...hero.traits],
      ownActions: 0,
      stunActionsLeft: 0,
      poisonActionsLeft: 0,
      slowActionsLeft: 0,
      tabahUsed: false,
      bloodlustStacks: 0,
      ashenGraceUsed: false,
      defBreakActionsLeft: 0,
      isAwakened: Boolean(hero.isAwakened),
      awakeningPassiveId: hero.awakeningPassiveId ?? null,
      defierUsed: false,
      awakenedThisCombat: false,
      ironRetributionStacks: 0,
      chronoBuffActionsLeft: 0,
      partyBondRuns: hero.partyBondRuns ?? 0,
      amarahSaudaraActive: false,
      frictionBattles: hero.frictionBattles ?? 0,
      frictionRole: hero.frictionRole ?? null,
      equipmentEffects: equipmentEffects.length > 0 ? equipmentEffects : undefined,
    });
  });

  let enemySlot = 0;
  for (const spec of enemySpecs) {
    const stats = enemyScaling(scaleFloor, spec.enemyClass);
    for (let i = 0; i < spec.count; i++) {
      units.push({
        id: `${enemyIdPrefix}_${enemySlot}`,
        side: 'ENEMY',
        slotIndex: enemySlot,
        name: spec.count > 1 ? `${spec.name} #${i + 1}` : spec.name,
        archetypeId: spec.name.toLowerCase().replace(/\s+/g, '_'),
        role: spec.enemyClass,
        maxHp: stats.maxHp,
        currentHp: stats.maxHp,
        atk: Math.round(stats.atk * (spec.atkMult ?? 1)),
        def: stats.def,
        spd: stats.spd,
        gauge: 0,
        alive: true,
        morale: 75,
        traits: [],
        ownActions: 0,
        stunActionsLeft: 0,
        poisonActionsLeft: 0,
        slowActionsLeft: 0,
        tabahUsed: false,
        enemyMechanic: spec.mechanic,
      });
      enemySlot += 1;
    }
  }

  return units;
}

export function initCombatState(
  floor: number,
  party: Hero[],
  isFirstClear: boolean,
): ActiveCombatState {
  const floorDef = FLOOR_BY_NUMBER[floor];
  const units = buildCombatUnits(party, floor, floorDef.enemies, `enemy_${floor}`);
  const logs: CombatLogEntry[] = [
    {
      id: nextLogId(),
      turn: 0,
      text: `Memasuki Lantai ${floor}: ${floorDef.area}`,
      type: 'SYSTEM',
    },
  ];
  const cp = applyChronoBreakerBattleStart(units, MAX_CP, logs);

  return {
    floor,
    isFirstClear,
    allyActionCount: 0,
    cp,
    commandCooldownActionsLeft: 0,
    focusTargetEnemyId: null,
    focusActionsLeft: 0,
    defendActionsLeft: 0,
    guardFatigueStacks: 0,
    units,
    logs,
    status: 'ONGOING',
  };
}

export function initExpeditionCombatState(
  zoneId: string,
  party: Hero[],
  options?: { dropBonus?: number },
): ActiveCombatState {
  const zone = EXPEDITION_BY_ID[zoneId];
  if (!zone) {
    throw new Error(`Unknown expedition zone: ${zoneId}`);
  }
  const units = buildCombatUnits(party, zone.scaleFloor, zone.enemies, `exp_${zone.id}`);
  const dropBonus = options?.dropBonus ?? 0;
  const logs: CombatLogEntry[] = [
    {
      id: nextLogId(),
      turn: 0,
      text:
        dropBonus > 0
          ? `Memasuki Reruntuhan Luar — ${zone.code}: ${zone.name} (Bonus Drop +${Math.round(dropBonus * 100)}%)`
          : `Memasuki Reruntuhan Luar — ${zone.code}: ${zone.name}`,
      type: 'SYSTEM',
    },
  ];
  const cp = applyChronoBreakerBattleStart(units, MAX_CP, logs);

  return {
    floor: zone.scaleFloor,
    isFirstClear: false,
    expeditionZoneId: zone.id,
    allyActionCount: 0,
    cp,
    commandCooldownActionsLeft: 0,
    focusTargetEnemyId: null,
    focusActionsLeft: 0,
    defendActionsLeft: 0,
    guardFatigueStacks: 0,
    units,
    logs,
    status: 'ONGOING',
    ...(dropBonus > 0 ? { dropBonus } : {}),
  };
}

export function initRiftSovereignCombatState(
  zoneId: string,
  party: Hero[],
): ActiveCombatState {
  const zone = EXPEDITION_BY_ID[zoneId];
  if (!zone) {
    throw new Error(`Unknown expedition zone: ${zoneId}`);
  }
  const allyUnits = buildCombatUnits(party, zone.scaleFloor, [], `rift_${zone.id}`);
  const baseBoss = enemyScaling(zone.scaleFloor, 'BOSS');
  const bossUnit: CombatUnitSnapshot = {
    id: `rift_sovereign_${zone.id}`,
    side: 'ENEMY',
    slotIndex: 0,
    name: 'Rift Sovereign',
    archetypeId: 'rift_sovereign',
    role: 'BOSS',
    maxHp: Math.round(baseBoss.maxHp * 1.35),
    currentHp: Math.round(baseBoss.maxHp * 1.35),
    atk: Math.round(baseBoss.atk * 1.35),
    def: Math.round(baseBoss.def * 1.35),
    spd: baseBoss.spd + 1,
    gauge: 0,
    alive: true,
    morale: 75,
    traits: [],
    ownActions: 0,
    stunActionsLeft: 0,
    poisonActionsLeft: 0,
    slowActionsLeft: 0,
    tabahUsed: false,
    enemyMechanic: 'WARDEN_PHASE2_AOE',
    isHiddenBoss: true,
  };

  const units = [...allyUnits, bossUnit];
  const logs: CombatLogEntry[] = [
    {
      id: nextLogId(),
      turn: 0,
      text: `⚡ ANOMALI! Rift Sovereign muncul di ${zone.code}: ${zone.name}!`,
      type: 'SYSTEM',
    },
  ];
  const cp = applyChronoBreakerBattleStart(units, MAX_CP, logs);

  return {
    floor: zone.scaleFloor,
    isFirstClear: false,
    expeditionZoneId: zone.id,
    allyActionCount: 0,
    cp,
    commandCooldownActionsLeft: 0,
    focusTargetEnemyId: null,
    focusActionsLeft: 0,
    defendActionsLeft: 0,
    guardFatigueStacks: 0,
    units,
    logs,
    status: 'ONGOING',
    isHiddenBoss: true,
  };
}

export const GILDED_MIMIC_FLEE_ACTIONS = 10;

export function initGildedMimicCombatState(
  zoneId: string,
  party: Hero[],
): ActiveCombatState {
  const zone = EXPEDITION_BY_ID[zoneId];
  if (!zone) {
    throw new Error(`Unknown expedition zone: ${zoneId}`);
  }
  const allyUnits = buildCombatUnits(party, zone.scaleFloor, [], `mimic_${zone.id}`);
  const baseMelee = enemyScaling(zone.scaleFloor, 'MELEE');
  const mimicHp = Math.round(baseMelee.maxHp * 2.8);
  const mimicUnit: CombatUnitSnapshot = {
    id: `gilded_mimic_${zone.id}`,
    side: 'ENEMY',
    slotIndex: 0,
    name: 'Gilded Mimic',
    archetypeId: 'gilded_mimic',
    role: 'MELEE',
    maxHp: mimicHp,
    currentHp: mimicHp,
    atk: Math.max(4, Math.round(baseMelee.atk * 0.65)),
    def: Math.round(baseMelee.def * 2.0),
    spd: Math.max(8, baseMelee.spd - 1),
    gauge: 0,
    alive: true,
    morale: 75,
    traits: [],
    ownActions: 0,
    stunActionsLeft: 0,
    poisonActionsLeft: 0,
    slowActionsLeft: 0,
    tabahUsed: false,
    fleeAfterAllyActions: GILDED_MIMIC_FLEE_ACTIONS,
  };

  const units = [...allyUnits, mimicUnit];
  const logs: CombatLogEntry[] = [
    {
      id: nextLogId(),
      turn: 0,
      text: `💰 ANOMALI! Gilded Mimic muncul di ${zone.code}: ${zone.name}! Kalahkan sebelum ${GILDED_MIMIC_FLEE_ACTIONS} aksi sekutu!`,
      type: 'SYSTEM',
    },
  ];
  const cp = applyChronoBreakerBattleStart(units, MAX_CP, logs);

  return {
    floor: zone.scaleFloor,
    isFirstClear: false,
    expeditionZoneId: zone.id,
    allyActionCount: 0,
    cp,
    commandCooldownActionsLeft: 0,
    focusTargetEnemyId: null,
    focusActionsLeft: 0,
    defendActionsLeft: 0,
    guardFatigueStacks: 0,
    units,
    logs,
    status: 'ONGOING',
    fleeAfterAllyActions: GILDED_MIMIC_FLEE_ACTIONS,
    isGildedMimic: true,
  };
}

export const PERMADEATH_EQUIPMENT_LOSS_CHANCE = 0.3;

export function rollFallenEquipmentFates(
  fallenHeroes: Hero[],
  rng: () => number = Math.random,
): EquipmentFate[] {
  const fates: EquipmentFate[] = [];
  for (const hero of fallenHeroes) {
    const equipped = [hero.equipment?.weapon, hero.equipment?.armor].filter(
      (item): item is NonNullable<typeof item> => Boolean(item),
    );
    for (const item of equipped) {
      const lost = rng() < PERMADEATH_EQUIPMENT_LOSS_CHANCE;
      fates.push({
        heroId: hero.id,
        heroName: hero.name,
        item,
        status: lost ? 'LOST' : 'SAVED',
      });
    }
  }
  return fates;
}

export function getEnemyAggroWeight(unit: CombatUnitSnapshot): number {
  let weight: number;
  if (unit.archetypeId === 'militia_guard') weight = 66;
  else if (unit.role === 'TANK') weight = 60;
  else if (unit.role === 'WARRIOR') weight = 25;
  else weight = 10;

  if (hasEquipmentEffect(unit, 'BULWARK_AGGRO')) {
    weight = Math.round(weight * 1.25);
  }
  return weight;
}

export function advanceToNextActor(state: ActiveCombatState): CombatUnitSnapshot | null {
  const living = state.units.filter((u) => u.alive);
  if (living.length === 0) return null;

  const chemistryActive = living.filter((u) => u.side === 'ALLY').length >= 2;

  let guard = 0;
  while (!living.some((u) => u.gauge >= 100) && guard < 1000) {
    for (const u of living) {
      let effSpd = u.slowActionsLeft > 0 ? Math.max(1, u.spd * 0.8) : u.spd;
      if ((u.chronoBuffActionsLeft ?? 0) > 0) {
        effSpd *= 1.2;
      }
      if (u.side === 'ALLY' && chemistryActive) {
        const chem = getPartyChemistryInfo(u.partyBondRuns);
        if (chem.spdBonus > 0) {
          effSpd *= 1 + chem.spdBonus;
        }
      }
      u.gauge += effSpd;
    }
    guard += 1;
  }

  const ready = living.filter((u) => u.gauge >= 100);
  if (ready.length === 0) return null;

  ready.sort((a, b) => {
    if (b.gauge !== a.gauge) return b.gauge - a.gauge;
    if (b.spd !== a.spd) return b.spd - a.spd;
    if (a.side !== b.side) return a.side === 'ALLY' ? -1 : 1;
    return a.slotIndex - b.slotIndex;
  });

  return ready[0];
}

function applyDamage(
  state: ActiveCombatState,
  attacker: CombatUnitSnapshot,
  defender: CombatUnitSnapshot,
  skillMult: number,
  rng: () => number,
  proceduralTraits?: Record<string, TraitDefinition>,
  ignoreDefendBuff = false,
): number {
  const atkMorale = getEffectiveMoraleModifiers(attacker);
  const defMorale = getEffectiveMoraleModifiers(defender);

  const atkTriggers: ('PASSIVE' | 'ON_LOW_HP')[] =
    attacker.currentHp / attacker.maxHp < 0.4 ? ['PASSIVE', 'ON_LOW_HP'] : ['PASSIVE'];
  const traitAtkMod =
    attacker.side === 'ALLY'
      ? getTraitStatMult(attacker.traits, 'ATK', atkTriggers, proceduralTraits)
      : 1;
  const traitDefMod =
    defender.side === 'ALLY'
      ? getTraitStatMult(defender.traits, 'DEF', ['PASSIVE'], proceduralTraits)
      : 1;

  let passiveAtkMult = 1;
  let bonusCrit = atkMorale.critBonus;
  let defIgnore = 0;

  if (attacker.archetypeId === 'rusty_berserker' && attacker.currentHp / attacker.maxHp < 0.5) {
    passiveAtkMult *= 1.15;
  }
  if (attacker.archetypeId === 'crimson_knight' && (attacker.bloodlustStacks ?? 0) > 0) {
    passiveAtkMult *= 1 + Math.min(3, attacker.bloodlustStacks ?? 0) * 0.15;
  }
  if (hasAwakeningPassive(attacker, 'sovereigns_wrath')) {
    const missingPct = Math.max(0, 1 - attacker.currentHp / attacker.maxHp);
    const wrathStacks = Math.min(8, Math.floor(missingPct * 10));
    if (wrathStacks > 0) {
      passiveAtkMult *= 1 + wrathStacks * 0.08;
    }
  }
  if (hasAwakeningPassive(attacker, 'abyssal_executioner')) {
    defIgnore += 0.35;
  }
  if ((attacker.chronoBuffActionsLeft ?? 0) > 0) {
    passiveAtkMult *= 1.25;
  }
  // Martyr's Vow aura: while alive, all OTHER allies get +15% ATK
  if (
    attacker.side === 'ALLY' &&
    state.units.some(
      (u) => u.side === 'ALLY' && u.alive && u.id !== attacker.id && hasAwakeningPassive(u, 'martyrs_vow'),
    )
  ) {
    passiveAtkMult *= 1.15;
  }
  if (attacker.archetypeId === 'mercenary_blade') bonusCrit += 0.1;
  if (attacker.archetypeId === 'novice_pyromancer') defIgnore += 0.15;
  if (hasEquipmentEffect(attacker, 'ARMOR_PIERCE_25')) defIgnore += 0.25;
  if (attacker.archetypeId === 'shadow_archer' && defender.currentHp / defender.maxHp < 0.4) {
    passiveAtkMult *= 1.2;
  }
  if (attacker.enemyMechanic === 'WARDEN_PHASE2_AOE' && attacker.currentHp / attacker.maxHp < 0.5) {
    passiveAtkMult *= 1.25;
  }

  const livingAllyCount = state.units.filter((u) => u.side === 'ALLY' && u.alive).length;
  const chemistryActive = livingAllyCount >= 2;

  // Party Chemistry & Amarah Saudara & Friction (ATK)
  if (attacker.side === 'ALLY') {
    if (chemistryActive) {
      const chem = getPartyChemistryInfo(attacker.partyBondRuns);
      if (chem.atkBonus > 0) passiveAtkMult *= 1 + chem.atkBonus;
    }
    if (attacker.amarahSaudaraActive) {
      passiveAtkMult *= 1.2;
    }
    const frictionMod = getFrictionStatModifiers(attacker);
    if (frictionMod.atkMult !== 1) passiveAtkMult *= frictionMod.atkMult;
  }

  const effectiveAtk = attacker.atk * atkMorale.atkMult * traitAtkMod * passiveAtkMult * skillMult;
  const defendBonusPct = state.activeDefendBonusPct ?? 40;
  const defendMult =
    defender.side === 'ALLY' && state.defendActionsLeft > 0 && !ignoreDefendBuff
      ? 1 + defendBonusPct / 100
      : 1.0;
  const defBreakMult = (defender.defBreakActionsLeft ?? 0) > 0 ? 0.8 : 1.0;
  const ironRetributionDefMult = hasAwakeningPassive(defender, 'iron_retribution')
    ? 1 + Math.min(5, defender.ironRetributionStacks ?? 0) * 0.05
    : 1.0;
  // Martyr's Vow aura: while alive, all OTHER allies get +10% DEF
  const martyrDefMult =
    defender.side === 'ALLY' &&
    state.units.some(
      (u) => u.side === 'ALLY' && u.alive && u.id !== defender.id && hasAwakeningPassive(u, 'martyrs_vow'),
    )
      ? 1.1
      : 1.0;
  const chemDefMult =
    defender.side === 'ALLY' && chemistryActive
      ? 1 + getPartyChemistryInfo(defender.partyBondRuns).defBonus
      : 1.0;
  const frictionDefMult =
    defender.side === 'ALLY' ? getFrictionStatModifiers(defender).defMult : 1.0;
  const effectiveDef =
    defender.def *
    defMorale.defMult *
    traitDefMod *
    defendMult *
    defBreakMult *
    ironRetributionDefMult *
    martyrDefMult *
    chemDefMult *
    frictionDefMult *
    Math.max(0, 1 - defIgnore);

  const rawDamage = Math.max(1, Math.floor(effectiveAtk - effectiveDef * 0.5));
  const variance = 0.92 + rng() * 0.16;
  const isScarletReaper = hasAwakeningPassive(attacker, 'scarlet_reaper');
  const critChance = (isScarletReaper ? 0.35 : 0.08) + bonusCrit;
  const critMult = isScarletReaper ? 1.75 : 1.5;
  const isCrit = rng() < critChance;
  let finalDamage = Math.max(1, Math.round(rawDamage * variance * (isCrit ? critMult : 1.0)));

  if (defender.archetypeId === 'iron_vanguard') {
    finalDamage = Math.max(1, Math.round(finalDamage * 0.8));
  }
  if (hasEquipmentEffect(defender, 'BULWARK_AGGRO')) {
    finalDamage = Math.max(1, Math.round(finalDamage * 0.9));
  }
  // Aegis Paladin 3★ unique passive: Bastion of the Spire
  if (defender.side === 'ALLY') {
    const hasLivingAegis = state.units.some(
      (u) => u.side === 'ALLY' && u.alive && u.archetypeId === 'aegis_paladin',
    );
    if (hasLivingAegis) {
      finalDamage = Math.max(1, Math.round(finalDamage * 0.9));
    }
    if (defender.archetypeId === 'aegis_paladin' && rng() < 0.2) {
      finalDamage = Math.max(1, Math.round(finalDamage * 0.65));
      pushLog(
        state,
        `🛡️ ${defender.name} menahan serangan dengan Bastion of the Spire (-35% DMG)!`,
        'SYSTEM',
      );
    }
    if (hasAwakeningPassive(defender, 'spires_chosen')) {
      finalDamage = Math.max(1, Math.round(finalDamage * 0.8));
    }
  }
  if (attacker.side === 'ALLY' && (defender.exposedActionsLeft ?? 0) > 0) {
    finalDamage = Math.max(1, Math.round(finalDamage * 1.15));
  }
  // Abyssal Executioner: +60% final damage if target HP < 35% Max HP
  if (
    hasAwakeningPassive(attacker, 'abyssal_executioner') &&
    defender.currentHp / defender.maxHp < 0.35
  ) {
    finalDamage = Math.max(1, Math.round(finalDamage * 1.6));
  }
  // Titan Slayer: +45% damage + 4% target Max HP (capped at 2.5x ATK) vs Boss / Hidden Anomaly / higher Max HP
  if (
    hasAwakeningPassive(attacker, 'titan_slayer') &&
    (defender.role === 'BOSS' ||
      defender.isHiddenBoss ||
      state.isHiddenBoss ||
      state.isGildedMimic ||
      defender.maxHp > attacker.maxHp)
  ) {
    finalDamage = Math.max(1, Math.round(finalDamage * 1.45));
    const bonusHpDmg = Math.min(
      Math.round(attacker.atk * 2.5),
      Math.max(1, Math.round(defender.maxHp * 0.04)),
    );
    finalDamage += bonusHpDmg;
  }

  defender.currentHp -= finalDamage;
  pushLog(
    state,
    `${attacker.name} menyerang ${defender.name} sebesar ${finalDamage} DMG${isCrit ? ' (CRIT!)' : ''}.`,
    'ATTACK',
  );

  // Iron Retribution: reflect 35% direct enemy attack damage (no recursive loop) + stack +5% DEF (max 5)
  if (
    defender.side === 'ALLY' &&
    attacker.side === 'ENEMY' &&
    hasAwakeningPassive(defender, 'iron_retribution')
  ) {
    const nextStacks = Math.min(5, (defender.ironRetributionStacks ?? 0) + 1);
    defender.ironRetributionStacks = nextStacks;
    if (attacker.alive) {
      const reflectDmg = Math.max(1, Math.round(finalDamage * 0.35));
      attacker.currentHp -= reflectDmg;
      pushLog(
        state,
        `🛡️ ${defender.name} memicu Iron Retribution! Memantulkan ${reflectDmg} DMG ke ${attacker.name} (DEF +${nextStacks * 5}%).`,
        'AWAKENING',
      );
      handleFatalCheck(state, attacker, defender.name, rng, proceduralTraits, defender);
    }
  }

  if (attacker.archetypeId === 'crimson_knight' && attacker.alive) {
    const drain = Math.max(1, Math.round(finalDamage * 0.15));
    attacker.currentHp = Math.min(attacker.maxHp, attacker.currentHp + drain);
  }
  if (
    attacker.side === 'ALLY' &&
    attacker.isAwakened &&
    attacker.awakeningPassiveId === 'sovereigns_wrath' &&
    attacker.alive
  ) {
    const drain = Math.max(1, Math.round(finalDamage * 0.15));
    attacker.currentHp = Math.min(attacker.maxHp, attacker.currentHp + drain);
  }
  if (hasEquipmentEffect(attacker, 'VAMPIRIC_10') && attacker.alive) {
    const drain = Math.max(1, Math.round(finalDamage * 0.1));
    attacker.currentHp = Math.min(attacker.maxHp, attacker.currentHp + drain);
  }

  if (attacker.archetypeId === 'frost_weaver' && defender.currentHp > 0 && rng() < 0.25) {
    defender.slowActionsLeft = 2;
  }

  handleFatalCheck(state, defender, attacker.name, rng, proceduralTraits, attacker);
  checkSaintessAshenGrace(state, defender);
  return finalDamage;
}

function checkSaintessAshenGrace(state: ActiveCombatState, damagedUnit: CombatUnitSnapshot) {
  if (
    damagedUnit.side !== 'ALLY' ||
    !damagedUnit.alive ||
    damagedUnit.currentHp <= 0 ||
    damagedUnit.currentHp / damagedUnit.maxHp >= 0.25
  ) {
    return;
  }
  const saintess = state.units.find(
    (u) =>
      u.side === 'ALLY' &&
      u.alive &&
      u.archetypeId === 'saintess_of_ash' &&
      u.id !== damagedUnit.id &&
      !u.ashenGraceUsed,
  );
  if (!saintess) return;

  saintess.ashenGraceUsed = true;
  const healAmt = Math.max(1, Math.round(damagedUnit.maxHp * 0.2));
  damagedUnit.currentHp = Math.min(damagedUnit.maxHp, damagedUnit.currentHp + healAmt);
  damagedUnit.morale = Math.min(100, damagedUnit.morale + 5);
  pushLog(
    state,
    `🕊️ ${saintess.name} memicu Ashen Grace (Emergency Heal) ke ${damagedUnit.name} +${healAmt} HP & +5 Morale!`,
    'HEAL',
  );
}

function applyPercentMaxHpDamage(
  state: ActiveCombatState,
  attacker: CombatUnitSnapshot,
  defender: CombatUnitSnapshot,
  pct: number,
  skillName: string,
  rng: () => number,
  proceduralTraits?: Record<string, TraitDefinition>,
  countered = false,
): number {
  let finalDamage = Math.max(1, Math.round(defender.maxHp * pct));
  if (defender.side === 'ALLY') {
    const hasLivingAegis = state.units.some(
      (u) => u.side === 'ALLY' && u.alive && u.archetypeId === 'aegis_paladin',
    );
    if (hasLivingAegis) {
      finalDamage = Math.max(1, Math.round(finalDamage * 0.9));
    }
    if (defender.archetypeId === 'aegis_paladin' && rng() < 0.2) {
      finalDamage = Math.max(1, Math.round(finalDamage * 0.65));
      pushLog(
        state,
        `🛡️ ${defender.name} menahan ${skillName} dengan Bastion of the Spire (-35% DMG)!`,
        'SYSTEM',
      );
    }
    if (defender.isAwakened && defender.awakeningPassiveId === 'spires_chosen') {
      finalDamage = Math.max(1, Math.round(finalDamage * 0.8));
    }
  }
  defender.currentHp -= finalDamage;
  pushLog(
    state,
    countered
      ? `${attacker.name} melancarkan ${skillName} ke ${defender.name}, ditahan Formasi Bertahan (${finalDamage} DMG)!`
      : `${attacker.name} menghantam ${defender.name} dengan ${skillName} sebesar ${finalDamage} DMG (${Math.round(pct * 100)}% Max HP)!`,
    'ATTACK',
  );
  handleFatalCheck(state, defender, attacker.name, rng, proceduralTraits, attacker);
  checkSaintessAshenGrace(state, defender);
  return finalDamage;
}

function handleFatalCheck(
  state: ActiveCombatState,
  unit: CombatUnitSnapshot,
  killerName: string,
  rng: () => number,
  proceduralTraits?: Record<string, TraitDefinition>,
  killerUnit?: CombatUnitSnapshot,
) {
  if (unit.currentHp > 0) return;

  // Awakening passive: Defier of Fate (1x/battle survive with 15% Max HP + 150% ATK counter-attack)
  if (
    unit.side === 'ALLY' &&
    unit.isAwakened &&
    unit.awakeningPassiveId === 'defier_of_fate' &&
    !unit.defierUsed
  ) {
    unit.defierUsed = true;
    unit.currentHp = Math.max(1, Math.round(unit.maxHp * 0.15));
    pushLog(
      state,
      `⚡ ${unit.name} memicu Defier of Fate! Selamat dengan ${unit.currentHp} HP dan melancarkan counter-attack!`,
      'AWAKENING',
    );
    if (killerUnit && killerUnit.alive && killerUnit.side === 'ENEMY') {
      applyDamage(state, unit, killerUnit, 1.5, rng, proceduralTraits);
    }
    return;
  }

  if (
    unit.side === 'ALLY' &&
    !unit.tabahUsed &&
    hasTraitSpecial(unit.traits, 'SURVIVE_1HP_25PCT', ['ON_FATAL_HIT'], proceduralTraits) &&
    rng() < 0.25
  ) {
    unit.currentHp = 1;
    unit.tabahUsed = true;
    pushLog(state, `${unit.name} bertahan hidup dengan 1 HP berkat tekad Tabah!`, 'SYSTEM');
    return;
  }

  // Death Awakening: 2.5% pure luck (no pity), only for non-awakened allies
  if (unit.side === 'ALLY' && !unit.isAwakened && rng() < DEATH_AWAKENING_CHANCE) {
    const passive = rollRandomAwakeningPassive(rng);
    unit.isAwakened = true;
    unit.awakeningPassiveId = passive.id;
    unit.awakenedThisCombat = true;
    unit.maxHp = Math.round(unit.maxHp * AWAKENING_HP_MULT);
    unit.atk = Math.round(unit.atk * AWAKENING_ATK_MULT);
    if (passive.id === 'phantom_tempo') {
      unit.spd = Math.round(unit.spd * 1.25);
    }
    unit.currentHp = Math.max(1, Math.round(unit.maxHp * AWAKENING_REVIVE_HP_PCT));
    unit.morale = 100;
    pushLog(state, `⚡ ${unit.name} MENOLAK MATI! AWAKENED — ${passive.name}!`, 'AWAKENING');
    return;
  }

  unit.currentHp = 0;
  unit.alive = false;
  pushLog(state, `${unit.name} gugur oleh ${killerName}!`, 'DEATH');

  if (unit.side === 'ENEMY') {
    if (killerUnit && killerUnit.side === 'ALLY') {
      killerUnit.killsInCombat = (killerUnit.killsInCombat ?? 0) + 1;
      // Crimson Knight 3★ unique passive: Bloodlust Momentum
      if (killerUnit.archetypeId === 'crimson_knight' && killerUnit.alive) {
        const nextStacks = Math.min(3, (killerUnit.bloodlustStacks ?? 0) + 1);
        killerUnit.bloodlustStacks = nextStacks;
        const healAmt = Math.max(1, Math.round(killerUnit.maxHp * 0.15));
        killerUnit.currentHp = Math.min(killerUnit.maxHp, killerUnit.currentHp + healAmt);
        pushLog(
          state,
          `🩸 ${killerUnit.name} memicu Bloodlust Momentum (Stack ${nextStacks}/3: +${nextStacks * 15}% ATK, +${healAmt} HP)!`,
          'HEAL',
        );
      }
      // Awakening passive: Scarlet Reaper (+20% Max HP heal on kill)
      if (hasAwakeningPassive(killerUnit, 'scarlet_reaper') && killerUnit.alive) {
        const reaperHeal = Math.max(1, Math.round(killerUnit.maxHp * 0.2));
        killerUnit.currentHp = Math.min(killerUnit.maxHp, killerUnit.currentHp + reaperHeal);
        pushLog(
          state,
          `🩸 ${killerUnit.name} (Scarlet Reaper) memulihkan +${reaperHeal} HP setelah membunuh ${unit.name}!`,
          'HEAL',
        );
      }
    }
    state.cp = Math.min(MAX_CP, state.cp + 1);
    if (state.focusTargetEnemyId === unit.id) {
      state.focusTargetEnemyId = null;
      state.focusActionsLeft = 0;
    }
  } else {
    for (const ally of state.units) {
      if (ally.side === 'ALLY' && ally.alive) {
        const loss = computeMoraleLoss(25, ally.traits, 'ON_ALLY_DIED', proceduralTraits);
        ally.morale = Math.max(0, ally.morale - loss);
      }
    }
    // Awakening passive: Martyr's Vow (on death: living allies +40% HP, Morale 100, Master +3 CP)
    if (hasAwakeningPassive(unit, 'martyrs_vow')) {
      for (const ally of state.units) {
        if (ally.side === 'ALLY' && ally.alive) {
          const healAmt = Math.max(1, Math.round(ally.maxHp * 0.4));
          ally.currentHp = Math.min(ally.maxHp, ally.currentHp + healAmt);
          ally.morale = 100;
        }
      }
      state.cp = Math.min(MAX_CP, state.cp + 3);
      pushLog(
        state,
        `✨ ${unit.name} menggenapi Martyr's Vow! Seluruh sekutu hidup pulih +40% HP, Morale penuh 100, dan Master mendapat +3 CP!`,
        'AWAKENING',
      );
    }

    // Party Chemistry Tier 3 (Sumpah Darah): Amarah Saudara
    if (getPartyChemistryInfo(unit.partyBondRuns).tier === 'SUMPAH_DARAH') {
      const enragedNames: string[] = [];
      for (const ally of state.units) {
        if (
          ally.side === 'ALLY' &&
          ally.alive &&
          getPartyChemistryInfo(ally.partyBondRuns).tier === 'SUMPAH_DARAH'
        ) {
          ally.amarahSaudaraActive = true;
          ally.morale = 100;
          enragedNames.push(ally.name);
        }
      }
      if (enragedNames.length > 0) {
        pushLog(
          state,
          `🔥 AMARAH SAUDARA! Gugurnya ${unit.name} membakar amarah ${enragedNames.join(', ')} (+20% ATK sampai battle berakhir & Morale penuh 100)!`,
          'SYSTEM',
        );
      }
    }
  }
}

function pickWeightedAlly(allies: CombatUnitSnapshot[], rng: () => number): CombatUnitSnapshot {
  const total = allies.reduce((sum, a) => sum + getEnemyAggroWeight(a), 0);
  let roll = rng() * total;
  for (const a of allies) {
    roll -= getEnemyAggroWeight(a);
    if (roll <= 0) return a;
  }
  return allies[allies.length - 1];
}

function updateCombatStatus(state: ActiveCombatState) {
  const alliesAlive = state.units.some((u) => u.side === 'ALLY' && u.alive);
  const enemiesAlive = state.units.some((u) => u.side === 'ENEMY' && u.alive);
  if (!enemiesAlive) state.status = 'VICTORY';
  else if (!alliesAlive) state.status = 'DEFEAT';
}

export function stepCombat(
  inputState: ActiveCombatState,
  rng: () => number = Math.random,
  proceduralTraits?: Record<string, TraitDefinition>,
): ActiveCombatState {
  if (inputState.status && inputState.status !== 'ONGOING') return inputState;
  const state = cloneCombat(inputState);

  const actor = advanceToNextActor(state);
  if (!actor) {
    updateCombatStatus(state);
    return state;
  }

  actor.gauge -= 100;

  // Poison tick at start of target action (-5% Max HP, -60% damage with PLAGUE_WARD_60)
  if (actor.poisonActionsLeft > 0) {
    actor.poisonActionsLeft -= 1;
    const poisonMult = hasEquipmentEffect(actor, 'PLAGUE_WARD_60') ? 0.4 : 1.0;
    const poisonDmg = Math.max(1, Math.round(actor.maxHp * 0.05 * poisonMult));
    actor.currentHp -= poisonDmg;
    pushLog(state, `${actor.name} terkena racun (-${poisonDmg} HP).`, 'ATTACK');
    handleFatalCheck(state, actor, 'Racun', rng, proceduralTraits);
    checkSaintessAshenGrace(state, actor);
    if (!actor.alive) {
      updateCombatStatus(state);
      return state;
    }
  }

  // Skipped action: Stun or Panik (does NOT increment allyActionCount)
  if (actor.stunActionsLeft > 0) {
    actor.stunActionsLeft -= 1;
    pushLog(state, `${actor.name} terkena Stun dan melewatkan giliran.`, 'SYSTEM');
    updateCombatStatus(state);
    return state;
  }

  if (actor.side === 'ALLY') {
    const moraleMod = getEffectiveMoraleModifiers(actor);
    if (moraleMod.skipChance > 0 && rng() < moraleMod.skipChance) {
      pushLog(state, `${actor.name} Panik dan gagal bertindak!`, 'SYSTEM');
      updateCombatStatus(state);
      return state;
    }
  }

  if (actor.slowActionsLeft > 0) actor.slowActionsLeft -= 1;
  if ((actor.defBreakActionsLeft ?? 0) > 0) {
    actor.defBreakActionsLeft = (actor.defBreakActionsLeft ?? 0) - 1;
  }
  actor.ownActions += 1;

  const livingAllies = state.units.filter((u) => u.side === 'ALLY' && u.alive);
  const livingEnemies = state.units.filter((u) => u.side === 'ENEMY' && u.alive);

  if (actor.side === 'ALLY') {
    state.allyActionCount += 1;
    if (state.commandCooldownActionsLeft > 0) state.commandCooldownActionsLeft -= 1;
    if (state.defendActionsLeft > 0) state.defendActionsLeft -= 1;
    if (state.focusActionsLeft > 0) {
      state.focusActionsLeft -= 1;
      if (state.focusActionsLeft === 0) state.focusTargetEnemyId = null;
    }
    if (state.allyActionCount % 8 === 0) {
      state.cp = Math.min(3, state.cp + 1);
    }

    const canDisobey =
      actor.morale < 40 &&
      hasTraitSpecial(actor.traits, 'DISOBEY_15PCT_LOW_MORALE', ['PASSIVE'], proceduralTraits) &&
      !hasTraitSpecial(actor.traits, 'NEVER_DISOBEY', ['PASSIVE'], proceduralTraits);
    const disobeys = canDisobey && rng() < 0.15;

    if (actor.archetypeId === 'aegis_paladin' && actor.ownActions % 3 === 0) {
      const heal = Math.round(actor.maxHp * 0.12);
      actor.currentHp = Math.min(actor.maxHp, actor.currentHp + heal);
      pushLog(state, `${actor.name} memulihkan diri +${heal} HP.`, 'HEAL');
    }

    // Awakening passive: Spire's Chosen (+5% Max HP heal every own action, +1 CP every 4 own actions)
    if (actor.isAwakened && actor.awakeningPassiveId === 'spires_chosen') {
      const chosenHeal = Math.max(1, Math.round(actor.maxHp * 0.05));
      if (actor.currentHp < actor.maxHp) {
        actor.currentHp = Math.min(actor.maxHp, actor.currentHp + chosenHeal);
        pushLog(state, `✦ ${actor.name} (Spire's Chosen) pulih +${chosenHeal} HP.`, 'HEAL');
      }
      if (actor.ownActions % 4 === 0) {
        state.cp = Math.min(3, state.cp + 1);
        pushLog(state, `✦ ${actor.name} (Spire's Chosen) memulihkan +1 CP!`, 'AWAKENING');
      }
    }

    const performAllyAction = (isExtraAction: boolean) => {
      const curAllies = state.units.filter((u) => u.side === 'ALLY' && u.alive);
      const curEnemies = state.units.filter((u) => u.side === 'ENEMY' && u.alive);
      const focusEnemy =
        !disobeys && state.focusTargetEnemyId
          ? curEnemies.find((e) => e.id === state.focusTargetEnemyId) ?? null
          : null;

      if (actor.role === 'HEALER') {
        // Healer exception: ALWAYS heals living allies < 75% HP even during Fokus Serang
        const injured = curAllies
          .filter((a) => a.currentHp / a.maxHp < 0.75)
          .sort((a, b) => a.currentHp / a.maxHp - b.currentHp / b.maxHp);

        if (injured.length > 0) {
          const mult =
            actor.archetypeId === 'cleric_of_dawn'
              ? 1.8
              : actor.archetypeId === 'saintess_of_ash'
                ? 1.5
                : 1.6;
          const targets =
            actor.archetypeId === 'saintess_of_ash' ? injured.slice(0, 2) : [injured[0]];
          const healAmt = Math.max(1, Math.round(actor.atk * mult));
          for (const t of targets) {
            t.currentHp = Math.min(t.maxHp, t.currentHp + healAmt);
            if (actor.archetypeId === 'cleric_of_dawn') {
              t.morale = Math.min(100, t.morale + 3);
            }
            if (actor.archetypeId === 'saintess_of_ash') {
              t.morale = Math.min(100, t.morale + 5);
              pushLog(
                state,
                `✨ ${actor.name} menyembuhkan ${t.name} +${healAmt} HP (+5 Morale, Ashen Grace).`,
                'HEAL',
              );
            } else {
              pushLog(state, `${actor.name} menyembuhkan ${t.name} +${healAmt} HP.`, 'HEAL');
            }
          }
        } else if (curEnemies.length > 0) {
          const target =
            focusEnemy ?? [...curEnemies].sort((a, b) => a.currentHp - b.currentHp)[0];
          applyDamage(state, actor, target, 1.0, rng, proceduralTraits);
        }
      } else if (curEnemies.length > 0) {
        if (actor.archetypeId === 'arcane_sovereign') {
          // Arcane Sovereign 3★ unique passive: Sovereign's Ruin every 3rd own action (primary action)
          if (!isExtraAction && actor.ownActions % 3 === 0) {
            pushLog(
              state,
              `✨ ${actor.name} memicu Sovereign's Ruin — Arcane Burst AoE ke semua musuh (-20% DEF, 2 aksi)!`,
              'SYSTEM',
            );
            for (const t of curEnemies) {
              applyDamage(state, actor, t, 0.75, rng, proceduralTraits);
              if (t.alive) {
                t.defBreakActionsLeft = 2;
              }
            }
          } else {
            const targets: CombatUnitSnapshot[] = [];
            const pool = [...curEnemies];
            if (focusEnemy) {
              targets.push(focusEnemy);
              pool.splice(pool.indexOf(focusEnemy), 1);
            }
            while (targets.length < 2 && pool.length > 0) {
              const idx = Math.floor(rng() * pool.length);
              targets.push(pool.splice(idx, 1)[0]);
            }
            for (const t of targets) {
              applyDamage(state, actor, t, 0.75, rng, proceduralTraits);
            }
          }
        } else {
          let target: CombatUnitSnapshot;
          if (focusEnemy) {
            target = focusEnemy;
          } else if (actor.role === 'TANK') {
            target = [...curEnemies].sort((a, b) => a.slotIndex - b.slotIndex)[0];
          } else if (actor.role === 'WARRIOR') {
            target = [...curEnemies].sort(
              (a, b) => b.currentHp / b.maxHp - a.currentHp / a.maxHp,
            )[0];
          } else {
            target = [...curEnemies].sort((a, b) => a.currentHp - b.currentHp)[0];
          }
          applyDamage(state, actor, target, 1.0, rng, proceduralTraits);
        }
      }
    };

    const killsBeforeAction = actor.killsInCombat ?? 0;
    performAllyAction(false);

    // Awakening passive: Scarlet Reaper (1 instant bonus attack on kill, max 1 per turn)
    if (
      actor.alive &&
      hasAwakeningPassive(actor, 'scarlet_reaper') &&
      (actor.killsInCombat ?? 0) > killsBeforeAction &&
      state.units.some((u) => u.side === 'ENEMY' && u.alive)
    ) {
      pushLog(
        state,
        `🩸 ${actor.name} memicu Scarlet Reaper — aksi serangan bonus instan!`,
        'AWAKENING',
      );
      performAllyAction(true);
    }

    // Awakening passive: Phantom Tempo (25% chance to act/attack 2x in one turn)
    if (
      actor.alive &&
      actor.isAwakened &&
      actor.awakeningPassiveId === 'phantom_tempo' &&
      state.units.some((u) => u.side === 'ENEMY' && u.alive) &&
      rng() < 0.25
    ) {
      pushLog(
        state,
        `⚡ ${actor.name} memicu Phantom Tempo dan beraksi 2× berturut-turut!`,
        'AWAKENING',
      );
      performAllyAction(true);
    }

    // Decrement Chrono Breaker buff duration after own action completes
    if ((actor.chronoBuffActionsLeft ?? 0) > 0) {
      actor.chronoBuffActionsLeft = Math.max(0, (actor.chronoBuffActionsLeft ?? 0) - 1);
    }

    for (const enemy of state.units) {
      if (enemy.side === 'ENEMY' && enemy.alive && (enemy.exposedActionsLeft ?? 0) > 0) {
        enemy.exposedActionsLeft = Math.max(0, (enemy.exposedActionsLeft ?? 0) - 1);
      }
    }

    updateCombatStatus(state);
    if (state.status === 'ONGOING' || !state.status) {
      const fleeLimit =
        state.fleeAfterAllyActions ??
        state.units.find(
          (u) => u.side === 'ENEMY' && u.alive && typeof u.fleeAfterAllyActions === 'number',
        )?.fleeAfterAllyActions;
      if (typeof fleeLimit === 'number' && state.allyActionCount >= fleeLimit) {
        state.status = 'ESCAPED';
        pushLog(
          state,
          '💰 Gilded Mimic melarikan diri membawa hartanya sebelum berhasil ditumbangkan!',
          'SYSTEM',
        );
        return state;
      }
    }
  } else if (livingAllies.length > 0) {
    // Enemy turn
    if (actor.enemyMechanic === 'ENEMY_HEAL') {
      const injuredEnemy = livingEnemies
        .filter((e) => e.currentHp / e.maxHp < 0.75)
        .sort((a, b) => a.currentHp / a.maxHp - b.currentHp / b.maxHp)[0];
      if (injuredEnemy) {
        const heal = Math.max(1, Math.round(actor.atk * 1.5));
        injuredEnemy.currentHp = Math.min(injuredEnemy.maxHp, injuredEnemy.currentHp + heal);
        pushLog(state, `${actor.name} menyembuhkan ${injuredEnemy.name} +${heal} HP.`, 'HEAL');
        updateCombatStatus(state);
        return state;
      }
    }

    const isTelegraphBoss =
      actor.enemyMechanic === 'CRUSHING_SLAM' || actor.enemyMechanic === 'WARDEN_PHASE2_AOE';

    if (isTelegraphBoss && actor.isCharging) {
      actor.isCharging = false;
      const defended = state.defendActionsLeft > 0;

      if (actor.enemyMechanic === 'CRUSHING_SLAM') {
        const target = pickWeightedAlly(livingAllies, rng);
        if (defended) {
          applyPercentMaxHpDamage(
            state,
            actor,
            target,
            0.18,
            'Crushing Slam',
            rng,
            proceduralTraits,
            true,
          );
          actor.exposedActionsLeft = 3;
          pushLog(
            state,
            `Formasi Bertahan mematahkan Crushing Slam! ${actor.name} menjadi EXPOSED (+15% DMG diterima selama 3 aksi)!`,
            'SYSTEM',
          );
        } else {
          applyPercentMaxHpDamage(
            state,
            actor,
            target,
            0.55,
            'Crushing Slam',
            rng,
            proceduralTraits,
            false,
          );
          if (target.alive) {
            target.stunActionsLeft = 1;
            pushLog(state, `${target.name} terkena Stun akibat Crushing Slam!`, 'SYSTEM');
          }
        }
      } else {
        const isPhase2 = actor.currentHp / actor.maxHp < 0.5;
        if (defended) {
          pushLog(
            state,
            `Formasi Bertahan meredam Abyssal Pulse dari ${actor.name}!`,
            'SYSTEM',
          );
          for (const ally of livingAllies) {
            applyPercentMaxHpDamage(
              state,
              actor,
              ally,
              0.18,
              'Abyssal Pulse',
              rng,
              proceduralTraits,
              true,
            );
          }
          actor.exposedActionsLeft = 3;
          pushLog(
            state,
            `${actor.name} menjadi EXPOSED (+15% DMG diterima selama 3 aksi)!`,
            'SYSTEM',
          );
        } else {
          const pulsePct = isPhase2 ? 0.65 : 0.6;
          pushLog(
            state,
            `${actor.name} melepaskan Abyssal Pulse (${Math.round(pulsePct * 100)}% Max HP) ke seluruh party!`,
            'SYSTEM',
          );
          for (const ally of livingAllies) {
            applyPercentMaxHpDamage(
              state,
              actor,
              ally,
              pulsePct,
              'Abyssal Pulse',
              rng,
              proceduralTraits,
              false,
            );
          }
        }
      }
    } else if (isTelegraphBoss && actor.ownActions % 3 === 2) {
      actor.isCharging = true;
      pushLog(
        state,
        `⚠️ ${actor.name} sedang mengumpulkan serangan mematikan! Aktifkan Formasi Bertahan!`,
        'SYSTEM',
      );
    } else if (actor.enemyMechanic === 'AOE_2_70PCT') {
      const pool = [...livingAllies];
      for (let i = 0; i < 2 && pool.length > 0; i++) {
        const target = pickWeightedAlly(pool, rng);
        pool.splice(pool.indexOf(target), 1);
        applyDamage(state, actor, target, 0.7, rng, proceduralTraits);
      }
    } else {
      const target = pickWeightedAlly(livingAllies, rng);
      applyDamage(state, actor, target, 1.0, rng, proceduralTraits);
      if (actor.enemyMechanic === 'POISON' && target.alive) {
        target.poisonActionsLeft = 2;
      }
    }
  }

  updateCombatStatus(state);
  return state;
}

export function issueMasterCommand(
  inputState: ActiveCombatState,
  cmd: MasterCommand,
  rng: () => number = Math.random,
  proceduralTraits?: Record<string, TraitDefinition>,
): CommandResult {
  if (inputState.status && inputState.status !== 'ONGOING') {
    return { ok: false, reason: 'Pertarungan sudah berakhir.' };
  }

  const state = cloneCombat(inputState);

  // Perintah Mundur: 0 CP, immune to commandCooldownActionsLeft
  if (cmd.type === 'RETREAT') {
    const livingAllies = state.units.filter((u) => u.side === 'ALLY' && u.alive);
    if (livingAllies.length > 0 && rng() < 0.25) {
      const victim = livingAllies[Math.floor(rng() * livingAllies.length)];
      const ambushDmg = Math.round(victim.maxHp * 0.45);
      victim.currentHp -= ambushDmg;
      pushLog(state, `Ambush saat mundur! ${victim.name} menerima ${ambushDmg} DMG!`, 'ATTACK');
      handleFatalCheck(state, victim, 'Ambush Mundur', rng, proceduralTraits);
    }

    for (const ally of state.units) {
      if (ally.side === 'ALLY' && ally.alive) {
        const loss = computeMoraleLoss(15, ally.traits, 'PASSIVE', proceduralTraits);
        ally.morale = Math.max(0, ally.morale - loss);
      }
    }

    state.status = 'RETREATED';
    pushLog(state, 'Master memerintahkan Mundur dari lantai ini.', 'COMMAND');
    return { ok: true, state };
  }

  if (state.commandCooldownActionsLeft > 0) {
    return { ok: false, reason: `Perintah sedang cooldown (${state.commandCooldownActionsLeft} aksi).` };
  }

  if (cmd.type === 'FOCUS') {
    if (state.cp < 1) return { ok: false, reason: 'CP tidak cukup (butuh 1 CP).' };
    const target = state.units.find((u) => u.id === cmd.targetId && u.side === 'ENEMY' && u.alive);
    if (!target) return { ok: false, reason: 'Target musuh tidak valid.' };
    state.cp -= 1;
    state.focusTargetEnemyId = target.id;
    state.focusActionsLeft = 8;
    state.commandCooldownActionsLeft = 4;
    pushLog(state, `Master: Fokus Serang ke ${target.name}!`, 'COMMAND');
    triggerChronoBreakerCommandBuff(state);
    return { ok: true, state };
  }

  if (cmd.type === 'DEFEND') {
    if (state.cp < 1) return { ok: false, reason: 'CP tidak cukup (butuh 1 CP).' };
    const hasChargingEnemy = state.units.some(
      (u) => u.side === 'ENEMY' && u.alive && u.isCharging,
    );
    const currentStacks = state.guardFatigueStacks ?? 0;
    const bonusDefPct = getGuardDefBonusPct(currentStacks);
    state.cp -= 1;
    state.defendActionsLeft = 8;
    state.activeDefendBonusPct = bonusDefPct;
    state.commandCooldownActionsLeft = 4;
    if (hasChargingEnemy) {
      pushLog(
        state,
        `Master: Formasi Bertahan (+${bonusDefPct}% DEF) — mematahkan Telegraph musuh tanpa kelelahan!`,
        'COMMAND',
      );
    } else {
      state.guardFatigueStacks = currentStacks + 1;
      pushLog(state, `Master: Formasi Bertahan (+${bonusDefPct}% DEF)!`, 'COMMAND');
    }
    triggerChronoBreakerCommandBuff(state);
    return { ok: true, state };
  }

  if (cmd.type === 'POTION') {
    if (state.cp < 2) return { ok: false, reason: 'CP tidak cukup (butuh 2 CP).' };
    const target = state.units.find((u) => u.id === cmd.targetId && u.side === 'ALLY' && u.alive);
    if (!target) return { ok: false, reason: 'Target hero mati atau tidak valid.' };
    state.cp -= 2;
    const heal = Math.round(target.maxHp * 0.35);
    target.currentHp = Math.min(target.maxHp, target.currentHp + heal);
    state.commandCooldownActionsLeft = 4;
    pushLog(state, `Master melempar Potion ke ${target.name} (+${heal} HP)!`, 'COMMAND');
    triggerChronoBreakerCommandBuff(state);
    return { ok: true, state };
  }

  return { ok: false, reason: 'Perintah tidak dikenal.' };
}
