import { lapsToFlag, raceAtStart, type GameState, type Strategy } from '../../../engine';
import { raceTimelineOf, type RaceTimeline } from './raceTimeline';

/*
 * Game states are immutable, and the next race is fully seeded by the state and the plan, so the
 * race laid out for one state and one plan never changes. The screen draws many times while the
 * race plays, and this works the race out once: started as `advanceRace` would start it, then run
 * to the flag lap by lap. A state no longer referenced drops out with its race.
 */
const cache = new WeakMap<
  GameState,
  { readonly plan: Strategy; readonly timeline: RaceTimeline }
>();

/**
 * The player's next race on its clock, with their car on `plan`: the very race `advanceRace` runs
 * with that plan. Throws as `raceAtStart` does.
 */
export function liveRaceTimelineOf(game: GameState, plan: Strategy): RaceTimeline {
  const cached = cache.get(game);
  if (cached?.plan === plan) return cached.timeline;
  const balance = game.career?.world.balance;
  if (!balance) throw new RangeError('No career has been started');
  const timeline = raceTimelineOf(lapsToFlag(raceAtStart(game, plan), balance));
  cache.set(game, { plan, timeline });
  return timeline;
}
