import { describe, expect, it } from 'vitest';
import { strategyCodeSchema, type Strategy } from '../schema';
import { strategyCode, strategyOfCode } from './strategyCode';

const twoStops: Strategy = {
  startingCompound: 'soft',
  stops: [
    { lap: 18, compound: 'medium' },
    { lap: 40, compound: 'hard' },
  ],
};

describe('strategyCode', () => {
  it('writes the starting compound, then each stop as its in-lap and compound', () => {
    expect(strategyCode(twoStops)).toBe('S18M40H');
    expect(strategyCode({ startingCompound: 'medium', stops: [] })).toBe('M');
  });

  it('writes and reads back wet tyres', () => {
    const wet: Strategy = {
      startingCompound: 'wet',
      stops: [
        { lap: 9, compound: 'intermediate' },
        { lap: 21, compound: 'soft' },
      ],
    };

    expect(strategyCode(wet)).toBe('W9I21S');
    expect(strategyOfCode('W9I21S')).toEqual(wet);
  });

  it('marks a change of tyres while the race was suspended', () => {
    const suspended = {
      startingCompound: 'medium',
      stops: [
        { lap: 27, compound: 'hard', duringSuspension: true },
        { lap: 40, compound: 'soft' },
      ],
    } as const;

    expect(strategyCode(suspended)).toBe('M27RH40S');
    expect(strategyOfCode('M27RH40S')).toEqual(suspended);
  });

  it('writes codes the schema accepts', () => {
    expect(strategyCodeSchema.safeParse(strategyCode(twoStops)).success).toBe(true);
  });
});

describe('strategyOfCode', () => {
  it('reads back the strategy a code was written from', () => {
    expect(strategyOfCode('S18M40H')).toEqual(twoStops);
    expect(strategyOfCode('H')).toEqual({ startingCompound: 'hard', stops: [] });
  });

  it.each(['', 'X', '18M', 'M18', 'M0H', 'MR27H', 'M27R', 'M18X', 'm18h', 'M 18H'])(
    'refuses "%s", which is not a strategy code',
    (code) => {
      expect(strategyCodeSchema.safeParse(code).success).toBe(false);
      expect(() => strategyOfCode(code)).toThrow(/not a strategy code/);
    },
  );
});
