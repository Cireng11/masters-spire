import { DIALOGUE_TEMPLATES } from '../data/dialogues';
import type { DialogueTrigger } from '../types';

export interface DialogueContext {
  hero: string;
  ally?: string;
  enemy?: string;
  floor?: number;
}

export interface ResolvedDialogue {
  speaker: string;
  trait: string;
  trigger: DialogueTrigger;
  text: string;
}

export function resolveDialogue(
  trigger: DialogueTrigger,
  speakerName: string,
  traits: string[],
  ctx: Partial<DialogueContext> = {},
  rng: () => number = Math.random,
): ResolvedDialogue {
  const bank = DIALOGUE_TEMPLATES[trigger];
  const matchedTrait = traits.find((t) => bank[t] && bank[t].length > 0);
  const pool = (matchedTrait ? bank[matchedTrait] : bank.DEFAULT) ?? ['{hero}: "..."'];
  const template = pool[Math.floor(rng() * pool.length)] ?? pool[0];

  const text = template
    .replaceAll('{hero}', ctx.hero ?? speakerName)
    .replaceAll('{ally}', ctx.ally ?? 'Rekan')
    .replaceAll('{enemy}', ctx.enemy ?? 'Musuh')
    .replaceAll('{floor}', String(ctx.floor ?? 1));

  return {
    speaker: speakerName,
    trait: matchedTrait ?? traits[0] ?? 'Netral',
    trigger,
    text,
  };
}
