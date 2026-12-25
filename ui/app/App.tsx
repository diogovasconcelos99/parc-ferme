import { useReducer, useState, type ReactNode } from 'react';
import type { TeamOption } from '../features/new-career';
import { driverCountriesOf } from '../shared/countries';
import { DriverCountryContext } from '../shared/components/DriverCountryContext';
import { driverBadgesOf } from '../shared/driverBadges';
import { DriverBadgesContext } from '../shared/components/DriverBadgesContext';
import { OffersDialog, offersView, playerMarketOf } from '../features/market-offers';
import { BrokenSave, OpenElsewhere, SaveWarning } from '../save';
import { ActionWarning } from './ActionWarning';
import { gameActions } from './gameActions';
import type { GameStore } from './gameStore';
import { Loading } from './Loading';
import { hasSidebar, navigate, START } from './navigation';
import { renderProfile } from './renderProfile';
import { renderScreen } from './renderScreen';
import { SidebarLayout } from './SidebarLayout';
import { runAction } from './storeAction';
import { useStoreState } from './useStoreState';
import { viewContext } from './viewContext';

interface AppProps {
  readonly store: GameStore;
  /** The grid a new career starts from, offered on Choose driver. */
  readonly teams: readonly TeamOption[];
}

/**
 * Renders the store's state and sends player actions to it. Where the player is in the app is the
 * only state kept here, and its rules live in `navigation.ts`. Screens receive data and callbacks,
 * and never navigate on their own.
 */
/**
 * Renders the store's state and sends player actions to it. Where the player is in the app is the
 * only state kept here, and its rules live in `navigation.ts`. Screens receive data and callbacks,
 * and never navigate on their own.
 */
export function App({ store, teams }: AppProps) {
  const state = useStoreState(store);
  const [navigation, dispatch] = useReducer(navigate, START);
  const [actionRefused, setActionRefused] = useState(false);
  const { screen, profiles, offersOpen } = navigation;

  /* Every action that changes the game, so that a refused one is always shown to the player. */
  const run = (action: () => Promise<void>, onAccepted?: () => void) => {
    setActionRefused(false);
    runAction(store, action, onAccepted, () => setActionRefused(true));
  };

  if (state.status === 'loading') {
    return (
      <WithoutSidebar>
        <Loading />
      </WithoutSidebar>
    );
  }
  if (state.status === 'open-elsewhere') {
    return (
      <WithoutSidebar>
        <OpenElsewhere />
      </WithoutSidebar>
    );
  }
  if (state.status === 'broken') {
    return (
      <WithoutSidebar>
        <BrokenSave reason={state.reason} onDelete={() => run(() => store.deleteSave())} />
      </WithoutSidebar>
    );
  }

  const { game, saving } = state;
  const view = viewContext(game, saving, navigation, dispatch);
  const actions = gameActions({ store, game, dispatch, run });
  const { career } = view;

  const top = profiles.at(-1);
  const profileContent =
    career && top
      ? renderProfile(top, {
          ...view,
          career,
          back: profiles.length > 1 ? () => dispatch({ kind: 'back' }) : undefined,
          close: () => dispatch({ kind: 'close-profiles' }),
        })
      : null;
  const content =
    profileContent ??
    renderScreen({
      ...view,
      navigation,
      actions,
      teams,
      onRace: (round) => dispatch({ kind: 'open-race', round }),
      onPitCall: (call) => dispatch({ kind: 'pit-call', call }),
    });

  /* Mounted whenever there are offers, open or not, so that closing it gives focus back. */
  const playerMarket = view.toOffers() && game ? playerMarketOf(game) : undefined;

  /* Screens of one season show the badges of that season, everything else those of today. */
  const showsViewedSeason =
    !profileContent && ['calendar', 'standings', 'race-result'].includes(screen);
  const badgesYear = (showsViewedSeason ? view.viewedSeason : career?.season)?.year;
  const driverBadges =
    career && badgesYear !== undefined ? driverBadgesOf(career, badgesYear) : null;

  return (
    <DriverCountryContext value={career ? driverCountriesOf(career) : null}>
      <DriverBadgesContext value={driverBadges}>
        {state.saveFailed && <SaveWarning />}
        {actionRefused && <ActionWarning onDismiss={() => setActionRefused(false)} />}
        {hasSidebar(screen) ? (
          <SidebarLayout
            current={screen}
            onShow={(next) => dispatch({ kind: 'show', screen: next })}
            onSimSeasons={view.isCurrent ? actions.simSeasons : undefined}
            busy={saving}
          >
            {content}
          </SidebarLayout>
        ) : (
          <main>{content}</main>
        )}
        {career && playerMarket && (
          <OffersDialog
            open={offersOpen && profiles.length === 0}
            view={offersView(career, playerMarket)}
            busy={saving}
            onSign={actions.sign}
            onSitOut={actions.sitOut}
            onClose={() => dispatch({ kind: 'close-offers' })}
            onDriver={view.openDriver}
            onTeam={view.openTeam}
          />
        )}
      </DriverBadgesContext>
    </DriverCountryContext>
  );
}

/* A status with no game on show, such as loading, as the page's one main part. */
function WithoutSidebar({ children }: { readonly children: ReactNode }) {
  return <main>{children}</main>;
}
