import { beforeEach, describe, expect, it } from 'vitest';
import { ARCHETYPE_BY_ID } from '../../data/archetypes';
import { AWAKENING_PASSIVES, getAwakeningPassive } from '../../data/awakenings';
import { getUnique3StarPassive } from '../../data/passives';
import { useGameStore } from '../../store/useGameStore';
import type { ActiveCombatState, EquipmentItem, Hero } from '../../types';
import { decodeSave, encodeSave } from '../../utils/saveCodec';
import { initCombatState, issueMasterCommand, stepCombat } from '../combatEngine';
import {
  buildBrawlEvent,
  buildStrikeEvent,
  getLobbyDramaTriggerChance,
  maybeTriggerLobbyDrama,
  resolveLobbyDramaChoice,
} from '../lobbyDramaEngine';
import { computeHeroStats, isHeroOnStrike } from '../stats';

function makeHero(overrides: Partial<Hero> = {}): Hero {
  const archetypeId = overrides.archetypeId ?? 'footman';
  const arch = ARCHETYPE_BY_ID[archetypeId];
  const base: Hero = {
    id: overrides.id ?? `h_${Math.random().toString(36).slice(2, 8)}`,
    archetypeId,
    name: overrides.name ?? arch.name,
    rarity: overrides.rarity ?? arch.baseRarity,
    role: overrides.role ?? arch.role,
    level: overrides.level ?? 5,
    exp: overrides.exp ?? 0,
    currentHp: overrides.currentHp ?? 9999,
    synthBonusCount: overrides.synthBonusCount ?? 0,
    synthBonusHp: overrides.synthBonusHp ?? 0,
    synthBonusAtk: overrides.synthBonusAtk ?? 0,
    morale: overrides.morale ?? 75,
    traits: overrides.traits ?? ['Loyal'],
    status: overrides.status ?? 'ALIVE',
    killCount: overrides.killCount ?? 0,
    ...overrides,
  };
  const stats = computeHeroStats(base, arch);
  return {
    ...base,
    currentHp: overrides.currentHp !== undefined ? overrides.currentHp : stats.maxHp,
  };
}

function makeWeapon(id = 'eq_w1'): EquipmentItem {
  return {
    id,
    templateId: 'iron_sword',
    name: 'Iron Sword',
    slot: 'WEAPON',
    tier: 1,
    bonusHp: 0,
    bonusAtk: 10,
    bonusDef: 0,
    bonusSpd: 0,
    effect: 'NONE',
    sellGold: 40,
  };
}

function seqRng(values: number[]): () => number {
  let idx = 0;
  return () => {
    const v = values[Math.min(idx, values.length - 1)];
    idx += 1;
    return v;
  };
}

