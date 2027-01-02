/**
 * A short race built by hand with a red flag, round East, to go with `fakeCircuitOutline`. Three cars,
 * four laps; a raced lap takes 100 s. Carl crashes out half way round lap 2, at 150 s, which stops the
 * race at the end of that lap. Ana and Bea come in at the yellow flag pace and change from softs, both
 * with no pit stop: Bea to mediums, in place of the stop she had planned for lap 3.
 *
 * | after lap | Ana                     | Bea                        | Carl       |
 * | --------- | ----------------------- | -------------------------- | ---------- |
 * | 0 (grid)  | 0                       | 2                          | 4          |
 * | 1         | 100                     | 102                        | 104        |
 * | 2         | in at 215, off at 230   | in at 230, off at 230.5    | crashed    |
 * | 3         | 330                     | 331                        |            |
 * | 4         | 430                     | 432                        |            |
 */
import type { RaceState } from '../../engine';
import { car, raceRoundEast } from './fakeRaceState';

const state = raceRoundEast(4);
const plannedStop = { lap: 3, compound: 'hard' } as const;
const changeTo = (compound: 'hard' | 'medium') => ({
  stopsMade: [{ lap: 2, compound, duringSuspension: true as const }],
});
const redFlag = {
  calledOnLap: 2,
  calledAtInSeconds: 150,
  stoppedAfterLap: 2,
  arrivalTimesInSeconds: { ana: 215, bea: 230 },
  restartsAtInSeconds: 230,
};
const crash = {
  kind: 'contact' as const,
  at: 0.5,
  cars: [
    { driverId: 'carl', retired: true, lostTimeInSeconds: 0 },
    { driverId: 'bea', retired: false, lostTimeInSeconds: 0 },
  ],
};
const carl = (lap: number) =>
  lap < 2
    ? car('carl', 2, { raceTimeInSeconds: [4, 104][lap] ?? 0, tyreAge: lap })
    : car('carl', 2, {
        raceTimeInSeconds: 104,
        tyreAge: 1,
        retiredOnLap: 2,
        retirementCause: 'crash',
        ...(lap === 2 && { lastLapSpotTimesInSeconds: [150] }),
      });

const LINE_TIMES_IN_SECONDS = [
  [0, 2],
  [100, 102],
  [230, 230.5],
  [330, 331],
  [430, 432],
] as const;

export const fakeRedFlagRaceLaps: RaceState[] = LINE_TIMES_IN_SECONDS.map(([ana, bea], lap) => {
  const hasChanged = lap >= redFlag.stoppedAfterLap;
  const tyreAge = hasChanged ? lap - redFlag.stoppedAfterLap : lap;
  return {
    ...state(lap, [
      car('ana', 0, { raceTimeInSeconds: ana, tyreAge, ...(hasChanged && changeTo('hard')) }),
      car('bea', 1, {
        raceTimeInSeconds: bea,
        tyreAge,
        ...(hasChanged ? changeTo('medium') : { plannedStops: [plannedStop] }),
      }),
      carl(lap),
    ]),
    ...(hasChanged && { redFlags: [redFlag] }),
    ...(lap === redFlag.calledOnLap && { lastLapIncidents: [crash] }),
  };
});
