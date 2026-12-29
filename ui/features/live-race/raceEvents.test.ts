import { expect, it, vi } from 'vitest';
import { fastestLapsOf } from './fastestLaps';
import { raceIncidentsOf } from './incidents';
import { raceEventsOf } from './raceEvents';
import type { RaceTimeline } from './raceTimeline';

vi.mock('./fastestLaps');
vi.mock('./incidents');

const fastestLap = (lap: number, timeInSeconds: number) => ({
  id: `fastest ${lap}`,
  driverId: 'ana',
  lap,
  lapTimeInMilliseconds: 90_000,
  timeInSeconds,
});

it('tells incidents and fastest laps in the order they happen, but no fastest lap of lap 1', () => {
  vi.mocked(raceIncidentsOf).mockReturnValue([
    { id: 'spin', title: 'Spin', lap: 2, timeInSeconds: 150, cars: [] },
  ]);
  vi.mocked(fastestLapsOf).mockReturnValue([
    fastestLap(1, 90),
    fastestLap(2, 140),
    fastestLap(3, 230),
  ]);

  expect(raceEventsOf({} as RaceTimeline).map(({ id }) => id)).toEqual([
    'fastest 2',
    'spin',
    'fastest 3',
  ]);
});
