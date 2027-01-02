import { beforeEach, describe, expect, it, vi } from 'vitest';
import { balance, carOf, gridOf, oneCompound, oneStop, setupOf } from '../testing/fakeRace';
import { createRace } from './createRace';
import { lapNoiseDeviationInSeconds, noisyFollowingGapInSeconds } from './raceNoise';
import { breaksPitRules, raceResultOf } from './raceResult';
import { runToFlag } from './raceState';
import {
  type CarState,
  type Entry,
  type Penalty,
  raceResultSchema,
  type RaceState,
} from './schema';

vi.mock('./raceNoise');

/* No noise, unless a test asks for it: every lap and every held-up gap is exactly its value. */
beforeEach(() => {
  vi.mocked(lapNoiseDeviationInSeconds).mockReturnValue(0);
  vi.mocked(noisyFollowingGapInSeconds).mockImplementation(
    (followingGapInSeconds) => followingGapInSeconds,
  );
});

describe('raceResultOf', () => {
  const grid = gridOf(4);
  const [a, b, c, d] = grid;
  if (!a || !b || !c || !d) throw new Error('The grid has four cars');
  const finished = runToFlag(createRace(setupOf({ paces: [80, 80, 80, 80] })), oneCompound);
  const carAt = (
    entry: Entry,
    gridSlot: number,
    raced: Pick<CarState, 'raceTimeInSeconds' | 'retiredOnLap' | 'stopsMade'>,
  ): CarState => ({
    ...carOf(finished, entry.driverId),
    gridSlot,
    startingCompound: 'soft',
    lapsCompleted: raced.retiredOnLap === null ? finished.circuit.laps : raced.retiredOnLap - 1,
    ...raced,
  });
  /*
   * At the flag: c and a running, in that order, then d (out on lap 7) and b (out on lap 3). The
   * race times are round values, so the gaps can be read off them.
   */
  const atTheFlag: RaceState = {
    ...finished,
    redFlags: [
      {
        calledOnLap: 4,
        calledAtInSeconds: 350,
        stoppedAfterLap: 5,
        arrivalTimesInSeconds: { c: 470, a: 480 },
        restartsAtInSeconds: 480,
      },
    ],
    safetyCars: [
      { calledOnLap: 1, calledAtInSeconds: 60, lastLap: 3, firstPitEntryLaps: {}, joinsOnLap: 2 },
    ],
    fastestLap: { driverId: 'a', lap: 2, lapTimeInSeconds: 88.123, completedAtInSeconds: 180 },
    cars: [
      carAt(c, 2, {
        raceTimeInSeconds: 900,
        retiredOnLap: null,
        stopsMade: [{ lap: 5, compound: 'medium' }],
      }),
      carAt(a, 0, {
        raceTimeInSeconds: 912.3456,
        retiredOnLap: null,
        stopsMade: [
          { lap: 3, compound: 'hard' },
          { lap: 6, compound: 'soft' },
        ],
      }),
      carAt(d, 3, {
        raceTimeInSeconds: 540,
        retiredOnLap: 7,
        stopsMade: [{ lap: 4, compound: 'hard' }],
      }),
      carAt(b, 1, { raceTimeInSeconds: 180, retiredOnLap: 3, stopsMade: [] }),
    ],
  };

  it('classifies the running cars in finishing order, and lists the grid by grid slot', () => {
    const result = raceResultOf(atTheFlag, [], balance);

    expect(result.circuitId).toBe('test-ring');
    expect(result.grid).toEqual([a, b, c, d]);
    expect(result.classified).toEqual([c, a]);
  });

  it('keeps the retired cars in the order of the race state, the latest to retire first', () => {
    expect(raceResultOf(atTheFlag, [], balance).retired).toEqual([d, b]);
  });

  it('details each car in the order of the result: strategy codes, retirement laps and gaps', () => {
    expect(raceResultOf(atTheFlag, [], balance).details).toEqual({
      strategyCodes: ['S5M', 'S3H6S', 'S4H', 'S'],
      retiredOnLaps: [7, 3],
      retirementCauses: ['mechanical', 'mechanical'],
      lapsDown: [0, 0],
      gapsToLeaderInSeconds: [0, 12.346],
      fastestLap: { driverId: 'a', lap: 2, lapTimeInSeconds: 88.123 },
      redFlags: [{ calledOnLap: 4, stoppedAfterLap: 5 }],
      safetyCars: [{ calledOnLap: 1, lastLap: 3 }],
      penalties: [],
      wetRace: false,
    });
  });

  describe('with lapped cars', () => {
    /* c wins. Then a, a lap down, b the same 3 s later, and d, two laps down, though home first of them. */
    const onLaps = (entry: Entry, gridSlot: number, lapsCompleted: number, seconds: number) => ({
      ...carAt(entry, gridSlot, {
        raceTimeInSeconds: seconds,
        retiredOnLap: null,
        stopsMade: [{ lap: 5, compound: 'medium' as const }],
      }),
      lapsCompleted,
    });
    const lapped: RaceState = {
      ...atTheFlag,
      cars: [
        onLaps(c, 2, 10, 900),
        onLaps(a, 0, 9, 950),
        onLaps(b, 1, 9, 953),
        onLaps(d, 3, 8, 920),
      ],
    };

    it('classifies by laps completed, then by time, with gaps to the first car on as many', () => {
      const result = raceResultOf(lapped, [], balance);

      expect(result.classified).toEqual([c, a, b, d]);
      expect(result.details?.lapsDown).toEqual([0, 1, 1, 2]);
      expect(result.details?.gapsToLeaderInSeconds).toEqual([0, 0, 3, 0]);
      expect(raceResultSchema.parse(result)).toEqual(result);
    });

    it('moves a car down by its penalty only among those on as many laps', () => {
      const penalties = [
        { driverId: 'c', givenOnLap: 2, sizeInSeconds: 60, servedOnLap: null },
        { driverId: 'a', givenOnLap: 2, sizeInSeconds: 60, servedOnLap: null },
      ];
      const result = raceResultOf({ ...lapped, penalties }, [], balance);

      expect(result.classified).toEqual([c, b, a, d]);
      expect(result.details?.gapsToLeaderInSeconds).toEqual([0, 0, 57, 0]);
    });

    it('lists the laps a disqualified car is down after those of the classified ones', () => {
      const onOneCompound = lapped.cars.map((car) =>
        car.entry.driverId === 'b' ? { ...car, stopsMade: [] } : car,
      );
      const result = raceResultOf({ ...lapped, cars: onOneCompound }, [], balance);

      expect(result.disqualified).toEqual([b]);
      expect(result.details?.lapsDown).toEqual([0, 1, 2, 1]);
    });
  });

  it('labels a race wet with one lap quicker on intermediates', () => {
    const rainedOn = (...wetnessByLap: number[]) =>
      raceResultOf({ ...atTheFlag, weather: { showers: [], wetnessByLap } }, [], balance);

    expect(rainedOn(0, 0.3, 0).details?.wetRace).toBe(true);
    expect(rainedOn(0, 0.2, 0).details?.wetRace).toBe(false);
  });

  describe('with penalties', () => {
    const penaltyOf = (driverId: string, penalty: Partial<Penalty> = {}): Penalty => ({
      driverId,
      givenOnLap: 2,
      sizeInSeconds: 10,
      servedOnLap: null,
      ...penalty,
    });
    const resultWith = (...penalties: Penalty[]) =>
      raceResultOf({ ...atTheFlag, penalties }, [], balance);
    /* c crosses the line this far ahead of a, with 5 s to add. */
    const resultWithLeadOf = (leadInSeconds: number) =>
      raceResultOf(
        {
          ...atTheFlag,
          penalties: [penaltyOf('c', { sizeInSeconds: 5 })],
          cars: atTheFlag.cars.map((car) =>
            car.entry.driverId === a.driverId
              ? { ...car, raceTimeInSeconds: 900 + leadInSeconds }
              : car,
          ),
        },
        [],
        balance,
      );

    it.each([5, 4.9997, 5.0003])(
      'keeps a car ahead whose lead of %s s shows as just its penalty',
      (leadInSeconds) => {
        const result = resultWithLeadOf(leadInSeconds);

        expect(result.classified).toEqual([c, a]);
        expect(result.details?.gapsToLeaderInSeconds).toEqual([0, 0]);
      },
    );

    it('puts a car behind whose lead shows as a thousandth short of its penalty', () => {
      const result = resultWithLeadOf(4.9993);

      expect(result.classified).toEqual([a, c]);
      expect(result.details?.gapsToLeaderInSeconds).toEqual([0, 0.001]);
    });

    it('adds those not served to the time at the flag, for the order and the gaps', () => {
      const penalties = [penaltyOf('c'), penaltyOf('c', { sizeInSeconds: 5 })];
      const result = resultWith(...penalties);

      expect(result.classified).toEqual([a, c]);
      expect(result.details).toMatchObject({
        strategyCodes: ['S3H6S', 'S5M', 'S4H', 'S'],
        gapsToLeaderInSeconds: [0, 2.654],
        penalties,
      });
      expect(raceResultSchema.safeParse(result).success).toBe(true);
    });

    it('counts in the gap of a winner who keeps the win', () => {
      const result = resultWith(penaltyOf('c'));

      expect(result.classified).toEqual([c, a]);
      expect(result.details?.gapsToLeaderInSeconds).toEqual([0, 2.346]);
    });

    it('adds nothing for one already served', () => {
      const result = resultWith(penaltyOf('c', { sizeInSeconds: 20, servedOnLap: 5 }));

      expect(result.classified).toEqual([c, a]);
      expect(result.details?.gapsToLeaderInSeconds).toEqual([0, 12.346]);
    });
  });

  it('codes the stops each car made, which for a car still running are all it planned', () => {
    const race = runToFlag(
      createRace(setupOf({ balance, strategies: { a: oneStop(4), b: oneStop(6) } })),
      balance,
    );

    const result = raceResultOf(race, [], balance);
    const codeByDriver = Object.fromEntries(
      result.classified.map((car, index) => [car.driverId, result.details?.strategyCodes[index]]),
    );

    expect(codeByDriver).toEqual({ a: 'M4H', b: 'M6H' });
  });

  it('records the qualifying failures as given, in a result the schema accepts', () => {
    const result = raceResultOf(atTheFlag, [d], balance);

    expect(result.qualifyingFailures).toEqual([d]);
    expect(raceResultSchema.parse(result)).toEqual(result);
  });

  describe('against the two-compound rule', () => {
    /* At the flag: a, c and d running, in that order, b out on lap 3. Only c raced on one compound. */
    const withOneCompoundFinisher: RaceState = {
      ...atTheFlag,
      cars: [
        carAt(a, 0, {
          raceTimeInSeconds: 900,
          retiredOnLap: null,
          stopsMade: [{ lap: 5, compound: 'medium' }],
        }),
        carAt(c, 2, {
          raceTimeInSeconds: 904,
          retiredOnLap: null,
          stopsMade: [{ lap: 6, compound: 'soft' }],
        }),
        carAt(d, 3, {
          raceTimeInSeconds: 910.5,
          retiredOnLap: null,
          stopsMade: [{ lap: 4, compound: 'hard' }],
        }),
        carAt(b, 1, { raceTimeInSeconds: 180, retiredOnLap: 3, stopsMade: [] }),
      ],
    };
    const result = raceResultOf(withOneCompoundFinisher, [], balance);

    it('disqualifies a car that takes the flag on one compound, and moves the cars behind up', () => {
      expect(result.classified).toEqual([a, d]);
      expect(result.disqualified).toEqual([c]);
      expect(result.retired).toEqual([b]);
    });

    it('details the disqualified cars last, with no gap, in a result the schema accepts', () => {
      expect(result.details).toEqual({
        strategyCodes: ['S5M', 'S4H', 'S', 'S6S'],
        retiredOnLaps: [3],
        retirementCauses: ['mechanical'],
        lapsDown: [0, 0, 0],
        gapsToLeaderInSeconds: [0, 10.5],
        fastestLap: { driverId: 'a', lap: 2, lapTimeInSeconds: 88.123 },
        redFlags: [{ calledOnLap: 4, stoppedAfterLap: 5 }],
        safetyCars: [{ calledOnLap: 1, lastLap: 3 }],
        penalties: [],
        wetRace: false,
      });
      expect(raceResultSchema.parse(result)).toEqual(result);
    });

    it('keeps a car that broke down on one compound retired, not disqualified', () => {
      expect(result.retired).toContainEqual(b);
      expect(result.disqualified).not.toContainEqual(b);
    });

    it('lists no disqualified cars at all when every finisher meets the rule', () => {
      expect(raceResultOf(atTheFlag, [], balance)).not.toHaveProperty('disqualified');
    });

    it('disqualifies nobody when the pit rules ask for one compound', () => {
      const lenient = raceResultOf(withOneCompoundFinisher, [], oneCompound);

      expect(lenient.classified).toEqual([a, c, d]);
      expect(lenient).not.toHaveProperty('disqualified');
    });

    it('disqualifies every finisher in finishing order when none meets the rule', () => {
      const allOnSofts: RaceState = {
        ...withOneCompoundFinisher,
        cars: withOneCompoundFinisher.cars.map((car) => ({ ...car, stopsMade: [] })),
      };
      const everyoneOut = raceResultOf(allOnSofts, [], balance);

      expect(everyoneOut.classified).toEqual([]);
      expect(everyoneOut.disqualified).toEqual([a, c, d]);
      expect(everyoneOut.details?.gapsToLeaderInSeconds).toEqual([]);
    });
  });

  it('refuses a race before the flag, or qualifying failures that are not the back of the grid', () => {
    expect(() => raceResultOf({ ...atTheFlag, lapsCompleted: 9 }, [], balance)).toThrow(/not over/);
    expect(() => raceResultOf(atTheFlag, [a], balance)).toThrow(/back of the grid/);
    expect(() => raceResultOf(atTheFlag, [d, c], balance)).toThrow(/back of the grid/);
  });
});

