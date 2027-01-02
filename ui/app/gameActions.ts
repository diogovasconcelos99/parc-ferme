/**
 * What the player can do to the game, and where each action leads. An action that changes the game
 * goes through `run`, so a refused one is shown, and only an accepted one moves on.
 */
import {
  SIT_OUT,
  type GameState,
  type RaceCall,
  type RestartChoice,
  type Strategy,
} from '../../engine';
import { playerMarketOf } from '../features/market-offers';
import type { GameStore } from './gameStore';
import type { NavigationAction, ScreenName } from './navigation';

/** How many seasons the debug button in the sidebar completes. */
const DEBUG_SIM_SEASONS = 10;

interface GameActionsContext {
  readonly store: GameStore;
  readonly game: GameState | null;
  readonly dispatch: (action: NavigationAction) => void;
  readonly run: (action: () => Promise<void>, onAccepted?: () => void) => void;
}

export function gameActions({ store, game, dispatch, run }: GameActionsContext) {
  const play = (screen: ScreenName) => () => dispatch({ kind: 'play', screen });
  const raceRun = () => dispatch({ kind: 'race-run' });

  return {
    choose: (driverId: string, crashesEnabled: boolean) =>
      run(() => store.startCareer(driverId, crashesEnabled), play('calendar')),
    setCrashesEnabled: (crashesEnabled: boolean) =>
      run(() => store.setCrashesEnabled(crashesEnabled)),
    continueCareer: play('calendar'),
    /* Next race, offered only to a player with a seat, plans the race; Start race there plays it. */
    nextRace: () => dispatch({ kind: 'show', screen: 'race-strategy' }),
    /* Sim race runs the race at once, with the player's car, if racing, on its team plan. */
    simRace: () => run(() => store.recordRace(), raceRun),
    /* Start race plays the race on Live race; nothing is recorded until the player leaves it. */
    startRace: (plan: Strategy) => dispatch({ kind: 'start-race', plan }),
    /*
     * Leaving Live race records the race on the plan, calls and restart choices it was played with.
     */
    finishRace: (
      plan: Strategy,
      calls: readonly RaceCall[],
      restartChoices: readonly RestartChoice[],
    ) => run(() => store.recordRace(plan, calls, restartChoices), raceRun),
    simToSeasonEnd: () => run(() => store.simToSeasonEnd(), play('standings')),
    simSeasons: () => run(() => store.simSeasons(DEBUG_SIM_SEASONS), play('history')),
    /* A player on the market decides on their offers first; either choice starts the season. */
    nextSeason: () => {
      if (game && playerMarketOf(game)) {
        dispatch({ kind: 'open-offers' });
        return;
      }
      run(() => store.nextSeason(), play('calendar'));
    },
    sign: (teamId: string) =>
      run(() => store.nextSeason({ kind: 'sign', teamId }), play('calendar')),
    sitOut: () => run(() => store.nextSeason(SIT_OUT), play('calendar')),
    /* Retiring keeps the current screen: the season is over and Next season goes on from there. */
    retire: () => run(() => store.retire()),
  };
}

export type GameActions = ReturnType<typeof gameActions>;
