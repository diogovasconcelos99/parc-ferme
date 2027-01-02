import { describe, expect, it } from 'vitest';
import { fakeCircuitOutline } from '../../../testing/fakeCircuitOutline';
import { fakeCircuitRaceLaps } from '../../../testing/fakeCircuitRaceLaps';
import { fakeLappedRaceLaps } from '../../../testing/fakeLappedRaceLaps';
import { fakeSafetyCarRaceLaps } from '../../../testing/fakeSafetyCarRaceLaps';
import { fakeRedFlagRaceLaps } from '../../../testing/fakeRedFlagRaceLaps';
import { pitEntryAtInSeconds } from '../circuit-map/carPlaces';
import { circuitPathsOf } from '../circuit-map/circuitPaths';
import {
  nextCallAt,
  playerPitEntriesInSeconds,
  pitChoicesInSeconds,
  slowDownsInSeconds,
} from './pitCalls';
import { raceTimelineOf, type TimelineDamage } from '../timeline/raceTimeline';

/*
 * The fake lap of 3200, with the pit lane leaving it at 2900 and rejoining it at 300: on a lap of
 * 100 s without a stop, a car reaches the pit entry 90.625 s in.
 */
const timeline = raceTimelineOf(fakeCircuitRaceLaps);
const paths = circuitPathsOf(fakeCircuitOutline);
const carOf = (driverId: string) => {
  const car = timeline.cars.find(({ entry }) => entry.driverId === driverId);
  if (!car) throw new Error(`${driverId} is in the fake race`);
  return car;
};

describe('pitEntryAtInSeconds', () => {
  it('reaches the pit entry at the lap’s even pace, and at the pace without the stop on an in-lap', () => {
    expect(pitEntryAtInSeconds(timeline, paths, carOf('ana'), 1)).toBe(90.625);
    /* Bea's in-lap: 100 s without the stop, from 102 s. */
    expect(pitEntryAtInSeconds(timeline, paths, carOf('bea'), 2)).toBe(192.625);
  });

  it('counts the pit lane on an out-lap before the track up to the pit entry', () => {
    /* The pit lane from beside the line to its exit is 310, the lap 3210 in all. */
    expect(pitEntryAtInSeconds(timeline, paths, carOf('bea'), 3)).toBeCloseTo(
      222 + (2910 / 3210) * 100,
    );
  });

  it('has no pit entry on a lap the car does not run', () => {
    expect(pitEntryAtInSeconds(timeline, paths, carOf('ana'), 4)).toBeNull();
  });
});

describe('nextCallAt', () => {
  const callLapAt = (driverId: string, seconds: number) =>
    nextCallAt(timeline, paths, driverId, seconds)?.lap;

  it('is for the lap the car is on until it reaches the pit entry, and for the next lap after', () => {
    expect([0, 90, 90.625, 150].map((seconds) => callLapAt('ana', seconds))).toEqual([1, 1, 2, 2]);
    expect(nextCallAt(timeline, paths, 'ana', 0)?.safetyCarCalledOnLap).toBeNull();
  });

  it('takes no call for the last lap, where no stop can be made, nor for a car that broke down', () => {
    expect(nextCallAt(timeline, paths, 'ana', 191)).toBeNull();
    expect(nextCallAt(timeline, paths, 'carl', 210)).toBeNull();
  });

  it('takes none for the last lap a lapped car runs, a lap before the race’s', () => {
    const lapped = raceTimelineOf(fakeLappedRaceLaps);

    /* Carl starts lap 3, his last, at 380 s. Bea starts it at 260 s, with lap 4 still to run. */
    expect(nextCallAt(lapped, paths, 'carl', 380)).toBeNull();
    expect(nextCallAt(lapped, paths, 'bea', 260)?.lap).toBe(3);
  });

  it('is about the safety car from the call until the car next reaches the pit entry', () => {
    const raced = raceTimelineOf(fakeSafetyCarRaceLaps);
    const beasCallAt = (seconds: number) => nextCallAt(raced, paths, 'bea', seconds);

    expect(beasCallAt(149)).toEqual({ lap: 2, safetyCarCalledOnLap: null });
    expect(beasCallAt(150)).toEqual({ lap: 2, safetyCarCalledOnLap: 2 });
    expect(beasCallAt(229)).toEqual({ lap: 3, safetyCarCalledOnLap: null });
  });

  it("is for the lap the team weighs a stop on, though that is not the car's next", () => {
    const raced = raceTimelineOf(fakeSafetyCarRaceLaps);

    /* Ana is half way round lap 2, and the race has her past the pit entry. */
    expect(nextCallAt(raced, paths, 'ana', 150)).toEqual({ lap: 3, safetyCarCalledOnLap: 2 });
  });
});

