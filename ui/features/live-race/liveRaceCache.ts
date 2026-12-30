import {
  firstLapChangedBy,
  playRace,
  playerRaceOf,
  raceAtStart,
  raceWithPlayerStops,
  stopsAfterCall,
  withCall,
  type GameState,
  type PlayerRace,
  type RaceCall,
  type RaceState,
  type Strategy,
} from '../../../engine';
import { raceTimelineOf, type RaceTimeline } from './raceTimeline';

/* A race worked out to the flag with the player's calls, and the race after each lap. */
interface WorkedOutRace {
  readonly plan: Strategy;
  readonly calls: readonly RaceCall[];
  /** The race after each lap, from the grid: index k is the race after k laps. */
  readonly playerRaces: readonly PlayerRace[];
  readonly timeline: RaceTimeline;
  /** The player's race on each other call they could make, worked out when first asked for. */
  readonly plansAfter: Map<string, Strategy>;
}

/*
 * Game states are immutable, and the next race is fully seeded by the state, the plan and the
 * player's calls, so the race worked out for them never changes. The screen draws many times while
 * the race plays, and this works the race out once per call: started as `advanceRace` would start
 * it, run to the flag, and run again from the first lap a new call is for, keeping the laps before
 * it. A state no longer referenced drops out with its race.
 */
const cache = new WeakMap<GameState, WorkedOutRace>();

/**
 * The player's next race on the race clock, with their car on `plan` and their pit calls so far,
 * in lap order: the very race `advanceRace` runs with that plan and those calls. Each lap shows the
 * player's stops as the calls for the two laps after it, if any, leave them: past the pit entry, a
 * call is already for the lap after the one the car is on. Throws as `raceAtStart`
 * and `playRace` do.
 */
export function liveRaceOf(
  game: GameState,
  plan: Strategy,
  calls: readonly RaceCall[],
): RaceTimeline {
  const career = game.career;
  if (!career) throw new RangeError('No career has been started');
  const { balance } = career.world;

  const cached = cache.get(game);
  const changedLap =
    cached && cached.plan === plan
      ? firstChangedLap(cached.calls, calls)
      : Number.NEGATIVE_INFINITY;
  if (cached && changedLap === Number.POSITIVE_INFINITY) return cached.timeline;

  /* The race after every lap before the first one a changed call is for, from the grid. */
  const keptLaps =
    cached && changedLap !== Number.NEGATIVE_INFINITY
      ? cached.playerRaces.slice(0, changedLap)
      : [playerRaceOf(raceAtStart(game, plan), career.playerDriverId)];
  const from = keptLaps.at(-1);
  if (!from) throw new RangeError('A race starts from its grid');
  const playerRaces = [...keptLaps, ...playRace(from, balance, calls)];

  const withNextLapsCalls = playerRaces.map((playerRace) =>
    calls
      .filter((call) => call.lap === playerRace.race.lapsCompleted + 1)
      .reduce(
        (called, call) => ({ ...called, playerStops: stopsAfterCall(called, call, balance) }),
        playerRace,
      ),
  );
  const laps: RaceState[] = withNextLapsCalls.map((playerRace, index) => {
    const nextLap = playerRace.race.lapsCompleted + 1;
    const afterNextLap = withNextLapsCalls[index + 1];
    if (!afterNextLap || !calls.some((call) => call.lap === nextLap + 1)) {
      return raceWithPlayerStops(playerRace);
    }
    const stopsOnNextLap = playerRace.playerStops.filter((stop) => stop.lap === nextLap);
    const playerStops = [...stopsOnNextLap, ...afterNextLap.playerStops];
    return raceWithPlayerStops({ ...playerRace, playerStops });
  });
  const timeline = raceTimelineOf(laps);
  cache.set(game, { plan, calls, playerRaces, timeline, plansAfter: new Map() });
  return timeline;
}

/**
 * The player's whole race, as their team plans it, once the lap `call` is for has been run with it
 * in place of the call of its kind made for that lap, if any: what the call would leave them with.
 * Throws as `liveRaceOf` does, and for a call on a lap the race does not have.
 */
export function planAfterCall(
  game: GameState,
  plan: Strategy,
  calls: readonly RaceCall[],
  call: RaceCall,
): Strategy {
  liveRaceOf(game, plan, calls);
  const race = cache.get(game);
  const from = race?.playerRaces[firstLapChangedBy(call) - 1];
  if (!race || !from || !game.career) throw new RangeError(`There is no lap ${call.lap} to call`);

  const key = `${call.lap} ${call.safetyCarCalledOnLap} ${call.boxFor}`;
  const known = race.plansAfter.get(key);
  if (known) return known;
  const { balance } = game.career.world;
  const laps = playRace(from, balance, withCall(calls, call));
  const after = laps.find(({ race: { lapsCompleted } }) => lapsCompleted === call.lap);
  const car = after?.race.cars.find(({ entry }) => entry.driverId === after.playerDriverId);
  if (!after || !car?.startingCompound) throw new RangeError(`There is no lap ${call.lap} to call`);
  const planAfter: Strategy = {
    startingCompound: car.startingCompound,
    stops: [...car.stopsMade, ...after.playerStops],
  };
  race.plansAfter.set(key, planAfter);
  return planAfter;
}

/*
 * The first lap two lists of calls run differently, a call one has and the other lacks included, or
 * infinity when they are the same.
 */
function firstChangedLap(a: readonly RaceCall[], b: readonly RaceCall[]): number {
  const isIn = (calls: readonly RaceCall[], call: RaceCall) =>
    calls.some(
      ({ lap, boxFor, safetyCarCalledOnLap }) =>
        lap === call.lap &&
        boxFor === call.boxFor &&
        safetyCarCalledOnLap === call.safetyCarCalledOnLap,
    );
  const changed = [...a.filter((call) => !isIn(b, call)), ...b.filter((call) => !isIn(a, call))];
  return Math.min(...changed.map(firstLapChangedBy));
}
