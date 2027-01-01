import { beforeEach, describe, expect, it, vi } from 'vitest';
import { pendingPenaltyInSeconds, type Penalty, type RaceState } from '../../../../engine';
import { fakeRaceLaps } from '../../../testing/fakeRaceLaps';
import {
  penaltyAtStopOn,
  penaltyEventsOf,
  penaltyMark,
  pendingPenaltyAt,
  placeWithPenalties,
} from './penalties';
import { raceAt, raceTimelineOf } from './raceTimeline';

vi.mock('../../../../engine');

type Incident = NonNullable<RaceState['lastLapIncidents']>[number];

beforeEach(() => {
  vi.mocked(pendingPenaltyInSeconds).mockImplementation((penalties, driverId) =>
    penalties
      .filter((penalty) => penalty.driverId === driverId && penalty.servedOnLap === null)
      .reduce((total, { sizeInSeconds }) => total + sizeInSeconds, 0),
  );
});

const penaltyOf = (driverId: string, penalty: Partial<Penalty> = {}): Penalty => ({
  driverId,
  givenOnLap: 1,
  sizeInSeconds: 5,
  servedOnLap: null,
  ...penalty,
});
const contactOf = (...driverIds: string[]): Incident => ({
  kind: 'contact',
  at: 0.5,
  cars: driverIds.map((driverId) => ({ driverId, retired: false, lostTimeInSeconds: 0 })),
});

/* Bea crosses the line at 99 s and 198 s, Ana at 100 s and 200 s, and Carl at 101 s, before he stops at 200 s. */
const raceWith = (penalties: readonly Penalty[], incidentsOnLap1: readonly Incident[] = []) =>
  raceTimelineOf(
    fakeRaceLaps.map((state, lap): RaceState => ({
      ...state,
      penalties: lap === fakeRaceLaps.length - 1 ? penalties : [],
      ...(lap === 1 ? { lastLapIncidents: incidentsOnLap1 } : {}),
    })),
  );

describe('penaltyMark', () => {
  it('is the time with a plus', () => {
    expect(penaltyMark(15)).toBe('+15');
  });
});

describe('penaltyEventsOf', () => {
  it('has each penalty as its driver ends the lap of the contact, with who it was with', () => {
    const timeline = raceWith(
      [penaltyOf('ana'), penaltyOf('bea', { givenOnLap: 2, sizeInSeconds: 10 })],
      [contactOf('ana', 'carl')],
    );

    expect(penaltyEventsOf(timeline)).toMatchObject([
      { driverId: 'ana', otherDriverId: 'carl', penaltyInSeconds: 5, lap: 1, timeInSeconds: 100 },
      { driverId: 'bea', otherDriverId: null, penaltyInSeconds: 10, lap: 2, timeInSeconds: 198 },
    ]);
  });

  it('names nobody when the driver had more than one contact on the lap', () => {
    const contacts = [contactOf('ana', 'carl'), contactOf('bea', 'ana')];

    expect(penaltyEventsOf(raceWith([penaltyOf('ana')], contacts))[0]?.otherDriverId).toBeNull();
    expect(
      penaltyEventsOf(
        raceWith([penaltyOf('ana')], [contactOf('bea', 'carl'), contactOf('ana', 'bea')]),
      )[0]?.otherDriverId,
    ).toBe('bea');
  });
});

describe('pendingPenaltyAt', () => {
  it('has a penalty from the line at the end of its lap to the line at the end of the stop', () => {
    const timeline = raceWith([penaltyOf('ana', { servedOnLap: 2 })]);

    expect(
      [99, 100, 199, 200].map((seconds) => pendingPenaltyAt(timeline, 'ana', seconds)),
    ).toEqual([0, 5, 5, 0]);
  });

  it('adds up what a driver has, and no one else', () => {
    const timeline = raceWith([penaltyOf('ana'), penaltyOf('ana', { sizeInSeconds: 10 })]);

    expect(pendingPenaltyAt(timeline, 'ana', 150)).toBe(15);
    expect(pendingPenaltyAt(timeline, 'bea', 150)).toBe(0);
  });
});

