/*
 * The player's choices in race suspensions, over seasons of red flags: a choice changes the
 * player's race from the restart and nothing before it, and the race recorded is the race watched.
 */
import { describe, expect, it } from 'vitest';
import {
  advanceRace,
  createGameState,
  startCareer,
  upcomingRaceWeekend,
  type GameState,
  type RestartChoice,
  type World,
} from '../engine';
import {
  aiStrategies,
  compoundsUsed,
  createRace,
  meetsCompoundRule,
  playerRaceOf,
  playRace,
  raceResultOf,
  restartOutlookOf,
  restartProblems,
  type PlayerRace,
} from '../engine/racing';
import { seasonRaces } from '../scripts/seasonRaces';
import { liveRaceOf, restartPlanOf } from '../ui/features/live-race/timeline/liveRaceCache';
import { worldOfManyCrashes, worldOfRedFlags } from './worldsOfRedFlags';

const PLAYER = 'isack-hadjar';

const playerIn = ({ race, playerDriverId }: PlayerRace) => {
  const car = race.cars.find(({ entry }) => entry.driverId === playerDriverId);
  if (!car) throw new Error('The player is in the race');
  return car;
};
const othersIn = ({ race, playerDriverId }: PlayerRace) =>
  race.cars.filter(({ entry }) => entry.driverId !== playerDriverId);

/*
 * Every race of a season as the player watches it, choosing the slowest suggested plan each time.
 */
const watchedRacesOf = (world: World) =>
  [...seasonRaces(world, 1, 1, { checkPlayerPlan: false })].map(({ raceInput }) => {
    const { balance, grid } = raceInput;
    const start = playerRaceOf(
      createRace({ ...raceInput, strategies: aiStrategies(raceInput) }),
      grid[8]?.driverId ?? '',
    );
    const watch = (choices: readonly RestartChoice[]) => [
      start,
      ...playRace(start, balance, [], choices),
    ];
    const steps = [];
    let choices: readonly RestartChoice[] = [];
    let races = watch(choices);
    for (let index = 0; index < (races.at(-1)?.race.redFlags.length ?? 0); index++) {
      const redFlag = races.at(-1)?.race.redFlags[index];
      const suspended = redFlag && races[redFlag.stoppedAfterLap];
      if (!suspended || playerIn(suspended).retiredOnLap !== null) break;
      const { calledOnLap, stoppedAfterLap } = redFlag;
      const outlook = restartOutlookOf(suspended.race, start.playerDriverId, balance);
      const plan = outlook.options.at(-1)?.strategy;
      if (!plan) throw new Error('There is always a plan to suggest');
      const choice = { calledOnLap, stoppedAfterLap, plan };
      const before = races;
      choices = [...choices, choice];
      races = watch(choices);
      steps.push({ choice, outlook, before, after: races });
    }
    return { start, balance, steps, choices, races, watch };
  });

