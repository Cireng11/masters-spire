import { beforeEach, describe, expect, it } from 'vitest';
import { ARCHETYPE_BY_ID } from '../../data/archetypes';
import {
  EQUIPMENT_TEMPLATES,
  createEquipmentInstance,
} from '../../data/equipment';
import {
  EXPEDITION_BY_ID,
  EXPEDITION_ZONES,
  rollExpeditionDrop,
} from '../../data/expeditions';
import { useGameStore } from '../../store/useGameStore';
import type { Hero } from '../../types';
import { ENEMY_PORTRAIT_SLUGS, getEnemyPortraitSlug } from '../../utils/enemyPortrait';
import {
  getEnemyAggroWeight,
  initCombatState,
  rollFallenEquipmentFates,
  stepCombat,
} from '../combatEngine';
import { computeHeroStats } from '../stats';

function makeHero(overrides: Partial<Hero> = {}): Hero {
  const arch = ARCHETYPE_BY_ID[overrides.archetypeId ?? 'footman'];
  return {
    id: overrides.id ?? `h_${Math.random().toString(36).slice(2, 8)}`,
    archetypeId: arch.id,
    name: overrides.name ?? arch.name,
    rarity: arch.baseRarity,
    role: arch.role,
    level: 1,
    exp: 0,
    currentHp: arch.baseHp,
    synthBonusCount: 0,
    synthBonusHp: 0,
    synthBonusAtk: 0,
    morale: 75,
    traits: ['Loyal'],
    status: 'ALIVE',
    killCount: 0,
    ...overrides,
  };
}

