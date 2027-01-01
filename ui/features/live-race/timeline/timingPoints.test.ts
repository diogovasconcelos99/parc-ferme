import { afterEach, describe, expect, it, vi } from 'vitest';
import { lapPassesOf, lapTimeLossesOf } from '../../../../engine';
import { fakeCircuitRaceLaps } from '../../../testing/fakeCircuitRaceLaps';
import { fakeSafetyCarRaceLaps } from '../../../testing/fakeSafetyCarRaceLaps';
import { damagesOf } from './damage';
import { raceAt, raceTimelineOf } from './raceTimeline';
import { TIMING_POINTS_PER_LAP, withTimingPoints } from './timingPoints';

vi.mock('../../../../engine', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../../../../engine')>()),
  lapPassesOf: vi.fn(() => []),
  lapTimeLossesOf: vi.fn(() => []),
}));

vi.mock('./damage', () => ({ damagesOf: vi.fn(() => []) }));

/* A reference lap of 0 for no noise, and no out-lap loss, so the fake race's round times stay round. */
const balance = {
  tyres: { referenceLapInSeconds: 0 },
  safetyCar: { pitLossShare: 0.65 },
  damage: {},
} as Parameters<typeof withTimingPoints>[2];
const timeline = raceTimelineOf(fakeCircuitRaceLaps);
const timed = withTimingPoints(timeline, [0.3, 0.65], balance);
const timesOf = (driverId: string) =>
  timed.cars.find(({ entry }) => entry.driverId === driverId)?.timingTimesInSeconds ?? [];
const orderAt = (raceTimeInSeconds: number) =>
  raceAt(timed, raceTimeInSeconds).running.map(({ car }) => car.entry.driverId);

