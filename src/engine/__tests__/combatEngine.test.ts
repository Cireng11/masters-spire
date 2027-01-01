import { describe, it, expect } from 'vitest';
import type { ActiveCombatState, CombatUnitSnapshot } from '../../types';
import {
  advanceToNextActor,
  stepCombat,
  issueMasterCommand,
  getEnemyAggroWeight,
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
});
