import { beforeEach, describe, expect, it, vi } from 'vitest';
import { stintsOf } from '../../../../engine';
import { fakeLappedRaceLaps } from '../../../testing/fakeLappedRaceLaps';
import { finalLapOf, lapsDownOf, stintsToFlag } from './lapsDown';
import { raceAt, raceTimelineOf } from './raceTimeline';

vi.mock('../../../../engine');

const timeline = raceTimelineOf(fakeLappedRaceLaps);
const lapsDownAt = (seconds: number) => {
  const { running } = raceAt(timeline, seconds);
  return lapsDownOf(timeline, running).map((lapsDown, index) => [
    running[index]?.car.entry.driverId,
    lapsDown,
  ]);
};

beforeEach(() => {
  vi.mocked(stintsOf).mockImplementation(({ startingCompound, stops }, lapsCompleted) => [
    { compound: startingCompound, laps: lapsCompleted * 10 + stops.length },
  ]);
});

describe('lapsDownOf', () => {
  it('has a car a lap down once the leader was a lap ahead as it last passed a timing point', () => {
    /* Carl ends lap 1 at 190 s, before Ana has done two, and lap 2 at 380 s, after she has done three. */
    expect(lapsDownAt(379)).toEqual([
      ['ana', 0],
      ['bea', 0],
      ['carl', 0],
    ]);
    expect(lapsDownAt(380)).toEqual([
      ['ana', 0],
      ['bea', 0],
      ['carl', 1],
    ]);
  });

  it('has the laps a car finished short once it has taken the flag', () => {
    expect(lapsDownAt(570)).toEqual([
      ['ana', 0],
      ['bea', 0],
      ['carl', 1],
    ]);
  });

  it('is empty without a running car', () => {
    expect(lapsDownOf(timeline, [])).toEqual([]);
  });
});

describe('finalLapOf', () => {
  it("is the race's last lap, less the laps the car is down", () => {
    const { running } = raceAt(timeline, 380);

    expect(finalLapOf(timeline, running, 'bea')).toBe(4);
    expect(finalLapOf(timeline, running, 'carl')).toBe(3);
    expect(finalLapOf(timeline, running, 'dan')).toBe(4);
  });
});

describe('stintsToFlag', () => {
  it('leaves out the stops planned for after the last lap', () => {
    const stops = [
      { lap: 2, compound: 'hard' as const },
      { lap: 4, compound: 'soft' as const },
    ];

    expect(stintsToFlag({ startingCompound: 'soft', stops }, 3)).toEqual([
      { compound: 'soft', laps: 31 },
    ]);
  });
});
