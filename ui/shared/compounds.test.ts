import { describe, expect, it, vi } from 'vitest';
import { stintsOf, type Strategy } from '../../engine';
import { stintLine } from './compounds';

vi.mock('../../engine');

describe('stintLine', () => {
  it("writes each stint as its compound's letter and laps, in order", () => {
    const strategy: Strategy = { startingCompound: 'soft', stops: [{ lap: 20, compound: 'hard' }] };
    vi.mocked(stintsOf).mockReturnValue([
      { compound: 'soft', laps: 20 },
      { compound: 'hard', laps: 4 },
      { compound: 'medium', laps: 0 },
    ]);

    expect(stintLine(strategy, 24)).toBe('S 20 · H 4 · M 0');
    expect(stintsOf).toHaveBeenCalledExactlyOnceWith(strategy, 24);
  });
});
