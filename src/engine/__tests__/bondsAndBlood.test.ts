import { beforeEach, describe, expect, it } from 'vitest';
import { ARCHETYPE_BY_ID } from '../../data/archetypes';
import { useGameStore } from '../../store/useGameStore';
import { INITIAL_GAME_STATE, type EquipmentItem, type GameState, type Hero } from '../../types';
import { decodeSave, encodeSave } from '../../utils/saveCodec';
import { advanceToNextActor, initCombatState, stepCombat } from '../combatEngine';
import {
  SUDDEN_INCIDENT_CHANCE,
  getSuddenIncidentTriggerChance,
  maybeTriggerSuddenLobbyIncident,
  suspendSuddenInstigator,
} from '../lobbyDramaEngine';
import { simulateLobbyDuel } from '../lobbyDuel';
import {
  evaluateNewcomerRejectionChance,
  getFrictionStatModifiers,
  getPartyChemistryInfo,
  rollNewcomerRejection,
} from '../partyChemistry';
import {
  computeDormMoraleRecovery,
  computeHeroStats,
  isBarracksMourning,
} from '../stats';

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
    partyBondRuns: overrides.partyBondRuns ?? 0,
    frictionBattles: overrides.frictionBattles ?? 0,
    frictionRole: overrides.frictionRole ?? null,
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

