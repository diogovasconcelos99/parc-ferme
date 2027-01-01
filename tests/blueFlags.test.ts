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

/* One seeded season with blue flags on, whatever the balance has. */
const races = [...seasonRaces(loadSeedWorld(), 1, 1, { checkPlayerPlan: false })].map(
  ({ raceInput }) => {
    const balance = {
      ...raceInput.balance,
      blueFlags: {
        lappedCarLossInSeconds: 0.5,
        lappingCarLossInSeconds: 0.1,
        lossVariation: 0.5,
      },
    };
    const grid = createRace({ ...raceInput, strategies: aiStrategies(raceInput) });
    const laps = lapsToFlag(grid, balance);
    const flags = laps.flatMap(({ blueFlags, lapsCompleted }) =>
      blueFlags.filter(({ lap }) => lap === lapsCompleted),
    );
    /* When a driver ended a lap, for one that ran it. */
    const endOf = (driverId: string, lap: number) => {
      const car = laps[lap]?.cars.find(({ entry }) => entry.driverId === driverId);
      return car?.lapsCompleted === lap ? car.raceTimeInSeconds : undefined;
    };
    return { balance, grid, laps, flags, endOf };
  },
);

describe('blue flags in a seeded season', () => {
  it('come as the lapping car reaches the other, give or take its traffic', () => {
    const gapsInSeconds = races.flatMap(({ flags, endOf }) =>
      flags.flatMap(({ lappedDriverId, lappingDriverId, lap, lapsAhead }) => {
        const lappedEnd = endOf(lappedDriverId, lap);
        const lappingEnd = endOf(lappingDriverId, lap + lapsAhead);
        return lappedEnd === undefined || lappingEnd === undefined ? [] : [lappingEnd - lappedEnd];
      }),
    );
    const arrived = gapsInSeconds.filter((gapInSeconds) => gapInSeconds < 1);

    expect(gapsInSeconds.length).toBeGreaterThan(100);
    expect(arrived.length / gapsInSeconds.length).toBeGreaterThan(0.9);
  });

  it('are never waved with the safety car out', () => {
    for (const { laps, flags } of races) {
      for (const { calledOnLap, calledAtInSeconds, lastLap } of laps.at(-1)?.safetyCars ?? []) {
        for (const { lap, timeInSeconds } of flags) {
          if (lap === calledOnLap) expect(timeInSeconds).toBeLessThanOrEqual(calledAtInSeconds);
          else expect(lap < calledOnLap || lap > lastLap).toBe(true);
        }
      }
    }
  });

  it('leave a race the same when a call is worked out from the lap before it', () => {
    for (const { balance, grid, laps } of races) {
      const playerDriverId = laps.at(-1)?.cars[0]?.entry.driverId ?? '';
      const start = playerRaceOf(grid, playerDriverId);
      const callLap = Math.round(grid.circuit.laps * 0.8);
      const calls: RaceCall[] = [{ lap: callLap, boxFor: 'soft', safetyCarCalledOnLap: null }];
      const watched: PlayerRace[] = [start, ...playRace(start, balance, [])];
      const from = watched.find(
        ({ race }) => isFinishNear(race, balance) || race.lapsCompleted === callLap - 1,
      );

      expect(playRace(from ?? start, balance, calls).at(-1)).toEqual(
        playRace(start, balance, calls).at(-1),
      );
    }
  });
});
