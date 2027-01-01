import { ARCHETYPE_BY_ID } from '../src/data/archetypes';
import { FLOOR_BY_NUMBER } from '../src/data/floors';
import {
  initCombatState,
  issueMasterCommand,
  stepCombat,
} from '../src/engine/combatEngine';
import {
  MAX_ROSTER_SIZE,
  SUMMON_COST_1X,
  SUMMON_COST_5X,
  canEmergencyRecruit,
  emergencyRecruit,
  summonHeroes,
} from '../src/engine/gachaEngine';
import {
  MAX_LEVEL,
  applyExpToHero,
  canUseDorm,
  computeHeroStats,
  expToNextLevel,
  floorExpPerHero,
  getDormCost,
  getTraitStatMult,
} from '../src/engine/stats';
import { synthesizeHeroes } from '../src/engine/synthesis';
import {
  INITIAL_GAME_STATE,
  type ActiveCombatState,
  type GameState,
  type Hero,
} from '../src/types';

const TOTAL_RUNS = 500;
const MAX_DAYS = 60;
const MAX_COMBAT_STEPS = 2000;

function createSeededRng(seed: number): () => number {
  let s = seed >>> 0;
  return () => {
    s = (s + 0x6d2b79f5) >>> 0;
    let t = Math.imul(s ^ (s >>> 15), 1 | s);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function createInitialState(): GameState {
  return {
    ...INITIAL_GAME_STATE,
    resources: { ...INITIAL_GAME_STATE.resources },
    activeRoster: [],
    partyIds: [],
    fallenRoster: [],
    activeCombatState: null,
    proceduralTraits: {},
    settings: { ...INITIAL_GAME_STATE.settings },
  };
}

function heroScore(hero: Hero): number {
  const moraleBonus = hero.morale >= 80 ? 25 : hero.morale >= 40 ? 10 : -40;
  const traitBonus = hero.traits.includes('Jenius') ? 15 : 0;
  return (
    hero.rarity * 1000 +
    hero.level * 60 +
    hero.synthBonusHp +
    hero.synthBonusAtk * 2 +
    moraleBonus +
    traitBonus
  );
}

function selectBestParty(roster: Hero[]): string[] {
  const alive = roster.filter((h) => h.status === 'ALIVE');
  if (alive.length <= 4) return alive.map((h) => h.id);

  const selected: Hero[] = [];
  const used = new Set<string>();

  const pickBestByRole = (role: Hero['role']) => {
    const candidates = alive
      .filter((h) => h.role === role && !used.has(h.id))
      .sort((a, b) => heroScore(b) - heroScore(a));
    if (candidates.length > 0) {
      selected.push(candidates[0]);
      used.add(candidates[0].id);
    }
  };

  // Prioritize at least 1 Tank and 1 Healer if available
  pickBestByRole('TANK');
  pickBestByRole('HEALER');

  const remaining = alive
    .filter((h) => !used.has(h.id))
    .sort((a, b) => heroScore(b) - heroScore(a));

  for (const hero of remaining) {
    if (selected.length >= 4) break;
    selected.push(hero);
    used.add(hero.id);
  }

  return selected.map((h) => h.id);
}

function getPartyHeroes(state: GameState): Hero[] {
  const byId = new Map(state.activeRoster.map((h) => [h.id, h]));
  return state.partyIds
    .map((id) => byId.get(id))
    .filter((h): h is Hero => Boolean(h && h.status === 'ALIVE'));
}

function restAtDorm(state: GameState): GameState {
  if (!canUseDorm(state.activeRoster)) return state;
  const usedVoucher = state.dormFreeVoucher;
  const cost = getDormCost(state.activeRoster, usedVoucher);
  if (state.resources.gold < cost) return state;

  const restoredRoster = state.activeRoster.map((hero) => {
    if (hero.status !== 'ALIVE') return hero;
    const arch = ARCHETYPE_BY_ID[hero.archetypeId];
    const maxHp = arch ? computeHeroStats(hero, arch).maxHp : hero.currentHp;
    return {
      ...hero,
      currentHp: maxHp,
      morale: Math.min(100, hero.morale + 20),
    };
  });

  return {
    ...state,
    resources: {
      ...state.resources,
      gold: state.resources.gold - cost,
    },
    dormFreeVoucher: usedVoucher ? false : state.dormFreeVoucher,
    activeRoster: restoredRoster,
  };
}

function trainHero(state: GameState, heroId: string): GameState | null {
  const hero = state.activeRoster.find((h) => h.id === heroId && h.status === 'ALIVE');
  if (!hero || hero.level >= MAX_LEVEL[hero.rarity]) return null;
  const goldCost = 50 * hero.level;
  if (state.resources.gold < goldCost) return null;

  const expMult = getTraitStatMult(hero.traits, 'EXP', ['PASSIVE'], state.proceduralTraits);
  const expGained = Math.floor(expToNextLevel(hero.level) * 0.4 * expMult);
  let updated = applyExpToHero(hero, expGained);

  const arch = ARCHETYPE_BY_ID[updated.archetypeId];
  if (arch) {
    const { maxHp } = computeHeroStats(updated, arch);
    updated = { ...updated, currentHp: Math.min(maxHp, updated.currentHp) };
  }

  return {
    ...state,
    dayCount: state.dayCount + 1,
    resources: {
      ...state.resources,
      gold: state.resources.gold - goldCost,
    },
    activeRoster: state.activeRoster.map((h) => (h.id === heroId ? updated : h)),
  };
}

function tryPromoteOrSynthesize(
  state: GameState,
  needLevels: boolean,
  freeSlotPressure: boolean,
): { state: GameState; didSynth: boolean } {
  const party = getPartyHeroes(state);
  if (party.length === 0) return { state, didSynth: false };

  const partySet = new Set(state.partyIds);
  const fodders = state.activeRoster
    .filter((h) => h.status === 'ALIVE' && !partySet.has(h.id))
    .sort((a, b) => a.rarity - b.rarity || a.level - b.level);

  if (fodders.length === 0) return { state, didSynth: false };

  const avgMorale = party.reduce((sum, h) => sum + h.morale, 0) / party.length;
  if (avgMorale < 55 && !freeSlotPressure) return { state, didSynth: false };

  // 1. Prioritize Promotion for any party hero at MAX_LEVEL with 2+ same-star fodders
  for (const main of [...party].sort((a, b) => b.rarity - a.rarity)) {
    if (main.level >= MAX_LEVEL[main.rarity] && main.rarity < 4) {
      const sameStar = fodders.filter((f) => f.rarity === main.rarity);
      const cost = 80 * main.rarity;
      if (sameStar.length >= 2 && state.resources.gold >= cost) {
        const res = synthesizeHeroes(
          state,
          main.id,
          sameStar.slice(0, 2).map((f) => f.id),
        );
        if (res.ok) return { state: res.nextState, didSynth: true };
      }
    }
  }

  // 2. Level-up Synthesis if underleveled or roster needs free slots for 5x Summon
  if (!needLevels && !freeSlotPressure) return { state, didSynth: false };

  // Keep a small reserve if not under slot pressure, or feed low-rarity fodders
  const expendable = fodders.filter((f) => f.rarity <= 2);
  if (expendable.length === 0) return { state, didSynth: false };

  const targetMain = [...party]
    .filter((h) => h.level < MAX_LEVEL[h.rarity])
    .sort((a, b) => a.level - b.level || b.rarity - a.rarity)[0];

  if (!targetMain) return { state, didSynth: false };

  const goldCost = 80 * targetMain.rarity;
  if (state.resources.gold < goldCost) return { state, didSynth: false };

  const maxFodderCount = avgMorale >= 70 ? 3 : avgMorale >= 60 ? 2 : 1;
  const chosen = expendable.slice(0, maxFodderCount).map((f) => f.id);
  if (chosen.length === 0) return { state, didSynth: false };

  const res = synthesizeHeroes(state, targetMain.id, chosen);
  if (res.ok) return { state: res.nextState, didSynth: true };

  return { state, didSynth: false };
}

function runCombatFloor(
  state: GameState,
  floor: number,
  rng: () => number,
  deathsByFloor: number[],
): GameState {
  const party = getPartyHeroes(state);
  if (party.length === 0) return state;

  const isFirstClear = floor > state.highestFloorCleared;
  const nextDay = state.dayCount + 1;
  let combat: ActiveCombatState = initCombatState(floor, party, isFirstClear);

  let steps = 0;
  while (combat.status === 'ONGOING' && steps < MAX_COMBAT_STEPS) {
    steps += 1;

    const allies = combat.units.filter((u) => u.side === 'ALLY');
    const livingAllies = allies.filter((u) => u.alive);
    const deadAllies = allies.length - livingAllies.length;
    const livingEnemies = combat.units.filter((u) => u.side === 'ENEMY' && u.alive);

    // Master Command 1: Retreat if 2+ heroes fell (0 CP, immune to cooldown)
    if (deadAllies >= 2 && livingAllies.length > 0) {
      const cmd = issueMasterCommand(combat, { type: 'RETREAT' }, rng, state.proceduralTraits);
      if (cmd.ok) {
        combat = cmd.state;
        break;
      }
    }

    // Other Master Commands (respect cooldown)
    if (combat.commandCooldownActionsLeft === 0 && livingAllies.length > 0 && livingEnemies.length > 0) {
      let commandIssued = false;

      // Lempar Potion if any living hero < 40% HP and CP >= 2
      if (combat.cp >= 2) {
        const criticalAlly = [...livingAllies]
          .filter((a) => a.currentHp / a.maxHp < 0.4)
          .sort((a, b) => a.currentHp / a.maxHp - b.currentHp / b.maxHp)[0];
        if (criticalAlly) {
          const cmd = issueMasterCommand(
            combat,
            { type: 'POTION', targetId: criticalAlly.id },
            rng,
            state.proceduralTraits,
          );
          if (cmd.ok) {
            combat = cmd.state;
            commandIssued = true;
          }
        }
      }

      // Formasi Bertahan during Boss fight
      if (!commandIssued && combat.cp >= 1 && combat.defendActionsLeft === 0) {
        const isBossFight = livingEnemies.some((e) => e.role === 'BOSS');
        if (isBossFight) {
          const cmd = issueMasterCommand(combat, { type: 'DEFEND' }, rng, state.proceduralTraits);
          if (cmd.ok) {
            combat = cmd.state;
            commandIssued = true;
          }
        }
      }

      // Fokus Serang on Enemy Healer or Boss
      if (!commandIssued && combat.cp >= 1 && combat.focusActionsLeft === 0) {
        const priorityTarget =
          livingEnemies.find((e) => e.enemyMechanic === 'ENEMY_HEAL') ??
          livingEnemies.find((e) => e.role === 'BOSS');
        if (priorityTarget) {
          const cmd = issueMasterCommand(
            combat,
            { type: 'FOCUS', targetId: priorityTarget.id },
            rng,
            state.proceduralTraits,
          );
          if (cmd.ok) {
            combat = cmd.state;
          }
        }
      }
    }

    if (combat.status === 'ONGOING') {
      combat = stepCombat(combat, rng, state.proceduralTraits);
    }
  }

  // Resolve combat (mirrors useGameStore.resolveCombat)
  const floorDef = FLOOR_BY_NUMBER[floor];
  const isVictory = combat.status === 'VICTORY';
  const goldGained = isVictory
    ? isFirstClear
      ? floorDef.firstClearGold
      : Math.floor(floorDef.firstClearGold * 0.3)
    : 0;
  const gemsGained = isVictory && isFirstClear ? floorDef.firstClearGems : 0;
  const baseExp = isVictory ? floorExpPerHero(floor, isFirstClear) : 0;

  const allyUnitMap = new Map(
    combat.units.filter((u) => u.side === 'ALLY').map((u) => [u.id, u]),
  );

  const nextActiveRoster: Hero[] = [];
  const newlyFallen: Hero[] = [];

  for (const hero of state.activeRoster) {
    const unit = allyUnitMap.get(hero.id);
    if (!unit) {
      nextActiveRoster.push(hero);
      continue;
    }

    if (!unit.alive || unit.currentHp <= 0) {
      deathsByFloor[floor] += 1;
      newlyFallen.push({
        ...hero,
        currentHp: 0,
        morale: 0,
        status: 'DEAD',
        deathInfo: {
          floor,
          killedBy: `Musuh Lantai ${floor}`,
          day: nextDay,
        },
      });
      continue;
    }

    let updated: Hero = {
      ...hero,
      currentHp: unit.currentHp,
      morale: isVictory ? Math.min(100, unit.morale + 10) : unit.morale,
    };

    if (isVictory && baseExp > 0) {
      const expMult = getTraitStatMult(
        updated.traits,
        'EXP',
        ['PASSIVE'],
        state.proceduralTraits,
      );
      updated = applyExpToHero(updated, Math.floor(baseExp * expMult));
      const arch = ARCHETYPE_BY_ID[updated.archetypeId];
      if (arch) {
        const { maxHp } = computeHeroStats(updated, arch);
        updated = { ...updated, currentHp: Math.min(maxHp, updated.currentHp) };
      }
    }

    nextActiveRoster.push(updated);
  }

  const fallenIdSet = new Set(newlyFallen.map((h) => h.id));
  const nextPartyIds = state.partyIds.filter((id) => !fallenIdSet.has(id));
  const nextHighestFloor = isVictory
    ? Math.max(state.highestFloorCleared, floor)
    : state.highestFloorCleared;
  const voucherGranted = isVictory && isFirstClear && floor === 5;

  return {
    ...state,
    dayCount: nextDay,
    resources: {
      ...state.resources,
      gold: state.resources.gold + goldGained,
      gems: state.resources.gems + gemsGained,
    },
    highestFloorCleared: nextHighestFloor,
    dormFreeVoucher: state.dormFreeVoucher || voucherGranted,
    activeRoster: nextActiveRoster,
    partyIds: nextPartyIds,
    fallenRoster: [...state.fallenRoster, ...newlyFallen],
    activeCombatState: null,
  };
}

interface RunResult {
  clearedF10: boolean;
  highestFloor: number;
  dayCount: number;
  fallenCount: number;
  usedEmergencyRecruit: boolean;
  stuckTimeout: boolean;
}

function simulateRun(rng: () => number, deathsByFloor: number[]): RunResult {
  let state = createInitialState();
  let usedEmergencyRecruit = false;

  while (state.highestFloorCleared < 10 && state.dayCount < MAX_DAYS) {
    // 1. Summon / Emergency Recruit
    let summonGuard = 0;
    while (summonGuard < 10) {
      summonGuard += 1;
      const freeSlots = MAX_ROSTER_SIZE - state.activeRoster.length;

      if (state.resources.gems >= SUMMON_COST_5X) {
        if (freeSlots >= 5) {
          const res = summonHeroes(state, 5, rng);
          if (res.ok) {
            state = res.nextState;
            continue;
          }
        } else {
          // Try freeing slots via synthesis before 5x summon
          state = { ...state, partyIds: selectBestParty(state.activeRoster) };
          const synth = tryPromoteOrSynthesize(state, false, true);
          if (synth.didSynth) {
            state = synth.state;
            continue;
          }
        }
      }

      if (state.activeRoster.length < 4 && state.resources.gems >= SUMMON_COST_1X && freeSlots >= 1) {
        const res = summonHeroes(state, 1, rng);
        if (res.ok) {
          state = res.nextState;
          continue;
        }
      }

      break;
    }

    if (canEmergencyRecruit(state)) {
      const res = emergencyRecruit(state, rng);
      if (res.ok) {
        state = res.nextState;
        usedEmergencyRecruit = true;
        if (state.dayCount >= MAX_DAYS) break;
      }
    }

    if (state.activeRoster.length === 0) break;

    // 2. Assemble best 4-hero party
    state = { ...state, partyIds: selectBestParty(state.activeRoster) };

    // 3. Dorm check (if any party hero injured or avg party morale < 65)
    const checkAndRest = (s: GameState): GameState => {
      const party = getPartyHeroes(s);
      if (party.length === 0) return s;
      const hasInjured = party.some((h) => {
        const arch = ARCHETYPE_BY_ID[h.archetypeId];
        return arch ? h.currentHp < computeHeroStats(h, arch).maxHp : false;
      });
      const avgMorale = party.reduce((sum, h) => sum + h.morale, 0) / party.length;
      if (hasInjured || avgMorale < 65) {
        return restAtDorm(s);
      }
      return s;
    };

    state = checkAndRest(state);

    // 4. Evaluate readiness for next floor
    const nextFloor = state.highestFloorCleared + 1;
    const floorDef = FLOOR_BY_NUMBER[nextFloor];
    const targetLevel = Math.max(1, floorDef.recLevel[0] - 1);

    // Synthesis / Promotion (+0 day, up to 3 times per day)
    for (let i = 0; i < 3; i++) {
      const party = getPartyHeroes(state);
      const avgLv = party.reduce((sum, h) => sum + h.level, 0) / Math.max(1, party.length);
      const synth = tryPromoteOrSynthesize(state, avgLv < targetLevel, false);
      if (!synth.didSynth) break;
      state = synth.state;
      state = { ...state, partyIds: selectBestParty(state.activeRoster) };
    }

    // Re-check Dorm if synthesis lowered morale below 65
    state = checkAndRest(state);

    const party = getPartyHeroes(state);
    const avgLevel = party.reduce((sum, h) => sum + h.level, 0) / Math.max(1, party.length);
    const trainableParty = party
      .filter((h) => h.level < MAX_LEVEL[h.rarity])
      .sort((a, b) => a.level - b.level || b.rarity - a.rarity);

    // 5. Choose +1 Day action: Training, Safe Re-run, or Push Next Floor
    if (avgLevel < targetLevel && trainableParty.length > 0) {
      const lowestHero = trainableParty[0];
      const trainCost = 50 * lowestHero.level;
      const dormReserve = state.dormFreeVoucher ? 0 : 110;

      if (state.resources.gold >= trainCost + dormReserve) {
        const trained = trainHero(state, lowestHero.id);
        if (trained) {
          state = trained;
          continue;
        }
      }

      // If cannot train (or conserving gold), re-run highest safe cleared floor
      if (state.highestFloorCleared >= 1) {
        const safeFloor =
          avgLevel >= FLOOR_BY_NUMBER[state.highestFloorCleared].recLevel[0] - 1
            ? state.highestFloorCleared
            : Math.max(1, state.highestFloorCleared - 1);
        state = runCombatFloor(state, safeFloor, rng, deathsByFloor);
        continue;
      }

      // Fallback on Floor 1 if gold is sufficient without reserve
      if (state.resources.gold >= trainCost) {
        const trained = trainHero(state, lowestHero.id);
        if (trained) {
          state = trained;
          continue;
        }
      }
    }

    // Push next floor!
    state = runCombatFloor(state, nextFloor, rng, deathsByFloor);
  }

  const clearedF10 = state.highestFloorCleared >= 10;
  return {
    clearedF10,
    highestFloor: state.highestFloorCleared,
    dayCount: state.dayCount,
    fallenCount: state.fallenRoster.length,
    usedEmergencyRecruit,
    stuckTimeout: !clearedF10 && state.dayCount >= MAX_DAYS,
  };
}

function median(values: number[]): number {
  if (values.length === 0) return 0;
  const sorted = [...values].sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  return sorted.length % 2 === 0 ? (sorted[mid - 1] + sorted[mid]) / 2 : sorted[mid];
}

function main() {
  const seed = 20260101;
  const rng = createSeededRng(seed);
  const deathsByFloor = new Array<number>(11).fill(0);
  const results: RunResult[] = [];

  const startMs = Date.now();
  for (let i = 0; i < TOTAL_RUNS; i++) {
    results.push(simulateRun(rng, deathsByFloor));
  }
  const elapsedMs = Date.now() - startMs;

  const floorClears = new Array<number>(11).fill(0);
  for (const r of results) {
    for (let f = 1; f <= r.highestFloor; f++) {
      floorClears[f] += 1;
    }
  }

  const f10ClearDays = results.filter((r) => r.clearedF10).map((r) => r.dayCount);
  const avgFallen = results.reduce((sum, r) => sum + r.fallenCount, 0) / TOTAL_RUNS;
  const emergencyCount = results.filter((r) => r.usedEmergencyRecruit).length;
  const stuckCount = results.filter((r) => r.stuckTimeout).length;

  let deadliestFloor = 1;
  for (let f = 2; f <= 10; f++) {
    if (deathsByFloor[f] > deathsByFloor[deadliestFloor]) {
      deadliestFloor = f;
    }
  }

  console.log('======================================================================');
  console.log(`  MASTER'S SPIRE — AUTO-BALANCE SIMULATION (${TOTAL_RUNS} RUNS | ${elapsedMs}ms)`);
  console.log('======================================================================');
  console.log('');
  console.log('Floor | Area                       | Clear Rate | Cleared | Hero Deaths');
  console.log('------+----------------------------+------------+---------+------------');
  for (let f = 1; f <= 10; f++) {
    const def = FLOOR_BY_NUMBER[f];
    const rate = (floorClears[f] / TOTAL_RUNS) * 100;
    let kpiTag = '';
    if (f === 3) kpiTag = rate >= 60 ? ' [KPI >=60% OK]' : ' [KPI >=60% MISS]';
    if (f === 10) kpiTag = rate >= 15 && rate <= 35 ? ' [KPI 15-35% OK]' : ' [KPI 15-35% MISS]';
    const areaPadded = def.area.padEnd(26, ' ');
    const rateStr = `${rate.toFixed(1)}%`.padStart(7, ' ');
    const clearedStr = `${floorClears[f]}/${TOTAL_RUNS}`.padStart(7, ' ');
    const deathStr = String(deathsByFloor[f]).padStart(6, ' ');
    console.log(
      ` F${String(f).padEnd(2, ' ')}  | ${areaPadded} |   ${rateStr}  | ${clearedStr} |   ${deathStr}${kpiTag}`,
    );
  }

  console.log('');
  console.log('--------------------------- RUN SUMMARY ------------------------------');
  if (f10ClearDays.length > 0) {
    const avgDays = f10ClearDays.reduce((s, d) => s + d, 0) / f10ClearDays.length;
    const medDays = median(f10ClearDays);
    const minDays = Math.min(...f10ClearDays);
    const maxDays = Math.max(...f10ClearDays);
    const dayStatus = avgDays >= 25 && avgDays <= 45 ? 'OK' : 'OUT OF TARGET';
    console.log(
      `F10 Clear Days (Target 25-45) : Avg ${avgDays.toFixed(1)} | Med ${medDays.toFixed(1)} | Min ${minDays} | Max ${maxDays} [${dayStatus}]`,
    );
  } else {
    console.log('F10 Clear Days (Target 25-45) : N/A (0 runs cleared F10)');
  }
  console.log(`Avg Permadeath / Run          : ${avgFallen.toFixed(2)} heroes`);
  console.log(
    `Emergency Recruit Triggered   : ${emergencyCount}/${TOTAL_RUNS} runs (${((emergencyCount / TOTAL_RUNS) * 100).toFixed(1)}%)`,
  );
  console.log(
    `Stuck / Timeout (Day >= ${MAX_DAYS})  : ${stuckCount}/${TOTAL_RUNS} runs (${((stuckCount / TOTAL_RUNS) * 100).toFixed(1)}%)`,
  );
  console.log(
    `Deadliest Floor               : F${deadliestFloor} (${FLOOR_BY_NUMBER[deadliestFloor].area}) — ${deathsByFloor[deadliestFloor]} deaths`,
  );
  console.log('======================================================================');
}

main();