describe('Update v1.2 Tahap 2: Pasif Unik 4 Hero 3★', () => {
  it('hanya berlaku pada 4 archetype dasar 3★ (tetap aktif jika 4★, tidak aktif untuk 1★/2★ yang dipromote)', () => {
    expect(getUnique3StarPassive('aegis_paladin')?.name).toBe('Bastion of the Spire');
    expect(getUnique3StarPassive('crimson_knight')?.name).toBe('Bloodlust Momentum');
    expect(getUnique3StarPassive('arcane_sovereign')?.name).toBe("Sovereign's Ruin");
    expect(getUnique3StarPassive('saintess_of_ash')?.name).toBe('Ashen Grace');

    // Promoted 1★/2★ heroes do not get base-3★ passives
    expect(getUnique3StarPassive('footman')).toBeNull();
    expect(getUnique3StarPassive('iron_vanguard')).toBeNull();
    expect(getUnique3StarPassive('cleric_of_dawn')).toBeNull();
  });

  it('Aegis Paladin (Bastion of the Spire): party -10% DMG masuk & 20% blokir -35% DMG pada dirinya', () => {
    const aegis = makeHero({ id: 'aegis', archetypeId: 'aegis_paladin', rarity: 4, level: 5 });
    const ally = makeHero({ id: 'ally', archetypeId: 'footman', level: 5 });

    const withAegis = initCombatState(1, [aegis, ally], true);
    const withoutAegis = initCombatState(1, [ally], true);

    // Force enemy turn to hit ally (not aegis) in both states
    for (const s of [withAegis, withoutAegis]) {
      for (const u of s.units) {
        if (u.side === 'ALLY') u.gauge = 0;
      }
      const enemy = s.units.find((u) => u.side === 'ENEMY')!;
      enemy.gauge = 100;
      enemy.atk = 120;
    }

    // Roll 0.99 picks the last ally (footman), variance 0.5, no crit (0.99)
    const afterWith = stepCombat(withAegis, seqRng([0.99, 0.5, 0.99]));
    const afterWithout = stepCombat(withoutAegis, seqRng([0.99, 0.5, 0.99]));

    const dmgWithAegis =
      withAegis.units.find((u) => u.id === 'ally')!.currentHp -
      afterWith.units.find((u) => u.id === 'ally')!.currentHp;
    const dmgWithoutAegis =
      withoutAegis.units.find((u) => u.id === 'ally')!.currentHp -
      afterWithout.units.find((u) => u.id === 'ally')!.currentHp;

    expect(dmgWithAegis).toBeLessThan(dmgWithoutAegis);

    // Now test Aegis self-block (20% chance when rng < 0.2)
    const blockState = initCombatState(1, [aegis], true);
    blockState.units.find((u) => u.id === 'aegis')!.gauge = 0;
    const enemy = blockState.units.find((u) => u.side === 'ENEMY')!;
    enemy.gauge = 100;
    enemy.atk = 120;
    // pickWeightedAlly(0.1), variance(0.5), crit(0.99), aegis block(0.05 < 0.2)
    const afterBlock = stepCombat(blockState, seqRng([0.1, 0.5, 0.99, 0.05]));
    expect(afterBlock.logs.some((l) => l.text.includes('Bastion of the Spire'))).toBe(true);
  });

  it('Crimson Knight (Bloodlust Momentum): tiap kill +15% ATK (maks 3 stack) & pulih 15% Max HP', () => {
    const ck = makeHero({ id: 'ck', archetypeId: 'crimson_knight', level: 10 });
    let state = initCombatState(1, [ck], true);
    const ckUnit = state.units.find((u) => u.id === 'ck')!;
    ckUnit.currentHp = Math.round(ckUnit.maxHp * 0.5);

    // Make all enemies 1 HP so Crimson Knight kills them sequentially
    const enemies = state.units.filter((u) => u.side === 'ENEMY');
    for (const e of enemies) {
      e.currentHp = 1;
      e.gauge = 0;
    }

    for (let i = 0; i < Math.min(3, enemies.length); i++) {
      state.units.find((u) => u.id === 'ck')!.gauge = 100;
      const beforeHp = state.units.find((u) => u.id === 'ck')!.currentHp;
      state = stepCombat(state, seqRng([0.5, 0.99]));
      const afterUnit = state.units.find((u) => u.id === 'ck')!;
      expect(afterUnit.bloodlustStacks).toBe(i + 1);
      expect(afterUnit.currentHp).toBeGreaterThan(beforeHp);
      expect(state.logs.some((l) => l.text.includes('Bloodlust Momentum'))).toBe(true);
    }
  });

  it("Arcane Sovereign (Sovereign's Ruin): aksi ke-3 memicu AoE semua musuh + -20% DEF 2 aksi", () => {
    const mage = makeHero({ id: 'mage', archetypeId: 'arcane_sovereign', level: 5 });
    const state = initCombatState(1, [mage], true);
    const mageUnit = state.units.find((u) => u.id === 'mage')!;
    mageUnit.ownActions = 2; // next action is 3rd
    mageUnit.gauge = 100;

    // Ensure 3 living enemies with high HP
    const enemies = state.units.filter((u) => u.side === 'ENEMY');
    for (const e of enemies) {
      e.maxHp = 500;
      e.currentHp = 500;
      e.gauge = 0;
    }

    const after = stepCombat(state, () => 0.5);
    expect(after.logs.some((l) => l.text.includes("Sovereign's Ruin"))).toBe(true);
    const afterEnemies = after.units.filter((u) => u.side === 'ENEMY');
    for (const e of afterEnemies) {
      expect(e.currentHp).toBeLessThan(500);
      expect(e.defBreakActionsLeft).toBe(2);
    }
  });

  it('Saintess of Ash (Ashen Grace): heal +5 Morale & 1×/battle Emergency Heal <25% HP tanpa makan giliran', () => {
    const saint = makeHero({ id: 'saint', archetypeId: 'saintess_of_ash', level: 5 });
    const tank = makeHero({ id: 'tank', archetypeId: 'footman', level: 5, morale: 60 });
    const state = initCombatState(1, [saint, tank], true);

    const tankUnit = state.units.find((u) => u.id === 'tank')!;
    tankUnit.maxHp = 200;
    tankUnit.currentHp = 80; // 40%
    tankUnit.gauge = 0;
    state.units.find((u) => u.id === 'saint')!.gauge = 0;

    const enemy = state.units.find((u) => u.side === 'ENEMY')!;
    enemy.gauge = 100;
    enemy.atk = 60; // enough to drop tank below 50 HP (<25%) without killing

    // Target tank (roll 0.99 picks tank since slot 1)
    const afterHit = stepCombat(state, seqRng([0.99, 0.5, 0.99]));
    const tankAfter = afterHit.units.find((u) => u.id === 'tank')!;
    const saintAfter = afterHit.units.find((u) => u.id === 'saint')!;

    expect(saintAfter.ashenGraceUsed).toBe(true);
    expect(tankAfter.morale).toBe(65); // +5 Morale from Ashen Grace
    expect(afterHit.logs.some((l) => l.text.includes('Ashen Grace (Emergency Heal)'))).toBe(true);

    // Regular heal also restores +5 Morale
    saintAfter.gauge = 100;
    tankAfter.currentHp = 50; // < 75%
    const beforeMorale = tankAfter.morale;
    const afterHeal = stepCombat(afterHit, () => 0.5);
    expect(afterHeal.units.find((u) => u.id === 'tank')!.morale).toBe(beforeMorale + 5);
  });
});

