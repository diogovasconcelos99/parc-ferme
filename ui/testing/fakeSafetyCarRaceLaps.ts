/**
 * A short race built by hand with a safety car, round East. Two cars, six laps; a raced lap takes
 * 100 s, one at the yellow flag pace 130 s and one behind the safety car 180 s. It is called half
 * way round lap 2 and stays out for laps 2 to 4. Ana counts as past the pit entry by then, so she
 * first gets there on lap 3 and it joins on lap 4. Bea planned to stop on lap 5, but her team boxes
 * her on lap 2 instead, which costs her 13 s.
 *
 * | after lap | Ana | Bea                |                       |
 * | --------- | --- | ------------------ | --------------------- |
 * | 0 (grid)  | 0   | 2                  |                       |
 * | 1         | 100 | 102                |                       |
 * | 2         | 215 | 230 (in-lap, 13 s) | called at 150 s       |
 * | 3         | 345 | 360                | the gaps hold         |
 * | 4         | 525 | 525.5              | queueing: its last lap |
 * | 5         | 625 | 625.5              | raced                 |
 * | 6         | 725 | 725.5              |                       |
 */
import type { RaceState } from '../../engine';
import { car, raceRoundEast } from './fakeRaceState';

const state = raceRoundEast(6);
const safetyCar = {
  calledOnLap: 2,
  calledAtInSeconds: 150,
  lastLap: 4,
  firstPitEntryLaps: { ana: 3, bea: 2 },
  joinsOnLap: 4,
};
const plannedStop = { lap: 5, compound: 'hard' } as const;
const teamStop = { lap: 2, compound: 'hard' } as const;

const LINE_TIMES_IN_SECONDS = [
  [0, 2],
  [100, 102],
  [215, 230],
  [345, 360],
  [525, 525.5],
  [625, 625.5],
  [725, 725.5],
] as const;

export const fakeSafetyCarRaceLaps: RaceState[] = LINE_TIMES_IN_SECONDS.map(([ana, bea], lap) => ({
  ...state(lap, [
    car('ana', 0, { raceTimeInSeconds: ana, tyreAge: lap }),
    car(
      'bea',
      1,
      lap < teamStop.lap
        ? { raceTimeInSeconds: bea, tyreAge: lap, plannedStops: [plannedStop] }
        : { raceTimeInSeconds: bea, tyreAge: lap - teamStop.lap, stopsMade: [teamStop] },
    ),
  ]),
  ...(lap >= safetyCar.calledOnLap && { safetyCars: [safetyCar] }),
  ...(lap >= safetyCar.calledOnLap && lap <= safetyCar.lastLap && { safetyCar }),
}));
