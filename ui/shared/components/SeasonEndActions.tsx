import type { ReactNode } from 'react';
import { RetireButton } from './RetireButton';
import { Button } from './Button';

interface SeasonEndActionsProps {
  readonly driverName: string;
  /** Whether the player may retire now; Retire is only shown when true. */
  readonly canRetire: boolean;
  /** Called only once the player confirms (see RetireButton). */
  readonly onRetire: () => void;
  readonly onNextSeason: () => void;
  /** True when going on leads to the player's offers, which the button then says. */
  readonly toOffers?: boolean;
  /** More buttons, between Retire and the button that goes on. */
  readonly children?: ReactNode;
  /** Disables both while true, for example while the last race is being saved. */
  readonly busy: boolean;
}

/** The part of those props a screen passes down as one group, being about going on from a season. */
export type SeasonEndChoices = Pick<
  SeasonEndActionsProps,
  'canRetire' | 'onRetire' | 'onNextSeason' | 'toOffers'
>;

/**
 * What the player can do once the season is over: retire, when they may, and go on to the next
 * season. Shared by Calendar and Standings, which offer both in the same way.
 */
export function SeasonEndActions({
  driverName,
  canRetire,
  onRetire,
  onNextSeason,
  busy,
  toOffers = false,
  children,
}: SeasonEndActionsProps) {
  return (
    <>
      {canRetire && <RetireButton driverName={driverName} onRetire={onRetire} busy={busy} />}
      {children}
      <Button variant="primary" onClick={onNextSeason} disabled={busy}>
        {toOffers ? 'See offers' : 'Next season'}
      </Button>
    </>
  );
}
