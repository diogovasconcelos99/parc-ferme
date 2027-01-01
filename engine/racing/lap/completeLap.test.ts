import { beforeEach, describe, expect, it, vi } from 'vitest';
import {
  carOf,
  circuit,
  gridOf,
  noStops,
  oneCompound,
  oneStop,
  setupOf,
  stepLaps,
  stepLapsToFlag,
} from '../../testing/fakeRace';
import type { RaceBalance } from '../balance';
import { createRace, type RaceSetup } from '../createRace';
import { lapNoiseDeviationInSeconds, noisyFollowingGapInSeconds } from '../raceNoise';
import { runToFlag, stepLap } from '../raceState';
import type { CarDamage, Circuit, Penalty, RaceState, Strategy } from '../schema';

vi.mock('../raceNoise');

/* No noise, unless a test asks for it: every lap and every held-up gap is exactly its value. */
beforeEach(() => {
  vi.mocked(lapNoiseDeviationInSeconds).mockReturnValue(0);
  vi.mocked(noisyFollowingGapInSeconds).mockImplementation(
    (followingGapInSeconds) => followingGapInSeconds,
  );
});

describe('the fastest lap', () => {
  /* On medium, half a second a lap slower, until the stop on lap 3, then on soft. */
  const strategies = {
    a: { startingCompound: 'medium', stops: [{ lap: 3, compound: 'soft' }] },
  } as const;
  const race = createRace(setupOf({ paces: [80], strategies }));
  const fastestAfter = (laps: number) => stepLaps(race, laps).fastestLap;

  it('is null on the grid, then the quickest lap so far', () => {
    expect(race.fastestLap).toBeNull();
    expect(fastestAfter(3)).toMatchObject({
      driverId: 'a',
      lap: 1,
      lapTimeInSeconds: 92.4,
    });
    expect(fastestAfter(4)).toMatchObject({ driverId: 'a', lap: 4, lapTimeInSeconds: 91.9 });
  });

  it('stays with whoever set it first when it is only equalled', () => {
    expect(fastestAfter(circuit.laps)?.lap).toBe(4);
    const { fastestLap } = stepLapsToFlag(createRace(setupOf({ paces: [80, 80] })));
    expect(fastestLap).toMatchObject({ driverId: 'a', lap: 1 });
  });

  it('is kept when the car that set it retires', () => {
    const afterLapOne = stepLap(race, oneCompound);
    const [car] = afterLapOne.cars;
    if (!car) throw new Error('The race has a car');
    const breakingDown = { ...afterLapOne, cars: [{ ...car, failureChancePerLap: 1 }] };

    const next = stepLap(breakingDown, oneCompound);

    expect(carOf(next, 'a').retiredOnLap).toBe(2);
    expect(next.fastestLap).toEqual(afterLapOne.fastestLap);
  });
});

