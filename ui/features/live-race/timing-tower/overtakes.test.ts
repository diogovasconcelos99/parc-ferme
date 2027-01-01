import { describe, expect, it, vi } from 'vitest';
import { fakeCircuitOutline } from '../../../testing/fakeCircuitOutline';
import { fakeCircuitRaceLaps } from '../../../testing/fakeCircuitRaceLaps';
import { carPlacesAt } from '../circuit-map/carPlaces';
import { circuitPathsOf } from '../circuit-map/circuitPaths';
import { subscribeToOvertakes } from './overtakes';
import {
  raceAt,
  raceTimelineOf,
  type RaceTimeline,
  type TimelinePass,
} from '../timeline/raceTimeline';

/* Bea, 2 s behind Ana at the start, gets by halfway round lap 1. */
const pass: TimelinePass = {
  lap: 1,
  share: 0.5,
  attackerDriverId: 'bea',
  defenderDriverId: 'ana',
  attackerTimeInSeconds: 49,
  defenderTimeInSeconds: 50,
  pointsBefore: 0,
  approachShare: 0.47,
  attackerApproachInSeconds: 47.1,
  defenderApproachInSeconds: 47,
};
const withoutPass = raceTimelineOf(fakeCircuitRaceLaps);
const timeline: RaceTimeline = { ...withoutPass, passes: [pass] };
const paths = circuitPathsOf(fakeCircuitOutline);
const orderAt = (raceTimeInSeconds: number) =>
  raceAt(timeline, raceTimeInSeconds).running.map(({ car }) => car.entry.driverId);

describe('a pass on the race clock', () => {
  it('swaps the two cars in the order as it happens, ahead of the next timing point', () => {
    expect(orderAt(48.9)).toEqual(['ana', 'bea', 'carl']);
    expect(orderAt(49)).toEqual(['bea', 'ana', 'carl']);
  });

  it('leaves the order to the timing points once the car passed is at the next one', () => {
    /* Ana is at the line first in the fake race, whatever the pass said. */
    expect(
      raceAt({ ...timeline, passes: [{ ...pass, attackerTimeInSeconds: 1 }] }, 100).running[0]?.car
        .entry.driverId,
    ).toBe('ana');
  });

  it('has the two dots side by side where the pass happens on the map', () => {
    const pointsAt = (raceTimeInSeconds: number) =>
      new Map(
        carPlacesAt(timeline, paths, raceTimeInSeconds, 'bea').map((place) => [
          place.driverId,
          place.point,
        ]),
      );

    /* Halfway round the 3200 lap: halfway along the bottom straight, run right to left. */
    expect(pointsAt(49).get('bea')).toEqual([500, 900]);
    expect(pointsAt(50).get('ana')).toEqual([500, 900]);
    /* Still behind on the approach. */
    expect(pointsAt(47).get('bea')?.[0]).toBeGreaterThan(pointsAt(47).get('ana')?.[0] ?? 0);
  });
});

describe('subscribeToOvertakes', () => {
  it('tells each pass once as the clock moves over it, until unsubscribed', () => {
    let raceTimeInSeconds = 0;
    let onMove = () => {};
    const unsubscribeClock = vi.fn();
    const onOvertake = vi.fn();
    const unsubscribe = subscribeToOvertakes(
      {
        raceTimeInSeconds: () => raceTimeInSeconds,
        subscribe: (listener) => {
          onMove = listener;
          return unsubscribeClock;
        },
      },
      [pass],
      onOvertake,
    );
    for (const time of [48, 49.5, 52]) {
      raceTimeInSeconds = time;
      onMove();
    }
    unsubscribe();

    expect(onOvertake).toHaveBeenCalledExactlyOnceWith(pass);
    expect(unsubscribeClock).toHaveBeenCalled();
  });

  it('does not tell the passes the clock skips over', () => {
    let raceTimeInSeconds = 0;
    let onMove: (skipped?: boolean) => void = () => {};
    const onOvertake = vi.fn();
    subscribeToOvertakes(
      {
        raceTimeInSeconds: () => raceTimeInSeconds,
        subscribe: (listener) => {
          onMove = listener;
          return vi.fn();
        },
      },
      [pass],
      onOvertake,
    );

    raceTimeInSeconds = 100;
    onMove(true);

    expect(onOvertake).not.toHaveBeenCalled();
  });
});
