import { beforeEach, describe, expect, it, vi } from 'vitest';
import { circuit, oneCompound, setupOf, stepLapsToFlag } from '../../testing/fakeRace';
import type { RaceBalance } from '../balance';
import { createRace } from '../createRace';
import { lapNoiseDeviationInSeconds, noisyFollowingGapInSeconds } from '../raceNoise';
import { raceResultOf } from '../raceResult';
import { stepLap } from '../raceState';

vi.mock('../raceNoise');

/* No noise, unless a test asks for it: every lap and every held-up gap is exactly its value. */
beforeEach(() => {
  vi.mocked(lapNoiseDeviationInSeconds).mockReturnValue(0);
  vi.mocked(noisyFollowingGapInSeconds).mockImplementation(
    (followingGapInSeconds) => followingGapInSeconds,
  );
});

describe('crashes', () => {
  /* The first of the circuit's spots sees a move from any car close behind. */
  const crashing = (contactChanceAtEqualPace: number): RaceBalance => ({
    ...oneCompound,
    overtaking: {
      ...oneCompound.overtaking,
      evenPassChanceDeltaInSeconds: 0.5,
      battles: {
        towInSeconds: 0.5,
        dirtyAirInSecondsPerLap: 0,
        fightLossInSeconds: 0,
        deniedMovesPerPass: 100,
      },
    },
    crashes: {
      ...oneCompound.crashes,
      contactChanceAtEqualPace,
      oneRetiresShare: 0,
      bothRetireShare: 1,
    },
  });
  const raced = (raceBalance: RaceBalance, crashesEnabled?: boolean) => {
    const setup = setupOf({
      paces: [80, 80, 80, 80],
      balance: raceBalance,
      circuit: { ...circuit, id: 'albert-park' },
    });
    return stepLapsToFlag(createRace({ ...setup, crashesEnabled }), raceBalance);
  };

  const erring = (errors: Partial<RaceBalance['errors']>): RaceBalance => ({
    ...crashing(0),
    errors: { ...oneCompound.errors, ...errors },
  });

  it('retires a car on its own error, with the cause', () => {
    const race = raced(erring({ retirementChancePerRace: 1 }));

    expect(race.cars.map((car) => car.retirementCause)).toEqual([
      'error',
      'error',
      'error',
      'error',
    ]);
    expect(race.cars.every((car) => car.retiredOnLap === 1)).toBe(true);
  });

  it.each([
    { chance: 'spinChancePerRace', kind: 'error' },
    { chance: 'wideMomentChancePerRace', kind: 'wide-moment' },
  ])('costs a car time on its own error, and it carries on ($chance)', ({ chance, kind }) => {
    const race = raced(erring({ [chance]: 1 }));
    const clean = raced(erring({}));

    expect(race.cars.every((car) => car.retiredOnLap === null)).toBe(true);
    expect(race.cars[0]?.raceTimeInSeconds).toBeGreaterThan(clean.cars[0]?.raceTimeInSeconds ?? 0);
    expect(race.lastLapIncidents?.map((incident) => incident.kind)).toEqual(
      race.cars.map(() => kind),
    );
  });

  it('has drivers err far more in the wet, and most of all on slicks', () => {
    const spinning = erring({ spinChancePerRace: 0.2 });
    const spinsOn = (wetness: number, startingCompound: 'soft' | 'intermediate') => {
      let spins = 0;
      for (let seed = 0; seed < 300; seed++) {
        const setup = setupOf({
          paces: [80, 80, 80, 80],
          strategies: Object.fromEntries(
            ['a', 'b', 'c', 'd'].map((id) => [id, { startingCompound, stops: [] }]),
          ),
          balance: spinning,
          seed,
          circuit: { ...circuit, id: 'albert-park' },
        });
        const weather = { showers: [], wetnessByLap: Array<number>(circuit.laps).fill(wetness) };
        const race = stepLap({ ...createRace(setup), weather }, spinning);
        spins += race.lastLapIncidents?.length ?? 0;
      }
      return spins;
    };
    const dry = spinsOn(0, 'soft');
    const onIntermediates = spinsOn(0.5, 'intermediate');
    const onSlicks = spinsOn(0.5, 'soft');

    expect(dry).toBeGreaterThan(0);
    expect(onIntermediates).toBeGreaterThan(1.4 * dry);
    expect(onSlicks).toBeGreaterThan(1.4 * onIntermediates);
  });

  it('runs a race with crashes off without any driver errors', () => {
    const off = raced(erring({ retirementChancePerRace: 1 }), false);

    const clean = raced(erring({}));

    expect(off.lapsCompleted).toBe(clean.lapsCompleted);
    expect(off.cars.map((car) => car.raceTimeInSeconds)).toEqual(
      clean.cars.map((car) => car.raceTimeInSeconds),
    );
    expect(off.cars.every((car) => car.retiredOnLap === null)).toBe(true);
  });

  it('retires cars that hit each other, with the cause, on the lap it happened', () => {
    const race = raced(crashing(1));
    const retired = race.cars.filter((car) => car.retiredOnLap !== null);

    expect(retired.length).toBeGreaterThanOrEqual(2);
    expect(retired.every((car) => car.retirementCause === 'crash')).toBe(true);
    expect(raceResultOf(race, [], oneCompound).details?.retirementCauses).toEqual(
      retired.map(() => 'crash'),
    );
  });

  it('runs a race with crashes off just as one where contact never happens', () => {
    const off = raced(crashing(1), false);

    expect(off).toEqual({ ...raced(crashing(0)), crashesEnabled: false });
    expect(off.cars.every((car) => car.retiredOnLap === null)).toBe(true);
  });
});
