import { describe, expect, it } from 'vitest';
import { fakeCircuitOutline } from '../../../testing/fakeCircuitOutline';
import { fakeCircuitRaceLaps, fakeCrashRaceLaps } from '../../../testing/fakeCircuitRaceLaps';
import { fakeRedFlagRaceLaps } from '../../../testing/fakeRedFlagRaceLaps';
import { carPlacesAt, pitStaysOf, stoppedCarPlacesAt } from './carPlaces';
import { circuitPathsOf } from './circuitPaths';
import { raceTimelineOf, type RaceTimeline } from '../timeline/raceTimeline';

const fakeRaceTimeline = raceTimelineOf(fakeCircuitRaceLaps);
const paths = circuitPathsOf(fakeCircuitOutline);
const placesAt = (raceTimeInSeconds: number, timeline: RaceTimeline = fakeRaceTimeline) =>
  carPlacesAt(timeline, paths, raceTimeInSeconds, 'bea');
const placeOf = (driverId: string, raceTimeInSeconds: number, timeline?: RaceTimeline) =>
  placesAt(raceTimeInSeconds, timeline).find((place) => place.driverId === driverId);

/*
 * The fake lap of 3200 from the line at (500, 100): along the top straight to (900, 100) at 400,
 * down to (900, 900) at 1200, left to (100, 900) at 2000, up to (100, 100) at 2800, and back.
 */
