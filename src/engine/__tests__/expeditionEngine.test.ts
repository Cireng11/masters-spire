import { beforeEach, describe, expect, it } from 'vitest';
import { ARCHETYPE_BY_ID } from '../../data/archetypes';
import { createEquipmentInstance } from '../../data/equipment';
import { EXPEDITION_BY_ID } from '../../data/expeditions';
import { useGameStore } from '../../store/useGameStore';
import { INITIAL_GAME_STATE, type GameState, type Hero } from '../../types';
import { decodeSave, encodeSave } from '../../utils/saveCodec';
import {
  GILDED_MIMIC_FLEE_ACTIONS,
  initGildedMimicCombatState,
  stepCombat,
} from '../combatEngine';
import {
  findBestUntemperedEquipment,
  resolveExpeditionEventChoice,
  rollExpeditionEncounter,
  startExpeditionEncounter,
  temperEquipmentItem,
} from '../expeditionEngine';

function makeHero(overrides: Partial<Hero> = {}): Hero {
  const arch = ARCHETYPE_BY_ID[overrides.archetypeId ?? 'crimson_knight'];
  return {
    id: overrides.id ?? `h_${Math.random().toString(36).slice(2, 8)}`,
    archetypeId: arch.id,
    name: overrides.name ?? arch.name,
    rarity: arch.baseRarity,
    role: arch.role,
    level: 10,
    exp: 0,
    currentHp: 300,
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

function toBase64(utf8: string): string {
  const bytes = new TextEncoder().encode(utf8);
  let binary = '';
  for (const b of bytes) binary += String.fromCharCode(b);
  return btoa(binary);
}

describe('expeditionEngine — 38% Combat / 54% Normal Events / 8% Hidden Anomaly', () => {
  beforeEach(() => {
    useGameStore.getState().resetGame();
  });

  it('matches exact probability distribution across 10,000 uniform samples (38/54/3/3/2)', () => {
    const N = 10000;
    let combat = 0;
    let normalEvents = 0;
    let hiddenBoss = 0;
    let hiddenMimic = 0;
    let hiddenNpc = 0;
    const eventCounts: Record<string, number> = {};

    for (let i = 0; i < N; i++) {
      const r = (i + 0.5) / N;
      const res = rollExpeditionEncounter(() => r);
      if (res.kind === 'COMBAT') combat += 1;
      else if (res.kind === 'EVENT') {
        normalEvents += 1;
        eventCounts[res.eventId] = (eventCounts[res.eventId] ?? 0) + 1;
      } else if (res.kind === 'HIDDEN_BOSS') hiddenBoss += 1;
      else if (res.kind === 'HIDDEN_MIMIC') hiddenMimic += 1;
      else if (res.kind === 'HIDDEN_NPC') hiddenNpc += 1;
    }

    expect(combat).toBe(3800); // 38%
    expect(normalEvents).toBe(5400); // 54%
    expect(hiddenBoss).toBe(300); // 3%
    expect(hiddenMimic).toBe(300); // 3%
    expect(hiddenNpc).toBe(200); // 2%

    // Each of the 6 normal events gets ~9% (900/10000)
    expect(Object.keys(eventCounts)).toHaveLength(6);
    for (const count of Object.values(eventCounts)) {
      expect(count).toBe(900);
    }
  });

  it('applies TOXIC_COLLAPSE penalty immediately on spawn and grants +15% dropBonus on Option A', () => {
    const hero = makeHero({ id: 'h1', currentHp: 200, morale: 80 });
    const state: GameState = {
      ...INITIAL_GAME_STATE,
      activeRoster: [hero],
      parties: { 1: [hero.id], 2: [] },
      activePartyId: 1,
    };

    // 0.85 lands in TOXIC_COLLAPSE slice [0.83, 0.92)
    const started = startExpeditionEncounter(state, 'outer_outskirts', () => 0.85);
    expect(started.ok).toBe(true);
    if (!started.ok) return;

    expect(started.event?.eventId).toBe('TOXIC_COLLAPSE');
    expect(started.event?.initialEffectApplied).toBe(true);
    expect(started.nextState.activeRoster[0].currentHp).toBeLessThan(200);
    expect(started.nextState.activeRoster[0].currentHp).toBeGreaterThanOrEqual(1);
    expect(started.nextState.activeRoster[0].morale).toBe(70);

    // Option A enters combat with dropBonus = 0.15
    const resolved = resolveExpeditionEventChoice(started.nextState, 'A', () => 0.5);
    expect(resolved.ok).toBe(true);
    if (!resolved.ok) return;
    expect(resolved.triggeredCombat?.dropBonus).toBe(0.15);
    expect(resolved.nextState.activeExpeditionEvent).toBeNull();
  });

  it('Gilded Mimic flees right after 10 ally actions with 0 loot & small EXP, vs rich loot when killed before 10 actions', () => {
    const hero = makeHero({ id: 'mimic_slayer', currentHp: 400 });
    useGameStore.setState({
      activeRoster: [hero],
      parties: { 1: [hero.id], 2: [] },
      activePartyId: 1,
      resources: { gold: 100, gems: 100, pityCounter: 0 },
      inventory: [],
    });

    // 1) Flee case: tanky Mimic survives 10 ally actions -> ESCAPED
    let combat = initGildedMimicCombatState('outer_outskirts', [hero]);
    expect(combat.fleeAfterAllyActions).toBe(GILDED_MIMIC_FLEE_ACTIONS);

    // Give Mimic huge HP & slow speed so ally performs 10 actions without killing it
    combat.units[0].spd = 50;
    combat.units[0].atk = 5;
    combat.units[1].maxHp = 99999;
    combat.units[1].currentHp = 99999;
    combat.units[1].spd = 1;

    for (let i = 0; i < 9; i++) {
      combat = stepCombat(combat, () => 0.5);
      expect(combat.allyActionCount).toBe(i + 1);
      expect(combat.status).toBe('ONGOING');
    }

    // 10th ally action triggers Mimic escape!
    combat = stepCombat(combat, () => 0.5);
    expect(combat.allyActionCount).toBe(10);
    expect(combat.status).toBe('ESCAPED');

    useGameStore.setState({ activeCombatState: combat });
    const escapeRes = useGameStore.getState().resolveCombat(() => 0.1);
    expect(escapeRes.ok).toBe(true);
    if (escapeRes.ok) {
      expect(escapeRes.summary.status).toBe('ESCAPED');
      expect(escapeRes.summary.goldGained).toBe(0);
      expect(escapeRes.summary.gemsGained).toBe(0);
      expect(escapeRes.summary.droppedEquipment).toBeNull();
      expect(escapeRes.summary.expPerHero).toBe(
        Math.round(EXPEDITION_BY_ID.outer_outskirts.expPerHero * 0.25),
      );
    }

    // 2) Kill case: Mimic defeated in < 10 ally actions -> 500-800 Gold + 80-120 Gems + 80% Tier+1 drop
    const startMimic = useGameStore.getState().startExpedition('outer_outskirts', () => 0.96);
    expect(startMimic.ok).toBe(true);
    if (!startMimic.ok) return;
    expect(startMimic.encounterKind).toBe('HIDDEN_MIMIC');

    const mimicCombat = useGameStore.getState().activeCombatState!;
    useGameStore.setState({
      activeCombatState: {
        ...mimicCombat,
        allyActionCount: 6,
        status: 'VICTORY',
        units: mimicCombat.units.map((u) =>
          u.side === 'ENEMY' ? { ...u, currentHp: 0, alive: false } : u,
        ),
      },
    });

    const killRes = useGameStore.getState().resolveCombat(() => 0.5);
    expect(killRes.ok).toBe(true);
    if (killRes.ok) {
      expect(killRes.summary.goldGained).toBeGreaterThanOrEqual(500);
      expect(killRes.summary.goldGained).toBeLessThanOrEqual(800);
      expect(killRes.summary.gemsGained).toBeGreaterThanOrEqual(80);
      expect(killRes.summary.gemsGained).toBeLessThanOrEqual(120);
      // Zona I (dropTier 1) + 1 => Tier 2 equipment on rng 0.5 < 0.8
      expect(killRes.summary.droppedEquipment?.tier).toBe(2);
    }
  });

  it('Rift Sovereign (3%) guarantees Tier 4 Relic + 120-200 Gems + large EXP on victory', () => {
    const hero = makeHero({ id: 'boss_slayer', currentHp: 400 });
    useGameStore.setState({
      activeRoster: [hero],
      parties: { 1: [hero.id], 2: [] },
      activePartyId: 1,
      inventory: [],
    });

    // Roll 0.93 -> HIDDEN_BOSS (Rift Sovereign modal)
    const started = useGameStore.getState().startExpedition('outer_outskirts', () => 0.93);
    expect(started.ok).toBe(true);
    if (!started.ok) return;
    expect(started.encounterKind).toBe('HIDDEN_BOSS');
    expect(useGameStore.getState().activeExpeditionEvent?.eventId).toBe('HIDDEN_RIFT_SOVEREIGN');

    // Option A -> enters Rift Sovereign boss combat
    const challenge = useGameStore.getState().resolveExpeditionEvent('A', () => 0.5);
    expect(challenge.ok).toBe(true);
    if (!challenge.ok) return;
    expect(challenge.triggeredCombat?.isHiddenBoss).toBe(true);
    expect(useGameStore.getState().activeExpeditionEvent).toBeNull();

    // Force victory
    const bossCombat = useGameStore.getState().activeCombatState!;
    useGameStore.setState({
      activeCombatState: {
        ...bossCombat,
        status: 'VICTORY',
        units: bossCombat.units.map((u) =>
          u.side === 'ENEMY' ? { ...u, currentHp: 0, alive: false } : u,
        ),
      },
    });

    const victory = useGameStore.getState().resolveCombat(() => 0.99);
    expect(victory.ok).toBe(true);
    if (!victory.ok) return;

    // 100% Guaranteed Tier 4 Relic even on high rng (0.99)
    expect(victory.summary.droppedEquipment).not.toBeNull();
    expect(victory.summary.droppedEquipment?.tier).toBe(4);
    expect(victory.summary.gemsGained).toBeGreaterThanOrEqual(120);
    expect(victory.summary.gemsGained).toBeLessThanOrEqual(200);
    expect(victory.summary.expPerHero).toBe(
      Math.round(EXPEDITION_BY_ID.outer_outskirts.expPerHero * 2.2),
    );
    expect(useGameStore.getState().inventory?.[0].tier).toBe(4);
  });

  it('Wandering Forgemaster (2%) tempers best equipment by +35% [Tempered] on Option A and heals +100 Gems on Option B', () => {
    const sword = createEquipmentInstance('abyssal_reaver', () => 0.1); // ATK 24, SPD 2
    const hero = makeHero({
      id: 'forge_hero',
      currentHp: 50,
      morale: 40,
      equipment: { weapon: sword },
    });

    useGameStore.setState({
      activeRoster: [hero],
      parties: { 1: [hero.id], 2: [] },
      activePartyId: 1,
      resources: { gold: 150, gems: 100, pityCounter: 0 },
    });

    // Verify temperEquipmentItem pure calculation
    const previewTempered = temperEquipmentItem(sword);
    expect(previewTempered.isTempered).toBe(true);
    expect(previewTempered.name).toBe(`[Tempered] ${sword.name}`);
    expect(previewTempered.bonusAtk).toBe(Math.round(sword.bonusAtk * 1.35));
    expect(previewTempered.bonusSpd).toBe(Math.round(sword.bonusSpd * 1.35));

    // Roll 0.99 -> HIDDEN_NPC (Wandering Forgemaster)
    const started = useGameStore.getState().startExpedition('outer_outskirts', () => 0.99);
    expect(started.ok).toBe(true);
    if (!started.ok) return;
    expect(started.encounterKind).toBe('HIDDEN_NPC');

    // Option A: Temper best untempered equipment
    const resA = useGameStore.getState().resolveExpeditionEvent('A', () => 0.5);
    expect(resA.ok).toBe(true);
    const updatedWeapon = useGameStore.getState().activeRoster[0].equipment?.weapon;
    expect(updatedWeapon?.isTempered).toBe(true);
    expect(updatedWeapon?.name).toBe('[Tempered] Abyssal Reaver');
    expect(updatedWeapon?.bonusAtk).toBe(Math.round(sword.bonusAtk * 1.35));
    expect(findBestUntemperedEquipment(useGameStore.getState())).toBeNull();

    // Dismiss & test Option B (100% HP & 100% Morale + 100 Gems)
    useGameStore.getState().dismissExpeditionEvent();
    const started2 = useGameStore.getState().startExpedition('outer_outskirts', () => 0.99);
    expect(started2.ok).toBe(true);
    const resB = useGameStore.getState().resolveExpeditionEvent('B', () => 0.5);
    expect(resB.ok).toBe(true);
    expect(useGameStore.getState().resources.gems).toBe(200);
    expect(useGameStore.getState().activeRoster[0].morale).toBe(100);
  });

  it('maintains Zod saveCodec backward compatibility for legacy saves and round-trips Tier 4 Relic + activeExpeditionEvent', () => {
    const legacyRaw = {
      version: '1.5.0',
      mode: 'NORMAL' as const,
      dayCount: 5,
      resources: { gold: 250, gems: 120, pityCounter: 3 },
      highestFloorCleared: 3,
      dormFreeVoucher: false,
      activeRoster: [makeHero({ id: 'legacy_h1' })],
      partyIds: ['legacy_h1'],
      fallenRoster: [],
      activeCombatState: null,
      settings: { combatSpeed: 1 as const, soundEnabled: true },
    };

    const legacyDecoded = decodeSave(toBase64(JSON.stringify(legacyRaw)));
    expect(legacyDecoded.ok).toBe(true);
    if (!legacyDecoded.ok) return;
    expect(legacyDecoded.state.activeExpeditionEvent).toBeNull();

    const relic = temperEquipmentItem(createEquipmentInstance('relic_riftbreaker_blade', () => 0.1));
    const modernState: GameState = {
      ...legacyDecoded.state,
      inventory: [relic],
      activeExpeditionEvent: {
        id: 'evt_test_1',
        zoneId: 'outer_outskirts',
        eventId: 'HIDDEN_RIFT_SOVEREIGN',
        isAnomaly: true,
        title: 'Rift Sovereign — Penguasa Celah',
        description: 'Retakan dimensi terbuka!',
        portraitSlug: 'rift_sovereign',
        outcome: null,
      },
    };

    const encoded = encodeSave(modernState);
    const decoded = decodeSave(encoded);
    expect(decoded.ok).toBe(true);
    if (!decoded.ok) return;
    expect(decoded.state.inventory?.[0].tier).toBe(4);
    expect(decoded.state.inventory?.[0].isTempered).toBe(true);
    expect(decoded.state.activeExpeditionEvent?.eventId).toBe('HIDDEN_RIFT_SOVEREIGN');
  });

  it('triggers non-combat normal events and hidden anomaly events uniformly in Zona II (abandoned_armory)', () => {
    const hero = makeHero({ id: 'z2_hero', level: 12, currentHp: 350 });
    useGameStore.setState({
      highestFloorCleared: 5, // unlocks Zona II (abandoned_armory)
      resources: { gold: 500, gems: 100, pityCounter: 0 },
      activeRoster: [hero],
      parties: { 1: [hero.id], 2: [] },
      activePartyId: 1,
      activeCombatState: null,
      activeExpeditionEvent: null,
    });

    // 1) Normal non-combat event in Zona II (0.50 -> SHADOW_MERCHANT)
    const normalRes = useGameStore.getState().startExpedition('abandoned_armory', () => 0.5);
    expect(normalRes.ok).toBe(true);
    if (!normalRes.ok) return;
    expect(normalRes.encounterKind).toBe('EVENT');
    expect(normalRes.event?.zoneId).toBe('abandoned_armory');
    expect(normalRes.event?.eventId).toBe('SHADOW_MERCHANT');
    expect(useGameStore.getState().activeCombatState).toBeNull();
    expect(useGameStore.getState().activeExpeditionEvent?.eventId).toBe('SHADOW_MERCHANT');

    // Resolve and dismiss normal event
    expect(useGameStore.getState().resolveExpeditionEvent('B', () => 0.5).ok).toBe(true);
    useGameStore.getState().dismissExpeditionEvent();

    // 2) Hidden Boss event in Zona II (0.93 -> HIDDEN_RIFT_SOVEREIGN)
    const bossRes = useGameStore.getState().startExpedition('abandoned_armory', () => 0.93);
    expect(bossRes.ok).toBe(true);
    if (!bossRes.ok) return;
    expect(bossRes.encounterKind).toBe('HIDDEN_BOSS');
    expect(bossRes.event?.zoneId).toBe('abandoned_armory');
    expect(bossRes.event?.eventId).toBe('HIDDEN_RIFT_SOVEREIGN');
    expect(bossRes.event?.isAnomaly).toBe(true);
    expect(useGameStore.getState().activeCombatState).toBeNull();

    // Escape safely and dismiss
    expect(useGameStore.getState().resolveExpeditionEvent('B', () => 0.5).ok).toBe(true);
    useGameStore.getState().dismissExpeditionEvent();

    // 3) Hidden NPC event in Zona II (0.99 -> HIDDEN_WANDERING_FORGEMASTER)
    const npcRes = useGameStore.getState().startExpedition('abandoned_armory', () => 0.99);
    expect(npcRes.ok).toBe(true);
    if (!npcRes.ok) return;
    expect(npcRes.encounterKind).toBe('HIDDEN_NPC');
    expect(npcRes.event?.zoneId).toBe('abandoned_armory');
    expect(npcRes.event?.eventId).toBe('HIDDEN_WANDERING_FORGEMASTER');
    expect(npcRes.event?.isAnomaly).toBe(true);
    expect(useGameStore.getState().activeCombatState).toBeNull();
  });

  it('drops 1-2 Potions on Outer Ruins combat victory (25% chance) and grants Potions in supply/chest events', () => {
    const hero = makeHero({ id: 'pot_hero', currentHp: 300 });
    useGameStore.setState({
      activeRoster: [hero],
      parties: { 1: [hero.id], 2: [] },
      activePartyId: 1,
      potions: 3,
      inventory: [],
    });

    // 1) Outer Ruins combat victory with rng=0.1 (< 0.25) drops 1-2 Potions
    const startCombat = useGameStore.getState().startExpedition('outer_outskirts', () => 0.1);
    expect(startCombat.ok).toBe(true);
    const c = useGameStore.getState().activeCombatState!;
    useGameStore.setState({
      activeCombatState: {
        ...c,
        status: 'VICTORY',
        units: c.units.map((u) => (u.side === 'ENEMY' ? { ...u, currentHp: 0, alive: false } : u)),
      },
    });
    const res = useGameStore.getState().resolveCombat(() => 0.1);
    expect(res.ok).toBe(true);
    if (res.ok) {
      expect(res.summary.potionsGained).toBeGreaterThanOrEqual(1);
      expect(res.summary.potionsGained).toBeLessThanOrEqual(2);
      expect(useGameStore.getState().potions).toBe(3 + res.summary.potionsGained);
    }

    // 2) ABANDONED_CAMP Option B success grants 1-2 Potions
    const potionsBeforeEvent = useGameStore.getState().potions;
    // 0.60 lands in ABANDONED_CAMP [0.56, 0.65)
    const startCamp = useGameStore.getState().startExpedition('outer_outskirts', () => 0.6);
    expect(startCamp.ok).toBe(true);
    if (startCamp.ok) {
      expect(startCamp.event?.eventId).toBe('ABANDONED_CAMP');
    }
    const campRes = useGameStore.getState().resolveExpeditionEvent('B', () => 0.2);
    expect(campRes.ok).toBe(true);
    if (campRes.ok) {
      expect(campRes.outcome?.potionsDelta).toBeGreaterThanOrEqual(1);
      expect(campRes.outcome?.potionsDelta).toBeLessThanOrEqual(2);
      expect(useGameStore.getState().potions).toBe(
        potionsBeforeEvent + (campRes.outcome?.potionsDelta ?? 0),
      );
    }
  });
});
