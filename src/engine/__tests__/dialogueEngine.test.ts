import { describe, expect, it } from 'vitest';
import { resolveDialogue } from '../dialogueEngine';

describe('dialogueEngine', () => {
  it('resolves trait-specific template and interpolates placeholders', () => {
    const res = resolveDialogue(
      'ON_ALLY_DIED',
      'Sera',
      ['Penakut'],
      { hero: 'Sera', ally: 'Kael', enemy: 'Iron Sentinel', floor: 5 },
      () => 0,
    );
    expect(res.speaker).toBe('Sera');
    expect(res.trait).toBe('Penakut');
    expect(res.text).toContain('Sera');
    expect(res.text).toContain('Kael');
    expect(res.text).not.toContain('{');
  });

  it('falls back to DEFAULT when no trait matches', () => {
    const res = resolveDialogue(
      'ON_VICTORY',
      'Vex',
      ['Tabah'],
      { hero: 'Vex', floor: 3 },
      () => 0,
    );
    expect(res.text).toContain('Vex');
    expect(res.text).toContain('3');
  });
});
