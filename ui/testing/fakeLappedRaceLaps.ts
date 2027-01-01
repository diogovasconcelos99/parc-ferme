import type { CarState, RaceState } from '../../engine';
import { car, raceRoundEast } from './fakeRaceState';

const LAPS = 4;
const CARS = [
  { driverId: 'ana', lapInSeconds: 100, lastLap: 4 },
  { driverId: 'bea', lapInSeconds: 130, lastLap: 4 },
  { driverId: 'carl', lapInSeconds: 190, lastLap: 3 },
];

/**
 * A race of four laps with a lapped car: laps of 100 s for Ana, 130 s for Bea and 190 s for Carl. Ana
 * takes the flag at 400 s, and the others finish on the lap they are on then: Bea on lap 4, which she
 * started at 390 s, and Carl on lap 3, which he ends at 570 s. He is a lap down from 380 s.
 */
export const fakeLappedRaceLaps: readonly RaceState[] = Array.from(
  { length: LAPS + 1 },
  (_, lapsCompleted): RaceState => ({
    ...raceRoundEast(LAPS)(lapsCompleted, []),
    cars: CARS.map(({ driverId, lapInSeconds, lastLap }, gridSlot): CarState => {
      const completed = Math.min(lapsCompleted, lastLap);
      return car(driverId, gridSlot, {
        lapsCompleted: completed,
        raceTimeInSeconds: completed * lapInSeconds,
      });
    }),
  }),
);
