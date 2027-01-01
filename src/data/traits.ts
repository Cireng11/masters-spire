import type { TraitDefinition } from '../types';

export const TRAITS: TraitDefinition[] = [
  {
    id: 'Penakut',
    name: 'Penakut',
    modifiers: [
      { trigger: 'ON_LOW_HP', stat: 'ATK', mult: 0.85 },
      { trigger: 'PASSIVE', stat: 'MORALE_LOSS', mult: 1.5 },
    ],
  },
  {
    id: 'Nekat',
    name: 'Nekat',
    modifiers: [
      { trigger: 'PASSIVE', stat: 'ATK', mult: 1.2 },
      { trigger: 'PASSIVE', stat: 'DEF', mult: 0.85 },
    ],
  },
  {
    id: 'Loyal',
    name: 'Loyal',
    modifiers: [
      { trigger: 'ON_ALLY_DIED', stat: 'MORALE_LOSS', mult: 0.5 },
      { trigger: 'ON_SYNTHESIS', stat: 'MORALE_LOSS', mult: 0, special: 'IGNORE_SYNTH_PENALTY' },
      { trigger: 'PASSIVE', special: 'NEVER_DISOBEY' },
    ],
  },
  {
    id: 'Egois',
    name: 'Egois',
    modifiers: [
      { trigger: 'ON_SYNTHESIS', stat: 'MORALE_LOSS', mult: 0, special: 'IGNORE_SYNTH_PENALTY' },
      { trigger: 'PASSIVE', special: 'DISOBEY_15PCT_LOW_MORALE' },
    ],
  },
  {
    id: 'Jenius',
    name: 'Jenius',
    modifiers: [{ trigger: 'PASSIVE', stat: 'EXP', mult: 1.25 }],
  },
  {
    id: 'Tabah',
    name: 'Tabah',
    modifiers: [{ trigger: 'ON_FATAL_HIT', special: 'SURVIVE_1HP_25PCT' }],
  },
];

export const TRAIT_BY_ID: Record<string, TraitDefinition> = Object.fromEntries(
  TRAITS.map((t) => [t.id, t]),
);

export function getTraitDefinitions(
  traitIds: string[],
  proceduralTraits?: Record<string, TraitDefinition>,
): TraitDefinition[] {
  const out: TraitDefinition[] = [];
  for (const id of traitIds) {
    const def = TRAIT_BY_ID[id] ?? proceduralTraits?.[id];
    if (def) out.push(def);
  }
  return out;
}
