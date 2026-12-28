import { beforeEach, describe, expect, it, vi } from 'vitest';
import { lapIncidentsOf, type RaceState } from '../../../engine';
import { raceIncidentsOf } from './incidents';
import type { CarTimeline, RaceTimeline } from './raceTimeline';

vi.mock('../../../engine');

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
  return { raceStates, cars } as unknown as RaceTimeline;
}

const unhurt = (driverId: string) => ({ driverId, retired: false });
const out = (driverId: string) => ({ driverId, retired: true });

beforeEach(() => {
  vi.mocked(lapIncidentsOf).mockReset();
});

describe('raceIncidentsOf', () => {
  it('names each incident by its kind and by whether a car is out of the race', () => {
    const incidents = raceIncidentsOf(
      timelineOf([
        [
          { kind: 'error', timeInSeconds: 10, harmedCars: [unhurt('ana')] },
          { kind: 'error', timeInSeconds: 20, harmedCars: [out('bea')] },
          { kind: 'contact', timeInSeconds: 30, harmedCars: [unhurt('ana'), unhurt('carl')] },
          { kind: 'contact', timeInSeconds: 40, harmedCars: [out('ana'), unhurt('carl')] },
        ],
      ]),
    );

    expect(incidents.map(({ title }) => title)).toEqual([
      'Spin',
      'Driver error',
      'Contact',
      'Crash',
    ]);
    expect(incidents.at(-1)?.cars).toEqual([out('ana'), unhurt('carl')]);
  });

  it('leaves out a contact that harmed no one', () => {
    const timeline = timelineOf([[{ kind: 'contact', timeInSeconds: 10, harmedCars: [] }]]);

    expect(raceIncidentsOf(timeline)).toEqual([]);
  });

  it('has mechanical failures among them, in the order they happen, and no retirement twice', () => {
    const incidents = raceIncidentsOf(
      timelineOf(
        [[], [{ kind: 'contact', timeInSeconds: 150, harmedCars: [out('ana')] }]],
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
      { title: 'Mechanical failure', lap: 1, timeInSeconds: 90, cars: [out('bea')] },
      { title: 'Crash', lap: 2, timeInSeconds: 150, cars: [out('ana')] },
    ]);
  });
});