describe('carPlacesAt', () => {
  it('works on a race laid out as the fake race says', () => {
    expect(
      fakeRaceTimeline.cars.map(({ entry, retiresAtInSeconds, inLaps }) => [
        entry.driverId,
        retiresAtInSeconds,
        inLaps,
      ]),
    ).toEqual([
      ['ana', null, []],
      ['bea', null, [2]],
      ['carl', 204, []],
    ]);
    expect(fakeRaceTimeline.finishInSeconds).toBe(322);
  });

  it('puts every car behind the line on the grid, at its true grid offset', () => {
    /* Bea is 2 s back and Carl 4 s, at 32 a second: 64 and 128 behind the line. */
    expect(placesAt(0).map(({ driverId, point }) => [driverId, point])).toEqual([
      ['ana', [500, 100]],
      ['bea', [436, 100]],
      ['carl', [372, 100]],
    ]);
  });

  it('runs a lap without a stop at an even speed by distance', () => {
    /* Halfway through their laps, 1600 round: halfway along the bottom straight. */
    expect(placeOf('ana', 50)?.point).toEqual([500, 900]);
    expect(placeOf('carl', 154)?.point).toEqual([500, 900]);
    expect(placeOf('ana', 125)?.point).toEqual([900, 500]);
  });

  it('runs an in-lap at the pace of a lap without the stop up to the pit entry', () => {
    /* Bea's in-lap starts at 102 s; the pit entry, 2900 round at 32 a second, comes 90.625 s in. */
    expect(placeOf('bea', 152)).toMatchObject({ point: [500, 900], inPitLane: false });
    expect(placeOf('bea', 192.625)?.point).toEqual([200, 100]);
    expect(placeOf('bea', 192.624)?.inPitLane).toBe(false);
    expect(placeOf('bea', 192.626)?.inPitLane).toBe(true);
  });

  it('drives down the pit lane at the pace of a lap without the stop', () => {
    /* 155 of the 310 to beside the line: 50 down the slip road, then 105 along from x = 240. */
    const halfwayDownInSeconds = 192.625 + 155 / 32;

    expect(placeOf('bea', halfwayDownInSeconds)?.inPitLane).toBe(true);
    expect(placeOf('bea', halfwayDownInSeconds)?.point[1]).toBe(130);
    expect(placeOf('bea', halfwayDownInSeconds)?.point[0]).toBeCloseTo(345);
  });

  it('stands a stopping car beside the line until its in-lap ends', () => {
    /* 310 of pit lane at 32 a second from the pit entry. */
    const stopsAtInSeconds = 192.625 + 310 / 32;

    expect(placeOf('bea', stopsAtInSeconds - 0.1)?.point[0]).toBeLessThan(499);
    for (const seconds of [stopsAtInSeconds, 212, 221.999]) {
      expect(placeOf('bea', seconds)).toMatchObject({ point: [500, 130], inPitLane: true });
    }
  });

  it('starts an out-lap in the pit lane beside the line and rejoins the track at the pit exit', () => {
    expect(placeOf('bea', 222)).toMatchObject({ point: [500, 130], inPitLane: true });
    /* 310 of pit lane and 2900 of track, 3210 in all, over 100 s. */
    const atPitExit = 222 + (310 / 3210) * 100;
    expect(placeOf('bea', atPitExit - 0.001)?.inPitLane).toBe(true);
    const rejoined = placeOf('bea', atPitExit + 0.001);
    expect(rejoined?.inPitLane).toBe(false);
    expect(rejoined?.point[0]).toBeCloseTo(800, 0);
    expect(rejoined?.point[1]).toBeCloseTo(100);
  });

  it('runs an in-lap evenly when its stop would take up the whole lap', () => {
    const slowStop = {
      ...fakeRaceTimeline,
      cars: fakeRaceTimeline.cars.map((car) => ({
        ...car,
        pitLossesInSeconds: car.inLaps.map(() => 500),
      })),
    };
    /* 2900 of track and 310 of pit lane over 120 s: 1605 round, 60 s in. */
    const halfway = placeOf('bea', 162, slowStop);
    expect(halfway?.inPitLane).toBe(false);
    expect(halfway?.point[0]).toBeCloseTo(495);
    expect(halfway?.point[1]).toBeCloseTo(900);
  });

  it('puts a car at the pit entry when the race has it there, whether it stops or not', () => {
    /* Slowed after the safety car: Ana 97 s into lap 2, and Bea 100 s into hers. */
    const reachedAt = { ana: 197, bea: 202 } as Record<string, number>;
    const slowed = raceTimelineOf(
      fakeCircuitRaceLaps.map((state) => ({
        ...state,
        cars: state.cars.map((car) => ({
          ...car,
          ...(state.lapsCompleted === 2 && {
            lastLapPitEntryInSeconds: reachedAt[car.entry.driverId],
          }),
        })),
      })),
    );

    expect(placeOf('ana', 197, slowed)?.point).toEqual([200, 100]);
    expect(placeOf('bea', 202, slowed)?.point[0]).toBeCloseTo(200);
    expect(placeOf('bea', 202.01, slowed)?.inPitLane).toBe(true);
  });

  it('stands a car where it loses time for as long as it does', () => {
    /* Ana errs half way round lap 2, 40 s in, and carries on 20 s later. */
    const anaErrs: RaceTimeline = {
      ...fakeRaceTimeline,
      timeLosses: [{ driverId: 'ana', lap: 2, share: 0.5, fromInSeconds: 140, toInSeconds: 160 }],
    };

    expect(placeOf('ana', 120, anaErrs)?.point).toEqual([900, 500]);
    for (const seconds of [140, 150, 160]) {
      expect(placeOf('ana', seconds, anaErrs)?.point).toEqual([500, 900]);
    }
    expect(placeOf('ana', 180, anaErrs)?.point).toEqual([100, 500]);
    /* No other car stops, nor does she on another lap. */
    expect(placeOf('bea', 150, anaErrs)).toEqual(placeOf('bea', 150));
    expect(placeOf('ana', 250, anaErrs)).toEqual(placeOf('ana', 250));
  });

  it('runs an in-lap at the pace of the lap without the time lost on it', () => {
    /* Bea loses 10 s half way round her in-lap: 3200 in the 90 s left of it without the stop. */
    const beaErrs: RaceTimeline = {
      ...fakeRaceTimeline,
      timeLosses: [{ driverId: 'bea', lap: 2, share: 0.5, fromInSeconds: 147, toInSeconds: 157 }],
    };
    const atPitEntry = 157 + (2900 - 1600) / (3200 / 90);

    expect(placeOf('bea', 152, beaErrs)?.point).toEqual([500, 900]);
    expect(placeOf('bea', atPitEntry - 0.001, beaErrs)?.inPitLane).toBe(false);
    expect(placeOf('bea', atPitEntry + 0.001, beaErrs)?.inPitLane).toBe(true);
  });

  it('takes a car that breaks down off the map when it does', () => {
    expect(placeOf('carl', 203.999)).toBeDefined();
    expect(placeOf('carl', 204)).toBeUndefined();
  });

  it('takes a car off the map at the flag, still counting it in the positions', () => {
    expect(placesAt(300).map(({ driverId, position }) => [driverId, position])).toEqual([
      ['bea', 2],
    ]);
  });

  it('leaves the map empty once every car is home', () => {
    expect(placesAt(fakeRaceTimeline.finishInSeconds)).toEqual([]);
  });

  it('numbers the cars in race order and marks the player', () => {
    expect(
      placesAt(150).map(({ driverId, position, isPlayer }) => [driverId, position, isPlayer]),
    ).toEqual([
      ['ana', 1, false],
      ['bea', 2, true],
      ['carl', 3, false],
    ]);
  });
});

