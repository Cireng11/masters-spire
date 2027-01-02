import { ARCHETYPE_BY_ID } from '../data/archetypes';
import {
  getActivePartyIds,
  type EquipmentFate,
  type EquipmentItem,
  type GameState,
  type Hero,
  type LobbyDramaEvent,
  type LobbyDramaOutcome,
  type Parties,
} from '../types';
import { rollFallenEquipmentFates } from './combatEngine';
import { simulateLobbyDuel } from './lobbyDuel';
import { applyExpToHero, computeHeroStats, getTraitStatMult, isHeroOnStrike } from './stats';

export const BRAWL_BRIBE_COST = 100;
export const STRIKE_BRIBE_COST = 120;
export const DRAMA_MIN_DAY = 3;
export const SUDDEN_INCIDENT_CHANCE = 0.12;
export const SUDDEN_DEATH_DUEL_CHANCE = 0.25;

const VOLATILE_TRAITS = new Set(['Egois', 'Nekat']);
const COWARD_TRAITS = new Set(['Penakut', 'Pengecut']);

function nextDramaId(rng?: () => number): string {
  if (!rng && typeof globalThis.crypto?.randomUUID === 'function') {
    return `drama_${globalThis.crypto.randomUUID()}`;
  }
  const r = rng ? rng() : Math.random();
  return `drama_${Date.now().toString(36)}_${Math.floor(r * 1e9).toString(36)}`;
}

function getHeroMaxHp(hero: Hero): number {
  const arch = ARCHETYPE_BY_ID[hero.archetypeId];
  return arch ? computeHeroStats(hero, arch).maxHp : Math.max(1, hero.currentHp);
}

export function hasVolatileTrait(hero: Pick<Hero, 'traits'>): boolean {
  return hero.traits.some((t) => VOLATILE_TRAITS.has(t));
}

export function findSuddenIncidentInstigators(activeRoster: Hero[]): Hero[] {
  const alive = activeRoster.filter((h) => h.status === 'ALIVE');
  if (alive.length < 2) return [];
  return alive
    .filter((h) => (hasVolatileTrait(h) && h.morale < 40) || h.morale < 25)
    .sort((a, b) => a.morale - b.morale);
}

export function getSuddenIncidentTriggerChance(activeRoster: Hero[]): number {
  return findSuddenIncidentInstigators(activeRoster).length > 0 ? SUDDEN_INCIDENT_CHANCE : 0;
}

export function getLobbyDramaTriggerChance(activeRoster: Hero[]): number {
  const alive = activeRoster.filter((h) => h.status === 'ALIVE');
  if (alive.length < 2) return 0;

  const hasLowMorale = alive.some((h) => h.morale < 45);
  const hasCoward = alive.some((h) => h.traits.some((t) => COWARD_TRAITS.has(t)));
  const hasVolatile = alive.some((h) => hasVolatileTrait(h));

  if (hasLowMorale || hasCoward) return 0.14;
  if (hasVolatile) return 0.05;
  return 0;
}

export function findStrikingPartyHeroes(state: Pick<GameState, 'activeRoster' | 'parties' | 'activePartyId' | 'dayCount'>): Hero[] {
  const partyIds = new Set(getActivePartyIds(state));
  return state.activeRoster.filter(
    (h) => h.status === 'ALIVE' && partyIds.has(h.id) && isHeroOnStrike(h, state.dayCount),
  );
}

export function buildBrawlEvent(
  state: GameState,
  rng: () => number = Math.random,
): LobbyDramaEvent | null {
  const alive = state.activeRoster.filter((h) => h.status === 'ALIVE');
  if (alive.length < 2) return null;

  const sortedInstigators = [...alive].sort((a, b) => {
    const aVol = hasVolatileTrait(a) ? 0 : 1;
    const bVol = hasVolatileTrait(b) ? 0 : 1;
    if (aVol !== bVol) return aVol - bVol;
    return a.morale - b.morale;
  });

  const instigator = sortedInstigators[0];
  const others = alive.filter((h) => h.id !== instigator.id);
  const target = others[Math.min(others.length - 1, Math.floor(rng() * others.length))];

  return {
    id: nextDramaId(rng),
    type: 'brawl',
    day: state.dayCount,
    instigatorId: instigator.id,
    targetId: target.id,
    affectedHeroIds: [instigator.id, target.id],
    title: 'Gelud di Lobi!',
    description: `${instigator.name} (${instigator.traits.join(', ')}) memancing keributan dan mengajak ${target.name} berkelahi di aula Menara! Situasi memanas dan bisa berujung maut jika dibiarkan.`,
    outcome: null,
  };
}