describe('pitChoicesInSeconds', () => {
  it('has the moment the safety car is called, for a car still racing with a lap to stop on', () => {
    const raced = raceTimelineOf(fakeSafetyCarRaceLaps);
    const calledLate = raceTimelineOf(
      fakeSafetyCarRaceLaps.map((race) => ({
        ...race,
        safetyCars: race.safetyCars.map((safetyCar) => ({
          ...safetyCar,
          calledOnLap: 6,
          calledAtInSeconds: 650,
          lastLap: 6,
          firstPitEntryLaps: { ana: 6, bea: 6 },
          joinsOnLap: 7,
        })),
      })),
    );

    expect(pitChoicesInSeconds(raced, paths, 'bea')).toEqual([150]);
    expect(pitChoicesInSeconds(raced, paths, 'nobody')).toEqual([]);
    expect(pitChoicesInSeconds(calledLate, paths, 'bea')).toEqual([]);
  });

  it("has the moment the player's car is damaged too, when boxing would help", () => {
    const hitAt = (timeInSeconds: number, overrides: Partial<TimelineDamage> = {}) => ({
      driverId: 'bea',
      lap: 1,
      timeInSeconds,
      share: 0.4,
      damage: {
        permanentInSecondsPerLap: 0,
        frontWingInSecondsPerLap: 0,
        blownTyreInSecondsPerLap: 24.5,
      },
      lostTimeInSeconds: 0,
      isWorthBoxingFor: true,
      ...overrides,
    });
    const raced = {
      ...raceTimelineOf(fakeSafetyCarRaceLaps),
      damages: [hitAt(20, { isWorthBoxingFor: false }), hitAt(30, { driverId: 'ana' }), hitAt(40)],
    };

    expect(pitChoicesInSeconds(raced, paths, 'bea')).toEqual([40, 150]);
  });

  it('has the start of each lap the team would box on for the weather, when the race asks', () => {
    const callOn = (lap: number, timeInSeconds: number, isAsked = true) =>
      ({ lap, from: 'soft', compound: 'intermediate', timeInSeconds, isAsked }) as const;
    const raced = {
      ...raceTimelineOf(fakeSafetyCarRaceLaps),
      weatherCalls: [callOn(1, 2), callOn(2, 102, false), callOn(4, 360)],
    };

    expect(pitChoicesInSeconds(raced, paths, 'bea')).toEqual([2, 150, 360]);
  });
});

describe('playerPitEntriesInSeconds', () => {
  it('lists every time the player’s car reaches the pit entry, in order', () => {
    expect(playerPitEntriesInSeconds(timeline, paths, 'ana')).toEqual([90.625, 190.625, 290.625]);
    expect(playerPitEntriesInSeconds(timeline, paths, 'nobody')).toEqual([]);
  });
});

describe('with a red flag', () => {
  const stopped = raceTimelineOf(fakeRedFlagRaceLaps);

  it('takes no call from the red flag to the restart', () => {
    const lapsAt = [149, 150, 229, 230].map(
      (seconds) => nextCallAt(stopped, paths, 'bea', seconds)?.lap,
    );

    expect(lapsAt).toEqual([2, undefined, undefined, 3]);
  });

  it('slows the race down as it is called, unless the player is out', () => {
    expect(slowDownsInSeconds(stopped, paths, 'bea')).toEqual([150]);
    expect(slowDownsInSeconds(stopped, paths, 'carl')).toEqual([]);
  });
});