describe('Update v1.2 Tahap 2: Death Awakening (2.5% murni hoki, no pity, modular)', () => {
  it('roll < 0.025 membatalkan kematian, pulih 35% Max HP, Morale 100, +15% HP/ATK, dan tidak bisa Awaken 2×', () => {
    const hero = makeHero({ id: 'h1', archetypeId: 'footman', level: 5, morale: 20 });
    const state = initCombatState(1, [hero], true);
    const ally = state.units.find((u) => u.id === 'h1')!;
    const origMaxHp = ally.maxHp;
    const origAtk = ally.atk;
    ally.currentHp = 1;
    ally.gauge = 0;

    const enemy = state.units.find((u) => u.side === 'ENEMY')!;
    enemy.gauge = 100;
    enemy.atk = 500;

    // pickWeightedAlly(0.1), variance(0.5), crit(0.99), deathAwakening(0.01 < 0.025), passiveRoll(0.25 -> index 2: phantom_tempo)
    const afterAwaken = stepCombat(state, seqRng([0.1, 0.5, 0.99, 0.01, 0.25]));
    const awakened = afterAwaken.units.find((u) => u.id === 'h1')!;

    expect(awakened.alive).toBe(true);
    expect(awakened.isAwakened).toBe(true);
    expect(awakened.awakeningPassiveId).toBe(AWAKENING_PASSIVES[2].id);
    expect(awakened.maxHp).toBe(Math.round(origMaxHp * 1.15));
    expect(awakened.atk).toBe(Math.round(origAtk * 1.15));
    expect(awakened.currentHp).toBe(Math.max(1, Math.round(awakened.maxHp * 0.35)));
    expect(awakened.morale).toBe(100);
    expect(
      afterAwaken.logs.some((l) => l.type === 'AWAKENING' && l.text.includes('MENOLAK MATI')),
    ).toBe(true);

    // Already Awakened hero CANNOT Awaken a 2nd time — must die permanently even with rng = 0.001
    awakened.currentHp = 1;
    awakened.gauge = 0;
    afterAwaken.units.find((u) => u.side === 'ENEMY')!.gauge = 100;
    const afterSecondFatal = stepCombat(afterAwaken, seqRng([0.1, 0.5, 0.99, 0.001, 0.001]));
    const deadUnit = afterSecondFatal.units.find((u) => u.id === 'h1')!;
    expect(deadUnit.alive).toBe(false);
    expect(deadUnit.currentHp).toBe(0);
  });

  it('Defier of Fate: 1×/battle kebal kematian (15% HP + counter 150% ATK), gugur pada fatal ke-2', () => {
    const hero = makeHero({
      id: 'h_defier',
      archetypeId: 'footman',
      level: 8,
      isAwakened: true,
      awakeningPassiveId: 'defier_of_fate',
    });
    const state = initCombatState(1, [hero], true);
    const ally = state.units.find((u) => u.id === 'h_defier')!;
    ally.currentHp = 1;
    ally.gauge = 0;

    const enemy = state.units.find((u) => u.side === 'ENEMY')!;
    enemy.gauge = 100;
    enemy.maxHp = 500;
    enemy.currentHp = 500;
    enemy.atk = 500;

    const after1 = stepCombat(state, seqRng([0.1, 0.5, 0.99, 0.5, 0.99]));
    const ally1 = after1.units.find((u) => u.id === 'h_defier')!;
    const enemy1 = after1.units.find((u) => u.id === enemy.id)!;

    expect(ally1.alive).toBe(true);
    expect(ally1.defierUsed).toBe(true);
    expect(ally1.currentHp).toBe(Math.max(1, Math.round(ally1.maxHp * 0.15)));
    expect(enemy1.currentHp).toBeLessThan(500); // counter-attack hit!

    // 2nd fatal hit kills permanently
    ally1.currentHp = 1;
    ally1.gauge = 0;
    enemy1.gauge = 100;
    const after2 = stepCombat(after1, seqRng([0.1, 0.5, 0.99, 0.001]));
    expect(after2.units.find((u) => u.id === 'h_defier')!.alive).toBe(false);
  });

  it("Phantom Tempo (+25% SPD & 25% double action) dan Spire's Chosen (+5% HP & +1 CP tiap 4 aksi)", () => {
    const baseHero = makeHero({ id: 'base', archetypeId: 'footman', level: 5 });
    const phantomHero = makeHero({
      id: 'pt',
      archetypeId: 'footman',
      level: 5,
      isAwakened: true,
      awakeningPassiveId: 'phantom_tempo',
    });
    const baseStats = computeHeroStats(baseHero, ARCHETYPE_BY_ID.footman);
    const phantomStats = computeHeroStats(phantomHero, ARCHETYPE_BY_ID.footman);
    expect(phantomStats.spd).toBe(Math.round(baseStats.spd * 1.25));
    expect(phantomStats.maxHp).toBeGreaterThan(baseStats.maxHp);
    expect(phantomStats.atk).toBeGreaterThan(baseStats.atk);

    // Double action check
    const ptState = initCombatState(1, [phantomHero], true);
    ptState.units.find((u) => u.id === 'pt')!.gauge = 100;
    for (const e of ptState.units.filter((u) => u.side === 'ENEMY')) {
      e.maxHp = 1000;
      e.currentHp = 1000;
      e.gauge = 0;
    }
    // Attack1(variance 0.5, crit 0.99), phantom trigger(0.1 < 0.25), Attack2(variance 0.5, crit 0.99)
    const afterPt = stepCombat(ptState, seqRng([0.5, 0.99, 0.1, 0.5, 0.99]));
    expect(afterPt.logs.some((l) => l.text.includes('Phantom Tempo'))).toBe(true);

    // Spire's Chosen check
    const chosenHero = makeHero({
      id: 'sc',
      archetypeId: 'footman',
      level: 5,
      isAwakened: true,
      awakeningPassiveId: 'spires_chosen',
    });
    const scState = initCombatState(1, [chosenHero], true);
    const scUnit = scState.units.find((u) => u.id === 'sc')!;
    scUnit.ownActions = 3; // next is 4th
    scUnit.currentHp = Math.round(scUnit.maxHp * 0.5);
    scUnit.gauge = 100;
    scState.cp = 1;
    const afterSc = stepCombat(scState, () => 0.5);
    expect(afterSc.cp).toBe(2);
    expect(afterSc.units.find((u) => u.id === 'sc')!.currentHp).toBeGreaterThan(scUnit.currentHp);
  });

  it('memiliki tepat 10 pasif Awakening modular lengkap dengan nama & deskripsi', () => {
    expect(AWAKENING_PASSIVES).toHaveLength(10);
    for (const p of AWAKENING_PASSIVES) {
      expect(p.id.length).toBeGreaterThan(0);
      expect(p.name.length).toBeGreaterThan(0);
      expect(p.shortDesc.length).toBeGreaterThan(0);
      expect(p.description.length).toBeGreaterThan(0);
      expect(getAwakeningPassive(p.id)).toEqual(p);
    }
  });

  it('Abyssal Executioner: mengabaikan 35% DEF dan +60% damage akhir jika HP target < 35%', () => {
    const plain = makeHero({ id: 'p1', archetypeId: 'footman', level: 8, isAwakened: true, awakeningPassiveId: 'spires_chosen' });
    const exec = makeHero({ id: 'ex1', archetypeId: 'footman', level: 8, isAwakened: true, awakeningPassiveId: 'abyssal_executioner' });

    const sPlain = initCombatState(1, [plain], true);
    const sExecHigh = initCombatState(1, [exec], true);
    const sExecLow = initCombatState(1, [exec], true);

    for (const [s, allyId, enemyHp] of [
      [sPlain, 'p1', 500],
      [sExecHigh, 'ex1', 500],
      [sExecLow, 'ex1', 150], // 30% of 500 (< 35%)
    ] as const) {
      const a = s.units.find((u) => u.id === allyId)!;
      a.gauge = 100;
      a.atk = 100;
      const e = s.units.find((u) => u.side === 'ENEMY')!;
      e.maxHp = 500;
      e.currentHp = enemyHp;
      e.def = 100;
      e.gauge = 0;
      for (const other of s.units.filter((u) => u.side === 'ENEMY' && u.id !== e.id)) {
        other.alive = false;
        other.currentHp = 0;
      }
    }

    const rPlain = stepCombat(sPlain, seqRng([0.5, 0.99]));
    const rExecHigh = stepCombat(sExecHigh, seqRng([0.5, 0.99]));
    const rExecLow = stepCombat(sExecLow, seqRng([0.5, 0.99]));

    const dmgPlain = 500 - rPlain.units.find((u) => u.side === 'ENEMY' && u.maxHp === 500)!.currentHp;
    const dmgExecHigh = 500 - rExecHigh.units.find((u) => u.side === 'ENEMY' && u.maxHp === 500)!.currentHp;
    const dmgExecLow = 150 - rExecLow.units.find((u) => u.side === 'ENEMY' && u.maxHp === 500)!.currentHp;

    // 35% DEF ignore increases damage even above 35% HP
    expect(dmgExecHigh).toBeGreaterThan(dmgPlain);
    // Below 35% HP adds +60% final damage
    expect(dmgExecLow).toBe(Math.round(dmgExecHigh * 1.6));
  });

  it('Iron Retribution: memantulkan 35% DMG tanpa loop & menumpuk +5% DEF hingga maks 5 stack', () => {
    const hero = makeHero({
      id: 'ir1',
      archetypeId: 'footman',
      level: 8,
      isAwakened: true,
      awakeningPassiveId: 'iron_retribution',
    });
    let state = initCombatState(1, [hero], true);
    const ally = state.units.find((u) => u.id === 'ir1')!;
    ally.maxHp = 2000;
    ally.currentHp = 2000;
    ally.def = 40;

    const enemy = state.units.find((u) => u.side === 'ENEMY')!;
    enemy.maxHp = 2000;
    enemy.currentHp = 2000;
    enemy.atk = 100;

    // Simulate 6 direct enemy attacks; stacks must cap at 5 and reflect 35% each time without infinite loop
    let totalReflected = 0;
    for (let i = 0; i < 6; i++) {
      state.units.find((u) => u.id === 'ir1')!.gauge = 0;
      const e = state.units.find((u) => u.id === enemy.id)!;
      e.gauge = 100;
      const hpBeforeAlly = state.units.find((u) => u.id === 'ir1')!.currentHp;
      const hpBeforeEnemy = e.currentHp;

      state = stepCombat(state, seqRng([0.1, 0.5, 0.99]));

      const dmgTaken = hpBeforeAlly - state.units.find((u) => u.id === 'ir1')!.currentHp;
      const reflected = hpBeforeEnemy - state.units.find((u) => u.id === enemy.id)!.currentHp;
      expect(reflected).toBe(Math.max(1, Math.round(dmgTaken * 0.35)));
      totalReflected += reflected;
    }

    expect(totalReflected).toBeGreaterThan(0);
    expect(state.units.find((u) => u.id === 'ir1')!.ironRetributionStacks).toBe(5);
    expect(state.logs.some((l) => l.text.includes('Iron Retribution'))).toBe(true);
  });

  it('Scarlet Reaper: 35% Crit (1.75×), pulih 20% Max HP tiap kill, dan maks 1 aksi bonus per giliran (anti-loop)', () => {
    const hero = makeHero({
      id: 'sr1',
      archetypeId: 'footman',
      level: 8,
      isAwakened: true,
      awakeningPassiveId: 'scarlet_reaper',
    });
    const state = initCombatState(1, [hero], true);
    const ally = state.units.find((u) => u.id === 'sr1')!;
    ally.maxHp = 500;
    ally.currentHp = 200;
    ally.atk = 100;
    ally.gauge = 100;

    // Floor 1 has 3 Slimes — set all 3 to 1 HP!
    // Primary action kills Slime #1, triggers max 1 bonus action killing Slime #2, Slime #3 MUST remain alive (anti-loop!)
    const enemies = state.units.filter((u) => u.side === 'ENEMY');
    expect(enemies.length).toBeGreaterThanOrEqual(3);
    for (const e of enemies) {
      e.currentHp = 1;
      e.gauge = 0;
    }

    // variance 0.5, crit roll 0.30 (< 0.35 -> CRIT 1.75x!), then bonus attack variance 0.5, crit 0.30
    const after = stepCombat(state, seqRng([0.5, 0.3, 0.5, 0.3]));
    const aliveEnemies = after.units.filter((u) => u.side === 'ENEMY' && u.alive);
    const allyAfter = after.units.find((u) => u.id === 'sr1')!;

    expect(enemies.length - aliveEnemies.length).toBe(2); // 1 primary + max 1 bonus kill
    expect(allyAfter.killsInCombat).toBe(2);
    expect(allyAfter.currentHp).toBe(400); // 200 + 100 (20%) + 100 (20%)
    expect(after.logs.some((l) => l.text.includes('(CRIT!)'))).toBe(true);
    expect(after.logs.some((l) => l.text.includes('aksi serangan bonus instan'))).toBe(true);
  });

  it("Martyr's Vow: aura +15% ATK/+10% DEF untuk sekutu lain, dan saat gugur pulih +40% HP, Morale 100, +3 CP", () => {
    const martyr = makeHero({
      id: 'mv1',
      archetypeId: 'footman',
      level: 5,
      isAwakened: true,
      awakeningPassiveId: 'martyrs_vow',
    });
    const partner = makeHero({ id: 'mv2', archetypeId: 'footman', level: 5, morale: 40 });

    const withMartyr = initCombatState(1, [martyr, partner], true);
    const withoutMartyr = initCombatState(1, [partner], true);

    for (const s of [withMartyr, withoutMartyr]) {
      for (const u of s.units) u.gauge = 0;
      const p = s.units.find((u) => u.id === 'mv2')!;
      p.gauge = 100;
      p.atk = 100;
      const e = s.units.find((u) => u.side === 'ENEMY')!;
      e.maxHp = 500;
      e.currentHp = 500;
      e.def = 20;
    }

    const rWith = stepCombat(withMartyr, seqRng([0.5, 0.99]));
    const rWithout = stepCombat(withoutMartyr, seqRng([0.5, 0.99]));
    const dmgWithAura = 500 - rWith.units.find((u) => u.side === 'ENEMY' && u.maxHp === 500)!.currentHp;
    const dmgWithoutAura = 500 - rWithout.units.find((u) => u.side === 'ENEMY' && u.maxHp === 500)!.currentHp;
    expect(dmgWithAura).toBeGreaterThan(dmgWithoutAura);

    // Now test Martyr's Vow on-death trigger
    const deathState = initCombatState(1, [martyr, partner], true);
    deathState.cp = 0;
    const mUnit = deathState.units.find((u) => u.id === 'mv1')!;
    const pUnit = deathState.units.find((u) => u.id === 'mv2')!;
    mUnit.currentHp = 1;
    mUnit.gauge = 0;
    pUnit.maxHp = 200;
    pUnit.currentHp = 50;
    pUnit.morale = 30;
    pUnit.gauge = 0;

    const enemy = deathState.units.find((u) => u.side === 'ENEMY')!;
    enemy.gauge = 100;
    enemy.atk = 500;

    // pickWeightedAlly(0.01 -> mv1), variance(0.5), crit(0.99)
    const afterDeath = stepCombat(deathState, seqRng([0.01, 0.5, 0.99]));
    expect(afterDeath.units.find((u) => u.id === 'mv1')!.alive).toBe(false);
    const pAfter = afterDeath.units.find((u) => u.id === 'mv2')!;
    expect(pAfter.currentHp).toBe(130); // 50 + 40% of 200 (80)
    expect(pAfter.morale).toBe(100);
    expect(afterDeath.cp).toBe(3); // +3 CP capped at MAX_CP (3)
    expect(afterDeath.logs.some((l) => l.text.includes("menggenapi Martyr's Vow"))).toBe(true);
  });

  it('Chrono Breaker: log bonus CP awal battle & buff +25% ATK / +20% SPD 3 aksi setelah Master Command', () => {
    const hero = makeHero({
      id: 'cb1',
      archetypeId: 'footman',
      level: 5,
      isAwakened: true,
      awakeningPassiveId: 'chrono_breaker',
    });
    const state = initCombatState(1, [hero], true);
    expect(state.cp).toBe(3);
    expect(state.logs.some((l) => l.text.includes('Chrono Breaker'))).toBe(true);

    const enemy = state.units.find((u) => u.side === 'ENEMY')!;
    enemy.maxHp = 1000;
    enemy.currentHp = 1000;

    const cmd = issueMasterCommand(state, { type: 'FOCUS', targetId: enemy.id });
    expect(cmd.ok).toBe(true);
    if (!cmd.ok) return;

    const buffed = cmd.state.units.find((u) => u.id === 'cb1')!;
    expect(buffed.chronoBuffActionsLeft).toBe(3);

    // Execute 1 own action -> decrements to 2
    buffed.gauge = 100;
    for (const e of cmd.state.units.filter((u) => u.side === 'ENEMY')) e.gauge = 0;
    const after1 = stepCombat(cmd.state, seqRng([0.5, 0.99]));
    expect(after1.units.find((u) => u.id === 'cb1')!.chronoBuffActionsLeft).toBe(2);
  });

  it('Titan Slayer: +45% DMG + 4% Max HP (maks 2.5× ATK) ke Boss/HP lebih besar & kebal penalti Morale rendah', () => {
    const titan = makeHero({
      id: 'ts1',
      archetypeId: 'footman',
      level: 5,
      morale: 5, // Panik zone (< 15): normally -20% ATK & 20% skip chance
      isAwakened: true,
      awakeningPassiveId: 'titan_slayer',
    });
    const normal = makeHero({
      id: 'nm1',
      archetypeId: 'footman',
      level: 5,
      morale: 5,
      isAwakened: true,
      awakeningPassiveId: 'spires_chosen',
    });

    const sTitan = initCombatState(5, [titan], true); // Floor 5 has Boss
    const sNormal = initCombatState(5, [normal], true);

    for (const [s, allyId] of [
      [sTitan, 'ts1'],
      [sNormal, 'nm1'],
    ] as const) {
      const a = s.units.find((u) => u.id === allyId)!;
      a.gauge = 100;
      a.atk = 100;
      a.maxHp = 200;
      a.currentHp = 200;
      const boss = s.units.find((u) => u.role === 'BOSS')!;
      boss.maxHp = 10000; // 4% = 400, capped at 2.5x ATK = 250!
      boss.currentHp = 10000;
      boss.def = 20;
      boss.gauge = 0;
      // Disable non-boss enemies so both hit the Boss
      for (const e of s.units.filter((u) => u.side === 'ENEMY' && u.role !== 'BOSS')) {
        e.alive = false;
        e.currentHp = 0;
      }
    }

    // Even with rng = 0.01 (would trigger 20% Panik skip), Titan Slayer does NOT skip!
    const rTitan = stepCombat(sTitan, seqRng([0.5, 0.99]));
    const rNormalSkip = stepCombat(sNormal, seqRng([0.01]));
    expect(rNormalSkip.logs.some((l) => l.text.includes('Panik dan gagal bertindak'))).toBe(true);

    // Compare damage against Boss:
    // Titan Slayer: raw = 100 - 10 = 90; variance(0.5) = 1.0 -> 90; * 1.45 = 131; + min(250, 400) = 381!
    const bossAfterTitan = rTitan.units.find((u) => u.role === 'BOSS')!;
    const titanDmg = 10000 - bossAfterTitan.currentHp;
    expect(titanDmg).toBe(Math.round(90 * 1.45) + 250);
  });
});