export function buildStrikeEvent(
  state: GameState,
  rng: () => number = Math.random,
): LobbyDramaEvent | null {
  const alive = state.activeRoster.filter((h) => h.status === 'ALIVE');
  if (alive.length < 2) return null;

  const activePartyIds = new Set(getActivePartyIds(state));
  const activePartyAlive = alive.filter((h) => activePartyIds.has(h.id));
  const partyAvgMorale =
    activePartyAlive.length > 0
      ? activePartyAlive.reduce((sum, h) => sum + h.morale, 0) / activePartyAlive.length
      : 100;

  let affected: Hero[];
  if (activePartyAlive.length > 0 && partyAvgMorale < 45) {
    const lowInParty = activePartyAlive.filter((h) => h.morale < 50);
    affected = lowInParty.length > 0 ? lowInParty : activePartyAlive;
  } else {
    const lowRoster = alive
      .filter((h) => h.morale < 45)
      .sort((a, b) => a.morale - b.morale);
    if (lowRoster.length === 0) {
      affected = [[...alive].sort((a, b) => a.morale - b.morale)[0]];
    } else {
      affected = lowRoster.slice(0, Math.min(2, lowRoster.length));
    }
  }

  affected.sort((a, b) => a.morale - b.morale);
  const leader = affected[0];
  const names = affected.map((h) => h.name).join(', ');

  return {
    id: nextDramaId(rng),
    type: 'strike',
    day: state.dayCount,
    instigatorId: leader.id,
    affectedHeroIds: affected.map((h) => h.id),
    title: 'Mogok Kerja di Lobi!',
    description:
      affected.length > 1
        ? `${names} (dipimpin ${leader.name}) menolak perintah ekspedisi hari ini karena kelelahan mental dan moral yang rendah.`
        : `${leader.name} (Morale ${leader.morale}) menolak berangkat ke Menara hari ini dan menuntut istirahat atau kompensasi.`,
    outcome: null,
  };
}

