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

    useGameStore.setState({ activeRoster: [], partyIds: [], resources: { gold: 0, gems: 50, pityCounter: 0 } });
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
      partyIds: ['h1', 'h2'],
    });

    // 1 injured hero => 50 + 30 = 80 Gold, +0 Day
    const dorm1 = useGameStore.getState().restAtDorm();
    expect(dorm1).toEqual({ ok: true, goldCost: 80, usedVoucher: false });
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
      partyIds: ['boss_killer'],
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
    expect(dormVoucher).toEqual({ ok: true, goldCost: 0, usedVoucher: true });
    expect(useGameStore.getState().resources.gold).toBe(goldBefore);
    expect(useGameStore.getState().dormFreeVoucher).toBe(false);
  });

  it('distinguishes First Clear vs Re-run rewards, records permadeath, and persists activeCombatState per action', () => {
    const heroA = makeHero({ id: 'a', archetypeId: 'crimson_knight', level: 10, currentHp: 200 });
    const heroB = makeHero({ id: 'b', archetypeId: 'militia_guard', level: 1, currentHp: 120 });
    useGameStore.setState({
      resources: { gold: 0, gems: 0, pityCounter: 0 },
      activeRoster: [heroA, heroB],
      partyIds: ['a', 'b'],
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
    expect(useGameStore.getState().partyIds).toEqual(['a']);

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
});
