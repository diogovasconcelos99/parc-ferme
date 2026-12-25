/** What the screens and profiles are drawn from: the game, where the player is, and the ways on. */
import {
  careerSeason,
  careerSeasons,
  isSeasonComplete,
  type Career,
  type GameState,
  type Season,
} from '../../engine';
import { playerMarketOf } from '../features/market-offers';
import type { Navigation, NavigationAction, ScreenName } from './navigation';
import type { Profile } from './profileStack';

export interface ViewContext {
  readonly game: GameState | null;
  readonly career: Career | null | undefined;
  /** A save is being written, so buttons that change the game are disabled. */
  readonly saving: boolean;
  /** The season on view on Calendar, Standings and Race result. */
  readonly viewedSeason: Season | undefined;
  readonly isCurrent: boolean;
  /** Every season of the career, oldest first. */
  readonly years: number[];
  /** Whether going on from the finished season leads to the player's offers. */
  readonly toOffers: () => boolean;
  readonly show: (screen: ScreenName) => () => void;
  readonly pickYear: (year: number) => void;
  readonly openYearStandings: (year: number) => void;
  readonly openDriver: (driverId: string) => void;
  readonly openTeam: (teamId: string) => void;
}

export function viewContext(
  game: GameState | null,
  saving: boolean,
  { viewedYear }: Navigation,
  dispatch: (action: NavigationAction) => void,
): ViewContext {
  const career = game?.career;
  const viewedSeason =
    (career && viewedYear !== null && careerSeason(career, viewedYear)) || career?.season;
  const currentYear = career?.season.year;
  const open = (profile: Profile) => dispatch({ kind: 'open-profile', profile });
  return {
    game,
    career,
    saving,
    viewedSeason,
    isCurrent: viewedSeason === career?.season,
    years: career ? careerSeasons(career).map((season) => season.year) : [],
    toOffers: () =>
      !!game && !!career && isSeasonComplete(career.season) && playerMarketOf(game) !== undefined,
    show: (screen) => () => dispatch({ kind: 'show', screen }),
    pickYear: (year) => dispatch({ kind: 'pick-year', year, currentYear }),
    openYearStandings: (year) => dispatch({ kind: 'open-year-standings', year, currentYear }),
    openDriver: (id) => open({ kind: 'driver', id }),
    openTeam: (id) => open({ kind: 'team', id }),
  };
}
