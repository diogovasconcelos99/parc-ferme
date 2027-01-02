import { describe, expect, it } from 'vitest';
import { loadSeedWorld } from '../engine';
import type { CarState, PlannedStop, PlayerRace, RaceState } from '../engine/racing';
import { lapsToFlag, playerRaceOf, raceOnGrid, runRace } from '../engine/racing';
import { CALL_POLICIES, runPolicy } from '../scripts/callPolicies';
import { seasonRaces } from '../scripts/seasonRaces';
import { LONG_TEST_TIMEOUT_MS } from './timeouts';

const world = loadSeedWorld();
const [circuit] = world.circuits;
if (!circuit) throw new Error('The seed world has a circuit');
/* Every set reaches its cliff after 10 worn laps, so the tests know where it falls. */
const cliffAfter10 = (compound: keyof typeof world.balance.tyres.compounds) => ({
  ...world.balance.tyres.compounds[compound],
  cliffLap: 10,
});
const balance: typeof world.balance = {
  ...world.balance,
  tyres: {
    ...world.balance.tyres,
    compounds: {
      ...world.balance.tyres.compounds,
      soft: cliffAfter10('soft'),
      medium: cliffAfter10('medium'),
      hard: cliffAfter10('hard'),
    },
  },
};

const policy = (label: string) => {
  const found = CALL_POLICIES.find((candidate) => candidate.label === label);
  if (!found) throw new Error(`No policy ${label}`);
  return found;
};

const stopOnLap = (lap: number): PlannedStop => ({ lap, compound: 'hard' });

const car = (driverId: string, raceTimeInSeconds: number, stops: PlannedStop[] = []): CarState => ({
  entry: { driverId, teamId: driverId },
  gridSlot: 0,
  racePace: 80,
  failureChancePerLap: 0,
  wideMomentChancePerLap: 0,
  spinChancePerLap: 0,
  retiringErrorChancePerLap: 0,
  lapsCompleted: 0,
  raceTimeInSeconds,
  cleanAirLastLapInSeconds: null,
  startingCompound: 'medium',
  tyreAge: 0,
  stopsMade: stops,
  plannedStops: [],
  retiredOnLap: null,
  retirementCause: null,
  damage: null,
});

/* The player, "me", in a 30-lap race of the reference tyre stress and lap, its cars in running order. */
const raceAfter = (
  lapsCompleted: number,
  cars: CarState[],
  playerStops: PlannedStop[] = [stopOnLap(20)],
): PlayerRace => {
  const race: RaceState = {
    circuit: {
      ...circuit,
      laps: 30,
      tyreStress: 3,
      referenceLapInSeconds: world.balance.tyres.referenceLapInSeconds,
    },
    seed: 1,
    lapsCompleted,
    crashesEnabled: true,
    redFlags: [],
    safetyCars: [],
    blueFlags: [],
    penalties: [],
    fastestLap: null,
    weather: { showers: [], wetnessByLap: [] },
    cars: cars.map((each) => ({ ...each, tyreAge: lapsCompleted })),
  };
  return { race, playerDriverId: 'me', playerStops };
};

const decisionOf = (label: string, history: PlayerRace[]) => policy(label).start(balance)(history);

describe('undercut', () => {
  const close = [car('ahead', 100), car('me', 102)];

  it('boxes early for the planned compound, aimed at the close car ahead', () => {
    expect(decisionOf('Undercut 2', [raceAfter(17, close)])).toEqual({
      boxFor: 'hard',
      aim: { targetDriverId: 'ahead', gapInSeconds: 2 },
    });
  });

  it('waits for its own lap', () => {
    expect(decisionOf('Undercut 2', [raceAfter(16, close)])).toBeNull();
  });

  it('leaves a car too far ahead, or one that has already stopped', () => {
    expect(
      decisionOf('Undercut 2', [raceAfter(17, [car('ahead', 100), car('me', 104)])]),
    ).toBeNull();
    const stopped = [car('ahead', 100, [stopOnLap(9)]), car('me', 102)];
    expect(decisionOf('Undercut 2', [raceAfter(17, stopped)])).toBeNull();
  });
});

describe('overcut', () => {
  const close = [car('ahead', 100), car('me', 102)];

  it('stays out at the planned lap and boxes the laps later for the compound planned then', () => {
    const decide = policy('Overcut 2').start(balance);

    expect(decide([raceAfter(19, close)])).toMatchObject({ boxFor: null });
    /* A stop the team re-planned sooner is declined too. */
    expect(decide([raceAfter(20, close, [stopOnLap(21)])])).toEqual({ boxFor: null });
    expect(decide([raceAfter(21, close, [])])).toEqual({ boxFor: 'hard' });
  });

  it('does not put the stop off to the last lap', () => {
    expect(decisionOf('Overcut 1', [raceAfter(28, close, [stopOnLap(29)])])).toBeNull();
  });
});

describe('cliff', () => {
  const alone = [car('me', 100)];

  it('stays out at a planned lap before the cliff', () => {
    expect(decisionOf('Cliff', [raceAfter(4, alone, [stopOnLap(5)])])).toEqual({ boxFor: null });
  });

  it('boxes on the last lap before the cliff, ahead of the plan', () => {
    expect(decisionOf('Cliff', [raceAfter(10, alone)])).toEqual({ boxFor: 'hard' });
  });
});

describe('cover', () => {
  const before = raceAfter(14, [car('me', 100), car('behind', 101)]);
  const after = raceAfter(15, [car('me', 190), car('behind', 210, [stopOnLap(15)])]);

  it('boxes the lap after a close rival stops', () => {
    expect(decisionOf('Cover', [before, after])).toEqual({
      boxFor: 'hard',
      aim: { targetDriverId: 'behind', gapInSeconds: 1 },
    });
  });

  it('leaves a stop that is not due for more than ten laps', () => {
    const late = [stopOnLap(27)];
    expect(
      decisionOf('Cover', [
        { ...before, playerStops: late },
        { ...after, playerStops: late },
      ]),
    ).toBeNull();
  });
});

describe('runPolicy', () => {
  it(
    'gives the race its calls give, and the team plan with none',
    { timeout: LONG_TEST_TIMEOUT_MS },
    () => {
      const [first] = seasonRaces(world, 1, 1);
      const [stayOnPlan] = CALL_POLICIES;
      if (!first || !stayOnPlan) throw new Error('Expected a race and a policy');
      const start = raceOnGrid(first.raceInput);
      const planned = lapsToFlag(start, world.balance);

      for (const { driverId } of first.result.classified.slice(0, 4)) {
        const plannedLaps = planned.map((state) => playerRaceOf(state, driverId));
        for (const each of CALL_POLICIES) {
          const run = runPolicy(plannedLaps, world.balance, each);
          expect(run.laps.at(-1)?.race).toEqual(
            runRace(playerRaceOf(start, driverId), world.balance, run.calls),
          );
        }
        expect(runPolicy(plannedLaps, world.balance, stayOnPlan).calls).toEqual([]);
      }
    },
  );
});
