import type { OutlinePoint } from '../../../engine';
import { Button } from '../../shared/components/Button';
import styles from './NextRaceCard.module.css';

/* Room around the outline, in grid units, so its line is not cut at the edges. */
const OUTLINE_MARGIN = 20;

interface NextRaceCardProps {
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
  readonly onNextRace: () => void;
  readonly onSimRace: () => void;
  readonly onSimToSeasonEnd: () => void;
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
  const horizontals = points.map(([horizontal]) => horizontal);
  const verticals = points.map(([, vertical]) => vertical);
  const left = Math.min(...horizontals) - OUTLINE_MARGIN;
  const top = Math.min(...verticals) - OUTLINE_MARGIN;
  const width = Math.max(...horizontals) + OUTLINE_MARGIN - left;
  const height = Math.max(...verticals) + OUTLINE_MARGIN - top;
  return (
    <svg className={styles.track} viewBox={`${left} ${top} ${width} ${height}`} aria-hidden="true">
      <polygon points={points.map((point) => point.join(',')).join(' ')} />
    </svg>
  );
}