export function maybeTriggerSuddenLobbyIncident(
  state: GameState,
  rng: () => number = Math.random,
): { nextState: GameState; event: LobbyDramaEvent | null } {
  if (state.dayCount < DRAMA_MIN_DAY) return { nextState: state, event: null };
  if (state.pendingLobbyEvent || state.activeCombatState || state.activeExpeditionEvent) {
    return { nextState: state, event: null };
  }

  const instigators = findSuddenIncidentInstigators(state.activeRoster);
  if (instigators.length === 0) return { nextState: state, event: null };
  if (rng() >= SUDDEN_INCIDENT_CHANCE) return { nextState: state, event: null };

  const alive = state.activeRoster.filter((h) => h.status === 'ALIVE');
  const instigator = instigators[0];
  const others = alive.filter((h) => h.id !== instigator.id);
  if (others.length === 0) return { nextState: state, event: null };

  const target = others[Math.min(others.length - 1, Math.floor(rng() * others.length))];
  const isLethal = rng() < SUDDEN_DEATH_DUEL_CHANCE;

  const duel = simulateLobbyDuel(instigator, target, {
    isLethal,
    rng,
    proceduralTraits: state.proceduralTraits,
  });

  if (!isLethal) {
    const nextRoster = state.activeRoster.map((h) => {
      if (h.id === instigator.id) {
        return {
          ...h,
          currentHp: Math.max(1, duel.instigatorFinalHp),
          morale: Math.max(0, h.morale - 15),
        };
      }
      if (h.id === target.id) {
        return {
          ...h,
          currentHp: Math.max(1, duel.targetFinalHp),
          morale: Math.max(0, h.morale - 15),
        };
      }
      return h;
    });

    const outcome: LobbyDramaOutcome = {
      option: 1,
      title: 'Keributan Semalam Usai',
      description: `Saat Master lengah, ${instigator.name} dan ${target.name} terlibat baku hantam sungguhan selama ${duel.roundsPlayed} ronde sebelum terhenti. Keduanya menderita luka asli hasil duel dan kehilangan -15 Morale.`,
      summaryTags: [
        `${instigator.name}: ${Math.max(1, duel.instigatorFinalHp)}/${duel.instigatorMaxHp} HP, -15 Morale`,
        `${target.name}: ${Math.max(1, duel.targetFinalHp)}/${duel.targetMaxHp} HP, -15 Morale`,
      ],
    };

    const event: LobbyDramaEvent = {
      id: nextDramaId(rng),
      type: 'sudden_brawl',
      day: state.dayCount,
      instigatorId: instigator.id,
      targetId: target.id,
      affectedHeroIds: [instigator.id, target.id],
      title: 'Keributan Semalam di Lobi!',
      description: `Insiden mendadak terjadi saat Master lengah — ${instigator.name} (Morale ${instigator.morale}) langsung menyerang ${target.name} tanpa sempat dicegah!`,
      isSudden: true,
      duelChronicle: duel.chronicle,
      canSuspendInstigator: true,
      instigatorSuspended: false,
      outcome,
    };

    return {
      event,
      nextState: {
        ...state,
        activeRoster: nextRoster,
        pendingLobbyEvent: event,
      },
    };
  }

  // Variant B: Duel Maut Semalam (25%) — permadeath for loser
  const winnerHero = duel.winnerId === instigator.id ? instigator : target;
  const loserHero = duel.loserId === instigator.id ? instigator : target;
  const winnerFinalHp = Math.max(
    1,
    duel.winnerId === instigator.id ? duel.instigatorFinalHp : duel.targetFinalHp,
  );
  const winnerMaxHp =
    duel.winnerId === instigator.id ? duel.instigatorMaxHp : duel.targetMaxHp;

  const { fallenHero, equipmentFates, savedItems } = killHeroInLobby(
    state,
    loserHero,
    winnerHero.name,
    'Duel Maut Semalam',
    rng,
  );

  const nextRoster = state.activeRoster
    .filter((h) => h.id !== loserHero.id)
    .map((h) =>
      h.id === winnerHero.id
        ? {
            ...h,
            currentHp: winnerFinalHp,
            morale: Math.max(0, h.morale - 15),
          }
        : h,
    );

  const nextParties: Parties = {
    1: state.parties[1].filter((id) => id !== loserHero.id),
    2: state.parties[2].filter((id) => id !== loserHero.id),
  };

  const outcome: LobbyDramaOutcome = {
    option: 3,
    title: 'Duel Maut Semalam!',
    description: `Tragedi berdarah terjadi saat Master lengah! ${instigator.name} dan ${target.name} bertarung sampai mati selama ${duel.roundsPlayed} ronde. ${loserHero.name} TEWAS PERMANEN di tangan ${winnerHero.name} dan masuk ke Hall of the Fallen.`,
    fallenHeroName: loserHero.name,
    equipmentFates,
    summaryTags: [
      `☠️ ${loserHero.name} TEWAS PERMANEN`,
      `${winnerHero.name}: ${winnerFinalHp}/${winnerMaxHp} HP, -15 Morale`,
    ],
  };

  const event: LobbyDramaEvent = {
    id: nextDramaId(rng),
    type: 'sudden_duel',
    day: state.dayCount,
    instigatorId: instigator.id,
    targetId: target.id,
    affectedHeroIds: [instigator.id, target.id],
    title: 'Duel Maut Semalam di Lobi!',
    description: `Insiden fatal pecah tengah malam saat Master lengah! ${instigator.name} dan ${target.name} berduel sampai mati tanpa sempat dihentikan.`,
    isSudden: true,
    duelChronicle: duel.chronicle,
    canSuspendInstigator: false,
    outcome,
  };

  return {
    event,
    nextState: {
      ...state,
      activeRoster: nextRoster,
      parties: nextParties,
      fallenRoster: [...state.fallenRoster, fallenHero],
      inventory: [...(state.inventory ?? []), ...savedItems],
      pendingLobbyEvent: event,
    },
  };
}

