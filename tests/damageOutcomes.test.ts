import { describe, expect, it } from 'vitest';
import type { CarDamage, RaceState } from '../engine/racing';
import { damageOnLastLapOf, damageOutcomesOf } from '../scripts/damageOutcomes';

const damageWith = (kinds: Partial<CarDamage>): CarDamage => ({
  permanentInSecondsPerLap: 0,
  frontWingInSecondsPerLap: 0,
  blownTyreInSecondsPerLap: 0,
  ...kinds,
});
const permanent = damageWith({ permanentInSecondsPerLap: 0.3 });
const frontWing = damageWith({ frontWingInSecondsPerLap: 0.5 });
const blownTyre = damageWith({ blownTyreInSecondsPerLap: 27 });

interface TestCar {
  readonly id: string;
  readonly damage?: CarDamage;
  readonly stopLaps?: readonly number[];
  readonly plannedLaps?: readonly number[];
}

/* The race after `lapsCompleted` laps, with only what the damage outcomes read. */
const raceAfter = (
  lapsCompleted: number,
  cars: readonly TestCar[],
  lastLapIncidents: readonly unknown[] = [],
): RaceState =>
  ({
    lapsCompleted,
    lastLapIncidents,
    cars: cars.map(({ id, damage = null, stopLaps = [], plannedLaps = [] }) => ({
      entry: { driverId: id },
      damage,
      stopsMade: stopLaps.map((lap) => ({ lap, compound: 'hard' })),
      plannedStops: plannedLaps.map((lap) => ({ lap, compound: 'hard' })),
    })),
  }) as unknown as RaceState;

const hit = (driverId: string, damage?: CarDamage) => ({
  driverId,
  retired: false,
  lostTimeInSeconds: 3,
  ...(damage && { damage }),
});
const contact = (...cars: readonly unknown[]) => ({ kind: 'contact', at: 0.5, cars });

describe('damageOutcomesOf', () => {
  it('counts the cars that carry on from contact and the damage by kind', () => {
    const cars = [{ id: 'ann' }, { id: 'bob' }];
    const laps = [
      raceAfter(0, cars),
      raceAfter(1, cars, [contact(hit('ann', permanent), hit('bob', frontWing))]),
      raceAfter(2, cars, [
        contact(hit('ann', blownTyre), hit('bob')),
        contact({ driverId: 'cal', retired: true, lostTimeInSeconds: 0 }, hit('ann', frontWing)),
        { kind: 'error', at: 0.8, cars: [hit('bob')] },
      ]),
    ];

    expect(damageOutcomesOf(laps)).toEqual({
      carsCarryingOn: 5,
      carsDamaged: 4,
      permanent: 1,
      frontWing: 2,
      blownTyre: 1,
      unplannedStops: 0,
      newFrontWings: 0,
    });
  });

  it('counts a stop on the lap of the hit only when it was not planned', () => {
    const lapsWith = (plannedLaps: readonly number[]) => [
      raceAfter(0, [{ id: 'ann', plannedLaps }]),
      raceAfter(1, [{ id: 'ann', stopLaps: [1] }], [contact(hit('ann', blownTyre))]),
    ];

    expect(damageOutcomesOf(lapsWith([8])).unplannedStops).toBe(1);
    expect(damageOutcomesOf(lapsWith([1])).unplannedStops).toBe(0);
  });

  it('counts no unplanned stop on a later lap, or for a car that was not damaged', () => {
    const laps = [
      raceAfter(0, [{ id: 'ann' }, { id: 'bob' }]),
      raceAfter(
        1,
        [
          { id: 'ann', damage: blownTyre },
          { id: 'bob', stopLaps: [1] },
        ],
        [contact(hit('ann', blownTyre), hit('bob'))],
      ),
      raceAfter(2, [
        { id: 'ann', stopLaps: [2] },
        { id: 'bob', stopLaps: [1] },
      ]),
    ];

    expect(damageOutcomesOf(laps).unplannedStops).toBe(0);
  });

  it('counts a new front wing on the lap of the hit and on a later one', () => {
    const hitLap = [contact(hit('ann', frontWing), hit('bob', frontWing))];
    const laps = [
      raceAfter(0, [{ id: 'ann' }, { id: 'bob' }]),
      raceAfter(
        1,
        [
          { id: 'ann', stopLaps: [1] },
          { id: 'bob', damage: frontWing },
        ],
        hitLap,
      ),
      raceAfter(2, [
        { id: 'ann', stopLaps: [1] },
        { id: 'bob', stopLaps: [2] },
      ]),
    ];

    expect(damageOutcomesOf(laps).newFrontWings).toBe(2);
  });

  it('counts no new front wing at a stop that leaves the damaged one on', () => {
    const laps = [
      raceAfter(0, [{ id: 'ann', damage: frontWing }]),
      raceAfter(1, [{ id: 'ann', damage: frontWing, stopLaps: [1] }]),
    ];

    expect(damageOutcomesOf(laps).newFrontWings).toBe(0);
  });
});

describe('damageOnLastLapOf', () => {
  it('lists the damage of that car alone, from every hit that did any', () => {
    const race = raceAfter(
      1,
      [],
      [
        contact(hit('ann', permanent), hit('bob', blownTyre)),
        contact(hit('ann', frontWing), hit('cal')),
      ],
    );

    expect(damageOnLastLapOf(race, 'ann')).toEqual([permanent, frontWing]);
    expect(damageOnLastLapOf(race, 'cal')).toEqual([]);
    expect(damageOnLastLapOf({}, 'ann')).toEqual([]);
  });
});
