import { beforeEach, describe, expect, it, vi } from 'vitest';
import { stintLine } from '../../shared/compounds';
import { namesOf } from '../../shared/names';
import { fakeCareer, fakeNames } from '../../testing/fakeCareer';
import { fakeRaceLaps } from '../../testing/fakeRaceLaps';
import type { DecisionPoint } from '../../../engine';
import { decisionPromptView, liveRaceView } from './liveRaceView';
import { raceTimelineOf } from './raceTimeline';

vi.mock('../../../engine');
vi.mock('../../shared/names');
vi.mock('../../shared/compounds', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../../shared/compounds')>()),
  stintLine: vi.fn(),
}));

beforeEach(() => {
  vi.mocked(namesOf).mockReturnValue(fakeNames);
  /* A stand-in that says what it was given: the stops made and the laps completed. */
  vi.mocked(stintLine).mockImplementation(
    ({ startingCompound, stops }, lapsCompleted) =>
      `${startingCompound}${stops.map((stop) => `>${stop.compound}@${stop.lap}`).join('')} ${lapsCompleted}`,
  );
});

/* Bea, the fake career's player, two races into a season of three: this is round 3, at East. */
const career = fakeCareer();
const timeline = raceTimelineOf(fakeRaceLaps);
const view = (raceTimeInSeconds: number, started = true) =>
  liveRaceView(career, timeline, raceTimeInSeconds, started);
const rowsAt = (raceTimeInSeconds: number) =>
  view(raceTimeInSeconds).rows.map(({ driverId, position, tyres, interval, gap }) => [
    driverId,
    position,
    tyres,
    interval,
    gap,
  ]);

describe('liveRaceView', () => {
  it('names the race as the round still to run', () => {
    expect(view(0, false)).toMatchObject({
      year: 2027,
      circuitName: 'Circuit east',
      country: 'Country east',
      round: 3,
      rounds: 3,
    });
  });

  it('shows the grid in starting order before the start, with the gaps the grid slots give', () => {
    expect(view(0, false).lapLine).toBe('On the grid');
    expect(rowsAt(0)).toEqual([
      ['ana', 1, 'soft 0', '-', '-'],
      ['bea', 2, 'soft 0', '+0.5 s', '+0.5 s'],
      ['carl', 3, 'soft 0', '+0.5 s', '+1.0 s'],
    ]);
  });

  it("measures each car at the line at the end of its last lap, against the cars ahead's times there", () => {
    /* Bea is round lap 2; Ana and Carl have only completed lap 1, 1 s and 2 s after her. */
    expect(rowsAt(199)).toEqual([
      ['bea', 1, 'soft>hard@1 2', '-', '-'],
      ['ana', 2, 'soft 1', '+1.0 s', '+1.0 s'],
      ['carl', 3, 'soft 1', '+1.0 s', '+2.0 s'],
    ]);
  });

  it('writes a car passed on the lap under way as ahead at the last line, with a minus sign', () => {
    /* Bea crosses the end of lap 1 first, having passed Ana on it: Ana led at the grid's line. */
    expect(rowsAt(99)).toEqual([
      ['bea', 1, 'soft>hard@1 1', '-', '-'],
      ['ana', 2, 'soft 0', '-0.5 s', '-0.5 s'],
      ['carl', 3, 'soft 0', '+1.0 s', '+0.5 s'],
    ]);
  });

  it("gives each car's time over its last completed lap, from line to line, none on the grid", () => {
    const lastLaps = (raceTimeInSeconds: number) =>
      view(raceTimeInSeconds).rows.map(({ driverId, lastLap }) => [driverId, lastLap]);

    expect(lastLaps(0)).toEqual([
      ['ana', '-'],
      ['bea', '-'],
      ['carl', '-'],
    ]);
    /* Bea set off 0.5 s behind the line and crossed it at 99 s, then at 198 s. */
    expect(lastLaps(199)).toEqual([
      ['bea', '1:39.000'],
      ['ana', '1:40.000'],
      ['carl', '1:40.000'],
    ]);
    expect(lastLaps(99)[0]).toEqual(['bea', '1:38.500']);
    expect(lastLaps(200)[2]).toEqual(['carl', '-']);
  });

  it('puts a car that broke down at the bottom, with its tyres up to then and its lap', () => {
    expect(rowsAt(200)).toEqual([
      ['bea', 1, 'soft>hard@1 2', '-', '-'],
      ['ana', 2, 'soft 2', '+2.0 s', '+2.0 s'],
      ['carl', null, 'soft 1', '-', 'Lap 2'],
    ]);
  });

  it("follows the leader's lap, never past the last, and finishes once every car is home", () => {
    expect([1, 99, 199].map((time) => view(time).lapLine)).toEqual([
      'Lap 1 of 2',
      'Lap 2 of 2',
      'Lap 2 of 2',
    ]);
    expect(view(199).finished).toBe(false);
    expect(view(200)).toMatchObject({ lapLine: 'Finished', finished: true });
  });

  it('never finishes a race that waits on a decision, even past the laps worked out', () => {
    const waiting = raceTimelineOf(fakeRaceLaps, 99);
    expect(liveRaceView(career, waiting, 200, true).finished).toBe(false);
  });

  it("marks the player's row and tells them their next planned stop, until it is made", () => {
    expect(view(0).rows.map((row) => row.isPlayer)).toEqual([false, true, false]);
    expect(view(0).rows[1]).toMatchObject({ driverName: 'Driver bea', teamName: 'Team team-bea' });
    expect(view(0).planLine).toBe('Your next stop: pit on lap 1 for Hard.');
    expect(view(99).planLine).toBe('No more stops planned.');
  });

  it("has no plan line once the player's car has broken down", () => {
    expect(liveRaceView(fakeCareer({ playerDriverId: 'carl' }), timeline, 200, true).planLine).toBe(
      null,
    );
  });
});

describe('decisionPromptView', () => {
  const point: DecisionPoint = {
    kind: 'pitWindowOpens',
    lap: 18,
    stop: { lap: 22, compound: 'hard' },
    pitWindow: { opensOnLap: 18, closesOnLap: 22 },
    compound: 'soft',
    tyreAge: 17,
    answers: ['boxNow', 'stayOut'],
  };

  it('asks whether to box early as the window opens, with the tyres, the window and the plan', () => {
    expect(decisionPromptView(point)).toEqual({
      question: 'Pit window open: box this lap for Hard?',
      tyresLine: 'On Soft, 17 laps old.',
      cliffLine: 'Pit window: laps 18 to 22, before the cliff.',
      planLine: 'Planned stop: lap 22 for Hard.',
      answers: [
        { answer: 'boxNow', label: 'Box now' },
        { answer: 'stayOut', label: 'Stay out' },
      ],
    });
  });

  it('asks whether to box as planned, says when the cliff is passed and offers only allowed answers', () => {
    const pastTheCliff: DecisionPoint = {
      ...point,
      kind: 'plannedStop',
      lap: 24,
      stop: { lap: 24, compound: 'hard' },
      tyreAge: 23,
      answers: ['boxNow'],
    };
    expect(decisionPromptView(pastTheCliff)).toMatchObject({
      question: 'Planned stop: box this lap for Hard?',
      cliffLine: 'Past the cliff: every lap now costs more.',
      answers: [{ answer: 'boxNow', label: 'Box now' }],
    });
  });
});