export function triggerLobbyEventOnDayChange(
  state: GameState,
  rng: () => number = Math.random,
): { nextState: GameState; event: LobbyDramaEvent | null } {
  const sudden = maybeTriggerSuddenLobbyIncident(state, rng);
  if (sudden.event) return sudden;

  const drama = maybeTriggerLobbyDrama(state, rng);
  if (!drama) return { nextState: state, event: null };
  return {
    event: drama,
    nextState: {
      ...state,
      pendingLobbyEvent: drama,
    },
  };
}

export function suspendSuddenInstigator(state: GameState): {
  ok: boolean;
  reason?: string;
  nextState: GameState;
} {
  const event = state.pendingLobbyEvent;
  if (!event || event.type !== 'sudden_brawl') {
    return { ok: false, reason: 'Tidak ada insiden Keributan Semalam yang aktif.', nextState: state };
  }
  const strikeUntil = state.dayCount + 1;
  const nextRoster = state.activeRoster.map((h) =>
    h.id === event.instigatorId && h.status === 'ALIVE'
      ? { ...h, strikeUntilDay: strikeUntil }
      : h,
  );
  return {
    ok: true,
    nextState: {
      ...state,
      activeRoster: nextRoster,
      pendingLobbyEvent: null,
    },
  };
}

export function maybeTriggerLobbyDrama(
  state: GameState,
  rng: () => number = Math.random,
): LobbyDramaEvent | null {
  if (state.dayCount < DRAMA_MIN_DAY) return null;
  if (state.pendingLobbyEvent || state.activeCombatState || state.activeExpeditionEvent) {
    return null;
  }

  const chance = getLobbyDramaTriggerChance(state.activeRoster);
  if (chance <= 0) return null;
  if (rng() >= chance) return null;

  const alive = state.activeRoster.filter((h) => h.status === 'ALIVE');
  const activePartyIds = new Set(getActivePartyIds(state));
  const activePartyAlive = alive.filter((h) => activePartyIds.has(h.id));
  const partyAvgMorale =
    activePartyAlive.length > 0
      ? activePartyAlive.reduce((sum, h) => sum + h.morale, 0) / activePartyAlive.length
      : 100;
  const canStrike = alive.some((h) => h.morale < 45) || partyAvgMorale < 45;

  if (canStrike && rng() < 0.5) {
    return buildStrikeEvent(state, rng);
  }
  return buildBrawlEvent(state, rng);
}

export type ResolveLobbyDramaResult =
  | {
      ok: true;
      nextState: GameState;
      outcome: LobbyDramaOutcome;
    }
  | { ok: false; reason: string };

function killHeroInLobby(
  state: GameState,
  victim: Hero,
  killedBy: string,
  locationLabel: string,
  rng: () => number,
): {
  fallenHero: Hero;
  equipmentFates: EquipmentFate[];
  savedItems: EquipmentItem[];
} {
  const equipmentFates = rollFallenEquipmentFates([victim], rng);
  const savedItems = equipmentFates
    .filter((f) => f.status === 'SAVED')
    .map((f) => f.item);

  const fallenHero: Hero = {
    ...victim,
    currentHp: 0,
    morale: 0,
    equipment: undefined,
    status: 'DEAD',
    deathInfo: {
      floor: Math.max(1, state.highestFloorCleared || 1),
      killedBy,
      day: state.dayCount,
      locationLabel,
    },
  };

  return { fallenHero, equipmentFates, savedItems };
}

