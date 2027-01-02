import { beforeEach, describe, expect, it, vi } from 'vitest';
import { lapIncidentsOf, type RaceState } from '../../../../engine';
import { damageNameOf } from '../timeline/damage';
import { raceIncidentsOf } from './incidents';
import type { CarTimeline, RaceTimeline } from '../timeline/raceTimeline';

vi.mock('../../../../engine');
vi.mock('../timeline/damage');

type LapIncidents = ReturnType<typeof lapIncidentsOf>;

/* A race whose laps, from lap 1, had these incidents. */
function timelineOf(incidentsByLap: readonly LapIncidents[], cars: Partial<CarTimeline>[] = []) {
  vi.mocked(lapIncidentsOf).mockImplementation(
    ({ lapsCompleted }) => incidentsByLap[lapsCompleted - 1] ?? [],
  );
  const raceStates = Array.from(
    { length: incidentsByLap.length + 1 },
    (_, lapsCompleted) => ({ lapsCompleted }) as RaceState,
  );
  return { lapEndStates: raceStates, cars } as unknown as RaceTimeline;
}

const delayed = (driverId: string) => ({ driverId, retired: false, lostTimeInSeconds: 4 });
const out = (driverId: string) => ({ driverId, retired: true, lostTimeInSeconds: 0 });
/* What the toasts are given of a car. */
const shown = (driverId: string, retired: boolean, damage: string | null = null) => ({
  driverId,
  retired,
  damage,
  lostTimeInSeconds: retired ? null : 4,
});

beforeEach(() => {
  vi.mocked(lapIncidentsOf).mockReset();
});

describe('raceIncidentsOf', () => {
  it('names each incident by its kind and by whether a car is out of the race', () => {
    const incidents = raceIncidentsOf(
      timelineOf([
        [
          { kind: 'error', timeInSeconds: 10, share: 0.5, harmedCars: [delayed('ana')] },
          { kind: 'error', timeInSeconds: 20, share: 0.5, harmedCars: [out('bea')] },
          {
            kind: 'contact',
            timeInSeconds: 30,
            share: 0.5,
            harmedCars: [delayed('ana'), delayed('carl')],
          },
          {
            kind: 'contact',
            timeInSeconds: 40,
            share: 0.5,
            harmedCars: [out('ana'), delayed('carl')],
          },
          { kind: 'wide-moment', timeInSeconds: 50, share: 0.5, harmedCars: [delayed('bea')] },
        ],
      ]),
    );

    expect(incidents.map(({ title }) => title)).toEqual([
      'Spin',
      'Driver error',
      'Contact',
      'Crash',
      'Wide moment',
    ]);
    expect(incidents[3]?.cars).toEqual([shown('ana', true), shown('carl', false)]);
  });

  it('says what a contact damaged', () => {
    vi.mocked(damageNameOf).mockReturnValue('front wing');
    const damage = {
      permanentInSecondsPerLap: 0,
      frontWingInSecondsPerLap: 0.6,
      blownTyreInSecondsPerLap: 0,
    };
    const incidents = raceIncidentsOf(
      timelineOf([
        [
          {
            kind: 'contact',
            timeInSeconds: 10,
            share: 0.5,
            harmedCars: [{ ...delayed('ana'), damage }, delayed('bea')],
          },
        ],
      ]),
    );

    expect(incidents[0]?.cars).toEqual([shown('ana', false, 'front wing'), shown('bea', false)]);
    expect(damageNameOf).toHaveBeenCalledExactlyOnceWith(damage);
  });

  it('says what an error or a contact cost each car, unless it is out or was only damaged', () => {
    const damage = {
      permanentInSecondsPerLap: 0.3,
      frontWingInSecondsPerLap: 0,
      blownTyreInSecondsPerLap: 0,
    };
    const onlyDamaged = { driverId: 'bea', retired: false, lostTimeInSeconds: 0, damage };
    const incidents = raceIncidentsOf(
      timelineOf([
        [
          { kind: 'wide-moment', timeInSeconds: 10, share: 0.5, harmedCars: [delayed('ana')] },
          {
            kind: 'contact',
            timeInSeconds: 20,
            share: 0.5,
            harmedCars: [delayed('ana'), { ...delayed('bea'), lostTimeInSeconds: 6 }],
          },
          { kind: 'contact', timeInSeconds: 30, share: 0.5, harmedCars: [out('ana'), onlyDamaged] },
        ],
      ]),
    );

    expect(
      incidents.map(({ cars }) => cars.map(({ lostTimeInSeconds }) => lostTimeInSeconds)),
    ).toEqual([[4], [4, 6], [null, null]]);
  });

  it('leaves out a contact that harmed no one', () => {
    const timeline = timelineOf([
      [{ kind: 'contact', timeInSeconds: 10, share: 0.5, harmedCars: [] }],
    ]);

    expect(raceIncidentsOf(timeline)).toEqual([]);
  });

  it('has mechanical failures among them, in the order they happen, and no retirement twice', () => {
    const incidents = raceIncidentsOf(
      timelineOf(
        [[], [{ kind: 'contact', timeInSeconds: 150, share: 0.5, harmedCars: [out('ana')] }]],
        [
          {
            entry: { driverId: 'bea', teamId: 'beta' },
            retirementCause: 'mechanical',
            retiredOnLap: 1,
            retiresAtInSeconds: 90,
          },
          {
            entry: { driverId: 'ana', teamId: 'alpha' },
            retirementCause: 'crash',
            retiredOnLap: 2,
            retiresAtInSeconds: 150,
          },
        ],
      ),
    );

    expect(incidents).toMatchObject([
      { title: 'Mechanical failure', lap: 1, timeInSeconds: 90, cars: [shown('bea', true)] },
      { title: 'Crash', lap: 2, timeInSeconds: 150, cars: [shown('ana', true)] },
    ]);
  });
});