describe('Equipment data, stats, and passive combat effects', () => {
  it('defines 16 templates evenly split across 8 Weapons, 8 Armors, and 4 Tiers', () => {
    expect(EQUIPMENT_TEMPLATES.length).toBeGreaterThanOrEqual(16);
    expect(EQUIPMENT_TEMPLATES.filter((t) => t.slot === 'WEAPON')).toHaveLength(8);
    expect(EQUIPMENT_TEMPLATES.filter((t) => t.slot === 'ARMOR')).toHaveLength(8);
    expect(EQUIPMENT_TEMPLATES.filter((t) => t.tier === 1)).toHaveLength(4);
    expect(EQUIPMENT_TEMPLATES.filter((t) => t.tier === 2)).toHaveLength(4);
    expect(EQUIPMENT_TEMPLATES.filter((t) => t.tier === 3)).toHaveLength(4);
    expect(EQUIPMENT_TEMPLATES.filter((t) => t.tier === 4)).toHaveLength(4);
  });

  it('adds weapon and armor stat bonuses in computeHeroStats', () => {
    const arch = ARCHETYPE_BY_ID.footman;
    const baseHero = makeHero({ archetypeId: 'footman', level: 5 });
    const baseStats = computeHeroStats(baseHero, arch);

    const weapon = createEquipmentInstance('abyssal_reaver', () => 0.1);
    const armor = createEquipmentInstance('veil_of_purity', () => 0.2);
    const equippedHero: Hero = {
      ...baseHero,
      equipment: { weapon, armor },
    };
    const equippedStats = computeHeroStats(equippedHero, arch);

    expect(equippedStats.maxHp).toBe(baseStats.maxHp + weapon.bonusHp + armor.bonusHp);
    expect(equippedStats.atk).toBe(baseStats.atk + weapon.bonusAtk + armor.bonusAtk);
    expect(equippedStats.def).toBe(baseStats.def + weapon.bonusDef + armor.bonusDef);
    expect(equippedStats.spd).toBe(baseStats.spd + weapon.bonusSpd + armor.bonusSpd);
  });

  it('applies ARMOR_PIERCE_25 to ignore 25% of target DEF', () => {
    const weapon = createEquipmentInstance('iron_spear', () => 0.1); // ARMOR_PIERCE_25
    const plainHero = makeHero({ id: 'plain', archetypeId: 'footman' });
    const pierceHero = makeHero({
      id: 'pierce',
      archetypeId: 'footman',
      equipment: { weapon: { ...weapon, bonusAtk: 0, bonusHp: 0, bonusDef: 0, bonusSpd: 0 } },
    });

    const statePlain = initCombatState(1, [plainHero], true);
    const statePierce = initCombatState(1, [pierceHero], true);

    // Force same stats, high enemy DEF, ally acts immediately, no crit (rng = 0.5)
    for (const s of [statePlain, statePierce]) {
      s.units[0].gauge = 100;
      s.units[0].atk = 50;
      s.units[1].def = 40;
      s.units[1].maxHp = 500;
      s.units[1].currentHp = 500;
    }

    const nextPlain = stepCombat(statePlain, () => 0.5);
    const nextPierce = stepCombat(statePierce, () => 0.5);

    const dmgPlain = 500 - nextPlain.units[1].currentHp;
    const dmgPierce = 500 - nextPierce.units[1].currentHp;
    // Plain: 50 - 40*0.5 = 30. Pierce (25% ignore): 50 - (40*0.75)*0.5 = 35.
    expect(dmgPlain).toBe(30);
    expect(dmgPierce).toBe(35);
    expect(dmgPierce).toBeGreaterThan(dmgPlain);
  });

  it('applies PLAGUE_WARD_60 to reduce poison tick damage by 60%', () => {
    const armor = createEquipmentInstance('plague_doctor_coat', () => 0.1); // PLAGUE_WARD_60
    const heroPlain = makeHero({ id: 'p1', archetypeId: 'footman' });
    const heroWard = makeHero({
      id: 'p2',
      archetypeId: 'footman',
      equipment: { armor },
    });

    const sPlain = initCombatState(1, [heroPlain], true);
    const sWard = initCombatState(1, [heroWard], true);

    for (const s of [sPlain, sWard]) {
      s.units[0].maxHp = 200;
      s.units[0].currentHp = 200;
      s.units[0].gauge = 100;
      s.units[0].poisonActionsLeft = 2;
      s.units[0].stunActionsLeft = 1; // skip attack after poison tick
    }

    const afterPlain = stepCombat(sPlain, () => 0.5);
    const afterWard = stepCombat(sWard, () => 0.5);

    // 5% of 200 = 10; with 60% reduction => 4
    expect(200 - afterPlain.units[0].currentHp).toBe(10);
    expect(200 - afterWard.units[0].currentHp).toBe(4);
  });

  it('applies VAMPIRIC_10 to heal attacker by 10% of damage dealt', () => {
    const weapon = createEquipmentInstance('crimson_saber', () => 0.1); // VAMPIRIC_10
    const hero = makeHero({
      id: 'vamp',
      archetypeId: 'footman',
      equipment: { weapon },
    });

    const state = initCombatState(1, [hero], true);
    state.units[0].gauge = 100;
    state.units[0].maxHp = 200;
    state.units[0].currentHp = 100;
    state.units[0].atk = 60;
    state.units[1].def = 20;
    state.units[1].maxHp = 500;
    state.units[1].currentHp = 500;

    const next = stepCombat(state, () => 0.5);
    const dealt = 500 - next.units[1].currentHp; // 60 - 10 = 50
    const expectedHeal = Math.max(1, Math.round(dealt * 0.1));
    expect(dealt).toBe(50);
    expect(next.units[0].currentHp).toBe(100 + expectedHeal);
  });

  it('applies BULWARK_AGGRO (+25% aggro weight and -10% incoming damage)', () => {
    const armor = createEquipmentInstance('tactical_bastion_plate', () => 0.1); // BULWARK_AGGRO
    const plainTank = makeHero({ id: 't1', archetypeId: 'aegis_paladin' });
    const bulwarkTank = makeHero({
      id: 't2',
      archetypeId: 'aegis_paladin',
      equipment: { armor },
    });

    const sPlain = initCombatState(1, [plainTank], true);
    const sBulwark = initCombatState(1, [bulwarkTank], true);

    expect(getEnemyAggroWeight(sPlain.units[0])).toBe(60);
    expect(getEnemyAggroWeight(sBulwark.units[0])).toBe(75); // 60 * 1.25

    // Verify 10% incoming damage reduction from enemy attack
    for (const s of [sPlain, sBulwark]) {
      s.units[0].maxHp = 300;
      s.units[0].currentHp = 300;
      s.units[0].def = 20;
      s.units[0].gauge = 0;
      s.units[1].gauge = 100;
      s.units[1].atk = 50;
    }

    const afterPlain = stepCombat(sPlain, () => 0.5);
    const afterBulwark = stepCombat(sBulwark, () => 0.5);

    const dmgPlain = 300 - afterPlain.units[0].currentHp; // 40 * 0.9 (Bastion of the Spire) = 36
    const dmgBulwark = 300 - afterBulwark.units[0].currentHp; // round(40 * 0.9 * 0.9) = 32
    expect(dmgPlain).toBe(36);
    expect(dmgBulwark).toBe(32);
  });
});