describe('withTimingPoints', () => {
  it('takes the points round each lap from the sectors, keeping the times at the line', () => {
    /* Sectors of 30, 35 and 35 s, two points to each. */
    expect(timesOf('ana').slice(0, 7)).toEqual([0, 15, 30, 47.5, 65, 82.5, 100]);
    expect(timesOf('ana')).toHaveLength(3 * TIMING_POINTS_PER_LAP + 1);
    expect(timesOf('bea')[3 * TIMING_POINTS_PER_LAP]).toBe(322);
  });

  it('keeps the pace up to the last point on an in-lap, so the stop shows only from there', () => {
    expect(timesOf('bea')[2 * TIMING_POINTS_PER_LAP - 1]).toBe(184.5);
    expect(timesOf('bea')[2 * TIMING_POINTS_PER_LAP]).toBe(222);
  });

  it('has what the race charged for each stop, less with the safety car out', () => {
    const pitLossesOf = (timeline: ReturnType<typeof raceTimelineOf>) =>
      withTimingPoints(timeline, [0.3, 0.65], balance).cars.map((car) => car.pitLossesInSeconds);

    expect(pitLossesOf(timeline)).toEqual([[], [20], []]);
    /* Bea reaches the pit entry of lap 2 after the call. */
    const called = fakeSafetyCarRaceLaps.map((state) => ({
      ...state,
      cars: state.cars.map((car) => ({ ...car, lastLapSpotTimesInSeconds: [200] })),
    }));
    expect(pitLossesOf(raceTimelineOf(called))).toEqual([[], [13]]);
  });

  it('has the points a car passes on the lap it breaks down, but not the line', () => {
    expect(timesOf('carl')).toHaveLength(2 * TIMING_POINTS_PER_LAP);
    expect(timesOf('carl').at(-1)).toBeLessThan(204);
  });

  it('only ever moves each car forward in time', () => {
    for (const { timingTimesInSeconds } of timed.cars) {
      expect(timingTimesInSeconds).toEqual([...timingTimesInSeconds].sort((a, b) => a - b));
    }
  });

  it('changes the order in the middle of a lap', () => {
    /* Bea is in the pits while Ana goes by the point Bea has yet to reach. */
    expect(orderAt(116)).toEqual(['ana', 'bea', 'carl']);
    expect(timed.momentsInSeconds).toContain(115);
  });

  it('moves on as a car is damaged', () => {
    const damage = {
      permanentInSecondsPerLap: 0.3,
      frontWingInSecondsPerLap: 0,
      blownTyreInSecondsPerLap: 0,
    };
    const damages = [
      {
        driverId: 'ana',
        lap: 1,
        timeInSeconds: 33.3,
        share: 0.3,
        damage,
        lostTimeInSeconds: 0,
        isWorthBoxingFor: false,
      },
    ];
    vi.mocked(damagesOf).mockReturnValueOnce(damages);
    const withDamages = withTimingPoints(
      raceTimelineOf([...fakeCircuitRaceLaps]),
      [0.3, 0.65],
      balance,
    );

    expect(withDamages.damages).toBe(damages);
    expect(withDamages.momentsInSeconds).toContain(33.3);
  });

  it('gives the same timeline back for the same race', () => {
    expect(withTimingPoints(timeline, [0.3, 0.65], balance)).toBe(timed);
  });

  it('has a car passed just before its stop short of the pass at its pace, without the stop', () => {
    /* Bea's in-lap, after its last timing point before the line. */
    vi.mocked(lapPassesOf).mockImplementation(({ lapsCompleted }) =>
      lapsCompleted === 2
        ? [
            {
              share: 0.9,
              attackerDriverId: 'ana',
              defenderDriverId: 'bea',
              attackerTimeInSeconds: 191.9,
              defenderTimeInSeconds: 192,
            },
          ]
        : [],
    );
    const [pass] = withTimingPoints(
      raceTimelineOf(fakeCircuitRaceLaps),
      [0.3, 0.65],
      balance,
    ).passes;
    vi.mocked(lapPassesOf).mockReturnValue([]);

    /* 0.87, between the point at 0.825 (184.5 s) and the pass at 0.9. */
    expect(pass?.defenderApproachInSeconds).toBeCloseTo(189);
    expect(pass?.attackerApproachInSeconds).toBeCloseTo(189.1);
  });

  describe('on a lap where a car passes another and loses time', () => {
    afterEach(() => {
      vi.mocked(lapPassesOf).mockReturnValue([]);
      vi.mocked(lapTimeLossesOf).mockReturnValue([]);
    });

    /*
     * Ana's lap 2, from 100 s: passed by Carl at `passShare`, and losing time at 0.4 of the lap. A
     * car that loses time where it is passed is passed as it gets there.
     */
    const anaOnLapTwo = (
      { passShare, passedAtInSeconds }: { passShare: number; passedAtInSeconds: number },
      fromInSeconds: number,
      toInSeconds: number,
    ) => {
      vi.mocked(lapTimeLossesOf).mockImplementation(({ lapsCompleted }) =>
        lapsCompleted === 2 ? [{ driverId: 'ana', share: 0.4, fromInSeconds, toInSeconds }] : [],
      );
      vi.mocked(lapPassesOf).mockImplementation(({ lapsCompleted }) =>
        lapsCompleted === 2
          ? [
              {
                share: passShare,
                attackerDriverId: 'carl',
                defenderDriverId: 'ana',
                attackerTimeInSeconds: passedAtInSeconds,
                defenderTimeInSeconds: passedAtInSeconds,
              },
            ]
          : [],
      );
      return withTimingPoints(raceTimelineOf(fakeCircuitRaceLaps), [0.3, 0.65], balance);
    };

    it('keeps the time lost, with its lap', () => {
      expect(anaOnLapTwo({ passShare: 0.4, passedAtInSeconds: 139 }, 139, 146).timeLosses).toEqual([
        { driverId: 'ana', lap: 2, share: 0.4, fromInSeconds: 139, toInSeconds: 146 },
      ]);
    });

    it('has the car short of the pass at its pace on that side of where it stood still', () => {
      /* 0.37, between the point at 0.3 (130 s) and getting to 0.4 at 139 s. */
      expect(
        anaOnLapTwo({ passShare: 0.4, passedAtInSeconds: 139 }, 139, 146).passes[0]
          ?.defenderApproachInSeconds,
      ).toBeCloseTo(136.3);
      /* 0.44, between moving on from 0.4 at 144 s and the point at 0.475 (147.5 s). */
      const passedAtInSeconds = 144 + 3.5 * (0.07 / 0.075);
      expect(
        anaOnLapTwo({ passShare: 0.47, passedAtInSeconds }, 139, 144).passes[0]
          ?.defenderApproachInSeconds,
      ).toBeCloseTo(144 + 3.5 * (0.04 / 0.075));
    });
  });
});