describe('breaksPitRules', () => {
  const twoCompounds = balance.pitRules;
  const car = (
    raced: Partial<Pick<CarState, 'retiredOnLap' | 'startingCompound' | 'stopsMade'>>,
  ): Pick<CarState, 'retiredOnLap' | 'startingCompound' | 'stopsMade'> => ({
    retiredOnLap: null,
    startingCompound: 'medium',
    stopsMade: [],
    ...raced,
  });

  it('is broken by a running car on fewer compounds than the rules ask for', () => {
    expect(breaksPitRules(car({}), twoCompounds)).toBe(true);
    expect(breaksPitRules(car({ stopsMade: [{ lap: 4, compound: 'medium' }] }), twoCompounds)).toBe(
      true,
    );
  });

  it('is met once a stop puts the car on another compound, even for the last laps only', () => {
    expect(breaksPitRules(car({ stopsMade: [{ lap: 9, compound: 'hard' }] }), twoCompounds)).toBe(
      false,
    );
  });

  it('is never broken by a car that broke down, or under a one-compound rule', () => {
    expect(breaksPitRules(car({ retiredOnLap: 6 }), twoCompounds)).toBe(false);
    expect(breaksPitRules(car({}), oneCompound.pitRules)).toBe(false);
  });

  it('is never broken by a car that has raced on intermediates or full wets', () => {
    expect(breaksPitRules(car({ startingCompound: 'wet' }), twoCompounds)).toBe(false);
    expect(
      breaksPitRules(car({ stopsMade: [{ lap: 4, compound: 'intermediate' }] }), twoCompounds),
    ).toBe(false);
  });
});
