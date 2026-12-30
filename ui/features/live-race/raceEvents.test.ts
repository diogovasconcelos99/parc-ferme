import { expect, it, vi } from 'vitest';
import { fastestLapsOf } from './fastestLaps';
import { raceIncidentsOf } from './incidents';
import { raceEventsOf } from './raceEvents';
import type { RaceTimeline } from './raceTimeline';
import type { SafetyCarPeriod } from './safetyCarPeriods';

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

  expect(
    raceEventsOf({ safetyCarPeriods: [] } as unknown as RaceTimeline).map(({ id }) => id),
  ).toEqual(['fastest 2', 'spin', 'fastest 3']);
});

const period = (staysToFlag: boolean): SafetyCarPeriod => ({
  calledOnLap: 2,
  calledAtInSeconds: 150,
  lastLap: 4,
  firstPitEntryLaps: {},
  joinsOnLap: 4,
  queueStartsAtInSeconds: 345,
  lastLapStartsAtInSeconds: 345,
  endsAtInSeconds: 525,
  staysToFlag,
});

it('tells the safety car right after what brought it out, then the green flag', () => {
  vi.mocked(raceIncidentsOf).mockReturnValue([
    { id: 'crash', title: 'Crash', lap: 2, timeInSeconds: 150, cars: [] },
  ]);
  vi.mocked(fastestLapsOf).mockReturnValue([]);
  const eventsOf = (staysToFlag: boolean) =>
    raceEventsOf({ safetyCarPeriods: [period(staysToFlag)] } as unknown as RaceTimeline);

  expect(eventsOf(false)).toMatchObject([
    { id: 'crash' },
    { safetyCar: 'called', lap: 2, timeInSeconds: 150 },
    { safetyCar: 'green-flag', lap: 5, timeInSeconds: 525 },
  ]);
  /* Out to the flag, there is no racing to go back to. */
  expect(eventsOf(true)).toHaveLength(2);
});
