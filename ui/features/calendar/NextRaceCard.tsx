import type { OutlinePoint } from '../../../engine';
import { Button } from '../../shared/components/Button';
import { OnOffSwitch } from '../../shared/components/OnOffSwitch';
import { viewBoxAround } from '../../shared/viewBox';
import styles from './NextRaceCard.module.css';

/* Room around the outline, in grid units, so its line is not cut at the edges. */
const OUTLINE_MARGIN = 20;

/** The ways of running the next race. */
export interface RaceActions {
  /** Opens the strategy screen for the next race. Offered only while the player has a seat. */
  readonly onNextRace: () => void;
  /** Runs the next race at once, with the player's car on its team plan. */
  readonly onSimRace: () => void;
  /** Runs every remaining race at once. Offered alongside Sim race. */
  readonly onSimToSeasonEnd: () => void;
}

interface NextRaceCardProps extends RaceActions {
  readonly round: number;
  readonly totalRounds: number;
  readonly circuitName: string;
  readonly country: string;
  /** The circuit's track, drawn beside its name. */
  readonly trackPoints: readonly OutlinePoint[];
  /** False without a seat: Next race is then not offered, and Sim race moves the game on. */
  readonly hasSeat: boolean;
  /** Disables every button while true. */
  readonly busy: boolean;
  /** The career's crashes setting, which the races still to come are run with. */
  readonly crashesEnabled: boolean;
  readonly onCrashesEnabled: (crashesEnabled: boolean) => void;
}

/** The race coming up, and the ways of running it. */
export function NextRaceCard({
  round,
  totalRounds,
  circuitName,
  country,
  trackPoints,
  hasSeat,
  busy,
  crashesEnabled,
  onCrashesEnabled,
  onNextRace,
  onSimRace,
  onSimToSeasonEnd,
}: NextRaceCardProps) {
  return (
    <section aria-label="Next race" className={styles.card}>
      <TrackThumbnail points={trackPoints} />
      <div>
        <p className={styles.label}>
          Next race · Round {round} of {totalRounds}
        </p>
        <p className={styles.circuit}>{circuitName}</p>
        <p className={styles.label}>{country}</p>
      </div>
      <div className={styles.actions}>
        <OnOffSwitch
          label="Crashes"
          on={crashesEnabled}
          onChange={onCrashesEnabled}
          disabled={busy}
          className={styles.setting}
        />
        <Button variant="quiet" onClick={onSimToSeasonEnd} disabled={busy}>
          Sim to season end
        </Button>
        <Button variant={hasSeat ? 'secondary' : 'primary'} onClick={onSimRace} disabled={busy}>
          Sim race
        </Button>
        {hasSeat && (
          <Button variant="primary" onClick={onNextRace} disabled={busy}>
            Next race
          </Button>
        )}
      </div>
    </section>
  );
}

/* Decoration only: the circuit is named beside it. */
function TrackThumbnail({ points }: { readonly points: readonly OutlinePoint[] }) {
  return (
    <svg
      className={styles.track}
      viewBox={viewBoxAround(points, OUTLINE_MARGIN)}
      aria-hidden="true"
    >
      <polygon points={points.map((point) => point.join(',')).join(' ')} />
    </svg>
  );
}
