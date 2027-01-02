import { beforeEach, expect, it, vi } from 'vitest';
import { lappedByLeaderEventsOf } from '../timeline/blueFlags';
import { fastestLapsOf } from '../timeline/fastestLaps';
import { raceIncidentsOf } from './incidents';
import { penaltyEventsOf } from '../timeline/penalties';
import { raceEventsOf, SOON_BEATEN_IN_SECONDS } from './raceEvents';
import { rainEventsOf } from '../timeline/rain';
import type { RaceTimeline } from '../timeline/raceTimeline';
import type { RedFlagPeriod } from '../timeline/redFlagPeriods';
import type { SafetyCarPeriod } from '../timeline/safetyCarPeriods';
import { teamMessagesOf } from '../timeline/weatherCalls';

vi.mock('../timeline/blueFlags');
vi.mock('../timeline/fastestLaps');
vi.mock('./incidents');
vi.mock('../timeline/penalties');
vi.mock('../timeline/rain');
vi.mock('../timeline/weatherCalls');

const wetTrack = { wetFrom: 0.25, veryWetFrom: 0.65 };

beforeEach(() => {
  vi.mocked(lappedByLeaderEventsOf).mockReturnValue([]);
  vi.mocked(penaltyEventsOf).mockReturnValue([]);
  vi.mocked(rainEventsOf).mockReturnValue([]);
  vi.mocked(teamMessagesOf).mockReturnValue([]);
});

const timelineWith = (
  safetyCarPeriods: readonly SafetyCarPeriod[],
  redFlagPeriods: readonly Partial<RedFlagPeriod>[] = [],
) => ({ laps: 6, safetyCarPeriods, redFlagPeriods }) as unknown as RaceTimeline;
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

  expect(raceEventsOf(timelineWith([]), wetTrack).map(({ id }) => id)).toEqual([
    'fastest 2',
    'spin',
    'fastest 3',
  ]);
});

it('tells only the last of the fastest laps that each soon beat the one before', () => {
  vi.mocked(raceIncidentsOf).mockReturnValue([]);
  const last = 142 + SOON_BEATEN_IN_SECONDS;
  vi.mocked(fastestLapsOf).mockReturnValue([
    fastestLap(2, 140),
    fastestLap(2, 142),
    fastestLap(2, last),
    fastestLap(3, last + SOON_BEATEN_IN_SECONDS + 0.001),
  ]);

  expect(
    raceEventsOf(timelineWith([]), wetTrack).map(({ timeInSeconds }) => timeInSeconds),
  ).toEqual([last, last + SOON_BEATEN_IN_SECONDS + 0.001]);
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
  endsInRedFlag: false,
});

it('tells the safety car right after what brought it out, then the green flag', () => {
  vi.mocked(raceIncidentsOf).mockReturnValue([
    { id: 'crash', title: 'Crash', lap: 2, timeInSeconds: 150, cars: [] },
  ]);
  vi.mocked(fastestLapsOf).mockReturnValue([]);
  const eventsOf = (staysToFlag: boolean) =>
    raceEventsOf(timelineWith([period(staysToFlag)]), wetTrack);

  expect(eventsOf(false)).toMatchObject([
    { id: 'crash' },
    { safetyCar: 'called', lap: 2, timeInSeconds: 150 },
    { safetyCar: 'green-flag', lap: 5, timeInSeconds: 525 },
  ]);
  /* Out to the flag, there is no racing to go back to. */
  expect(eventsOf(true)).toHaveLength(2);
});

it('tells a red flag and the restart, and no green flag for the safety car it took over from', () => {
  vi.mocked(raceIncidentsOf).mockReturnValue([
    { id: 'crash', title: 'Crash', lap: 2, timeInSeconds: 180, cars: [] },
  ]);
  vi.mocked(fastestLapsOf).mockReturnValue([]);
  const redFlag = {
    calledOnLap: 2,
    calledAtInSeconds: 180,
    stoppedAfterLap: 3,
    restartsAtInSeconds: 400,
  };
  const takenOver = { ...period(false), endsAtInSeconds: 180, endsInRedFlag: true };

  expect(raceEventsOf(timelineWith([takenOver], [redFlag]), wetTrack)).toMatchObject([
    { safetyCar: 'called', timeInSeconds: 150 },
    { id: 'crash' },
    { redFlag: 'called', lap: 3, timeInSeconds: 180 },
    { redFlag: 'restart', lap: 4, lapsLeft: 3, timeInSeconds: 400 },
  ]);
});

it('tells of the cars the leader laps among the rest', () => {
  vi.mocked(raceIncidentsOf).mockReturnValue([
    { id: 'spin', title: 'Spin', lap: 2, timeInSeconds: 150, cars: [] },
  ]);
  vi.mocked(fastestLapsOf).mockReturnValue([fastestLap(2, 140)]);
  vi.mocked(lappedByLeaderEventsOf).mockReturnValue([
    { id: 'lapped', lappedDriverId: 'bea', lappingDriverId: 'ana', lap: 2, timeInSeconds: 145 },
  ]);

  expect(raceEventsOf(timelineWith([]), wetTrack).map(({ id }) => id)).toEqual([
    'fastest 2',
    'lapped',
    'spin',
  ]);
});

it('tells a penalty as it is given, on top of a fastest lap set at the same line', () => {
  vi.mocked(raceIncidentsOf).mockReturnValue([
    { id: 'contact', title: 'Contact', lap: 2, timeInSeconds: 120, cars: [] },
  ]);
  vi.mocked(fastestLapsOf).mockReturnValue([fastestLap(2, 180)]);
  vi.mocked(penaltyEventsOf).mockReturnValue([
    {
      id: 'penalty',
      driverId: 'ana',
      otherDriverId: 'bea',
      penaltyInSeconds: 5,
      lap: 2,
      timeInSeconds: 180,
    },
  ]);

  expect(raceEventsOf(timelineWith([]), wetTrack).map(({ id }) => id)).toEqual([
    'contact',
    'fastest 2',
    'penalty',
  ]);
});

it("tells rain starting and the team's messages in their place among the rest", () => {
  vi.mocked(raceIncidentsOf).mockReturnValue([
    { id: 'spin', title: 'Spin', lap: 2, timeInSeconds: 150, cars: [] },
  ]);
  vi.mocked(fastestLapsOf).mockReturnValue([fastestLap(3, 230)]);
  const timeline = timelineWith([]);
  vi.mocked(rainEventsOf).mockReturnValue([
    {
      id: 'rain',
      rainsUntilLap: 9,
      strength: 0.2,
      wetFrom: [],
      staysDamp: true,
      lap: 2,
      timeInSeconds: 170,
    },
  ]);
  vi.mocked(teamMessagesOf).mockReturnValue([
    { id: 'new-plan', title: 'New plan', message: '', lap: 1, timeInSeconds: 1 },
  ]);

  expect(raceEventsOf(timeline, wetTrack).map(({ id }) => id)).toEqual([
    'new-plan',
    'spin',
    'rain',
    'fastest 3',
  ]);
  expect(rainEventsOf).toHaveBeenCalledWith(timeline, wetTrack);
  expect(teamMessagesOf).toHaveBeenCalledWith(timeline, wetTrack);
});
