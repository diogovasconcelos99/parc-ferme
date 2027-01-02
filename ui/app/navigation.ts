/**
 * Where the player is in the app: the open screen and everything that decides what it shows.
 * A plain reducer with no React and no game state, so every navigation rule can be tested on
 * its own. App dispatches these actions and renders whatever the state says.
 */
import { withCall, type RaceCall, type RestartChoice, type Strategy } from '../../engine';
import { openProfile, type Profile } from './profileStack';

export type ScreenName =
  | 'menu'
  | 'confirm-new-game'
  | 'choose-driver'
  | 'calendar'
  | 'race-strategy'
  | 'live-race'
  | 'race-result'
  | 'standings'
  | 'history'
  | 'records'
  | 'free-agents'
  | 'retired-drivers'
  | 'rookies'
  | 'transfers';

/* The screens between races. The rest are a step the player finishes or cancels first. */
const SIDEBAR_SCREENS: ReadonlySet<ScreenName> = new Set([
  'calendar',
  'race-result',
  'standings',
  'history',
  'records',
  'free-agents',
  'retired-drivers',
  'rookies',
  'transfers',
]);

/** Whether the sidebar is shown on a screen, and on the profiles opened over it. */
export const hasSidebar = (screen: ScreenName) => SIDEBAR_SCREENS.has(screen);

export interface Navigation {
  readonly screen: ScreenName;
  /**
   * Driver and team profiles open over the screen and over each other, a few at most and never
   * twice (see openProfile). The last one is shown.
   */
  readonly profiles: readonly Profile[];
  /** The season shown on Calendar, Standings and Race result; null shows the current one. */
  readonly viewedYear: number | null;
  /** Whether the offers dialog is open over the screen. A profile opened from it hides it. */
  readonly offersOpen: boolean;
  /** The round shown on Race result; null shows the latest race. */
  readonly raceRound: number | null;
  /** The player's plan for the race on Live race, from Start race; null when none is being raced. */
  readonly livePlan: Strategy | null;
  /** The player's pit calls in the race on Live race so far, in order (see `withCall`). */
  readonly liveCalls: readonly RaceCall[];
  /**
   * What the player chose each time that race was suspended, in order: nothing where they kept the
   * team's plan.
   */
  readonly liveRestartChoices: readonly RestartChoice[];
}

export const START: Navigation = {
  screen: 'menu',
  profiles: [],
  viewedYear: null,
  offersOpen: false,
  raceRound: null,
  livePlan: null,
  liveCalls: [],
  liveRestartChoices: [],
};

export type NavigationAction =
  /** Opens a screen, closing every profile. */
  | { readonly kind: 'show'; readonly screen: ScreenName }
  /** Opens a screen after playing the game, on the current season and with every profile closed. */
  | { readonly kind: 'play'; readonly screen: ScreenName }
  /** Starts the next race on Live race, with the player's car on this plan. */
  | { readonly kind: 'start-race'; readonly plan: Strategy }
  /** Makes a pit call in the race on Live race, in place of any call already made for its lap. */
  | { readonly kind: 'pit-call'; readonly call: RaceCall }
  /**
   * Starts the race on Live race again after a suspension, on the player's choice, or on the plan
   * of their team with none. Calls for laps after it go: they were made before the race was
   * stopped.
   */
  | {
      readonly kind: 'restart-race';
      readonly stoppedAfterLap: number;
      readonly choice: RestartChoice | null;
    }
  /** Shows the race just run, in the current season. */
  | { readonly kind: 'race-run' }
  /** Shows one round of the season on view. */
  | { readonly kind: 'open-race'; readonly round: number }
  /** Picks the season on view. `currentYear` is the career's current season, if any. */
  | { readonly kind: 'pick-year'; readonly year: number; readonly currentYear: number | undefined }
  /** Shows a season's standings from anywhere, closing every profile. */
  | {
      readonly kind: 'open-year-standings';
      readonly year: number;
      readonly currentYear: number | undefined;
    }
  | { readonly kind: 'open-profile'; readonly profile: Profile }
  /** Closes the top profile. */
  | { readonly kind: 'back' }
  /** Closes every profile. */
  | { readonly kind: 'close-profiles' }
  /** Opens the player's offers over the screen. */
  | { readonly kind: 'open-offers' }
  /** Closes the offers, without deciding. */
  | { readonly kind: 'close-offers' };

/* The current season is shown as null, so it follows the career when a new season starts. */
const viewing = (year: number, currentYear: number | undefined) =>
  year === currentYear ? null : year;

export function navigate(state: Navigation, action: NavigationAction): Navigation {
  switch (action.kind) {
    case 'show':
      return { ...state, screen: action.screen, profiles: [], offersOpen: false };
    case 'play':
      return { ...state, screen: action.screen, profiles: [], viewedYear: null, offersOpen: false };
    case 'start-race':
      return {
        ...state,
        screen: 'live-race',
        profiles: [],
        livePlan: action.plan,
        liveCalls: [],
        liveRestartChoices: [],
      };
    case 'pit-call':
      return { ...state, liveCalls: withCall(state.liveCalls, action.call) };
    case 'restart-race':
      return {
        ...state,
        liveCalls: state.liveCalls.filter(({ lap }) => lap <= action.stoppedAfterLap),
        liveRestartChoices: action.choice
          ? [...state.liveRestartChoices, action.choice]
          : state.liveRestartChoices,
      };
    case 'race-run':
      return {
        ...state,
        screen: 'race-result',
        viewedYear: null,
        raceRound: null,
        livePlan: null,
        liveCalls: [],
        liveRestartChoices: [],
      };
    case 'open-race':
      return { ...state, screen: 'race-result', raceRound: action.round };
    case 'pick-year':
      return { ...state, viewedYear: viewing(action.year, action.currentYear) };
    case 'open-year-standings':
      return {
        ...state,
        screen: 'standings',
        profiles: [],
        offersOpen: false,
        viewedYear: viewing(action.year, action.currentYear),
      };
    case 'open-profile':
      return { ...state, profiles: openProfile(state.profiles, action.profile) };
    case 'back':
      return { ...state, profiles: state.profiles.slice(0, -1) };
    case 'close-profiles':
      return { ...state, profiles: [] };
    case 'open-offers':
      return { ...state, offersOpen: true };
    case 'close-offers':
      return { ...state, offersOpen: false };
  }
}
