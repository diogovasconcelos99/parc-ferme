import {
  playRace,
  playerRaceOf,
  raceAtStart,
  raceWithPlayerStops,
  stopsAfterCall,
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
 * player's stops as the call for the lap after it, if any, leaves them. Throws as `raceAtStart`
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

  const callsByLap = new Map(calls.map((call) => [call.lap, call]));
  const laps: RaceState[] = playerRaces.map((playerRace) => {
    const call = callsByLap.get(playerRace.race.lapsCompleted + 1);
    const playerStops = call ? stopsAfterCall(playerRace, call, balance) : playerRace.playerStops;
    return raceWithPlayerStops({ ...playerRace, playerStops });
  });
  const timeline = raceTimelineOf(laps);
  cache.set(game, { plan, calls, playerRaces, timeline });
  return timeline;
}

/*
 * The first lap two lists of calls differ on, a call one has and the other lacks included, or
 * infinity when they agree on every lap.
 */
function firstChangedLap(a: readonly RaceCall[], b: readonly RaceCall[]): number {
  const laps = [...new Set([...a, ...b].map((call) => call.lap))].sort(
    (firstLap, secondLap) => firstLap - secondLap,
  );
  for (const lap of laps) {
    const inA = a.find((call) => call.lap === lap);
    const inB = b.find((call) => call.lap === lap);
    if (!inA || !inB || inA.boxFor !== inB.boxFor) return lap;
  }
  return Number.POSITIVE_INFINITY;
}
