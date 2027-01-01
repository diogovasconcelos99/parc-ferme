import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { balance, carOf, dryTrack, oneCompound, order, setupOf } from '../../testing/fakeRace';
import type { RaceBalance } from '../balance';
import { createRace } from '../createRace';
import { overtakingSpotsOf } from '../on-track/overtakingSpots';
import { lapNoiseDeviationInSeconds, noisyFollowingGapInSeconds } from '../raceNoise';
import { stepLap } from '../raceState';
import type { CarState } from '../schema';
import { passOddsOnNextLap } from './passOdds';

vi.mock('../on-track/overtakingSpots', { spy: true });
vi.mock('../raceNoise');

/* No noise, unless a test asks for it: every lap and every held-up gap is exactly its value. */
beforeEach(() => {
  vi.mocked(lapNoiseDeviationInSeconds).mockReturnValue(0);
  vi.mocked(noisyFollowingGapInSeconds).mockImplementation(
    (followingGapInSeconds) => followingGapInSeconds,
  );
});

describe('a certain pass advantage', () => {
  const even: RaceBalance = {
    ...oneCompound,
    overtaking: {
      gapThresholdInSeconds: 1,
      evenPassChanceDeltaInSeconds: 0.5,
      certainPassAdvantageInSeconds: 1.5,
      followingGapInSeconds: 0.3,
    },
  };
  const chanceAt = (pace: number) => {
    const [ahead, behind] = createRace(setupOf({ paces: [80, pace], balance: even })).cars;
    return passOddsOnNextLap(behind as CarState, ahead as CarState, dryTrack, even).passChance;
  };

  it('keeps the even chance, and makes the pass certain from that advantage on', () => {
    expect(chanceAt(85)).toBeCloseTo(0.5);
    expect(chanceAt(95.1)).toBe(1);
    expect(chanceAt(99)).toBe(1);
  });

  it('climbs towards certain below it', () => {
    /* 1 s quicker: odds of 8, doubled by (1.5 - 0.5) / (1.5 - 1). */
    expect(chanceAt(90)).toBeCloseTo(16 / 17);
  });
});

describe('passOddsOnNextLap', () => {
  const withPassChance: RaceBalance = {
    ...balance,
    overtaking: { ...balance.overtaking, passChanceDeltaInSeconds: 0.6 },
    tyres: { ...balance.tyres, outLapLossInSeconds: 0.7 },
  };
  /* Car b's odds against car a, half a second ahead on the grid. */
  const oddsOf = (
    paces: readonly number[],
    raceBalance: RaceBalance = withPassChance,
    changes: Partial<CarState> = {},
  ) => {
    const race = createRace(
      setupOf({ paces, balance: { ...raceBalance, pitRules: { minimumDryCompounds: 1 } } }),
    );
    return passOddsOnNextLap(
      carOf(race, 'b'),
      { ...carOf(race, 'a'), ...changes },
      dryTrack,
      raceBalance,
    );
  };

  const chanceOf = (...inputs: Parameters<typeof oddsOf>) => oddsOf(...inputs).passChance;

  it('gives how much quicker the car is on pace and tyres, negative when slower', () => {
    const onOutLap = { stopsMade: [{ lap: 1, compound: 'soft' }] } as const;

    expect(oddsOf([80, 83]).advantageInSeconds).toBeCloseTo(0.3);
    expect(oddsOf([83, 80]).advantageInSeconds).toBeCloseTo(-0.3);
    expect(oddsOf([80, 80], withPassChance, onOutLap).advantageInSeconds).toBeCloseTo(0.7);
    /* Out of reach too, to show whether it is catching up. */
    expect(
      oddsOf([80, 83], withPassChance, { raceTimeInSeconds: -1 }).advantageInSeconds,
    ).toBeCloseTo(0.3);
  });

  it('is the pass chance up to the pace delta, and certain above it', () => {
    /* 0.3 s quicker: (0.3 / 0.6)². The pace delta is 0.5 s. */
    expect(chanceOf([80, 83])).toBeCloseTo(0.25);
    expect(chanceOf([80, 90])).toBe(1);
  });

  it('is 0 for a car that is no quicker, or without a pass chance in the balance', () => {
    expect(chanceOf([83, 80])).toBe(0);
    expect(chanceOf([80, 83], balance)).toBe(0);
  });

  describe('with an even pass chance', () => {
    const chanceByAdvantage = (advantageInSeconds: number) =>
      chanceOf([80, 80 + advantageInSeconds * 10], {
        ...balance,
        overtaking: {
          gapThresholdInSeconds: 1,
          evenPassChanceDeltaInSeconds: 0.5,
          followingGapInSeconds: 0.3,
        },
      }) ?? NaN;

    it('is 50% at its advantage, and 0 for a car that is no quicker', () => {
      expect(chanceByAdvantage(0.5)).toBeCloseTo(0.5);
      expect(chanceByAdvantage(0)).toBe(0);
      expect(chanceByAdvantage(-0.3)).toBe(0);
    });

    it('climbs smoothly the quicker the car is, never jumping and never certain', () => {
      const chances = Array.from({ length: 19 }, (_, tenths) => chanceByAdvantage(tenths / 10));
      const steps = chances.slice(1).map((chance, i) => chance - (chances[i] ?? 0));

      expect(steps.every((step) => step > 0)).toBe(true);
      expect(Math.max(...steps)).toBeLessThan(0.2);
      expect(chances.at(-1)).toBeLessThan(1);
    });

    it('replaces the pace delta where a balance has both', () => {
      const both = {
        ...balance,
        overtaking: { ...balance.overtaking, evenPassChanceDeltaInSeconds: 0.5 },
      };

      expect(chanceOf([80, 90], both)).toBeCloseTo(8 / 9);
    });
  });

  it('is null for a car too far behind to try', () => {
    expect(chanceOf([80, 90], withPassChance, { raceTimeInSeconds: -1 })).toBeNull();
  });

  it('is how often the race lets the car past', () => {
    const raceBalance = { ...withPassChance, pitRules: { minimumDryCompounds: 1 } };
    const races = 2000;
    let passes = 0;
    for (let seed = 0; seed < races; seed++) {
      const race = createRace(setupOf({ paces: [80, 82.4], balance: raceBalance, seed }));
      if (order(stepLap(race, raceBalance))[0] === 'b') passes += 1;
    }

    expect(Math.abs(passes / races - (chanceOf([80, 82.4]) ?? 0))).toBeLessThan(0.03);
  });
});

