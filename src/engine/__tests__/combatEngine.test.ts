import { describe, it, expect } from 'vitest';
import type { ActiveCombatState, CombatUnitSnapshot } from '../../types';
import {
  advanceToNextActor,
  stepCombat,
  issueMasterCommand,
  getEnemyAggroWeight,
  getGuardDefBonusPct,
} from '../combatEngine';

function makeUnit(overrides: Partial<CombatUnitSnapshot>): CombatUnitSnapshot {
  return {
    id: 'u1',
    side: 'ALLY',
    slotIndex: 0,
    name: 'Footman',
    archetypeId: 'footman',
    role: 'WARRIOR',
    maxHp: 100,
    currentHp: 100,
    atk: 20,
    def: 8,
    spd: 10,
    gauge: 0,
    alive: true,
    morale: 75,
    traits: [],
    ownActions: 0,
    stunActionsLeft: 0,
    poisonActionsLeft: 0,
    slowActionsLeft: 0,
    tabahUsed: false,
    ...overrides,
  };
}

function makeCombat(units: CombatUnitSnapshot[], overrides: Partial<ActiveCombatState> = {}): ActiveCombatState {
  return {
    floor: 1,
    isFirstClear: true,
    allyActionCount: 0,
    cp: 3,
    commandCooldownActionsLeft: 0,
    focusTargetEnemyId: null,
    focusActionsLeft: 0,
    defendActionsLeft: 0,
    guardFatigueStacks: 0,
    units,
    logs: [],
    status: 'ONGOING',
    ...overrides,
  };
}

