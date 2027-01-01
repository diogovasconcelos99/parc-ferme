import { describe, expect, it } from 'vitest';
import { fakeCircuitRaceLaps } from '../../../testing/fakeCircuitRaceLaps';
import { fakeSafetyCarRaceLaps } from '../../../testing/fakeSafetyCarRaceLaps';
import { raceAt, raceTimelineOf } from '../timeline/raceTimeline';
import { sectorCellsOf } from './sectorCells';
import { lapTimesInMilliseconds } from '../timeline/fastestLaps';
import { withTimingPoints } from '../timeline/timingPoints';

/* A reference lap of 0 for no noise, so Ana's and Bea's sectors are a round 30, 35 and 35 s. */
const balance = {
  tyres: { referenceLapInSeconds: 0 },
  safetyCar: { pitLossShare: 0.65 },
} as Parameters<typeof withTimingPoints>[2];
const raw = raceTimelineOf(fakeCircuitRaceLaps);
const timed = withTimingPoints(raw, [0.3, 0.65], balance);

const cellsAt = (raceTimeInSeconds: number, driverId: string, timeline = timed) => {
  const { running, retired } = raceAt(timeline, raceTimeInSeconds);
  return sectorCellsOf(running, retired, timeline)(driverId).map(({ time, mark }) => [time, mark]);
};

describe('sectorCellsOf', () => {
  it('sets no sector before a car has passed the first', () => {
    expect(cellsAt(29, 'ana')).toEqual([
      ['-', null],
      ['-', null],
      ['-', null],
    ]);
  });

  it('fills the sectors in during the lap, marking the best of the race', () => {
    expect(cellsAt(70, 'ana')).toEqual([
      ['30.000', 'race-best'],
      ['35.000', 'race-best'],
      ['-', null],
    ]);
  });

  it('keeps the lap before until the car sets the next first sector', () => {
    expect(cellsAt(120, 'ana').map(([time]) => time)).toEqual(['30.000', '35.000', '35.000']);
    expect(cellsAt(131, 'ana').map(([time]) => time)).toEqual(['30.000', '-', '-']);
  });

  it('has sectors that add up to the lap time shown', () => {
    /* Sectors of 30.0004 s make a lap of 90.0012 s: each rounded alone, they would add up to 90. */
    const [car] = timed.cars.map((timedCar) => {
      const timingTimesInSeconds = timedCar.timingTimesInSeconds.map(
        (_, point) => 100 + point * 15.0002,
      );
      return {
        ...timedCar,
        timingTimesInSeconds,
        lineTimesInSeconds: timingTimesInSeconds.filter((_, point) => point % 6 === 0),
      };
    });
    if (!car) throw new Error('The race has no cars');

    for (const lap of [1, 2]) {
      const cells = sectorCellsOf([{ car, pointsPassed: lap * 6 }], [], timed)(car.entry.driverId);
      const lapInMilliseconds = cells.reduce(
        (total, { time }) => total + Math.round(Number(time) * 1000),
        0,
      );
      expect(lapInMilliseconds).toBe(90_001);
      expect(lapInMilliseconds).toBe(lapTimesInMilliseconds(car, lap).at(-1));
    }
  });

  it('marks a sector that is no best as neutral', () => {
    /* Bea's last sector of her in-lap carries the 20 s stop. */
    expect(cellsAt(223, 'bea')[2]).toEqual(['55.000', 'neutral']);
  });

  it('leaves a best only equalled with the car that set it first, whatever the order', () => {
    const [first] = timed.cars;
    if (!first) throw new Error('The race has no cars');
    /* The same sectors, set a second later. */
    const second = {
      ...first,
      entry: { ...first.entry, driverId: 'later' },
      timingTimesInSeconds: first.timingTimesInSeconds.map((seconds) => seconds + 1),
    };
    const runners = [first, second].map((car) => ({ car, pointsPassed: 6 }));

    for (const running of [runners, runners.toReversed()]) {
      const cellsOf = sectorCellsOf(running, [], timed);
      const marksOf = (driverId: string) => cellsOf(driverId).map(({ mark }) => mark);
      expect(marksOf(first.entry.driverId)).toEqual(['race-best', 'race-best', 'race-best']);
      expect(marksOf('later')).toEqual(['personal-best', 'personal-best', 'personal-best']);
    }
  });

  it('marks the sectors the safety car slowed as such, and counts them towards no best', () => {
    const withSafetyCar = withTimingPoints(
      raceTimelineOf(fakeSafetyCarRaceLaps),
      [0.3, 0.65],
      balance,
    );
    const marksAt = (seconds: number) =>
      cellsAt(seconds, 'ana', withSafetyCar).map(([, mark]) => mark);

    /* It comes out in Ana's second sector of lap 2. */
    expect(marksAt(210)).toEqual(['neutral', 'slowed', null]);
    expect(marksAt(344)).toEqual(['slowed', 'slowed', null]);
    /* On lap 5, raced again: level with the 30 s of lap 1, the best that counts, which was first. */
    expect(marksAt(560)[0]).toBe('personal-best');
  });

  it('has no sectors for a timeline with only the line as a timing point', () => {
    const { running, retired } = raceAt(raw, 150);
    expect(sectorCellsOf(running, retired, raw)('ana').map(({ mark }) => mark)).toEqual([
      null,
      null,
      null,
    ]);
  });
});