export function resolveLobbyDramaChoice(
  state: GameState,
  option: 1 | 2 | 3,
  rng: () => number = Math.random,
): ResolveLobbyDramaResult {
  const event = state.pendingLobbyEvent;
  if (!event) {
    return { ok: false, reason: 'Tidak ada event drama Lobby yang aktif.' };
  }
  if (event.outcome) {
    return { ok: false, reason: 'Event drama ini sudah diselesaikan.' };
  }

  let nextGold = state.resources.gold;
  let nextRoster = [...state.activeRoster];
  let nextFallen = [...state.fallenRoster];
  let nextInventory = [...(state.inventory ?? [])];
  let nextParties: Parties = {
    1: [...state.parties[1]],
    2: [...state.parties[2]],
  };
  let outcome: LobbyDramaOutcome;

  if (event.type === 'brawl') {
    const instigator = nextRoster.find((h) => h.id === event.instigatorId && h.status === 'ALIVE');
    const target = nextRoster.find((h) => h.id === event.targetId && h.status === 'ALIVE');
    if (!instigator || !target) {
      return {
        ok: true,
        outcome: {
          option,
          title: 'Keributan Mereda',
          description: 'Salah satu pihak sudah tidak ada di roster.',
        },
        nextState: {
          ...state,
          pendingLobbyEvent: {
            ...event,
            outcome: {
              option,
              title: 'Keributan Mereda',
              description: 'Salah satu pihak sudah tidak ada di roster.',
            },
          },
        },
      };
    }

    if (option === 1) {
      if (nextGold < BRAWL_BRIBE_COST) {
        return {
          ok: false,
          reason: `Gold tidak cukup (butuh ${BRAWL_BRIBE_COST} Gold).`,
        };
      }
      nextGold -= BRAWL_BRIBE_COST;
      const involved = new Set([instigator.id, target.id]);
      nextRoster = nextRoster.map((h) => {
        if (!involved.has(h.id)) return h;
        const maxHp = getHeroMaxHp(h);
        const dmg = Math.max(1, Math.round(maxHp * 0.15));
        return {
          ...h,
          currentHp: Math.max(1, h.currentHp - dmg),
          morale: Math.max(0, h.morale - 5),
        };
      });
      outcome = {
        option: 1,
        title: 'Damai Paksa di Lobi',
        description: `Master melerai ${instigator.name} dan ${target.name} dengan kompensasi ${BRAWL_BRIBE_COST} Gold. Keduanya hanya menderita luka ringan.`,
        goldDelta: -BRAWL_BRIBE_COST,
        summaryTags: ['-100 Gold', `${instigator.name} & ${target.name}: -15% HP, -5 Morale`],
      };
    } else if (option === 2) {
      const strikeUntil = state.dayCount + 1;
      nextRoster = nextRoster.map((h) =>
        h.id === instigator.id
          ? {
              ...h,
              strikeUntilDay: strikeUntil,
              morale: Math.max(0, h.morale - 15),
            }
          : h,
      );
      outcome = {
        option: 2,
        title: 'Pemicu Diskors 1 Hari',
        description: `${instigator.name} diskors dan berstatus MOGOK hingga Hari ${strikeUntil}. ${target.name} selamat tanpa luka.`,
        summaryTags: [
          `${instigator.name}: MOGOK 1 Hari (s/d H${strikeUntil}), -15 Morale`,
          `${target.name}: Aman`,
        ],
      };
    } else {
      // Option 3: Biarkan Selesaikan Sendiri (Kejam)
      const instMaxHp = getHeroMaxHp(instigator);
      const targMaxHp = getHeroMaxHp(target);
      const instDmgPct = 0.4 + rng() * 0.25;
      const targDmgPct = 0.4 + rng() * 0.25;
      const instNewHp = instigator.currentHp - Math.max(1, Math.round(instMaxHp * instDmgPct));
      const targNewHp = target.currentHp - Math.max(1, Math.round(targMaxHp * targDmgPct));

      let deadHero: Hero | null = null;
      let survivorHero: Hero | null = null;
      let survivorNewHp = 1;

      if (targNewHp <= 0 || instNewHp <= 0) {
        if (targNewHp <= instNewHp) {
          deadHero = target;
          survivorHero = instigator;
          survivorNewHp = Math.max(1, instNewHp);
        } else {
          deadHero = instigator;
          survivorHero = target;
          survivorNewHp = Math.max(1, targNewHp);
        }
      } else if (
        hasVolatileTrait(instigator) &&
        (target.currentHp / targMaxHp < 0.5 || targNewHp / targMaxHp < 0.5) &&
        rng() < 0.3
      ) {
        deadHero = target;
        survivorHero = instigator;
        survivorNewHp = Math.max(1, instNewHp);
      }

      if (deadHero && survivorHero) {
        const { fallenHero, equipmentFates, savedItems } = killHeroInLobby(
          state,
          deadHero,
          survivorHero.name,
          'Gelud di Lobi',
          rng,
        );
        nextFallen = [...nextFallen, fallenHero];
        nextInventory = [...nextInventory, ...savedItems];
        nextParties = {
          1: nextParties[1].filter((id) => id !== deadHero!.id),
          2: nextParties[2].filter((id) => id !== deadHero!.id),
        };

        const expMult = getTraitStatMult(
          survivorHero.traits,
          'EXP',
          ['PASSIVE'],
          state.proceduralTraits,
        );
        let updatedSurvivor = applyExpToHero(
          {
            ...survivorHero,
            currentHp: survivorNewHp,
            morale: Math.min(100, survivorHero.morale + 10),
          },
          Math.floor(50 * expMult),
        );
        updatedSurvivor = {
          ...updatedSurvivor,
          currentHp: Math.min(getHeroMaxHp(updatedSurvivor), updatedSurvivor.currentHp),
        };

        nextRoster = nextRoster
          .filter((h) => h.id !== deadHero!.id)
          .map((h) => (h.id === survivorHero!.id ? updatedSurvivor : h));

        outcome = {
          option: 3,
          title: 'Tragedi Berdarah di Lobi!',
          description: `Pertarungan lepas kendali! ${deadHero.name} TEWAS PERMANEN di tangan ${survivorHero.name} dan masuk ke Hall of the Fallen. ${survivorHero.name} selamat dengan ambisi menguat (+10 Morale, +50 EXP).`,
          fallenHeroName: deadHero.name,
          equipmentFates,
          summaryTags: [
            `☠️ ${deadHero.name} TEWAS PERMANEN`,
            `${survivorHero.name}: +10 Morale, +50 EXP`,
          ],
        };
      } else {
        // Both survive battered
        nextRoster = nextRoster.map((h) => {
          if (h.id !== instigator.id && h.id !== target.id) return h;
          const nextHp = h.id === instigator.id ? instNewHp : targNewHp;
          const expMult = getTraitStatMult(h.traits, 'EXP', ['PASSIVE'], state.proceduralTraits);
          let updated = applyExpToHero(
            {
              ...h,
              currentHp: Math.max(1, nextHp),
              morale: Math.min(100, h.morale + 10),
            },
            Math.floor(50 * expMult),
          );
          updated = {
            ...updated,
            currentHp: Math.min(getHeroMaxHp(updated), updated.currentHp),
          };
          return updated;
        });

        outcome = {
          option: 3,
          title: 'Perkelahian Brutal Usai',
          description: `${instigator.name} dan ${target.name} saling menghajar hingga babak belur, namun keduanya selamat dan merasa puas (+10 Morale, +50 EXP).`,
          summaryTags: [
            `${instigator.name} & ${target.name}: Luka Berat (-40%–65% HP)`,
            '+10 Morale & +50 EXP',
          ],
        };
      }
    }
  } else {
    // STRIKE event
    const affectedSet = new Set(event.affectedHeroIds);
    const affectedHeroes = nextRoster.filter((h) => affectedSet.has(h.id) && h.status === 'ALIVE');
    const primary =
      affectedHeroes.find((h) => h.id === event.instigatorId) ?? affectedHeroes[0] ?? null;

    if (!primary) {
      outcome = {
        option,
        title: 'Mogok Berakhir',
        description: 'Hero yang mogok sudah tidak ada di roster.',
      };
    } else if (option === 1) {
      if (nextGold < STRIKE_BRIBE_COST) {
        return {
          ok: false,
          reason: `Gold tidak cukup (butuh ${STRIKE_BRIBE_COST} Gold).`,
        };
      }
      nextGold -= STRIKE_BRIBE_COST;
      nextRoster = nextRoster.map((h) =>
        affectedSet.has(h.id)
          ? {
              ...h,
              morale: Math.min(100, h.morale + 15),
              strikeUntilDay: undefined,
            }
          : h,
      );
      outcome = {
        option: 1,
        title: 'Kompensasi Diterima',
        description: `Uang tutup mulut ${STRIKE_BRIBE_COST} Gold meredam amarah. Seluruh hero terdampak kembali siap tempur (+15 Morale).`,
        goldDelta: -STRIKE_BRIBE_COST,
        summaryTags: ['-120 Gold', '+15 Morale', 'Bebas Mogok'],
      };
    } else if (option === 2) {
      const strikeUntil = state.dayCount + 1;
      nextRoster = nextRoster.map((h) =>
        affectedSet.has(h.id)
          ? {
              ...h,
              strikeUntilDay: strikeUntil,
              morale: Math.min(100, h.morale + 12),
            }
          : h,
      );
      outcome = {
        option: 2,
        title: 'Cuti Paksa 1 Hari',
        description: `Hero terdampak diberi izin istirahat dan berstatus MOGOK hingga Hari ${strikeUntil}, namun moral mereka pulih (+12 Morale).`,
        summaryTags: [`MOGOK 1 Hari (s/d H${strikeUntil})`, '+12 Morale'],
      };
    } else {
      // Option 3: Ancam Jadi Tumbal Synthesis (65% sukses, 35% gagal & ricuh)
      if (rng() < 0.65) {
        nextRoster = nextRoster.map((h) =>
          affectedSet.has(h.id)
            ? {
                ...h,
                morale: Math.max(0, h.morale - 10),
                strikeUntilDay: undefined,
              }
            : h,
        );
        outcome = {
          option: 3,
          title: 'Intimidasi Berhasil!',
          description: `Ancaman Synthesis membuat ${primary.name} gentar dan langsung patuh hari ini tanpa mogok (-10 Morale).`,
          summaryTags: ['Patuh Hari Ini', '-10 Morale'],
        };
      } else {
        const strikeUntil = state.dayCount + 1;
        const primaryMaxHp = getHeroMaxHp(primary);
        const riotDmg = Math.max(1, Math.round(primaryMaxHp * 0.3));
        const primaryNewHp = primary.currentHp - riotDmg;

        if (primaryNewHp <= 0) {
          const { fallenHero, equipmentFates, savedItems } = killHeroInLobby(
            state,
            primary,
            'Kerusuhan Lobi',
            'Kerusuhan Mogok Kerja',
            rng,
          );
          nextFallen = [...nextFallen, fallenHero];
          nextInventory = [...nextInventory, ...savedItems];
          nextParties = {
            1: nextParties[1].filter((id) => id !== primary.id),
            2: nextParties[2].filter((id) => id !== primary.id),
          };
          nextRoster = nextRoster
            .filter((h) => h.id !== primary.id)
            .map((h) =>
              affectedSet.has(h.id)
                ? { ...h, morale: Math.max(0, h.morale - 10), strikeUntilDay: strikeUntil }
                : h,
            );
          outcome = {
            option: 3,
            title: 'Kerusuhan Fatal di Lobi!',
            description: `Intimidasi gagal! ${primary.name} memberontak dalam kondisi kritis, terkena -${riotDmg} HP (30% Max HP) dan TEWAS PERMANEN dalam kerusuhan!`,
            fallenHeroName: primary.name,
            equipmentFates,
            summaryTags: [`☠️ ${primary.name} TEWAS PERMANEN`, '-30% Max HP Fatal'],
          };
        } else {
          nextRoster = nextRoster.map((h) => {
            if (h.id === primary.id) {
              return {
                ...h,
                currentHp: primaryNewHp,
                morale: Math.max(0, h.morale - 20),
                strikeUntilDay: strikeUntil,
              };
            }
            if (affectedSet.has(h.id)) {
              return {
                ...h,
                morale: Math.max(0, h.morale - 10),
                strikeUntilDay: strikeUntil,
              };
            }
            return h;
          });
          outcome = {
            option: 3,
            title: 'Intimidasi Gagal & Ricuh!',
            description: `${primary.name} nekat melawan! Ia terluka -${riotDmg} HP (-30% Max HP), moral anjlok -20, dan langsung MOGOK hingga Hari ${strikeUntil}.`,
            summaryTags: [
              `${primary.name}: MOGOK 1 Hari (s/d H${strikeUntil})`,
              `-20 Morale`,
              `-${riotDmg} HP (-30% Max HP)`,
            ],
          };
        }
      }
    }
  }

  const resolvedEvent: LobbyDramaEvent = {
    ...event,
    outcome,
  };

  return {
    ok: true,
    outcome,
    nextState: {
      ...state,
      resources: {
        ...state.resources,
        gold: nextGold,
      },
      activeRoster: nextRoster,
      parties: nextParties,
      fallenRoster: nextFallen,
      inventory: nextInventory,
      pendingLobbyEvent: resolvedEvent,
    },
  };
}