describe('combatEngine', () => {
  it('breaks action-gauge ties by SPD -> Ally beats Enemy -> lower slotIndex', () => {
    const enemy = makeUnit({ id: 'e0', side: 'ENEMY', slotIndex: 0, spd: 10, gauge: 100 });
    const ally1 = makeUnit({ id: 'a1', side: 'ALLY', slotIndex: 1, spd: 10, gauge: 100 });
    const ally0 = makeUnit({ id: 'a0', side: 'ALLY', slotIndex: 0, spd: 10, gauge: 100 });
    const state = makeCombat([enemy, ally1, ally0]);

    const actor = advanceToNextActor(state);
    expect(actor?.id).toBe('a0');
  });

  it('regenerates CP strictly on allyActionCount % 8 === 0 and on enemy kill (capped at 3); skipped Stun/Panik turns do NOT increment allyActionCount', () => {
    const stunnedAlly = makeUnit({ id: 'a0', side: 'ALLY', gauge: 100, stunActionsLeft: 1, atk: 5 });
    const enemy = makeUnit({ id: 'e0', side: 'ENEMY', role: 'MELEE', maxHp: 500, currentHp: 500, atk: 1, def: 0, spd: 1, gauge: 0 });

    // Stunned turn at allyActionCount = 7 -> must NOT increment to 8 and must NOT regen CP
    let state = makeCombat([stunnedAlly, enemy], { allyActionCount: 7, cp: 1, commandCooldownActionsLeft: 2 });
    state = stepCombat(state, () => 0.5);
    expect(state.allyActionCount).toBe(7);
    expect(state.cp).toBe(1);
    expect(state.commandCooldownActionsLeft).toBe(2);
    expect(state.units.find((u) => u.id === 'a0')!.gauge).toBe(0);

    // Next normal action increments 7 -> 8 -> +1 CP regen!
    state.units.find((u) => u.id === 'a0')!.gauge = 100;
    state = stepCombat(state, () => 0.5);
    expect(state.allyActionCount).toBe(8);
    expect(state.cp).toBe(2);
    expect(state.commandCooldownActionsLeft).toBe(1);

    // Kill enemy grants +1 CP (capped at 3)
    const killer = makeUnit({ id: 'a0', side: 'ALLY', gauge: 100, atk: 200 });
    const weakEnemy = makeUnit({ id: 'e0', side: 'ENEMY', role: 'MELEE', maxHp: 10, currentHp: 10, def: 0, spd: 1, gauge: 0 });
    const killState = stepCombat(makeCombat([killer, weakEnemy], { cp: 2 }), () => 0.5);
    expect(killState.cp).toBe(3);
  });

  it('enforces strict permadeath: dead hero cannot be healed by Healer or Potion', () => {
    const deadHero = makeUnit({ id: 'a0', side: 'ALLY', slotIndex: 0, currentHp: 0, alive: false });
    const healer = makeUnit({
      id: 'a1',
      side: 'ALLY',
      slotIndex: 1,
      archetypeId: 'field_medic',
      role: 'HEALER',
      atk: 20,
      gauge: 100,
    });
    const enemy = makeUnit({ id: 'e0', side: 'ENEMY', role: 'MELEE', maxHp: 100, currentHp: 100, def: 0, spd: 1, gauge: 0 });

    let state = makeCombat([deadHero, healer, enemy], { cp: 3 });

    // Potion on dead hero must fail
    const potionRes = issueMasterCommand(state, { type: 'POTION', targetId: 'a0' });
    expect(potionRes.ok).toBe(false);

    // Healer must NOT revive deadHero; instead attacks enemy since no living ally < 75% HP
    state = stepCombat(state, () => 0.5);
    expect(state.units.find((u) => u.id === 'a0')!.alive).toBe(false);
    expect(state.units.find((u) => u.id === 'a0')!.currentHp).toBe(0);
    expect(state.units.find((u) => u.id === 'e0')!.currentHp).toBeLessThan(100);
  });

  it('allows Perintah Mundur (0 CP) even when commandCooldownActionsLeft > 0', () => {
    const ally = makeUnit({ id: 'a0', side: 'ALLY', maxHp: 100, currentHp: 100, morale: 75 });
    const enemy = makeUnit({ id: 'e0', side: 'ENEMY', role: 'MELEE' });
    const state = makeCombat([ally, enemy], { cp: 0, commandCooldownActionsLeft: 4 });

    // rng = 0.9 -> no ambush (>= 0.25)
    const res = issueMasterCommand(state, { type: 'RETREAT' }, () => 0.9);
    expect(res.ok).toBe(true);
    if (!res.ok) return;
    expect(res.state.status).toBe('RETREATED');
    expect(res.state.units.find((u) => u.id === 'a0')!.morale).toBe(60); // -15 morale
  });

  it('Fokus Serang resets when target dies early AND does NOT stop Healer from healing allies < 75% HP', () => {
    const injuredAlly = makeUnit({ id: 'a0', side: 'ALLY', slotIndex: 0, maxHp: 100, currentHp: 50, gauge: 0 });
    const healer = makeUnit({
      id: 'a1',
      side: 'ALLY',
      slotIndex: 1,
      archetypeId: 'field_medic',
      role: 'HEALER',
      atk: 20,
      gauge: 100,
    });
    const warrior = makeUnit({ id: 'a2', side: 'ALLY', slotIndex: 2, atk: 200, gauge: 0 });
    const focusTarget = makeUnit({ id: 'e0', side: 'ENEMY', slotIndex: 0, role: 'MELEE', maxHp: 20, currentHp: 20, def: 0, spd: 1, gauge: 0 });
    const otherEnemy = makeUnit({ id: 'e1', side: 'ENEMY', slotIndex: 1, role: 'MELEE', maxHp: 200, currentHp: 200, def: 0, spd: 1, gauge: 0 });

    let state = makeCombat([injuredAlly, healer, warrior, focusTarget, otherEnemy], { cp: 3 });
    const cmd = issueMasterCommand(state, { type: 'FOCUS', targetId: 'e0' });
    expect(cmd.ok).toBe(true);
    if (!cmd.ok) return;
    state = cmd.state;
    expect(state.focusTargetEnemyId).toBe('e0');
    expect(state.focusActionsLeft).toBe(8);

    // Healer acts first -> MUST heal injuredAlly (<75% HP) despite Fokus Serang!
    state = stepCombat(state, () => 0.5);
    expect(state.units.find((u) => u.id === 'a0')!.currentHp).toBeGreaterThan(50);
    expect(state.units.find((u) => u.id === 'e0')!.currentHp).toBe(20);

    // Warrior kills focusTarget -> focusActionsLeft auto-resets to 0
    state.units.find((u) => u.id === 'a2')!.gauge = 100;
    state = stepCombat(state, () => 0.5);
    expect(state.units.find((u) => u.id === 'e0')!.alive).toBe(false);
    expect(state.focusActionsLeft).toBe(0);
    expect(state.focusTargetEnemyId).toBeNull();
  });

  it('gives Militia Guard 66 aggro weight vs 60 for standard TANK', () => {
    expect(getEnemyAggroWeight(makeUnit({ archetypeId: 'militia_guard', role: 'TANK' }))).toBe(66);
    expect(getEnemyAggroWeight(makeUnit({ archetypeId: 'iron_vanguard', role: 'TANK' }))).toBe(60);
    expect(getEnemyAggroWeight(makeUnit({ archetypeId: 'footman', role: 'WARRIOR' }))).toBe(25);
    expect(getEnemyAggroWeight(makeUnit({ archetypeId: 'field_medic', role: 'HEALER' }))).toBe(10);
  });

  it('telegraphs Iron Sentinel Crushing Slam: 55% Max HP + Stun undefended, 18% Max HP + Stun immune + EXPOSED (3 actions, +15% DMG) when defended', () => {
    // 1. Undefended path (defendActionsLeft === 0)
    const allyUndef = makeUnit({
      id: 'a0',
      side: 'ALLY',
      maxHp: 1000,
      currentHp: 1000,
      def: 999, // High DEF must be bypassed by % Max HP ultimate
      gauge: 0,
    });
    const bossUndef = makeUnit({
      id: 'b0',
      side: 'ENEMY',
      name: 'Iron Sentinel',
      role: 'BOSS',
      enemyMechanic: 'CRUSHING_SLAM',
      maxHp: 2000,
      currentHp: 2000,
      atk: 50,
      def: 10,
      ownActions: 1, // Next action is #2 -> Telegraph!
      gauge: 100,
    });

    let state = makeCombat([allyUndef, bossUndef], { defendActionsLeft: 0 });
    state = stepCombat(state, () => 0.5);
    expect(state.units.find((u) => u.id === 'b0')!.isCharging).toBe(true);
    expect(state.units.find((u) => u.id === 'a0')!.currentHp).toBe(1000);

    // Action #3 -> Execute Crushing Slam (undefended)
    state.units.find((u) => u.id === 'b0')!.gauge = 100;
    state = stepCombat(state, () => 0.5);
    const bossAfterUndef = state.units.find((u) => u.id === 'b0')!;
    const allyAfterUndef = state.units.find((u) => u.id === 'a0')!;
    expect(bossAfterUndef.isCharging).toBe(false);
    expect(bossAfterUndef.exposedActionsLeft ?? 0).toBe(0);
    expect(allyAfterUndef.currentHp).toBe(450); // 1000 - 55% (550)
    expect(allyAfterUndef.stunActionsLeft).toBe(1);

    // 2. Defended path (defendActionsLeft > 0)
    const allyDef = makeUnit({
      id: 'a0',
      side: 'ALLY',
      maxHp: 1000,
      currentHp: 1000,
      atk: 100,
      def: 10,
      gauge: 0,
    });
    const bossDef = makeUnit({
      id: 'b0',
      side: 'ENEMY',
      name: 'Iron Sentinel',
      role: 'BOSS',
      enemyMechanic: 'CRUSHING_SLAM',
      maxHp: 2000,
      currentHp: 2000,
      atk: 50,
      def: 20,
      ownActions: 2,
      isCharging: true,
      gauge: 100,
    });

    let defState = makeCombat([allyDef, bossDef], { defendActionsLeft: 6 });
    defState = stepCombat(defState, () => 0.5);
    const bossAfterDef = defState.units.find((u) => u.id === 'b0')!;
    const allyAfterDef = defState.units.find((u) => u.id === 'a0')!;
    expect(bossAfterDef.isCharging).toBe(false);
    expect(allyAfterDef.currentHp).toBe(820); // 1000 - 18% (180)
    expect(allyAfterDef.stunActionsLeft).toBe(0); // Stun immune!
    expect(bossAfterDef.exposedActionsLeft).toBe(3);

    // Verify EXPOSED grants +15% damage from ally attacks and decrements per ally action
    // Normal damage: atk 100 - def 20 * 0.5 = 90; variance at rng=0.5 is 1.00; exposed = Math.round(90 * 1.15) = 103
    defState.units.find((u) => u.id === 'a0')!.gauge = 100;
    defState = stepCombat(defState, () => 0.5);
    const bossAfterHit = defState.units.find((u) => u.id === 'b0')!;
    expect(2000 - bossAfterHit.currentHp).toBe(Math.round(90 * 1.15));
    expect(bossAfterHit.exposedActionsLeft).toBe(2);
  });

  it('telegraphs Abyssal Warden Abyssal Pulse AoE: 60% (65% Phase 2) undefended vs 18% + EXPOSED when defended', () => {
    const a0 = makeUnit({ id: 'a0', side: 'ALLY', slotIndex: 0, maxHp: 1000, currentHp: 1000, gauge: 0 });
    const a1 = makeUnit({ id: 'a1', side: 'ALLY', slotIndex: 1, maxHp: 500, currentHp: 500, gauge: 0 });
    const wardenPhase1 = makeUnit({
      id: 'w0',
      side: 'ENEMY',
      name: 'Abyssal Warden',
      role: 'BOSS',
      enemyMechanic: 'WARDEN_PHASE2_AOE',
      maxHp: 2000,
      currentHp: 1500, // >= 50% HP -> Phase 1 (60%)
      ownActions: 2,
      isCharging: true,
      gauge: 100,
    });

    const p1State = stepCombat(makeCombat([a0, a1, wardenPhase1], { defendActionsLeft: 0 }), () => 0.5);
    expect(p1State.units.find((u) => u.id === 'a0')!.currentHp).toBe(400); // -60%
    expect(p1State.units.find((u) => u.id === 'a1')!.currentHp).toBe(200); // -60%

    // Phase 2 (<50% HP) undefended -> 65% Max HP AoE
    const wardenPhase2 = { ...wardenPhase1, currentHp: 800 };
    const p2State = stepCombat(makeCombat([a0, a1, wardenPhase2], { defendActionsLeft: 0 }), () => 0.5);
    expect(p2State.units.find((u) => u.id === 'a0')!.currentHp).toBe(350); // -65%
    expect(p2State.units.find((u) => u.id === 'a1')!.currentHp).toBe(175); // -65%

    // Phase 2 defended -> 18% Max HP AoE + EXPOSED (3)
    const p2DefState = stepCombat(makeCombat([a0, a1, wardenPhase2], { defendActionsLeft: 5 }), () => 0.5);
    expect(p2DefState.units.find((u) => u.id === 'a0')!.currentHp).toBe(820); // -18%
    expect(p2DefState.units.find((u) => u.id === 'a1')!.currentHp).toBe(410); // -18%
    expect(p2DefState.units.find((u) => u.id === 'w0')!.exposedActionsLeft).toBe(3);
  });

  it('applies Guard Fatigue (+40% -> +30% -> +20% -> +10% floor) outside CHARGING, and skips fatigue when countering CHARGING boss', () => {
    expect(getGuardDefBonusPct(0)).toBe(40);
    expect(getGuardDefBonusPct(1)).toBe(30);
    expect(getGuardDefBonusPct(2)).toBe(20);
    expect(getGuardDefBonusPct(3)).toBe(10);
    expect(getGuardDefBonusPct(6)).toBe(10);

    const ally = makeUnit({ id: 'a0', side: 'ALLY', maxHp: 1000, currentHp: 1000, def: 100, gauge: 0 });
    const enemy = makeUnit({ id: 'e0', side: 'ENEMY', role: 'MELEE', atk: 100, gauge: 100 });

    // 1st DEFEND outside CHARGING: +40% DEF, stacks 0 -> 1
    let state = makeCombat([ally, enemy], { cp: 3, guardFatigueStacks: 0 });
    let cmd = issueMasterCommand(state, { type: 'DEFEND' });
    expect(cmd.ok).toBe(true);
    if (!cmd.ok) return;
    state = cmd.state;
    expect(state.activeDefendBonusPct).toBe(40);
    expect(state.guardFatigueStacks).toBe(1);
    // Damage taken with +40% DEF: 100 - (100 * 1.4) * 0.5 = 30
    const afterHit1 = stepCombat(state, () => 0.5);
    expect(1000 - afterHit1.units.find((u) => u.id === 'a0')!.currentHp).toBe(30);

    // 2nd DEFEND outside CHARGING: +30% DEF, stacks 1 -> 2
    state = makeCombat([ally, enemy], { cp: 3, guardFatigueStacks: 1 });
    cmd = issueMasterCommand(state, { type: 'DEFEND' });
    expect(cmd.ok).toBe(true);
    if (!cmd.ok) return;
    expect(cmd.state.activeDefendBonusPct).toBe(30);
    expect(cmd.state.guardFatigueStacks).toBe(2);
    // Damage taken with +30% DEF: 100 - (100 * 1.3) * 0.5 = 35
    const afterHit2 = stepCombat(cmd.state, () => 0.5);
    expect(1000 - afterHit2.units.find((u) => u.id === 'a0')!.currentHp).toBe(35);

    // 4th+ DEFEND outside CHARGING: capped at +10% DEF
    state = makeCombat([ally, enemy], { cp: 3, guardFatigueStacks: 3 });
    cmd = issueMasterCommand(state, { type: 'DEFEND' });
    expect(cmd.ok).toBe(true);
    if (!cmd.ok) return;
    expect(cmd.state.activeDefendBonusPct).toBe(10);
    expect(cmd.state.guardFatigueStacks).toBe(4);

    // Countering CHARGING boss: does NOT add guardFatigueStacks and logs no-fatigue message
    const chargingBoss = makeUnit({
      id: 'b0',
      side: 'ENEMY',
      name: 'Iron Sentinel',
      role: 'BOSS',
      enemyMechanic: 'CRUSHING_SLAM',
      isCharging: true,
      ownActions: 2,
      gauge: 100,
    });
    const bossState = makeCombat([ally, chargingBoss], { cp: 3, guardFatigueStacks: 2 });
    const bossDefCmd = issueMasterCommand(bossState, { type: 'DEFEND' });
    expect(bossDefCmd.ok).toBe(true);
    if (!bossDefCmd.ok) return;
    expect(bossDefCmd.state.guardFatigueStacks).toBe(2); // unchanged!
    expect(bossDefCmd.state.logs[bossDefCmd.state.logs.length - 1].text).toContain('tanpa kelelahan');

    // Boss Telegraph counter remains 100% effective (18% Max HP + EXPOSED) even at max fatigue
    const afterTelegraph = stepCombat(bossDefCmd.state, () => 0.5);
    expect(afterTelegraph.units.find((u) => u.id === 'a0')!.currentHp).toBe(820);
    expect(afterTelegraph.units.find((u) => u.id === 'b0')!.exposedActionsLeft).toBe(3);
  });
});
