import type { Stint } from '../../../engine';
import { stintLine } from '../compounds';
import { NO_VALUE } from '../format';
import { CompoundBadge } from './CompoundBadge';
import styles from './StintList.module.css';

interface StintListProps {
  readonly stints: readonly Stint[];
  /** Shows only this many of the latest stints, with every one of them on hover. */
  readonly latestShown?: number;
}

/** A car's stints for a table cell: each compound's badge, then the laps completed on it. */
export function StintList({ stints, latestShown = stints.length }: StintListProps) {
  if (stints.length === 0) return NO_VALUE;
  const isCut = stints.length > latestShown;
  return (
    <span className={styles.list} title={isCut ? stintLine(stints) : undefined}>
      {isCut && <span>…</span>}
      {stints.slice(-latestShown).map(({ compound, laps }, index) => (
        <span key={index} className={styles.stint}>
          <CompoundBadge compound={compound} />
          {laps}
        </span>
      ))}
    </span>
  );
}
