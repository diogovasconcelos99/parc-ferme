import { describe, expect, it } from 'vitest';
import { fakeCircuitOutline } from '../../testing/fakeCircuitOutline';
import { fakeCircuitRaceLaps } from '../../testing/fakeCircuitRaceLaps';
import { pitEntryAtInSeconds } from './carPlaces';
import { circuitPathsOf } from './circuitPaths';
import { callLapAt, playerPitEntriesInSeconds } from './pitCalls';
import { raceTimelineOf } from './raceTimeline';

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

describe('callLapAt', () => {
  it('is for the lap the car is on until it reaches the pit entry, and for the next lap after', () => {
    expect(callLapAt(timeline, paths, 'ana', 0)).toBe(1);
    expect(callLapAt(timeline, paths, 'ana', 90)).toBe(1);
    expect(callLapAt(timeline, paths, 'ana', 90.625)).toBe(2);
    expect(callLapAt(timeline, paths, 'ana', 150)).toBe(2);
  });

  it('takes no call for the last lap, where no stop can be made, nor for a car that broke down', () => {
    expect(callLapAt(timeline, paths, 'ana', 191)).toBeNull();
    expect(callLapAt(timeline, paths, 'carl', 210)).toBeNull();
  });
});

describe('playerPitEntriesInSeconds', () => {
  it('lists every time the player’s car reaches the pit entry, in order', () => {
    expect(playerPitEntriesInSeconds(timeline, paths, 'ana')).toEqual([90.625, 190.625, 290.625]);
    expect(playerPitEntriesInSeconds(timeline, paths, 'nobody')).toEqual([]);
  });
});