describe('penaltyAtStopOn', () => {
  const atStopOn = (stopLap: number, raceTimeInSeconds = 150) =>
    penaltyAtStopOn(raceWith([penaltyOf('ana', { servedOnLap: 2 })]), 'ana', {
      stopLap,
      raceTimeInSeconds,
    });

  it('is what a stop would serve, but for what one on the lap before it does', () => {
    expect(atStopOn(2)).toBe(5);
    expect(atStopOn(3)).toBe(0);
  });

  it('tells of no penalty before it is given', () => {
    expect(atStopOn(2, 99)).toBe(0);
  });
});

describe('placeWithPenalties', () => {
  const placeOf = (driverId: string, penalties: readonly Penalty[], raceTimeInSeconds = 199) => {
    const timeline = raceWith(penalties);
    const { running } = raceAt(timeline, raceTimeInSeconds);
    return placeWithPenalties(timeline, running, driverId, raceTimeInSeconds);
  };

  it('puts a driver behind the cars closer than their penalty', () => {
    /* A second apart at the line: Bea, Ana and Carl. */
    expect(placeOf('bea', [])).toBe(1);
    expect(placeOf('bea', [penaltyOf('bea', { sizeInSeconds: 1.5 })])).toBe(2);
    expect(placeOf('bea', [penaltyOf('bea')])).toBe(3);
  });

  it("moves a driver up past others with more to add, and counts everyone's", () => {
    expect(placeOf('carl', [penaltyOf('bea')])).toBe(2);
    expect(placeOf('carl', [penaltyOf('bea'), penaltyOf('ana')])).toBe(1);
    expect(placeOf('carl', [penaltyOf('bea'), penaltyOf('carl')])).toBe(3);
  });

  it('keeps the car ahead on the road ahead on a tie', () => {
    expect(placeOf('bea', [penaltyOf('bea', { sizeInSeconds: 1 })])).toBe(1);
    /* A tie to the thousandth, as the gaps are shown. */
    expect(placeOf('bea', [penaltyOf('bea', { sizeInSeconds: 1.0003 })])).toBe(1);
    expect(placeOf('bea', [penaltyOf('bea', { sizeInSeconds: 1.001 })])).toBe(2);
  });

  it('counts a car that has not got to where the leader was as at least that far behind', () => {
    /* Bea passed the line at 198 s: at 199.9 s Ana is 1.9 s behind, not the 1 s of a lap ago. */
    const penalties = [penaltyOf('bea', { sizeInSeconds: 1.5 })];

    expect(placeOf('bea', penalties, 198)).toBe(2);
    expect(placeOf('bea', penalties, 199.9)).toBe(1);
  });

  it('is null for a driver who is not running', () => {
    expect(placeOf('carl', [], 200)).toBeNull();
  });
});

describe('placeWithPenalties with a lapped car', () => {
  /* Bea wins at 198 s, Ana second at 200 s. Carl, home on lap 1 at 201 s, is a lap down. */
  const laps = fakeRaceLaps.map((state, lap) => ({
    ...state,
    cars: state.cars.map((car) =>
      car.entry.driverId === 'carl'
        ? { ...car, retiredOnLap: null, lapsCompleted: Math.min(lap, 1) }
        : car,
    ),
  }));
  const placeOf = (driverId: string, penalty: Penalty) => {
    const timeline = raceTimelineOf(
      laps.map((state, lap) => ({ ...state, penalties: lap === 2 ? [penalty] : [] })),
    );
    return placeWithPenalties(timeline, raceAt(timeline, 300).running, driverId, 300);
  };

  it('never puts a car behind one that is more laps down', () => {
    expect(placeOf('ana', penaltyOf('ana', { sizeInSeconds: 500 }))).toBe(2);
    expect(placeOf('bea', penaltyOf('bea', { sizeInSeconds: 500 }))).toBe(2);
  });
});
