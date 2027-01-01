import { describe, expect, it } from 'vitest';
import { circuitOutlineOf, loadSeedWorld } from '../../../../engine';
import { fakeCircuitOutline } from '../../../testing/fakeCircuitOutline';
import { fakeSafetyCarRaceLaps } from '../../../testing/fakeSafetyCarRaceLaps';
import { carPlacesAt } from './carPlaces';
import { circuitPathsOf } from './circuitPaths';
import { raceTimelineOf } from '../timeline/raceTimeline';
import { safetyCarPlaceAt } from './safetyCarPlace';

const timeline = raceTimelineOf(fakeSafetyCarRaceLaps);
const paths = circuitPathsOf(fakeCircuitOutline);
const placeAt = (seconds: number) => safetyCarPlaceAt(timeline, paths, seconds);

describe('safetyCarPlaceAt', () => {
  it('waits in the pit lane, past the line, from the call until the queue starts', () => {
    expect(placeAt(149)).toBeNull();
    expect(placeAt(150)).toEqual(placeAt(344));
    expect(placeAt(150)?.[1]).toBe(130);
    expect(placeAt(150)?.[0]).toBeGreaterThan(500);
  });

  it('leads the first car round its laps, a little way ahead', () => {
    /* Half way round lap 4 Ana is half way along the bottom straight, run right to left. */
    const [leader] = carPlacesAt(timeline, paths, 435, 'bea');

    expect(leader?.point).toEqual([500, 900]);
    expect(placeAt(435)).toEqual([458, 900]);
  });

  it('goes on ahead of a leader that boxes, without waiting for its stop', () => {
    /* Ana stops at the end of lap 4, for 20 s, and Bea is a long way back. */
    const lineTimeOf = { ana: 545, bea: 560 } as Record<string, number>;
    const anaBoxes = raceTimelineOf(
      fakeSafetyCarRaceLaps.map((state) => ({
        ...state,
        safetyCars: state.safetyCars.map((safetyCar) => ({ ...safetyCar, lastLap: 5 })),
        cars: state.cars.map((car) => ({
          ...car,
          ...(state.lapsCompleted === 4 && {
            raceTimeInSeconds: lineTimeOf[car.entry.driverId] ?? 0,
          }),
          ...(car.entry.driverId === 'ana' &&
            state.lapsCompleted >= 4 && { stopsMade: [{ lap: 4, compound: 'hard' as const }] }),
        })),
      })),
    );

    expect(safetyCarPlaceAt(anaBoxes, paths, 435)).toEqual([458, 900]);
  });

  it('joins ahead of a leader already on that lap, called by a car more than a lap down', () => {
    const calledLate = raceTimelineOf(
      fakeSafetyCarRaceLaps.map((state) => ({
        ...state,
        safetyCars: state.safetyCars.map((safetyCar) => ({
          ...safetyCar,
          calledAtInSeconds: 400,
        })),
      })),
    );

    expect(safetyCarPlaceAt(calledLate, paths, 399)).toBeNull();
    expect(safetyCarPlaceAt(calledLate, paths, 435)).toEqual([458, 900]);
  });

  it('goes back into the pit lane at the end of its last lap', () => {
    /* The pit lane leaves the track 2900 round the lap of 3200, which takes 180 s. */
    expect(placeAt(524)?.[1]).toBe(130);
    expect(placeAt(525)).toBeNull();
  });

  it('never jumps, at any circuit', () => {
    for (const { id } of loadSeedWorld().circuits) {
      const circuitPaths = circuitPathsOf(circuitOutlineOf(id));
      const stepInSeconds = 0.1;
      /* A lap takes it 180 s at an even speed; along the pit lane it may go a few times that. */
      const furthestStep = (circuitPaths.track.length / 180) * stepInSeconds * 5;
      let previous = safetyCarPlaceAt(timeline, circuitPaths, 344);
      for (let seconds = 344; seconds < 524; seconds += stepInSeconds) {
        const place = safetyCarPlaceAt(timeline, circuitPaths, seconds);
        if (!place || !previous) throw new Error(`No safety car at ${id}, ${seconds} s`);
        const step = Math.hypot(place[0] - previous[0], place[1] - previous[1]);
        expect(step, `${id} at ${seconds} s`).toBeLessThan(furthestStep + 20);
        previous = place;
      }
    }
  });
});