describe('Outer Ruins Expeditions (30% / 35% / 40% drop rates & portrait coverage)', () => {
  beforeEach(() => {
    useGameStore.getState().resetGame();
  });

  it('uses only enemies that have valid EnemyPortrait slugs', () => {
    const validSlugs = new Set<string>(ENEMY_PORTRAIT_SLUGS);
    for (const zone of EXPEDITION_ZONES) {
      for (const spec of zone.enemies) {
        expect(validSlugs.has(getEnemyPortraitSlug(spec.name))).toBe(true);
      }
    }
  });

  it('respects 30% / 35% / 40% drop chances including empty-handed outcomes', () => {
    const z1 = EXPEDITION_BY_ID.outer_outskirts;
    const z2 = EXPEDITION_BY_ID.abandoned_armory;
    const z3 = EXPEDITION_BY_ID.abyssal_rift;

    expect(z1.dropChance).toBe(0.3);
    expect(z2.dropChance).toBe(0.35);
    expect(z3.dropChance).toBe(0.4);

    // Below threshold => drops item of matching tier
    const drop1 = rollExpeditionDrop(z1, () => 0.29);
    expect(drop1?.tier).toBe(1);
    const drop2 = rollExpeditionDrop(z2, () => 0.34);
    expect(drop2?.tier).toBe(2);
    const drop3 = rollExpeditionDrop(z3, () => 0.39);
    expect(drop3?.tier).toBe(3);

    // At or above threshold => empty-handed (null)
    expect(rollExpeditionDrop(z1, () => 0.3)).toBeNull();
    expect(rollExpeditionDrop(z2, () => 0.35)).toBeNull();
    expect(rollExpeditionDrop(z3, () => 0.4)).toBeNull();
  });

  it('enforces unlock gates, +1 Day cost, and loot/empty-handed resolution in useGameStore', () => {
    const hero = makeHero({ id: 'exp_hero', archetypeId: 'crimson_knight', level: 10, currentHp: 200 });
    useGameStore.setState({
      highestFloorCleared: 0,
      activeRoster: [hero],
      parties: { 1: [hero.id], 2: [] },
      activePartyId: 1,
    });

    // Zone II requires F5 cleared
    expect(useGameStore.getState().startExpedition('abandoned_armory').ok).toBe(false);
    // Zone III requires F8 cleared
    expect(useGameStore.getState().startExpedition('abyssal_rift').ok).toBe(false);

    // Zone I is unlocked from start (roll 0.1 -> 38% direct combat)
    const start1 = useGameStore.getState().startExpedition('outer_outskirts', () => 0.1);
    expect(start1.ok).toBe(true);
    expect(useGameStore.getState().dayCount).toBe(2);
    expect(useGameStore.getState().activeCombatState?.expeditionZoneId).toBe('outer_outskirts');

    // Force victory with empty-handed roll (0.75 >= 0.30)
    const c1 = useGameStore.getState().activeCombatState!;
    useGameStore.setState({
      activeCombatState: {
        ...c1,
        status: 'VICTORY',
        units: c1.units.map((u) => (u.side === 'ENEMY' ? { ...u, currentHp: 0, alive: false } : u)),
      },
    });
    const resEmpty = useGameStore.getState().resolveCombat(() => 0.75);
    expect(resEmpty.ok).toBe(true);
    if (resEmpty.ok) {
      expect(resEmpty.summary.droppedEquipment).toBeNull();
      expect(resEmpty.summary.goldGained).toBe(EXPEDITION_BY_ID.outer_outskirts.goldReward);
      expect(resEmpty.summary.expPerHero).toBe(EXPEDITION_BY_ID.outer_outskirts.expPerHero);
    }
    expect(useGameStore.getState().inventory).toHaveLength(0);
    expect(useGameStore.getState().highestFloorCleared).toBe(0);

    // Second run with drop roll (0.1 < 0.30) => adds Tier 1 item to inventory
    expect(useGameStore.getState().startExpedition('outer_outskirts', () => 0.1).ok).toBe(true);
    const c2 = useGameStore.getState().activeCombatState!;
    useGameStore.setState({
      activeCombatState: {
        ...c2,
        status: 'VICTORY',
        units: c2.units.map((u) => (u.side === 'ENEMY' ? { ...u, currentHp: 0, alive: false } : u)),
      },
    });
    const resDrop = useGameStore.getState().resolveCombat(() => 0.1);
    expect(resDrop.ok).toBe(true);
    if (resDrop.ok) {
      expect(resDrop.summary.droppedEquipment?.tier).toBe(1);
    }
    expect(useGameStore.getState().inventory).toHaveLength(1);
  });
});