describe.each([
  ['a red flag for every crash', worldOfRedFlags()],
  ['many crashes', worldOfManyCrashes()],
])('restart choices in a season with %s', (_name, world) => {
  const watched = watchedRacesOf(world);
  const steps = watched.flatMap((race) =>
    race.steps.map((step) => ({ ...step, balance: race.balance })),
  );

  it('are made in many races, some of them stopped more than once', () => {
    expect(steps.length).toBeGreaterThan(5);
  });

  it('suggest only plans that may be raced', () => {
    for (const { outlook, balance } of steps) {
      for (const { strategy } of outlook.options) {
        expect(restartProblems(strategy, outlook, balance)).toEqual([]);
      }
    }
  });

  it('change nothing before the restart, and nothing on the other cars lined up for it', () => {
    for (const { choice, before, after } of steps) {
      const { stoppedAfterLap, plan } = choice;
      expect(after.slice(0, stoppedAfterLap)).toEqual(before.slice(0, stoppedAfterLap));
      const [was, is] = [before[stoppedAfterLap], after[stoppedAfterLap]];
      if (!was || !is) throw new Error('The race was suspended after that lap');
      expect(othersIn(is)).toEqual(othersIn(was));
      expect(is.race.redFlags).toEqual(was.race.redFlags);
      expect(is.playerStops).toEqual(plan.stops);
      expect(playerIn(is)).toMatchObject({ tyreAge: 0 });
      expect(playerIn(is).stopsMade.at(-1)).toMatchObject({
        lap: stoppedAfterLap,
        compound: plan.startingCompound,
      });
    }
  });

  it('give the same race again, and the team’s race when they are the team’s plan in the dry', () => {
    for (const { races, choices, watch, steps: made } of watched) {
      expect(watch(choices)).toEqual(races);
      const [first] = made;
      const suspended = first?.before[first.choice.stoppedAfterLap];
      if (!suspended || suspended.race.weather.wetnessByLap.some((wetness) => wetness > 0))
        continue;
      const startingCompound = playerIn(suspended).stopsMade.at(-1)?.compound;
      if (!startingCompound) throw new Error('Every car restarts on a new set');
      const plan = { startingCompound, stops: suspended.playerStops };
      expect(watch([{ ...first.choice, plan }])).toEqual(first.before);
    }
  });

  it('are dropped when the race is not suspended then, or not for that red flag', () => {
    for (const { watch, steps: made } of watched) {
      const [first] = made;
      if (!first) continue;
      const { choice, before } = first;
      const calledEarlier = { ...choice, calledOnLap: choice.calledOnLap - 1 };
      expect(watch([calledEarlier])).toEqual(before);
    }
    for (const { watch, races } of watched.filter(({ steps: made }) => made.length === 0)) {
      const plan = { startingCompound: 'soft', stops: [] } as const;
      if ((races.at(-1)?.race.redFlags.length ?? 0) > 0) continue;
      expect(watch([{ calledOnLap: 9, stoppedAfterLap: 10, plan }])).toEqual(races);
    }
  });

  it('leave the player within the compound rule at the flag', () => {
    for (const { races, choices, balance } of watched) {
      const atFlag = races.at(-1);
      if (!atFlag || choices.length === 0 || playerIn(atFlag).retiredOnLap !== null) continue;
      expect(meetsCompoundRule(compoundsUsed(playerIn(atFlag)), balance.pitRules)).toBe(true);
      expect(atFlag.race.lapsCompleted).toBe(atFlag.race.circuit.laps);
    }
  });
});

describe('a career with red flags', () => {
  it('records the race the player watched, with the choice made each time it was suspended', () => {
    let game: GameState = startCareer(worldOfRedFlags(), createGameState(53), PLAYER, 2026);
    let chosen = 0;
    let mostInARace = 0;
    for (let round = 1; round <= 12; round++) {
      const upcoming = upcomingRaceWeekend(game);
      if (!upcoming || !game.career) throw new Error(`There is a round ${round}`);
      const { balance } = game.career.world;
      const plan = upcoming.teamStrategy;
      let choices: readonly RestartChoice[] = [];
      let timeline = liveRaceOf(game, plan, [], choices);
      for (let index = 0; index < timeline.redFlagPeriods.length; index++) {
        const redFlag = timeline.redFlagPeriods[index];
        if (redFlag?.arrivalTimesInSeconds[PLAYER] === undefined) break;
        const { calledOnLap, stoppedAfterLap } = redFlag;
        const suspended = timeline.raceStates[stoppedAfterLap];
        if (!suspended) throw new Error('The race was suspended after that lap');
        const outlook = restartOutlookOf(suspended, PLAYER, balance);
        const slowest = outlook.options.at(-1)?.strategy;
        if (!slowest) throw new Error('There is always a plan to suggest');
        expect(
          restartProblems(
            restartPlanOf(game, plan, [], choices, stoppedAfterLap),
            outlook,
            balance,
          ),
        ).toEqual([]);
        choices = [...choices, { calledOnLap, stoppedAfterLap, plan: slowest }];
        timeline = liveRaceOf(game, plan, [], choices);
        expect(restartPlanOf(game, plan, [], choices, stoppedAfterLap)).toEqual(slowest);
        chosen++;
      }
      mostInARace = Math.max(mostInARace, choices.length);

      const after = advanceRace(game, plan, [], choices);
      const atFlag = timeline.raceStates.at(-1);
      if (!atFlag) throw new Error('The race has a flag');
      const { qualifyingFailures } = upcoming.weekend;
      expect(after.career?.season.results.at(-1)).toEqual(
        raceResultOf(atFlag, qualifyingFailures, balance),
      );
      game = after;
    }
    expect(chosen).toBeGreaterThan(3);
    expect(mostInARace).toBeGreaterThan(1);
  });
});
