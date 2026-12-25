import { describe, expect, it } from 'vitest';
import { stintLine } from './compounds';

describe('stintLine', () => {
  it("writes each stint as its compound's letter and laps, in order", () => {
    expect(
      stintLine([
        { compound: 'soft', laps: 20 },
        { compound: 'hard', laps: 4 },
        { compound: 'medium', laps: 0 },
      ]),
    ).toBe('S 20 · H 4 · M 0');
  });
});