describe('penalties', () => {
  const penalty: Penalty = { driverId: 'a', givenOnLap: 1, sizeInSeconds: 5, servedOnLap: null };
  const withPenalty = (race: RaceState): RaceState => ({ ...race, penalties: [penalty] });
  const timeOf = (race: RaceState, driverId = 'a') => carOf(race, driverId).raceTimeInSeconds;

  describe('to serve', () => {
    const afterTwoLaps = () => stepLaps(createRace(setupOf({ strategies: { a: oneStop(4) } })), 2);

    it('change nothing on track until a stop', () => {
      const penalised = stepLap(withPenalty(afterTwoLaps()), oneCompound);

      expect(penalised).toEqual({
        ...stepLap(afterTwoLaps(), oneCompound),
        penalties: [penalty],
      });
    });

    it('make the next stop longer, once', () => {
      const stopped = stepLaps(withPenalty(afterTwoLaps()), 2);

      expect(timeOf(stopped) - timeOf(stepLaps(afterTwoLaps(), 2))).toBeCloseTo(5);
      expect(carOf(stopped, 'a').lastLapExtraStopInSeconds).toBe(5);
      expect(stopped.penalties).toEqual([{ ...penalty, servedOnLap: 4 }]);
      expect(carOf(stepLap(stopped, oneCompound), 'a').lastLapExtraStopInSeconds).toBeUndefined();
    });

    it('are all served at one stop, however many there are', () => {
      const penalties = [penalty, { ...penalty, givenOnLap: 2, sizeInSeconds: 10 }];
      const stopped = stepLaps({ ...afterTwoLaps(), penalties }, 2);

      expect(timeOf(stopped) - timeOf(stepLaps(afterTwoLaps(), 2))).toBeCloseTo(15);
      expect(stopped.penalties.map(({ servedOnLap }) => servedOnLap)).toEqual([4, 4]);
    });

    it('come on top of a new front wing', () => {
      const race = stepLap(afterTwoLaps(), oneCompound);
      const damage: CarDamage = {
        permanentInSecondsPerLap: 0,
        frontWingInSecondsPerLap: 2,
        blownTyreInSecondsPerLap: 0,
      };
      const damaged = {
        ...race,
        cars: race.cars.map((car) => (car.entry.driverId === 'a' ? { ...car, damage } : car)),
      };
      const stopped = stepLap(withPenalty(damaged), oneCompound);

      expect(carOf(stopped, 'a')).toMatchObject({
        damage: null,
        lastLapExtraStopInSeconds: 7.5 + 5,
      });
    });
  });

  describe('to serve with the safety car out', () => {
    /* The safety car as the third lap starts, on which car a first reaches the pit entry. */
    const behindSafetyCar = (race: RaceState): RaceState => {
      const safetyCar = {
        calledOnLap: 2,
        calledAtInSeconds: timeOf(race) - 1,
        lastLap: 6,
        firstPitEntryLaps: { a: 4 },
        joinsOnLap: 5,
      };
      return { ...race, safetyCar, safetyCars: [safetyCar] };
    };
    const raceAlone = (strategy: Strategy) =>
      behindSafetyCar(
        stepLaps(createRace(setupOf({ paces: [80], strategies: { a: strategy } })), 2),
      );

    it('take as long as ever, though the stop itself is cheaper', () => {
      const race = raceAlone(oneStop(3));
      const penalised = stepLap(withPenalty(race), oneCompound);

      expect(timeOf(penalised) - timeOf(stepLap(race, oneCompound))).toBeCloseTo(5);
      expect(penalised.penalties[0]?.servedOnLap).toBe(3);
    });

    it('are one more reason for a team to box', () => {
      const race = raceAlone(noStops);
      /* On tyres that do not wear, a stop gains nothing but serving the penalty. */
      const gainToBox = { leastGainToBoxInSeconds: 4, mostGainToBoxInSeconds: 4 };
      const weighing = { ...oneCompound, safetyCar: { ...oneCompound.safetyCar, ...gainToBox } };
      const stopsAfter = (from: RaceState) => carOf(stepLaps(from, 2, weighing), 'a').stopsMade;

      expect(stopsAfter(race)).toEqual([]);
      expect(stopsAfter(withPenalty(race))).toMatchObject([{ lap: 4 }]);
    });
  });

  describe('from contact', () => {
    const albertPark: Circuit = { ...circuit, laps: 30, id: 'albert-park' };
    /* Every move is a contact, and the attacking driver's fault unless told otherwise. */
    const blaming = (
      penalties: Partial<RaceBalance['penalties']> = {},
      crashes: Partial<RaceBalance['crashes']> = {},
    ): RaceBalance => ({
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
        contactChanceAtEqualPace: 1,
        oneRetiresShare: 0,
        bothRetireShare: 0,
        ...crashes,
      },
      penalties: { ...oneCompound.penalties, attackerAtFaultShare: 1, ...penalties },
    });
    const start = (raceBalance: RaceBalance, options: Partial<RaceSetup> = {}) => {
      const paces = [80, 80, 80, 80];
      const strategies = Object.fromEntries(
        gridOf(paces.length).map(({ driverId }) => [driverId, oneStop(20)]),
      );
      const setup = setupOf({ paces, balance: raceBalance, circuit: albertPark, strategies });
      return createRace({ ...setup, ...options });
    };
    const firstLap = (raceBalance: RaceBalance, options?: Partial<RaceSetup>) =>
      stepLap(start(raceBalance, options), raceBalance);
    const touchedIn = (race: RaceState, place: 0 | 1) =>
      race.lastLapIncidents?.map(({ cars }) => cars[place]?.driverId) ?? [];
    const nextStopOf = (race: RaceState, driverId: string) =>
      carOf(race, driverId).plannedStops[0]?.lap;

    it('go to the driver at fault at the end of the lap, and leave the lap as it was', () => {
      const race = firstLap(blaming());
      const blameless = firstLap(blaming({ attackerAtFaultShare: 0 }));

      expect(race.penalties.length).toBeGreaterThan(0);
      expect(race.penalties).toEqual(
        touchedIn(race, 0).map((driverId) => ({ ...penalty, driverId })),
      );
      expect(race.cars.map((car) => [car.entry.driverId, car.raceTimeInSeconds])).toEqual(
        blameless.cars.map((car) => [car.entry.driverId, car.raceTimeInSeconds]),
      );
      expect(blameless.penalties).toEqual([]);
    });

    it('can go to the driver being passed', () => {
      const race = firstLap(blaming({ attackerAtFaultShare: 0, defenderAtFaultShare: 1 }));

      expect(race.penalties.map(({ driverId }) => driverId)).toEqual(touchedIn(race, 1));
    });

    it('have the team bring its next stop forward, and no other team', () => {
      const race = firstLap(blaming({ earlierStopWindowInSeconds: 2 }));
      const penalised = new Set(race.penalties.map(({ driverId }) => driverId));

      for (const { entry } of race.cars) {
        /* Each lap on hards in place of mediums costs 0.5 s, so 2 s buys four laps. */
        expect(nextStopOf(race, entry.driverId)).toBe(penalised.has(entry.driverId) ? 16 : 20);
      }
      expect(penalised.size).toBeLessThan(race.cars.length);
    });

    it('note the lap a stop was brought forward from until the car next stops', () => {
      const raceBalance = blaming({ earlierStopWindowInSeconds: 2 });
      const race = firstLap(raceBalance);
      const driverId = race.penalties[0]?.driverId ?? '';
      const stopForPenalty = { lap: 16, plannedForLap: 20 };

      expect(carOf(race, driverId).stopForPenalty).toEqual(stopForPenalty);
      expect(
        race.cars.filter(
          (car) => car.stopForPenalty && nextStopOf(race, car.entry.driverId) !== 16,
        ),
      ).toEqual([]);
      const noMoreContact = {
        ...raceBalance,
        crashes: { ...raceBalance.crashes, contactChanceAtEqualPace: 0 },
      };
      const beforeStop = stepLaps(race, 14, noMoreContact);
      expect(carOf(beforeStop, driverId).stopForPenalty).toEqual(stopForPenalty);
      expect(carOf(stepLap(beforeStop, noMoreContact), driverId).stopForPenalty).toBeUndefined();
    });

    it('note nothing when no earlier stop costs little enough', () => {
      const race = firstLap(blaming({ earlierStopWindowInSeconds: 0 }));

      expect(race.penalties.length).toBeGreaterThan(0);
      expect(race.cars.filter((car) => car.stopForPenalty)).toEqual([]);
    });

    it('leave the plan alone for a team that already has one to serve', () => {
      const raceBalance = blaming();
      const pending = gridOf(4).map(({ driverId }) => ({ ...penalty, driverId }));
      const race = stepLap({ ...start(raceBalance), penalties: pending }, raceBalance);

      expect(race.penalties.length).toBeGreaterThan(pending.length);
      expect(race.cars.map((car) => car.plannedStops[0]?.lap)).toEqual([20, 20, 20, 20]);
    });

    it('are bigger for putting a car out, and leave the plan alone once the safety car is out', () => {
      const oneRetires = blaming({}, { oneRetiresShare: 1 });
      const never = { leastGainToBoxInSeconds: 1000, mostGainToBoxInSeconds: 1000 };
      const raceBalance = {
        ...oneRetires,
        safetyCar: { ...oneRetires.safetyCar, ...never, chanceAfterCrash: 1 },
      };
      const races = Array.from({ length: 20 }, (_, seed) => firstLap(raceBalance, { seed }));
      const penalisedRaces = races.filter(({ penalties }) => penalties.length > 0);

      expect(penalisedRaces.length).toBeGreaterThan(0);
      for (const race of penalisedRaces) {
        expect(race.safetyCar).toBeDefined();
        for (const { driverId, sizeInSeconds } of race.penalties) {
          expect(sizeInSeconds).toBe(10);
          expect(carOf(race, driverId).retiredOnLap).toBeNull();
          expect(nextStopOf(race, driverId)).toBe(20);
        }
      }
    });

    it('never come with crashes off', () => {
      expect(firstLap(blaming(), { crashesEnabled: false }).penalties).toEqual([]);
    });

    it('play out the same lap by lap or straight to the flag', () => {
      const raceBalance = blaming({}, { contactChanceAtEqualPace: 0.2 });
      const race = start(raceBalance);
      const atFlag = stepLapsToFlag(race, raceBalance);

      expect(atFlag.penalties.some(({ servedOnLap }) => servedOnLap !== null)).toBe(true);
      expect(runToFlag(race, raceBalance)).toEqual(atFlag);
    });
  });
});
