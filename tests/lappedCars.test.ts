import { describe, expect, it } from 'vitest';
import { loadSeedWorld } from '../engine';
import {
  aiStrategies,
  createRace,
  isFinishNear,
  lapsToFlag,
  playerRaceOf,
  playRace,
  type PlayerRace,
  type RaceCall,
} from '../engine/racing';
import { seasonRaces } from '../scripts/seasonRaces';

/* One seeded season, each race from its grid to the flag. */
const races = [...seasonRaces(loadSeedWorld(), 1, 1, { checkPlayerPlan: false })].map(
  ({ raceInput }) => {
    const { balance } = raceInput;
    const grid = createRace({ ...raceInput, strategies: aiStrategies(raceInput) });
    return { balance, grid, laps: lapsToFlag(grid, balance) };
  },
);

describe('lapped cars in a seeded season', () => {
  it('finish on the lap they are on when the winner takes the flag', () => {
    let lapped = 0;
    for (const { grid, laps } of races) {
      const atFlag = laps.at(-1) ?? grid;
      const flagAtInSeconds = atFlag.cars[0]?.raceTimeInSeconds ?? 0;
      for (const { entry, retiredOnLap, lapsCompleted, raceTimeInSeconds } of atFlag.cars) {
        const lapStartInSeconds = (lap: number) =>
          laps[lap - 1]?.cars.find((car) => car.entry.driverId === entry.driverId)
            ?.raceTimeInSeconds;
        expect(lapStartInSeconds(retiredOnLap ?? lapsCompleted)).toBeLessThan(flagAtInSeconds);
        if (retiredOnLap !== null || lapsCompleted === grid.circuit.laps) continue;
        expect(raceTimeInSeconds).toBeGreaterThanOrEqual(flagAtInSeconds);
        lapped += 1;
      }
      for (const { calledAtInSeconds } of atFlag.safetyCars) {
        expect(calledAtInSeconds).toBeLessThan(flagAtInSeconds);
      }
    }
    expect(lapped).toBeGreaterThan(0);
  });

  it('end the same when a late call is worked out from where the finish came near', () => {
    for (const { balance, grid, laps } of races) {
      const winner = laps.at(-1)?.cars[0]?.entry.driverId ?? '';
      const start = playerRaceOf(grid, winner);
      /* The winner boxes on the last lap it can, and takes the flag later for it. */
      const callLap = grid.circuit.laps - 1;
      const calls: RaceCall[] = [{ lap: callLap, boxFor: 'soft', safetyCarCalledOnLap: null }];
      const watched: PlayerRace[] = [start, ...playRace(start, balance, [])];
      const from =
        watched.find(
          ({ race }) => isFinishNear(race, balance) || race.lapsCompleted === callLap - 1,
        ) ?? start;

      expect(playRace(from, balance, calls).at(-1)).toEqual(playRace(start, balance, calls).at(-1));
    }
  });
});
