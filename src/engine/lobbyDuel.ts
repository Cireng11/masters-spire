import { ARCHETYPE_BY_ID } from '../data/archetypes';
import type { EquipmentEffect, Hero, TraitDefinition } from '../types';
import {
  computeHeroStats,
  getMoraleModifiers,
  getTraitStatMult,
  hasTraitSpecial,
} from './stats';

export interface LobbyDuelOptions {
  isLethal: boolean;
  maxRounds?: number;
  rng?: () => number;
  proceduralTraits?: Record<string, TraitDefinition>;
}

export interface LobbyDuelResult {
  isLethal: boolean;
  roundsPlayed: number;
  winnerId: string;
  loserId: string;
  instigatorFinalHp: number;
  targetFinalHp: number;
  instigatorMaxHp: number;
  targetMaxHp: number;
  loserDied: boolean;
  chronicle: string[];
}

interface DuelFighter {
  id: string;
  name: string;
  archetypeId: string;
  maxHp: number;
  currentHp: number;
  atk: number;
  def: number;
  spd: number;
  morale: number;
  traits: string[];
  isAwakened: boolean;
  awakeningPassiveId: string | null;
  equipmentEffects: EquipmentEffect[];
  ownActions: number;
  slowActionsLeft: number;
  defBreakActionsLeft: number;
  tabahUsed: boolean;
  defierUsed: boolean;
  ashenGraceUsed: boolean;
  ironRetributionStacks: number;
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

function hasAwakening(fighter: DuelFighter, passiveId: string): boolean {
  return Boolean(fighter.isAwakened && fighter.awakeningPassiveId === passiveId);
}

function hasEquipEffect(fighter: DuelFighter, effect: EquipmentEffect): boolean {
  return fighter.equipmentEffects.includes(effect);
}

function getEffectiveMorale(fighter: DuelFighter) {
  const mod = getMoraleModifiers(fighter.morale);
  if (hasAwakening(fighter, 'titan_slayer') && fighter.morale < 40) {
    return { atkMult: 1.0, defMult: 1.0, critBonus: 0, skipChance: 0 };
  }
  return mod;
}

function createDuelFighter(hero: Hero): DuelFighter {
  const arch = ARCHETYPE_BY_ID[hero.archetypeId];
  const stats = arch
    ? computeHeroStats(hero, arch)
    : { maxHp: Math.max(1, hero.currentHp), atk: 10, def: 5, spd: 10 };

  return {
    id: hero.id,
    name: hero.name,
    archetypeId: hero.archetypeId,
    maxHp: Math.max(1, stats.maxHp),
    currentHp: Math.max(1, Math.min(stats.maxHp, hero.currentHp)),
    atk: stats.atk,
    def: stats.def,
    spd: stats.spd,
    morale: hero.morale,
    traits: [...hero.traits],
    isAwakened: Boolean(hero.isAwakened),
    awakeningPassiveId: hero.awakeningPassiveId ?? null,
    equipmentEffects: getHeroEquipmentEffects(hero),
    ownActions: 0,
    slowActionsLeft: 0,
    defBreakActionsLeft: 0,
    tabahUsed: false,
    defierUsed: false,
    ashenGraceUsed: false,
    ironRetributionStacks: 0,
  };
}

function checkFatalInDuel(
  victim: DuelFighter,
  attacker: DuelFighter,
  isLethal: boolean,
  rng: () => number,
  highlights: string[],
  proceduralTraits?: Record<string, TraitDefinition>,
  allowCounter = true,
): boolean {
  if (victim.currentHp > 0) return false;

  // Awakening: Defier of Fate (1x per duel survive at 15% Max HP + 150% ATK counter)
  if (hasAwakening(victim, 'defier_of_fate') && !victim.defierUsed) {
    victim.defierUsed = true;
    victim.currentHp = Math.max(1, Math.round(victim.maxHp * 0.15));
    highlights.push(
      `⚡ ${victim.name} memicu Defier of Fate, bertahan dengan ${victim.currentHp} HP dan membalas!`,
    );
    if (allowCounter && attacker.currentHp > 0) {
      executeDuelStrike(victim, attacker, 1.5, isLethal, rng, highlights, proceduralTraits, false);
    }
    return false;
  }

  // Trait: Tabah (25% survive at 1 HP once)
  if (
    !victim.tabahUsed &&
    hasTraitSpecial(victim.traits, 'SURVIVE_1HP_25PCT', ['ON_FATAL_HIT'], proceduralTraits) &&
    rng() < 0.25
  ) {
    victim.tabahUsed = true;
    victim.currentHp = 1;
    highlights.push(`${victim.name} menolak tumbang dengan 1 HP berkat tekad Tabah!`);
    return false;
  }

  if (!isLethal) {
    victim.currentHp = 1;
    return false;
  }

  victim.currentHp = 0;
  return true;
}

function checkSaintessSelfGrace(fighter: DuelFighter, highlights: string[]) {
  if (
    fighter.archetypeId === 'saintess_of_ash' &&
    !fighter.ashenGraceUsed &&
    fighter.currentHp > 0 &&
    fighter.currentHp / fighter.maxHp < 0.25
  ) {
    fighter.ashenGraceUsed = true;
    const heal = Math.max(1, Math.round(fighter.maxHp * 0.2));
    fighter.currentHp = Math.min(fighter.maxHp, fighter.currentHp + heal);
    fighter.morale = Math.min(100, fighter.morale + 5);
    highlights.push(`🕊️ ${fighter.name} memicu Ashen Grace dan pulih +${heal} HP!`);
  }
}

function executeDuelStrike(
  attacker: DuelFighter,
  defender: DuelFighter,
  skillMult: number,
  isLethal: boolean,
  rng: () => number,
  highlights: string[],
  proceduralTraits?: Record<string, TraitDefinition>,
  allowReflectAndCounter = true,
): { damage: number; isCrit: boolean; defenderDied: boolean } {
  const atkMorale = getEffectiveMorale(attacker);
  const defMorale = getEffectiveMorale(defender);

  const atkTriggers: ('PASSIVE' | 'ON_LOW_HP')[] =
    attacker.currentHp / attacker.maxHp < 0.4 ? ['PASSIVE', 'ON_LOW_HP'] : ['PASSIVE'];
  const traitAtkMod = getTraitStatMult(attacker.traits, 'ATK', atkTriggers, proceduralTraits);
  const traitDefMod = getTraitStatMult(defender.traits, 'DEF', ['PASSIVE'], proceduralTraits);

  let passiveAtkMult = 1;
  let bonusCrit = atkMorale.critBonus;
  let defIgnore = 0;

  if (attacker.archetypeId === 'rusty_berserker' && attacker.currentHp / attacker.maxHp < 0.5) {
    passiveAtkMult *= 1.15;
  }
  if (hasAwakening(attacker, 'sovereigns_wrath')) {
    const missingPct = Math.max(0, 1 - attacker.currentHp / attacker.maxHp);
    const stacks = Math.min(8, Math.floor(missingPct * 10));
    if (stacks > 0) passiveAtkMult *= 1 + stacks * 0.08;
  }
  if (hasAwakening(attacker, 'abyssal_executioner')) {
    defIgnore += 0.35;
  }
  if (attacker.archetypeId === 'mercenary_blade') bonusCrit += 0.1;
  if (attacker.archetypeId === 'novice_pyromancer') defIgnore += 0.15;
  if (hasEquipEffect(attacker, 'ARMOR_PIERCE_25')) defIgnore += 0.25;
  if (attacker.archetypeId === 'shadow_archer' && defender.currentHp / defender.maxHp < 0.4) {
    passiveAtkMult *= 1.2;
  }

  const effectiveAtk = attacker.atk * atkMorale.atkMult * traitAtkMod * passiveAtkMult * skillMult;

  const defBreakMult = defender.defBreakActionsLeft > 0 ? 0.8 : 1.0;
  const ironRetDefMult = hasAwakening(defender, 'iron_retribution')
    ? 1 + Math.min(5, defender.ironRetributionStacks) * 0.05
    : 1.0;
  const effectiveDef =
    defender.def *
    defMorale.defMult *
    traitDefMod *
    defBreakMult *
    ironRetDefMult *
    Math.max(0, 1 - defIgnore);

  const rawDamage = Math.max(1, Math.floor(effectiveAtk - effectiveDef * 0.5));
  const variance = 0.92 + rng() * 0.16;
  const isScarletReaper = hasAwakening(attacker, 'scarlet_reaper');
  const critChance = (isScarletReaper ? 0.35 : 0.08) + bonusCrit;
  const critMult = isScarletReaper ? 1.75 : 1.5;
  const isCrit = rng() < critChance;
  let finalDamage = Math.max(1, Math.round(rawDamage * variance * (isCrit ? critMult : 1.0)));

  if (defender.archetypeId === 'iron_vanguard') {
    finalDamage = Math.max(1, Math.round(finalDamage * 0.8));
  }
  if (hasEquipEffect(defender, 'BULWARK_AGGRO')) {
    finalDamage = Math.max(1, Math.round(finalDamage * 0.9));
  }
  if (defender.archetypeId === 'aegis_paladin') {
    finalDamage = Math.max(1, Math.round(finalDamage * 0.9));
    if (rng() < 0.2) {
      finalDamage = Math.max(1, Math.round(finalDamage * 0.65));
      highlights.push(`🛡️ ${defender.name} menahan hantaman ${attacker.name} (Bastion of the Spire)!`);
    }
  }
  if (hasAwakening(defender, 'spires_chosen')) {
    finalDamage = Math.max(1, Math.round(finalDamage * 0.8));
  }
  if (hasAwakening(attacker, 'abyssal_executioner') && defender.currentHp / defender.maxHp < 0.35) {
    finalDamage = Math.max(1, Math.round(finalDamage * 1.6));
  }
  if (hasAwakening(attacker, 'titan_slayer') && defender.maxHp > attacker.maxHp) {
    finalDamage = Math.max(1, Math.round(finalDamage * 1.45));
    const bonusHpDmg = Math.min(
      Math.round(attacker.atk * 2.5),
      Math.max(1, Math.round(defender.maxHp * 0.04)),
    );
    finalDamage += bonusHpDmg;
  }

  defender.currentHp -= finalDamage;

  // Iron Retribution reflection (no recursive loop)
  if (allowReflectAndCounter && hasAwakening(defender, 'iron_retribution')) {
    defender.ironRetributionStacks = Math.min(5, defender.ironRetributionStacks + 1);
    const reflectDmg = Math.max(1, Math.round(finalDamage * 0.35));
    attacker.currentHp -= reflectDmg;
    highlights.push(
      `🛡️ ${defender.name} memantulkan ${reflectDmg} DMG balik ke ${attacker.name} (Iron Retribution)!`,
    );
    checkFatalInDuel(attacker, defender, isLethal, rng, highlights, proceduralTraits, false);
  }

  // Lifesteal effects
  if (attacker.currentHp > 0) {
    if (attacker.archetypeId === 'crimson_knight') {
      const drain = Math.max(1, Math.round(finalDamage * 0.15));
      attacker.currentHp = Math.min(attacker.maxHp, attacker.currentHp + drain);
    }
    if (hasAwakening(attacker, 'sovereigns_wrath')) {
      const drain = Math.max(1, Math.round(finalDamage * 0.15));
      attacker.currentHp = Math.min(attacker.maxHp, attacker.currentHp + drain);
    }
    if (hasEquipEffect(attacker, 'VAMPIRIC_10')) {
      const drain = Math.max(1, Math.round(finalDamage * 0.1));
      attacker.currentHp = Math.min(attacker.maxHp, attacker.currentHp + drain);
    }
  }

  if (attacker.archetypeId === 'frost_weaver' && defender.currentHp > 0 && rng() < 0.25) {
    defender.slowActionsLeft = 2;
  }

  const defenderDied = checkFatalInDuel(
    defender,
    attacker,
    isLethal,
    rng,
    highlights,
    proceduralTraits,
    allowReflectAndCounter,
  );
  if (!defenderDied) {
    checkSaintessSelfGrace(defender, highlights);
  }

  return { damage: finalDamage, isCrit, defenderDied };
}

function isNonLethalThresholdReached(f: DuelFighter): boolean {
  return f.currentHp <= Math.max(1, Math.floor(f.maxHp * 0.15));
}

function performFighterTurn(
  actor: DuelFighter,
  opponent: DuelFighter,
  isLethal: boolean,
  rng: () => number,
  highlights: string[],
  proceduralTraits?: Record<string, TraitDefinition>,
): { totalDamage: number; hadCrit: boolean } {
  if (actor.slowActionsLeft > 0) actor.slowActionsLeft -= 1;
  if (actor.defBreakActionsLeft > 0) actor.defBreakActionsLeft -= 1;
  actor.ownActions += 1;

  if (actor.archetypeId === 'aegis_paladin' && actor.ownActions % 3 === 0) {
    const heal = Math.max(1, Math.round(actor.maxHp * 0.12));
    actor.currentHp = Math.min(actor.maxHp, actor.currentHp + heal);
  }
  if (hasAwakening(actor, 'spires_chosen') && actor.currentHp < actor.maxHp) {
    const heal = Math.max(1, Math.round(actor.maxHp * 0.05));
    actor.currentHp = Math.min(actor.maxHp, actor.currentHp + heal);
  }

  const doStrike = (isExtra: boolean) => {
    let mult = 1.0;
    if (!isExtra && actor.archetypeId === 'arcane_sovereign' && actor.ownActions % 3 === 0) {
      mult = 1.0;
      opponent.defBreakActionsLeft = 2;
      highlights.push(`✨ ${actor.name} melepaskan Sovereign's Ruin (-20% DEF lawan)!`);
    }
    return executeDuelStrike(actor, opponent, mult, isLethal, rng, highlights, proceduralTraits);
  };

  const first = doStrike(false);
  let totalDamage = first.damage;
  let hadCrit = first.isCrit;

  const duelStopped = isLethal
    ? actor.currentHp <= 0 || opponent.currentHp <= 0
    : isNonLethalThresholdReached(actor) || isNonLethalThresholdReached(opponent);

  if (!duelStopped && hasAwakening(actor, 'phantom_tempo') && rng() < 0.25) {
    highlights.push(`⚡ ${actor.name} memicu Phantom Tempo dan menyerang 2× beruntun!`);
    const extra = doStrike(true);
    totalDamage += extra.damage;
    hadCrit = hadCrit || extra.isCrit;
  }

  return { totalDamage, hadCrit };
}

/**
 * Simulates a real 1v1 lobby duel using current HP, full effective stats
 * (including equipment & [Awakened] bonuses), 3★ unique passives, and Awakening passives.
 */
export function simulateLobbyDuel(
  instigatorHero: Hero,
  targetHero: Hero,
  options: LobbyDuelOptions,
): LobbyDuelResult {
  const rng = options.rng ?? Math.random;
  const isLethal = options.isLethal;
  const maxRounds = options.maxRounds ?? (isLethal ? 60 : 5);

  const instigator = createDuelFighter(instigatorHero);
  const target = createDuelFighter(targetHero);

  const highlights: string[] = [];
  let roundsPlayed = 0;
  let bestBlow = { attackerName: instigator.name, defenderName: target.name, damage: 0, crit: false };

  const shouldStop = (): boolean => {
    if (isLethal) {
      return instigator.currentHp <= 0 || target.currentHp <= 0;
    }
    return isNonLethalThresholdReached(instigator) || isNonLethalThresholdReached(target);
  };

  while (roundsPlayed < maxRounds && !shouldStop()) {
    roundsPlayed += 1;
    const instEffSpd = instigator.slowActionsLeft > 0 ? instigator.spd * 0.8 : instigator.spd;
    const targEffSpd = target.slowActionsLeft > 0 ? target.spd * 0.8 : target.spd;

    const order: [DuelFighter, DuelFighter] =
      instEffSpd >= targEffSpd ? [instigator, target] : [target, instigator];

    for (const [attacker, defender] of [order, [order[1], order[0]] as [DuelFighter, DuelFighter]]) {
      if (shouldStop()) break;
      const res = performFighterTurn(
        attacker,
        defender,
        isLethal,
        rng,
        highlights,
        options.proceduralTraits,
      );
      if (res.totalDamage > bestBlow.damage) {
        bestBlow = {
          attackerName: attacker.name,
          defenderName: defender.name,
          damage: res.totalDamage,
          crit: res.hadCrit,
        };
      }
    }
  }

  // Tiebreaker for lethal duels if maxRounds reached without a death
  if (isLethal && instigator.currentHp > 0 && target.currentHp > 0) {
    const instPct = instigator.currentHp / instigator.maxHp;
    const targPct = target.currentHp / target.maxHp;
    if (instPct >= targPct) {
      target.currentHp = 0;
    } else {
      instigator.currentHp = 0;
    }
  }

  let winner: DuelFighter;
  let loser: DuelFighter;

  if (instigator.currentHp <= 0 && target.currentHp > 0) {
    winner = target;
    loser = instigator;
  } else if (target.currentHp <= 0 && instigator.currentHp > 0) {
    winner = instigator;
    loser = target;
  } else {
    const instPct = instigator.currentHp / instigator.maxHp;
    const targPct = target.currentHp / target.maxHp;
    if (instPct >= targPct) {
      winner = instigator;
      loser = target;
    } else {
      winner = target;
      loser = instigator;
    }
  }

  const loserDied = isLethal && loser.currentHp <= 0;

  // Build concise 3-4 line chronicle
  const chronicle: string[] = [];
  chronicle.push(
    isLethal
      ? `⚔️ Tengah malam di aula Menara, ${instigator.name} menantang ${target.name} dalam duel maut tanpa saksi.`
      : `⚡ Keributan pecah mendadak! ${instigator.name} menyerang ${target.name} di aula Menara sebelum sempat dilerai.`,
  );

  if (highlights.length > 0) {
    chronicle.push(highlights[0]);
  }
  if (bestBlow.damage > 0) {
    chronicle.push(
      `💥 Pukulan terberat: ${bestBlow.attackerName} menghantam ${bestBlow.defenderName} sebesar ${bestBlow.damage} DMG${bestBlow.crit ? ' (CRIT!)' : ''} selama ${roundsPlayed} ronde.`,
    );
  }
  if (highlights.length > 1 && chronicle.length < 3) {
    chronicle.push(highlights[1]);
  }

  chronicle.push(
    loserDied
      ? `☠️ Duel berakhir di ronde ${roundsPlayed}: ${loser.name} TEWAS di tangan ${winner.name} (sisa ${winner.currentHp}/${winner.maxHp} HP).`
      : `🩸 Duel terhenti di ronde ${roundsPlayed}: ${winner.name} unggul (${winner.currentHp}/${winner.maxHp} HP), sementara ${loser.name} terdesak (${loser.currentHp}/${loser.maxHp} HP).`,
  );

  return {
    isLethal,
    roundsPlayed,
    winnerId: winner.id,
    loserId: loser.id,
    instigatorFinalHp: Math.max(0, instigator.currentHp),
    targetFinalHp: Math.max(0, target.currentHp),
    instigatorMaxHp: instigator.maxHp,
    targetMaxHp: target.maxHp,
    loserDied,
    chronicle: chronicle.slice(0, 4),
  };
}