function makeEpicWeapon(id = 'eq_epic_w'): EquipmentItem {
  return {
    id,
    templateId: 'abyssal_greatsword',
    name: 'Abyssal Greatsword',
    slot: 'WEAPON',
    tier: 3,
    bonusHp: 40,
    bonusAtk: 45,
    bonusDef: 10,
    bonusSpd: 3,
    effect: 'ARMOR_PIERCE_25',
    sellGold: 220,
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

describe('Update v1.3 ("Bonds & Blood") — 1. Insiden Mendadak & Real 1v1 Duel Engine', () => {
  it('simulateLobbyDuel: hero dengan stat/equip/pasif jauh lebih kuat menang melawan pemicu lemah', () => {
    const weakInstigator = makeHero({
      id: 'weak_inst',
      archetypeId: 'footman',
      name: 'Pemicu Lemah',
      rarity: 1,
      level: 1,
      morale: 20,
      traits: ['Egois'],
    });

    const strongTarget = makeHero({
      id: 'strong_targ',
      archetypeId: 'crimson_knight',
      name: 'Ksatria Awakened',
      rarity: 4,
      level: 15,
      morale: 90,
      traits: ['Loyal'],
      isAwakened: true,
      awakeningPassiveId: 'scarlet_reaper',
      equipment: { weapon: makeEpicWeapon() },
    });

    const result = simulateLobbyDuel(weakInstigator, strongTarget, {
      isLethal: true,
      rng: () => 0.5,
    });

    expect(result.winnerId).toBe(strongTarget.id);
    expect(result.loserId).toBe(weakInstigator.id);
    expect(result.loserDied).toBe(true);
    expect(result.instigatorFinalHp).toBe(0);
    expect(result.targetFinalHp).toBeGreaterThan(0);
    expect(result.chronicle.length).toBeGreaterThanOrEqual(3);
    expect(result.chronicle.length).toBeLessThanOrEqual(4);
  });

  it('simulateLobbyDuel non-lethal berhenti di <= 5 ronde atau <= 15% Max HP tanpa permadeath', () => {
    const h1 = makeHero({ id: 'h1', archetypeId: 'aegis_paladin', level: 8, morale: 30, traits: ['Nekat'] });
    const h2 = makeHero({ id: 'h2', archetypeId: 'iron_vanguard', level: 8, morale: 75, traits: ['Loyal'] });

    const result = simulateLobbyDuel(h1, h2, { isLethal: false, rng: () => 0.5 });

    expect(result.isLethal).toBe(false);
    expect(result.roundsPlayed).toBeLessThanOrEqual(5);
    expect(result.loserDied).toBe(false);
    expect(result.instigatorFinalHp).toBeGreaterThanOrEqual(1);
    expect(result.targetFinalHp).toBeGreaterThanOrEqual(1);
  });

  it('syarat pemicu Insiden Mendadak: hanya aktif jika ada Egois/Nekat <40 Morale atau siapa pun <25 Morale (peluang 12%)', () => {
    const calmA = makeHero({ id: 'a', morale: 60, traits: ['Loyal'] });
    const calmB = makeHero({ id: 'b', morale: 45, traits: ['Egois'] });
    expect(getSuddenIncidentTriggerChance([calmA, calmB])).toBe(0);

    const volatileLow = makeHero({ id: 'c', morale: 39, traits: ['Nekat'] });
    expect(getSuddenIncidentTriggerChance([calmA, volatileLow])).toBe(SUDDEN_INCIDENT_CHANCE);

    const panicHero = makeHero({ id: 'd', morale: 24, traits: ['Loyal'] });
    expect(getSuddenIncidentTriggerChance([calmA, panicHero])).toBe(SUDDEN_INCIDENT_CHANCE);
  });

  it('Varian B (Duel Maut Semalam, isLethal=true): hero kalah TEWAS PERMANEN, hapus dari party, equipment roll 30/70, pemenang -15 Morale', () => {
    const weakInst = makeHero({
      id: 'weak_inst',
      archetypeId: 'footman',
      name: 'Bram',
      rarity: 1,
      level: 1,
      morale: 20,
      traits: ['Egois'],
      equipment: { weapon: makeEpicWeapon('eq_saved') },
    });
    const strongTarg = makeHero({
      id: 'strong_targ',
      archetypeId: 'crimson_knight',
      name: 'Kael',
      rarity: 4,
      level: 15,
      morale: 85,
      traits: ['Loyal'],
    });

    const state: GameState = {
      ...INITIAL_GAME_STATE,
      dayCount: 4,
      activeRoster: [weakInst, strongTarg],
      parties: { 1: [weakInst.id, strongTarg.id], 2: [] },
      fallenRoster: [],
      inventory: [],
    };

    // rng: 0.05 (< 0.12 trigger), 0.0 (pick target), 0.1 (< 0.25 lethal duel), then 0.5 for duel & equipment (> 0.30 saved)
    const { nextState, event } = maybeTriggerSuddenLobbyIncident(
      state,
      seqRng([0.05, 0.0, 0.1, 0.5]),
    );

    expect(event).not.toBeNull();
    expect(event?.type).toBe('sudden_duel');
    expect(event?.isSudden).toBe(true);
    expect(nextState.fallenRoster.some((h) => h.id === weakInst.id && h.status === 'DEAD')).toBe(
      true,
    );
    expect(nextState.activeRoster.some((h) => h.id === weakInst.id)).toBe(false);
    expect(nextState.parties[1]).not.toContain(weakInst.id);
    // Equipment saved because rng=0.5 >= 0.30
    expect(nextState.inventory?.some((i) => i.id === 'eq_saved')).toBe(true);
    const survivor = nextState.activeRoster.find((h) => h.id === strongTarg.id)!;
    expect(survivor.morale).toBe(70); // 85 - 15
  });

  it('Varian A (Keributan Semalam): kedua hero selamat dengan sisa HP duel & -15 Morale, dan bisa Skors Pelaku 1 Hari', () => {
    const inst = makeHero({
      id: 'inst',
      archetypeId: 'aegis_paladin',
      name: 'Vorn',
      level: 5,
      morale: 35,
      traits: ['Nekat'],
    });
    const targ = makeHero({
      id: 'targ',
      archetypeId: 'iron_vanguard',
      name: 'Dara',
      level: 5,
      morale: 70,
      traits: ['Loyal'],
    });

    const state: GameState = {
      ...INITIAL_GAME_STATE,
      dayCount: 5,
      activeRoster: [inst, targ],
      parties: { 1: [inst.id, targ.id], 2: [] },
    };

    // rng: 0.05 (< 0.12 trigger), 0.0 (pick target), 0.5 (>= 0.25 non-lethal), 0.5 for duel
    const { nextState, event } = maybeTriggerSuddenLobbyIncident(
      state,
      seqRng([0.05, 0.0, 0.5, 0.5]),
    );

    expect(event?.type).toBe('sudden_brawl');
    expect(event?.canSuspendInstigator).toBe(true);
    expect(nextState.fallenRoster).toHaveLength(0);
    const afterInst = nextState.activeRoster.find((h) => h.id === inst.id)!;
    const afterTarg = nextState.activeRoster.find((h) => h.id === targ.id)!;
    expect(afterInst.morale).toBe(20);
    expect(afterTarg.morale).toBe(55);

    const suspended = suspendSuddenInstigator(nextState);
    expect(suspended.ok).toBe(true);
    expect(suspended.nextState.pendingLobbyEvent).toBeNull();
    expect(
      suspended.nextState.activeRoster.find((h) => h.id === inst.id)?.strikeUntilDay,
    ).toBe(6);
  });
});

describe('Update v1.3 ("Bonds & Blood") — 2. Sistem Party Chemistry (3 Tier + Amarah Saudara)', () => {
  beforeEach(() => {
    useGameStore.getState().resetGame();
  });

  it('memetakan 3 tier Party Chemistry (Kompak, Sejiwa, Sumpah Darah) dengan bonus tepat', () => {
    expect(getPartyChemistryInfo(0).tier).toBe('NONE');
    expect(getPartyChemistryInfo(2).tier).toBe('NONE');
    expect(getPartyChemistryInfo(3)).toMatchObject({
      tier: 'KOMPAK',
      label: 'Kompak',
      atkBonus: 0.05,
      defBonus: 0.05,
      spdBonus: 0,
    });
    expect(getPartyChemistryInfo(7)).toMatchObject({
      tier: 'SEJIWA',
      label: 'Sejiwa',
      atkBonus: 0.1,
      defBonus: 0.1,
      spdBonus: 0.05,
    });
    expect(getPartyChemistryInfo(12)).toMatchObject({
      tier: 'SUMPAH_DARAH',
      label: 'Sumpah Darah',
      atkBonus: 0.15,
      defBonus: 0.15,
      spdBonus: 0.1,
    });
  });

  it('buff ATK/DEF/SPD Party Chemistry aktif di combatEngine saat >= 2 hero hidup dan tidak aktif saat solo', () => {
    const bonded = makeHero({ id: 'bonded', archetypeId: 'footman', level: 8, partyBondRuns: 12 });
    const partner = makeHero({ id: 'partner', archetypeId: 'footman', level: 8, partyBondRuns: 12 });
    const plain = makeHero({ id: 'plain', archetypeId: 'footman', level: 8, partyBondRuns: 0 });
    const plainPartner = makeHero({ id: 'plain2', archetypeId: 'footman', level: 8, partyBondRuns: 0 });

    const stateBonded = initCombatState(1, [bonded, partner], true);
    const statePlain = initCombatState(1, [plain, plainPartner], true);

    // Force first hero to attack first enemy with identical rng
    for (const s of [stateBonded, statePlain]) {
      s.units[0].gauge = 100;
      for (let i = 1; i < s.units.length; i++) s.units[i].gauge = 0;
    }

    const afterBonded = stepCombat(stateBonded, seqRng([0.5, 0.99]));
    const afterPlain = stepCombat(statePlain, seqRng([0.5, 0.99]));

    const enemyHpBefore = statePlain.units.find((u) => u.side === 'ENEMY')!.currentHp;
    const dmgBonded =
      enemyHpBefore - afterBonded.units.find((u) => u.side === 'ENEMY')!.currentHp;
    const dmgPlain =
      enemyHpBefore - afterPlain.units.find((u) => u.side === 'ENEMY')!.currentHp;
    expect(dmgBonded).toBeGreaterThan(dmgPlain);

    // Verify SPD bonus (+10% for Sumpah Darah) fills gauge faster than plain
    const speedState = initCombatState(1, [bonded, plain], true);
    for (const u of speedState.units) u.gauge = 0;
    const firstActor = advanceToNextActor(speedState);
    expect(firstActor?.id).toBe('bonded');
  });

  it('Amarah Saudara: saat 1 rekan Sumpah Darah gugur, rekan Sumpah Darah lain dapat +20% ATK & Morale 100 + combat log', () => {
    const bro1 = makeHero({ id: 'bro1', name: 'Alden', archetypeId: 'footman', level: 5, morale: 40, partyBondRuns: 12 });
    const bro2 = makeHero({ id: 'bro2', name: 'Boran', archetypeId: 'footman', level: 5, morale: 40, partyBondRuns: 12 });

    const state = initCombatState(1, [bro1, bro2], true);
    const u1 = state.units.find((u) => u.id === 'bro1')!;
    const u2 = state.units.find((u) => u.id === 'bro2')!;
    u1.currentHp = 1; // will die on next enemy hit
    u1.gauge = 0;
    u2.gauge = 0;
    const enemy = state.units.find((u) => u.side === 'ENEMY')!;
    enemy.gauge = 100;
    enemy.atk = 200;

    // rng: pickWeightedAlly -> 0.0 (picks u1), variance 0.5, crit 0.99, awakening 0.99
    const afterDeath = stepCombat(state, seqRng([0.0, 0.5, 0.99, 0.99]));
    const afterBro1 = afterDeath.units.find((u) => u.id === 'bro1')!;
    const afterBro2 = afterDeath.units.find((u) => u.id === 'bro2')!;

    expect(afterBro1.alive).toBe(false);
    expect(afterBro2.alive).toBe(true);
    expect(afterBro2.amarahSaudaraActive).toBe(true);
    expect(afterBro2.morale).toBe(100);
    expect(afterDeath.logs.some((l) => l.text.includes('AMARAH SAUDARA'))).toBe(true);
  });

  it('partyBondRuns naik +1 saat selamat bersama rekan di battle dan reset ke 0 saat keluar/pindah party', () => {
    const h1 = makeHero({ id: 'h1', partyBondRuns: 2 });
    const h2 = makeHero({ id: 'h2', partyBondRuns: 2 });

    useGameStore.setState({
      activeRoster: [h1, h2],
      parties: { 1: ['h1', 'h2'], 2: [] },
      activePartyId: 1,
    });

    const startRes = useGameStore.getState().startFloor(1);
    expect(startRes.ok).toBe(true);

    // Mark combat as VICTORY with both alive
    const combat = useGameStore.getState().activeCombatState!;
    useGameStore.setState({
      activeCombatState: {
        ...combat,
        status: 'VICTORY',
      },
    });

    const resolveRes = useGameStore.getState().resolveCombat(() => 0.99);
    expect(resolveRes.ok).toBe(true);
    expect(useGameStore.getState().activeRoster.find((h) => h.id === 'h1')?.partyBondRuns).toBe(3);
    expect(useGameStore.getState().activeRoster.find((h) => h.id === 'h2')?.partyBondRuns).toBe(3);

    // Remove h1 to bench -> reset to 0
    useGameStore.getState().removeFromParty('h1');
    expect(useGameStore.getState().activeRoster.find((h) => h.id === 'h1')?.partyBondRuns).toBe(0);

    // Move h2 to Party 2 -> reset to 0
    useGameStore.getState().assignToParty('h2', 2, () => 0.99);
    expect(useGameStore.getState().activeRoster.find((h) => h.id === 'h2')?.partyBondRuns).toBe(0);
  });
});

describe('Update v1.3 ("Bonds & Blood") — 3. Penolakan Anggota Baru & Debuff Friksi', () => {
  beforeEach(() => {
    useGameStore.getState().resetGame();
  });

  it('peluang penolakan dasar 25% dan naik jadi 50% jika ada Veteran Egois atau rarity hero baru lebih rendah', () => {
    const vet1 = makeHero({ id: 'v1', rarity: 2, traits: ['Loyal'], partyBondRuns: 5 });
    const vet2 = makeHero({ id: 'v2', rarity: 2, traits: ['Tabah'], partyBondRuns: 4 });
    const newcomerSameStar = makeHero({ id: 'n1', rarity: 2, partyBondRuns: 0 });
    const newcomerLowStar = makeHero({ id: 'n2', rarity: 1, partyBondRuns: 0 });

    expect(evaluateNewcomerRejectionChance(newcomerSameStar, [vet1, vet2]).chance).toBe(0.25);
    expect(evaluateNewcomerRejectionChance(newcomerLowStar, [vet1, vet2]).chance).toBe(0.5);

    const vetEgois = makeHero({ id: 'v3', rarity: 2, traits: ['Egois'], partyBondRuns: 3 });
    expect(evaluateNewcomerRejectionChance(newcomerSameStar, [vet1, vetEgois]).chance).toBe(0.5);

    // Only 1 veteran -> no rejection
    expect(evaluateNewcomerRejectionChance(newcomerLowStar, [vet1]).chance).toBe(0);

    // Roll triggers when rng < chance
    const rej = rollNewcomerRejection(newcomerSameStar, [vet1, vet2], 1, () => 0.1);
    expect(rej).not.toBeNull();
    expect(rej?.targetPartyId).toBe(1);
  });

  it('Paksa Masuk menerapkan Friksi (3 Battle) ke rejected & rejector (-10 Morale), penalti aktif di combat, dan hilang +15 Morale setelah 3 battle', () => {
    const vet1 = makeHero({ id: 'v1', name: 'Veteran A', rarity: 2, morale: 70, traits: ['Egois'], partyBondRuns: 5 });
    const vet2 = makeHero({ id: 'v2', name: 'Veteran B', rarity: 2, morale: 70, traits: ['Loyal'], partyBondRuns: 4 });
    const newcomer = makeHero({ id: 'n1', name: 'Rookie', rarity: 1, morale: 75, traits: ['Loyal'], partyBondRuns: 0 });

    useGameStore.setState({
      activeRoster: [vet1, vet2, newcomer],
      parties: { 1: ['v1', 'v2'], 2: [] },
      activePartyId: 1,
    });

    // Trigger rejection with rng = 0.1 (< 0.5)
    const tryRes = useGameStore.getState().assignToParty('n1', 1, () => 0.1);
    expect(tryRes.ok).toBe(false);
    expect(tryRes.rejection?.rejectorId).toBe('v1');
    expect(tryRes.rejection?.newcomerId).toBe('n1');
    // Still not in party until forced
    expect(useGameStore.getState().parties[1]).not.toContain('n1');

    // Force assign (Otoritas Master)
    const forceRes = useGameStore.getState().forceAssignToParty('n1', 1, 'v1');
    expect(forceRes.ok).toBe(true);
    expect(useGameStore.getState().parties[1]).toContain('n1');

    const afterNewcomer = useGameStore.getState().activeRoster.find((h) => h.id === 'n1')!;
    const afterVet1 = useGameStore.getState().activeRoster.find((h) => h.id === 'v1')!;
    expect(afterNewcomer.frictionBattles).toBe(3);
    expect(afterNewcomer.frictionRole).toBe('rejected');
    expect(afterVet1.frictionBattles).toBe(3);
    expect(afterVet1.frictionRole).toBe('rejector');
    expect(afterVet1.morale).toBe(60); // 70 - 10

    // Verify stat modifiers helper & combatEngine impact
    expect(getFrictionStatModifiers(afterNewcomer)).toEqual({ atkMult: 0.85, defMult: 0.85 });
    expect(getFrictionStatModifiers(afterVet1)).toEqual({ atkMult: 0.9, defMult: 1 });

    // Complete 3 battles together -> friction drops 3 -> 2 -> 1 -> 0 (+15 Morale)
    for (let b = 1; b <= 3; b++) {
      useGameStore.setState({ pendingLobbyEvent: null });
      const started = useGameStore.getState().startFloor(1);
      expect(started.ok).toBe(true);
      const combat = useGameStore.getState().activeCombatState!;
      // Set morale to 60 right before VICTORY so +10 victory + 15 trust = 85 on battle 3
      const units = combat.units.map((u) => (u.side === 'ALLY' ? { ...u, morale: 60 } : u));
      useGameStore.setState({
        activeCombatState: { ...combat, units, status: 'VICTORY' },
      });
      useGameStore.getState().resolveCombat(() => 0.99);

      const nState = useGameStore.getState().activeRoster.find((h) => h.id === 'n1')!;
      const vState = useGameStore.getState().activeRoster.find((h) => h.id === 'v1')!;
      expect(nState.frictionBattles).toBe(3 - b);
      expect(vState.frictionBattles).toBe(3 - b);
      if (b === 3) {
        expect(nState.frictionRole).toBeNull();
        expect(vState.frictionRole).toBeNull();
        expect(nState.morale).toBe(85); // 60 + 10 (victory) + 15 (Mulai Saling Percaya)
        expect(vState.morale).toBe(85);
      }
    }
  });

  it('saveCodec round-trip menyimpan partyBondRuns, friction, dan pendingLobbyEvent sudden_brawl dengan aman', () => {
    const hero = makeHero({
      id: 'h_save',
      partyBondRuns: 9,
      frictionBattles: 2,
      frictionRole: 'rejected',
    });
    const state: GameState = {
      ...INITIAL_GAME_STATE,
      dayCount: 6,
      activeRoster: [hero],
      parties: { 1: ['h_save'], 2: [] },
      pendingLobbyEvent: {
        id: 'drama_sudden_1',
        type: 'sudden_brawl',
        day: 6,
        instigatorId: 'h_save',
        affectedHeroIds: ['h_save'],
        title: 'Keributan Semalam di Lobi!',
        description: 'Insiden mendadak.',
        isSudden: true,
        duelChronicle: ['Baris 1', 'Baris 2', 'Baris 3'],
        canSuspendInstigator: true,
        outcome: {
          option: 1,
          title: 'Keributan Semalam Usai',
          description: 'Selesai.',
        },
      },
    };

    const encoded = encodeSave(state);
    const decoded = decodeSave(encoded);
    expect(decoded.ok).toBe(true);
    if (decoded.ok) {
      expect(decoded.state.activeRoster[0].partyBondRuns).toBe(9);
      expect(decoded.state.activeRoster[0].frictionBattles).toBe(2);
      expect(decoded.state.activeRoster[0].frictionRole).toBe('rejected');
      expect(decoded.state.pendingLobbyEvent?.type).toBe('sudden_brawl');
      expect(decoded.state.pendingLobbyEvent?.duelChronicle).toHaveLength(3);
    }
  });
});

describe('Rebalance Pemulihan Morale Dorm (Trait & Kondisi)', () => {
  beforeEach(() => {
    useGameStore.getState().resetGame();
  });

  it('menghitung base pemulihan Morale sesuai Trait (Loyal +26, Standar +18, Penakut +12, Egois/Nekat +10)', () => {
    const loyal = makeHero({ id: 'l', traits: ['Loyal'], morale: 50 });
    const standard = makeHero({ id: 's', traits: ['Jenius'], morale: 50 });
    const coward = makeHero({ id: 'c', traits: ['Penakut'], morale: 50 });
    const egois = makeHero({ id: 'e', traits: ['Egois'], morale: 50 });
    const nekat = makeHero({ id: 'n', traits: ['Nekat'], morale: 50 });

    const rLoyal = computeDormMoraleRecovery(loyal, loyal.currentHp, false);
    const rStd = computeDormMoraleRecovery(standard, standard.currentHp, false);
    const rCoward = computeDormMoraleRecovery(coward, coward.currentHp, false);
    const rEgois = computeDormMoraleRecovery(egois, egois.currentHp, false);
    const rNekat = computeDormMoraleRecovery(nekat, nekat.currentHp, false);

    expect(rLoyal.finalRecovery).toBe(26);
    expect(rLoyal.reasons).toContain('Loyal');
    expect(rStd.finalRecovery).toBe(18);
    expect(rCoward.finalRecovery).toBe(12);
    expect(rCoward.reasons).toContain('Penakut');
    expect(rEgois.finalRecovery).toBe(10);
    expect(rEgois.reasons).toContain('Egois');
    expect(rNekat.finalRecovery).toBe(10);
    expect(rNekat.reasons).toContain('Nekat');
  });

  it('menerapkan modifier Berduka (x0.5 floor), Friksi / Luka Berat (-5), Sejiwa (+5), min +5, dan clamp 100', () => {
    const fallenToday = makeHero({
      id: 'dead1',
      status: 'DEAD',
      currentHp: 0,
      deathInfo: { floor: 3, killedBy: 'Goblin', day: 5 },
    });
    expect(isBarracksMourning([fallenToday], 5)).toBe(true);
    expect(isBarracksMourning([fallenToday], 6)).toBe(true);
    expect(isBarracksMourning([fallenToday], 7)).toBe(false);

    // Loyal (26) + Berduka (x0.5) = 13
    const loyal = makeHero({ id: 'l1', traits: ['Loyal'], morale: 50 });
    const recMourning = computeDormMoraleRecovery(loyal, loyal.currentHp, true);
    expect(recMourning.finalRecovery).toBe(13);
    expect(recMourning.reasons).toContain('Berduka');

    // Egois (10) + Friksi (-5) + Berduka (x0.5 -> 2) -> clamped to minimum +5
    const egoisFriction = makeHero({
      id: 'e1',
      traits: ['Egois'],
      morale: 40,
      frictionBattles: 2,
      frictionRole: 'rejected',
    });
    const recMin = computeDormMoraleRecovery(egoisFriction, egoisFriction.currentHp, true);
    expect(recMin.finalRecovery).toBe(5);
    expect(recMin.reasons).toEqual(expect.arrayContaining(['Egois', 'Friksi', 'Berduka']));

    // Standar (18) + Sejiwa (+5) = 23, clamped to 100 when morale 90
    const sejiwa = makeHero({
      id: 'sj1',
      traits: ['Jenius'],
      morale: 90,
      partyBondRuns: 7,
    });
    const recSejiwa = computeDormMoraleRecovery(sejiwa, sejiwa.currentHp, false);
    expect(recSejiwa.finalRecovery).toBe(23);
    expect(recSejiwa.afterMorale).toBe(100);
    expect(recSejiwa.actualGain).toBe(10);
    expect(recSejiwa.reasons).toContain('Sejiwa');
  });

  it('restAtDorm di useGameStore memulihkan HP 100% dan Morale sesuai Trait/Friksi/Berduka serta mengembalikan ringkasan', () => {
    const egoisHero = makeHero({
      id: 'ego1',
      name: 'Vorn',
      traits: ['Egois'],
      morale: 40,
      frictionBattles: 3,
      frictionRole: 'rejector',
    });
    const loyalHero = makeHero({
      id: 'loy1',
      name: 'Alya',
      traits: ['Loyal'],
      morale: 40,
      partyBondRuns: 8,
    });
    const fallenYesterday = makeHero({
      id: 'dead_y',
      status: 'DEAD',
      currentHp: 0,
      deathInfo: { floor: 2, killedBy: 'Orc', day: 4 },
    });

    useGameStore.setState({
      dayCount: 5,
      resources: { gold: 500, gems: 0, pityCounter: 0 },
      activeRoster: [egoisHero, loyalHero],
      fallenRoster: [fallenYesterday],
      parties: { 1: ['ego1', 'loy1'], 2: [] },
    });

    const res = useGameStore.getState().restAtDorm();
    expect(res.ok).toBe(true);
    if (res.ok) {
      expect(res.isMourning).toBe(true);
      // Egois (10) - Friksi (5) = 5; x0.5 = 2 -> min 5 => 45
      const afterEgois = useGameStore.getState().activeRoster.find((h) => h.id === 'ego1')!;
      expect(afterEgois.morale).toBe(45);
      // Loyal (26) + Sejiwa (5) = 31; x0.5 = 15 => 55
      const afterLoyal = useGameStore.getState().activeRoster.find((h) => h.id === 'loy1')!;
      expect(afterLoyal.morale).toBe(55);
      expect(res.recoveries.find((r) => r.heroId === 'ego1')?.reasons).toEqual(
        expect.arrayContaining(['Egois', 'Friksi', 'Berduka']),
      );
      expect(res.recoveries.find((r) => r.heroId === 'loy1')?.reasons).toEqual(
        expect.arrayContaining(['Loyal', 'Sejiwa', 'Berduka']),
      );
    }
  });
});
