import { beforeEach, describe, expect, it } from 'vitest';
import { ARCHETYPE_BY_ID } from '../../data/archetypes';
import { computeHeroStats, expToNextLevel } from '../../engine/stats';
import type { Hero } from '../../types';
import { decodeSave, encodeSave } from '../../utils/saveCodec';
import { SAVE_STORAGE_KEY, useGameStore } from '../useGameStore';

function makeHero(overrides: Partial<Hero> = {}): Hero {
  const arch = ARCHETYPE_BY_ID[overrides.archetypeId ?? 'footman'];
  const base: Hero = {
    id: overrides.id ?? `h_${Math.random().toString(36).slice(2, 8)}`,
    archetypeId: arch.id,
    name: arch.name,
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
  return base;
}

describe('useGameStore & saveCodec integration', () => {
  beforeEach(() => {
    useGameStore.getState().resetGame();
  });

  it('handles Summon 5x, Training Ground, Synthesis, and Emergency Recruit economy rules', () => {
    const store = useGameStore.getState();
    expect(store.version).toBe('1.5.0');
    expect(store.resources).toEqual({ gold: 150, gems: 450, pityCounter: 0 });
    expect(store.dayCount).toBe(1);

    // 1. Summon 5x uses 450 Gems, +0 Day
    const summonRes = store.summon(5, () => 0.5);
    expect(summonRes.ok).toBe(true);
    expect(useGameStore.getState().resources.gems).toBe(0);
    expect(useGameStore.getState().activeRoster).toHaveLength(5);
    expect(useGameStore.getState().dayCount).toBe(1);

    // 2. Training Ground: 50 * Lv Gold, +1 Day, +40% expToNextLevel (+25% with Jenius)
    const [h0, h1, h2] = useGameStore.getState().activeRoster;
    useGameStore.setState({
      activeRoster: useGameStore.getState().activeRoster.map((h) =>
        h.id === h0.id ? { ...h, traits: ['Jenius'] } : h,
      ),
    });
    const trainRes = useGameStore.getState().trainHero(h0.id);
    expect(trainRes.ok).toBe(true);
    if (trainRes.ok) {
      expect(trainRes.goldCost).toBe(50);
      expect(trainRes.expGained).toBe(Math.floor(expToNextLevel(1) * 0.4 * 1.25));
    }
    expect(useGameStore.getState().resources.gold).toBe(100);
    expect(useGameStore.getState().dayCount).toBe(2);

    // 3. Synthesis Chamber: blocks party member as fodder, allows bench fodder (+0 Day)
    useGameStore.getState().setParty([h0.id, h1.id]);
    const blockedSynth = useGameStore.getState().synthesize(h0.id, [h1.id]);
    expect(blockedSynth.ok).toBe(false);

    const synthRes = useGameStore.getState().synthesize(h0.id, [h2.id]);
    expect(synthRes.ok).toBe(true);
    expect(useGameStore.getState().resources.gold).toBe(100 - 80 * h0.rarity);
    expect(useGameStore.getState().activeRoster).toHaveLength(4);
    expect(useGameStore.getState().dayCount).toBe(2);

    // 4. Emergency Recruit: blocked when roster non-empty, succeeds when roster=0 & gems<100 (+5 Days)
    expect(useGameStore.getState().emergencyRecruit().ok).toBe(false);

    useGameStore.setState({
      activeRoster: [],
      parties: { 1: [], 2: [] },
      activePartyId: 1,
      resources: { gold: 0, gems: 50, pityCounter: 0 },
    });
    const erRes = useGameStore.getState().emergencyRecruit(() => 0.2);
    expect(erRes.ok).toBe(true);
    if (erRes.ok) {
      expect(erRes.pulled).toHaveLength(3);
      expect(erRes.pulled.every((h) => h.rarity === 1)).toBe(true);
      expect(erRes.pulled.map((h) => h.role).slice(0, 2)).toEqual(['TANK', 'WARRIOR']);
    }
    expect(useGameStore.getState().dayCount).toBe(7);
  });

  it('enforces Dorm cost (50 + 30/injured), disabled at full HP+Morale, and Boss F5 free voucher', () => {
    const h1 = makeHero({ id: 'h1', currentHp: 50, morale: 60 });
    const h2 = makeHero({ id: 'h2', currentHp: 95, morale: 75 }); // full HP (95)
    useGameStore.setState({
      resources: { gold: 200, gems: 0, pityCounter: 0 },
      activeRoster: [h1, h2],
      parties: { 1: ['h1', 'h2'], 2: [] },
      activePartyId: 1,
    });

    // 1 injured hero => 50 + 30 = 80 Gold, +0 Day
    const dorm1 = useGameStore.getState().restAtDorm();
    expect(dorm1).toMatchObject({ ok: true, goldCost: 80, usedVoucher: false });
    expect(useGameStore.getState().resources.gold).toBe(120);
    expect(useGameStore.getState().dayCount).toBe(1);

    // Make all heroes 100% HP and 100 Morale => Dorm disabled
    useGameStore.setState({
      activeRoster: useGameStore.getState().activeRoster.map((h) => ({ ...h, morale: 100 })),
    });
    const dormFull = useGameStore.getState().restAtDorm();
    expect(dormFull.ok).toBe(false);

    // Simulate Boss F5 First Clear granting dormFreeVoucher
    const tank = makeHero({ id: 'boss_killer', archetypeId: 'aegis_paladin', rarity: 4, level: 25, currentHp: 100, morale: 75 });
    useGameStore.setState({
      highestFloorCleared: 4,
      activeRoster: [tank],
      parties: { 1: ['boss_killer'], 2: [] },
      activePartyId: 1,
    });
    const startF5 = useGameStore.getState().startFloor(5);
    expect(startF5.ok).toBe(true);

    // Force immediate victory state on F5
    const combat = useGameStore.getState().activeCombatState!;
    useGameStore.setState({
      activeCombatState: {
        ...combat,
        status: 'VICTORY',
        units: combat.units.map((u) => (u.side === 'ENEMY' ? { ...u, currentHp: 0, alive: false } : u)),
      },
    });
    const resolved = useGameStore.getState().resolveCombat();
    expect(resolved.ok).toBe(true);
    if (resolved.ok) {
      expect(resolved.summary.voucherGranted).toBe(true);
    }
    expect(useGameStore.getState().dormFreeVoucher).toBe(true);

    // Next Dorm uses free voucher (0 Gold) and consumes it
    const goldBefore = useGameStore.getState().resources.gold;
    const dormVoucher = useGameStore.getState().restAtDorm();
    expect(dormVoucher).toMatchObject({ ok: true, goldCost: 0, usedVoucher: true });
    expect(useGameStore.getState().resources.gold).toBe(goldBefore);
    expect(useGameStore.getState().dormFreeVoucher).toBe(false);
  });

  it('distinguishes First Clear vs Re-run rewards, records permadeath, and persists activeCombatState per action', () => {
    const heroA = makeHero({ id: 'a', archetypeId: 'crimson_knight', level: 10, currentHp: 200 });
    const heroB = makeHero({ id: 'b', archetypeId: 'militia_guard', level: 1, currentHp: 120 });
    useGameStore.setState({
      resources: { gold: 0, gems: 0, pityCounter: 0 },
      activeRoster: [heroA, heroB],
      parties: { 1: ['a', 'b'], 2: [] },
      activePartyId: 1,
    });

    // Enter Floor 1 (First Clear) => persists activeCombatState immediately
    const enter1 = useGameStore.getState().startFloor(1);
    expect(enter1.ok).toBe(true);
    expect(useGameStore.getState().dayCount).toBe(2);
    expect(useGameStore.getState().activeCombatState?.isFirstClear).toBe(true);

    // Step 1 action => activeCombatState updates and persists
    const step1 = useGameStore.getState().stepCombatAction(() => 0.5);
    expect(step1.ok).toBe(true);
    expect(useGameStore.getState().activeCombatState?.logs.length).toBeGreaterThan(1);

    // Verify anti-F5 recovery via save/load mid-combat
    const midCombatSave = useGameStore.getState().exportSave();
    useGameStore.getState().resetGame();
    expect(useGameStore.getState().activeCombatState).toBeNull();
    const restored = useGameStore.getState().importSave(midCombatSave);
    expect(restored.ok).toBe(true);
    expect(useGameStore.getState().activeCombatState?.floor).toBe(1);

    // Simulate heroB dying and Victory on Floor 1 First Clear
    const c1 = useGameStore.getState().activeCombatState!;
    useGameStore.setState({
      activeCombatState: {
        ...c1,
        status: 'VICTORY',
        units: c1.units.map((u) => {
          if (u.id === 'b') return { ...u, currentHp: 0, alive: false };
          if (u.side === 'ENEMY') return { ...u, currentHp: 0, alive: false };
          return u;
        }),
        logs: [...c1.logs, { id: 'death_b', turn: 1, text: `${heroB.name} gugur oleh Slime #1!`, type: 'DEATH' }],
      },
    });
    const res1 = useGameStore.getState().resolveCombat();
    expect(res1.ok).toBe(true);
    if (res1.ok) {
      expect(res1.summary.goldGained).toBe(120);
      expect(res1.summary.gemsGained).toBe(100);
      expect(res1.summary.expPerHero).toBe(150);
      expect(res1.summary.fallenIds).toEqual(['b']);
    }
    expect(useGameStore.getState().highestFloorCleared).toBe(1);
    expect(useGameStore.getState().fallenRoster).toHaveLength(1);
    expect(useGameStore.getState().fallenRoster[0].deathInfo?.killedBy).toBe('Slime #1');
    expect(useGameStore.getState().parties).toEqual({ 1: ['a'], 2: [] });

    // Re-run Floor 1 => 30% Gold (36), 0 Gem, 60% EXP (90), +1 Day
    const enterRerun = useGameStore.getState().startFloor(1);
    expect(enterRerun.ok).toBe(true);
    expect(useGameStore.getState().activeCombatState?.isFirstClear).toBe(false);
    expect(useGameStore.getState().dayCount).toBe(3);

    const c2 = useGameStore.getState().activeCombatState!;
    useGameStore.setState({
      activeCombatState: {
        ...c2,
        status: 'VICTORY',
        units: c2.units.map((u) => (u.side === 'ENEMY' ? { ...u, currentHp: 0, alive: false } : u)),
      },
    });
    const res2 = useGameStore.getState().resolveCombat();
    expect(res2.ok).toBe(true);
    if (res2.ok) {
      expect(res2.summary.goldGained).toBe(36);
      expect(res2.summary.gemsGained).toBe(0);
      expect(res2.summary.expPerHero).toBe(90);
    }

    // Confirm heroA stats remain valid after level/EXP update
    const survivingA = useGameStore.getState().activeRoster.find((h) => h.id === 'a')!;
    const statsA = computeHeroStats(survivingA, ARCHETYPE_BY_ID[survivingA.archetypeId]);
    expect(survivingA.currentHp).toBeLessThanOrEqual(statsA.maxHp);
  });

  it('validates saveCodec Base64 + Zod schema strictly', () => {
    const encoded = encodeSave(useGameStore.getState());
    const decoded = decodeSave(encoded);
    expect(decoded.ok).toBe(true);
    if (decoded.ok) {
      expect(decoded.state.version).toBe('1.5.0');
      expect(decoded.state.resources.gems).toBe(450);
    }

    expect(decodeSave('')).toMatchObject({ ok: false });
    expect(decodeSave('not-valid-base64!!!')).toMatchObject({ ok: false });
    expect(decodeSave(btoa('{corrupt json'))).toMatchObject({ ok: false });

    // Invalid Zod payload (negative gold)
    const badPayload = btoa(
      JSON.stringify({
        ...useGameStore.getState(),
        resources: { gold: -999, gems: 0, pityCounter: 0 },
      }),
    );
    const badRes = decodeSave(badPayload);
    expect(badRes.ok).toBe(false);

    // Ensure storage key is exported and persist API exists
    expect(SAVE_STORAGE_KEY).toBe('masters-spire-save-v1');
    expect(typeof useGameStore.persist.rehydrate).toBe('function');
  });

  it('supports Dual Party (Party 1 & Party 2), mutual exclusivity, permadeath cleanup, and Potion consumable economy', () => {
    const heroes = [
      makeHero({ id: 'h1', name: 'Hero 1' }),
      makeHero({ id: 'h2', name: 'Hero 2' }),
      makeHero({ id: 'h3', name: 'Hero 3' }),
      makeHero({ id: 'h4', name: 'Hero 4' }),
      makeHero({ id: 'h5', name: 'Hero 5' }),
    ];
    useGameStore.setState({
      activeRoster: heroes,
      parties: { 1: [], 2: [] },
      activePartyId: 1,
      resources: { gold: 200, gems: 0, pityCounter: 0 },
      potions: 3,
    });

    // Assign heroes to Party 1 and Party 2
    expect(useGameStore.getState().assignToParty('h1', 1).ok).toBe(true);
    expect(useGameStore.getState().assignToParty('h2', 1).ok).toBe(true);
    expect(useGameStore.getState().assignToParty('h3', 2).ok).toBe(true);
    expect(useGameStore.getState().parties).toEqual({ 1: ['h1', 'h2'], 2: ['h3'] });

    // Mutual exclusivity via setParty: cannot place h1 (already in Party 1) into Party 2
    expect(useGameStore.getState().setParty(['h1', 'h3'], 2).ok).toBe(false);

    // Moving h2 to Party 2 via assignToParty cleanly removes it from Party 1
    expect(useGameStore.getState().assignToParty('h2', 2).ok).toBe(true);
    expect(useGameStore.getState().parties).toEqual({ 1: ['h1'], 2: ['h3', 'h2'] });

    // Removing h2 returns it to Cadangan
    expect(useGameStore.getState().removeFromParty('h2').ok).toBe(true);
    expect(useGameStore.getState().parties).toEqual({ 1: ['h1'], 2: ['h3'] });

    // Deploying with Party 2 uses Party 2's heroes
    useGameStore.getState().setActivePartyId(2);
    const startP2 = useGameStore.getState().startFloor(1);
    expect(startP2.ok).toBe(true);
    const allyIds = useGameStore
      .getState()
      .activeCombatState!.units.filter((u) => u.side === 'ALLY')
      .map((u) => u.id);
    expect(allyIds).toEqual(['h3']);
    expect(useGameStore.getState().activeCombatState!.guardFatigueStacks).toBe(0);

    // Potion command consumes 1 Potion immediately + 2 CP
    const c = useGameStore.getState().activeCombatState!;
    useGameStore.setState({
      activeCombatState: {
        ...c,
        units: c.units.map((u) => (u.id === 'h3' ? { ...u, currentHp: 20 } : u)),
      },
    });
    const potCmd = useGameStore.getState().executeMasterCommand({ type: 'POTION', targetId: 'h3' });
    expect(potCmd.ok).toBe(true);
    expect(useGameStore.getState().potions).toBe(2);

    // When potions === 0, POTION command is rejected even with enough CP
    useGameStore.setState({
      potions: 0,
      activeCombatState: {
        ...useGameStore.getState().activeCombatState!,
        cp: 3,
        commandCooldownActionsLeft: 0,
      },
    });
    const emptyPotCmd = useGameStore
      .getState()
      .executeMasterCommand({ type: 'POTION', targetId: 'h3' });
    expect(emptyPotCmd.ok).toBe(false);

    // Permadeath removes fallen hero from Party 2
    useGameStore.setState({
      activeCombatState: {
        ...useGameStore.getState().activeCombatState!,
        status: 'DEFEAT',
        units: useGameStore
          .getState()
          .activeCombatState!.units.map((u) =>
            u.side === 'ALLY' ? { ...u, currentHp: 0, alive: false } : u,
          ),
      },
    });
    expect(useGameStore.getState().resolveCombat().ok).toBe(true);
    expect(useGameStore.getState().parties).toEqual({ 1: ['h1'], 2: [] });

    // Starting floor with empty Party 2 is rejected
    expect(useGameStore.getState().startFloor(1).ok).toBe(false);

    // Lobby Supply Shop: buyPotion costs 90 Gold -> +1 Potion
    const buy1 = useGameStore.getState().buyPotion();
    expect(buy1).toEqual({ ok: true, goldCost: 90, potions: 1 });
    expect(useGameStore.getState().resources.gold).toBe(110);
    const buy2 = useGameStore.getState().buyPotion();
    expect(buy2).toEqual({ ok: true, goldCost: 90, potions: 2 });
    expect(useGameStore.getState().resources.gold).toBe(20);
    // Not enough gold for third potion (20 < 90)
    expect(useGameStore.getState().buyPotion().ok).toBe(false);
  });
});