describe('passOddsOnNextLap with battles', () => {
  const withBattles: RaceBalance = {
    ...balance,
    overtaking: {
      gapThresholdInSeconds: 1,
      evenPassChanceDeltaInSeconds: 0.5,
      followingGapInSeconds: 0.3,
      battles: {
        towInSeconds: 0,
        dirtyAirInSecondsPerLap: 0,
        fightLossInSeconds: 0,
        deniedMovesPerPass: 0,
        fightBack: { advantageInSeconds: 0.4, laps: 3 },
      },
    },
  };
  /* Car ann, `gapInSeconds` behind car bob and 0.1 s a lap quicker. */
  const carsAt = (gapInSeconds: number) => {
    const race = createRace(setupOf({ paces: [80, 81], balance: oneCompound }));
    const [ahead, chasing] = race.cars as [CarState, CarState];
    return {
      ahead,
      chasing: { ...chasing, raceTimeInSeconds: ahead.raceTimeInSeconds + gapInSeconds },
    };
  };

  beforeEach(() => {
    vi.mocked(overtakingSpotsOf).mockReturnValue([{ at: 0.4, strength: 2 }]);
  });
  afterEach(() => {
    vi.mocked(overtakingSpotsOf).mockReset();
  });

  it('adds the fight-back against the car that passed it, and no other', () => {
    const { ahead, chasing } = carsAt(0.5);
    const oddsWith = (againstDriverId: string) =>
      passOddsOnNextLap(
        { ...chasing, fightBack: { againstDriverId, lapsLeft: 1 } },
        ahead,
        dryTrack,
        withBattles,
      ).passChance;
    const without = passOddsOnNextLap(chasing, ahead, dryTrack, withBattles).passChance ?? 0;

    /* 0.1 s quicker, and 0.5 s with the fight-back: the even chance. */
    expect(oddsWith(ahead.entry.driverId)).toBeCloseTo(0.5);
    expect(oddsWith('someone-else')).toBeCloseTo(without);
    expect(without).toBeLessThan(0.05);
  });

  it('has no chance to give a car too far behind', () => {
    const { ahead, chasing } = carsAt(2);

    expect(passOddsOnNextLap(chasing, ahead, dryTrack, withBattles).passChance).toBeNull();
  });
});

describe('held-up gaps', () => {
  it('holds a car up by the noisy following gap of its own lap', () => {
    vi.mocked(noisyFollowingGapInSeconds).mockReturnValue(0.42);

    const race = stepLap(
      createRace(setupOf({ paces: [80, 83], balance: oneCompound })),
      oneCompound,
    );

    const [leader, follower] = race.cars;
    expect((follower?.raceTimeInSeconds ?? NaN) - (leader?.raceTimeInSeconds ?? NaN)).toBeCloseTo(
      0.42,
      10,
    );
  });
});
