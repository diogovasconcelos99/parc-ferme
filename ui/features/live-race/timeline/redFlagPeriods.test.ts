import { describe, expect, it } from 'vitest';
import { fakeCircuitRaceLaps } from '../../../testing/fakeCircuitRaceLaps';
import { fakeRedFlagRaceLaps } from '../../../testing/fakeRedFlagRaceLaps';
import {
  carSuspensionsOf,
  isJustRestarted,
  lapEndStatesOf,
  redFlagAt,
  redFlagPeriodsOf,
} from './redFlagPeriods';

const periods = redFlagPeriodsOf(fakeRedFlagRaceLaps);

describe('redFlagPeriodsOf', () => {
  it('has the race suspended as the first car comes in', () => {
    expect(periods).toMatchObject([
      { stoppedAfterLap: 2, calledAtInSeconds: 150, suspendedAtInSeconds: 215 },
    ]);
  });

  it('has none for a race without one', () => {
    expect(redFlagPeriodsOf(fakeCircuitRaceLaps)).toEqual([]);
  });
});

it('is out from the call until the restart, which is news for a few seconds', () => {
  const at = (seconds: number) => [
    redFlagAt(periods, seconds) !== undefined,
    isJustRestarted(periods, seconds),
  ];

  expect([149.9, 150, 229.9, 230, 235.9, 236].map(at)).toEqual([
    [false, false],
    [true, false],
    [true, false],
    [false, true],
    [false, true],
    [false, false],
  ]);
});

describe('lapEndStatesOf', () => {
  it('has the cars at the time they came in after the lap the race stopped on', () => {
    const times = lapEndStatesOf(fakeRedFlagRaceLaps).map(({ cars }) =>
      cars.slice(0, 2).map(({ raceTimeInSeconds }) => raceTimeInSeconds),
    );

    expect(times).toEqual([
      [0, 2],
      [100, 102],
      [215, 230],
      [330, 331],
      [430, 432],
    ]);
  });

  it('is the race as it is without a red flag', () => {
    expect(lapEndStatesOf(fakeCircuitRaceLaps)).toBe(fakeCircuitRaceLaps);
  });
});

describe('carSuspensionsOf', () => {
  const beaAfter = (lap: number) => {
    const car = fakeRedFlagRaceLaps[lap]?.cars[1];
    if (!car) throw new Error('Bea is in the fake race');
    return car;
  };

  it('has a car come in on its old tyres and plan, and start again in its place', () => {
    const suspensions = carSuspensionsOf(
      fakeRedFlagRaceLaps,
      fakeRedFlagRaceLaps.map((_, lap) => beaAfter(lap)),
    );

    expect(suspensions).toMatchObject([
      {
        afterLap: 2,
        restartsAtInSeconds: 230,
        startsAgainAtInSeconds: 230.5,
        arrivedAs: {
          raceTimeInSeconds: 230,
          stopsMade: [],
          tyreAge: 2,
          plannedStops: [{ lap: 3, compound: 'hard' }],
        },
      },
    ]);
  });

  it('keeps the damage done on the lap until the restart, which puts it right', () => {
    const damage = {
      permanentInSecondsPerLap: 0,
      frontWingInSecondsPerLap: 0.6,
      blownTyreInSecondsPerLap: 0,
    };
    const withDamage = fakeRedFlagRaceLaps.map((race) => ({
      ...race,
      lastLapIncidents: race.lastLapIncidents?.map((incident) => ({
        ...incident,
        cars: incident.cars.map((car) => (car.driverId === 'bea' ? { ...car, damage } : car)),
      })),
    }));
    const [suspension] = carSuspensionsOf(
      withDamage,
      fakeRedFlagRaceLaps.map((_, lap) => beaAfter(lap)),
    );

    expect(suspension?.arrivedAs.damage).toEqual(damage);
  });

  it('has none for a car that is out by then', () => {
    expect(
      carSuspensionsOf(
        fakeRedFlagRaceLaps,
        fakeRedFlagRaceLaps.slice(0, 2).flatMap(({ cars }) => cars[2] ?? []),
      ),
    ).toEqual([]);
  });
});