describe('Hardcore Permadeath Equipment Loss (30% Lost vs 70% Saved)', () => {
  beforeEach(() => {
    useGameStore.getState().resetGame();
  });

  it('rolls independently per equipped item (rng < 0.30 LOST, >= 0.30 SAVED)', () => {
    const weapon = createEquipmentInstance('iron_spear', () => 0.1);
    const armor = createEquipmentInstance('iron_chainmail', () => 0.2);
    const hero = makeHero({
      id: 'fallen_1',
      name: 'Aldric',
      equipment: { weapon, armor },
    });

    const rolls = [0.29, 0.3]; // weapon LOST, armor SAVED
    let idx = 0;
    const fates = rollFallenEquipmentFates([hero], () => rolls[idx++]);

    expect(fates).toHaveLength(2);
    expect(fates[0]).toMatchObject({ heroId: 'fallen_1', status: 'LOST' });
    expect(fates[0].item.id).toBe(weapon.id);
    expect(fates[1]).toMatchObject({ heroId: 'fallen_1', status: 'SAVED' });
    expect(fates[1].item.id).toBe(armor.id);
  });

  it('returns SAVED equipment to inventory and permanently destroys LOST equipment on combat resolve', () => {
    const weapon = createEquipmentInstance('steel_halberd', () => 0.1);
    const armor = createEquipmentInstance('plague_doctor_coat', () => 0.2);
    const hero = makeHero({
      id: 'doomed',
      name: 'Garret',
      equipment: { weapon, armor },
    });

    useGameStore.setState({
      activeRoster: [hero],
      parties: { 1: [hero.id], 2: [] },
      activePartyId: 1,
      inventory: [],
    });

    expect(useGameStore.getState().startFloor(1).ok).toBe(true);
    const combat = useGameStore.getState().activeCombatState!;
    useGameStore.setState({
      activeCombatState: {
        ...combat,
        status: 'DEFEAT',
        units: combat.units.map((u) =>
          u.side === 'ALLY' ? { ...u, currentHp: 0, alive: false } : u,
        ),
        logs: [
          ...combat.logs,
          { id: 'd1', turn: 1, text: 'Garret gugur oleh Slime #1!', type: 'DEATH' },
        ],
      },
    });

    // Weapon rolls 0.15 (<0.30 => LOST), Armor rolls 0.70 (>=0.30 => SAVED)
    const rolls = [0.15, 0.7];
    let i = 0;
    const res = useGameStore.getState().resolveCombat(() => rolls[i++]);
    expect(res.ok).toBe(true);
    if (!res.ok) return;

    expect(res.summary.equipmentFates).toHaveLength(2);
    expect(res.summary.equipmentFates.find((f) => f.item.id === weapon.id)?.status).toBe('LOST');
    expect(res.summary.equipmentFates.find((f) => f.item.id === armor.id)?.status).toBe('SAVED');

    // Only the SAVED armor is returned to inventory
    const inv = useGameStore.getState().inventory ?? [];
    expect(inv).toHaveLength(1);
    expect(inv[0].id).toBe(armor.id);

    // Salvage works and adds gold
    const goldBefore = useGameStore.getState().resources.gold;
    const salvageRes = useGameStore.getState().salvageItem(armor.id);
    expect(salvageRes).toEqual({ ok: true, goldGained: armor.sellGold });
    expect(useGameStore.getState().inventory).toHaveLength(0);
    expect(useGameStore.getState().resources.gold).toBe(goldBefore + armor.sellGold);
  });
});