describe('pitStaysOf', () => {
  it('runs from where the map puts a car into the pit lane until it puts it back out', () => {
    const stays = pitStaysOf(fakeRaceTimeline, paths);

    expect(stays.length).toBeGreaterThan(0);
    for (const { driverId, fromInSeconds, toInSeconds } of stays) {
      const inLaneAt = (seconds: number) => placeOf(driverId, seconds)?.inPitLane;
      expect(inLaneAt(fromInSeconds - 0.01)).toBe(false);
      expect(inLaneAt(fromInSeconds + 0.01)).toBe(true);
      expect(inLaneAt(toInSeconds - 0.01)).toBe(true);
      expect(inLaneAt(toInSeconds + 0.01)).toBe(false);
    }
  });
});

describe('stoppedCarPlacesAt', () => {
  const crashed = raceTimelineOf(fakeCrashRaceLaps);
  const crashedAt = (raceTimeInSeconds: number) =>
    stoppedCarPlacesAt(crashed, paths, raceTimeInSeconds, 'bea');

  it('runs a car at its pace up to where it crashes, and takes it off the track there', () => {
    /* 40 s into the lap, at 32 a second: 1280 round, 80 down the bottom straight. */
    expect(placeOf('carl', 144, crashed)?.point).toEqual([820, 900]);
    expect(placeOf('carl', 154, crashed)).toBeUndefined();
  });

  it('leaves it outside the track where it stopped, until it is cleared away', () => {
    expect(crashedAt(153.9)).toEqual([]);
    expect(crashedAt(154)).toEqual([{ driverId: 'carl', point: [500, 942], isPlayer: false }]);
    expect(crashedAt(253.9)).toHaveLength(1);
    expect(crashedAt(254)).toEqual([]);
  });

  it('has a car that breaks down too', () => {
    /* Carl, at the end of lap 2, by the line at the top. */
    expect(stoppedCarPlacesAt(fakeRaceTimeline, paths, 210, 'bea')).toEqual([
      { driverId: 'carl', point: [500, 58], isPlayer: false },
    ]);
  });
});

describe('a race with a red flag', () => {
  const stopped = raceTimelineOf(fakeRedFlagRaceLaps);
  const driversAt = (seconds: number) => placesAt(seconds, stopped).map(({ driverId }) => driverId);

  it('takes each car into the pit lane, and off the map as it gets to the line', () => {
    expect(placeOf('ana', 214.9, stopped)).toMatchObject({ inPitLane: true });
    expect(placeOf('ana', 214.999, stopped)?.point[0]).toBeCloseTo(500, 0);
    expect(driversAt(214.9)).toEqual(['ana', 'bea']);
    expect(driversAt(215)).toEqual(['bea']);
    expect(placesAt(229, stopped)).toMatchObject([{ driverId: 'bea', position: 2 }]);
  });

  it('has no car on the map once the last one is in, until the restart', () => {
    expect(driversAt(229.998)).toEqual(['bea']);
    expect(driversAt(229.9995)).toEqual([]);
    expect(driversAt(230)).toEqual(['ana', 'bea']);
  });

  it('has every car on the grid from the restart, at its offset behind the line', () => {
    /* Bea starts 0.5 s after Ana: 16 behind the line, at the pace of her lap. */
    const [ana, bea] = placesAt(230, stopped);

    expect(ana).toMatchObject({ point: [500, 100], inPitLane: false });
    expect(bea?.inPitLane).toBe(false);
    expect(bea?.point[0]).toBeCloseTo(484, 0);
  });

  it('has the cars in the pit lane from the pit entry to the restart', () => {
    const stays = pitStaysOf(stopped, paths);

    expect(
      stays.map(({ driverId, reason, toInSeconds }) => [driverId, reason, toInSeconds]),
    ).toEqual([
      ['ana', 'red-flag', 230],
      ['bea', 'red-flag', 230],
    ]);
    expect(placeOf('ana', (stays[0]?.fromInSeconds ?? 0) + 0.01, stopped)?.inPitLane).toBe(true);
  });

  it('has a car boxing as the red flag comes out in its box until then', () => {
    const boxed = raceTimelineOf(
      fakeRedFlagRaceLaps.map((race) => ({
        ...race,
        redFlags: race.redFlags.map((redFlag) => ({ ...redFlag, calledAtInSeconds: 210 })),
        cars: race.cars.map((raced) =>
          raced.entry.driverId === 'ana' && race.lapsCompleted >= 2
            ? { ...raced, stopsMade: [{ lap: 2, compound: 'hard' as const }] }
            : raced,
        ),
      })),
    );
    const stays = pitStaysOf(boxed, paths).filter(({ driverId }) => driverId === 'ana');

    expect(stays).toMatchObject([
      { reason: 'stop', toInSeconds: 210 },
      { reason: 'red-flag', fromInSeconds: 210, toInSeconds: 230 },
    ]);
  });
});