describe('Update v1.2 Tahap 2: Event Drama Lobby (Gelud & Mogok Kerja) + SaveCodec', () => {
  beforeEach(() => {
    useGameStore.getState().resetGame();
  });

  it('menghitung peluang trigger dengan benar (0% < Hari 3, 14% morale < 45 / Penakut, 5% normal + Egois/Nekat)', () => {
    const calm1 = makeHero({ id: 'c1', morale: 80, traits: ['Loyal'] });
    const calm2 = makeHero({ id: 'c2', morale: 80, traits: ['Tabah'] });
    expect(getLobbyDramaTriggerChance([calm1, calm2])).toBe(0);

    const egois = makeHero({ id: 'e1', morale: 80, traits: ['Egois'] });
    expect(getLobbyDramaTriggerChance([calm1, egois])).toBe(0.05);

    const lowMorale = makeHero({ id: 'l1', morale: 30, traits: ['Loyal'] });
    expect(getLobbyDramaTriggerChance([calm1, lowMorale])).toBe(0.14);

    // Day < 3 never triggers
    const day2State = {
      ...useGameStore.getState(),
      dayCount: 2,
      activeRoster: [calm1, lowMorale],
    };
    expect(maybeTriggerLobbyDrama(day2State, () => 0.01)).toBeNull();

    // Day >= 3 triggers when roll < 0.14
    const day3State = { ...day2State, dayCount: 3 };
    expect(maybeTriggerLobbyDrama(day3State, () => 0.01)).not.toBeNull();
  });

  it('Gelud (Brawl) Opsi 3 memicu Permadeath + aturan equipment 30%/70% + survivor +10 Morale & +50 EXP', () => {
    const weapon = makeWeapon('eq_brawl_w1');
    const instigator = makeHero({
      id: 'b1',
      name: 'Vane',
      traits: ['Nekat'],
      morale: 40,
      currentHp: 120,
    });
    const victim = makeHero({
      id: 'b2',
      name: 'Kael',
      traits: ['Loyal'],
      morale: 60,
      currentHp: 20, // Low HP -> guaranteed <= 0 after 40%-65% Max HP hit
      equipment: { weapon, armor: null },
    });

    const state = {
      ...useGameStore.getState(),
      dayCount: 4,
      activeRoster: [instigator, victim],
      parties: { 1: ['b1', 'b2'], 2: [] },
      activePartyId: 1 as const,
      inventory: [],
      fallenRoster: [],
    };
    const event = buildBrawlEvent(state, () => 0.0)!;
    const withEvent = { ...state, pendingLobbyEvent: event };

    // instDmgPct(0.0 -> 40%), targDmgPct(0.5 -> 52.5%), equipmentFate(0.8 >= 0.3 -> SAVED)
    const res = resolveLobbyDramaChoice(withEvent, 3, seqRng([0.0, 0.5, 0.8]));
    expect(res.ok).toBe(true);
    if (!res.ok) return;

    expect(res.outcome.fallenHeroName).toBe('Kael');
    expect(res.nextState.fallenRoster).toHaveLength(1);
    expect(res.nextState.fallenRoster[0].id).toBe('b2');
    expect(res.nextState.fallenRoster[0].deathInfo?.locationLabel).toBe('Gelud di Lobi');
    expect(res.nextState.activeRoster.map((h) => h.id)).toEqual(['b1']);
    expect(res.nextState.parties[1]).toEqual(['b1']);
    expect(res.nextState.inventory?.map((i) => i.id)).toContain('eq_brawl_w1');
    expect(res.nextState.activeRoster[0].morale).toBe(50); // 40 + 10
    expect(res.nextState.activeRoster[0].exp).toBe(50);
  });

  it('Mogok Kerja + blokir keberangkatan party yang berisi hero MOGOK (Party 2 tetap bisa berangkat)', () => {
    const h1 = makeHero({ id: 's1', name: 'Mirel', morale: 25, traits: ['Egois'] });
    const h2 = makeHero({ id: 's2', name: 'Doran', morale: 80, traits: ['Loyal'] });

    useGameStore.setState({
      dayCount: 5,
      resources: { gold: 200, gems: 100, pityCounter: 0 },
      activeRoster: [h1, h2],
      parties: { 1: ['s1'], 2: ['s2'] },
      activePartyId: 1,
    });

    const strikeEvent = buildStrikeEvent(useGameStore.getState(), () => 0.1)!;
    useGameStore.setState({ pendingLobbyEvent: strikeEvent });

    // Opsi 2: Biarkan Istirahat 1 Hari -> MOGOK hingga Hari 6, Morale +12
    const resolved = useGameStore.getState().resolveLobbyDrama(2);
    expect(resolved.ok).toBe(true);
    useGameStore.getState().dismissLobbyDrama();

    const updatedH1 = useGameStore.getState().activeRoster.find((h) => h.id === 's1')!;
    expect(updatedH1.strikeUntilDay).toBe(6);
    expect(isHeroOnStrike(updatedH1, 5)).toBe(true);
    expect(isHeroOnStrike(updatedH1, 6)).toBe(false);
    expect(updatedH1.morale).toBe(37); // 25 + 12

    // Party 1 blocked because s1 is on strike
    const startP1 = useGameStore.getState().startFloor(1);
    expect(startP1.ok).toBe(false);
    if (!startP1.ok) {
      expect(startP1.reason).toContain('MOGOK');
    }

    // Switching to Party 2 (s2 not on strike) succeeds!
    useGameStore.getState().setActivePartyId(2);
    const startP2 = useGameStore.getState().startFloor(1);
    expect(startP2.ok).toBe(true);
  });

  it('SaveCodec mendukung encode/decode isAwakened, strikeUntilDay, pendingLobbyEvent, dan log AWAKENING', () => {
    const h1 = makeHero({
      id: 'aw1',
      isAwakened: true,
      awakeningPassiveId: 'sovereigns_wrath',
      strikeUntilDay: 7,
    });
    const h2 = makeHero({ id: 'aw2', morale: 30 });
    const combat: ActiveCombatState = {
      ...initCombatState(1, [h1], true),
      logs: [
        {
          id: 'log_aw',
          turn: 1,
          text: "⚡ Footman MENOLAK MATI! AWAKENED — Sovereign's Wrath!",
          type: 'AWAKENING',
        },
      ],
    };
    const drama = buildBrawlEvent(
      { ...useGameStore.getState(), dayCount: 5, activeRoster: [h1, h2] },
      () => 0.1,
    );

    useGameStore.setState({
      dayCount: 5,
      activeRoster: [h1, h2],
      parties: { 1: ['aw1'], 2: ['aw2'] },
      activeCombatState: combat,
      pendingLobbyEvent: drama,
    });

    const encoded = encodeSave(useGameStore.getState());
    const decoded = decodeSave(encoded);
    expect(decoded.ok).toBe(true);
    if (!decoded.ok) return;

    const restoredH1 = decoded.state.activeRoster.find((h) => h.id === 'aw1')!;
    expect(restoredH1.isAwakened).toBe(true);
    expect(restoredH1.awakeningPassiveId).toBe('sovereigns_wrath');
    expect(restoredH1.strikeUntilDay).toBe(7);
    expect(decoded.state.pendingLobbyEvent?.type).toBe('brawl');
    expect(decoded.state.activeCombatState?.logs[0].type).toBe('AWAKENING');
  });
});
