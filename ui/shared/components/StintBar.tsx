import type { Stint } from '../../../engine';
import { COMPOUND_LETTERS, COMPOUND_NAMES } from '../compounds';
import styles from './StintBar.module.css';

interface StintBarProps {
  readonly stints: readonly Stint[];
  /** Stints already raced, dimmed before the others. */
  readonly racedStints?: readonly Stint[];
  /** A thin bar with no text, for a list of plans. */
  readonly thin?: boolean;
  /** Leaves the word "laps" out of every stint, for a bar with little room. */
  readonly compact?: boolean;
}

const lapCount = (laps: number) => (laps === 1 ? '1 lap' : `${laps} laps`);

/** A race's stints side by side, each as long as its laps and underlined in its compound's colour. */
export function StintBar({
  stints,
  racedStints = [],
  thin = false,
  compact = false,
}: StintBarProps) {
  const allStints = [...racedStints, ...stints];
  const description = allStints
    .map(({ compound, laps }) => `${COMPOUND_NAMES[compound]} ${lapCount(laps)}`)
    .join(', ');
  const raceLaps = allStints.reduce((total, { laps }) => total + laps, 0);
  /* A short stint has no room for the word. */
  const label = ({ compound, laps }: Stint) =>
    `${COMPOUND_LETTERS[compound]} · ${compact || laps < raceLaps / 5 ? laps : lapCount(laps)}`;
  return (
    <span
      className={thin ? `${styles.bar} ${styles.thin}` : styles.bar}
      role="img"
      aria-label={description}
    >
      {allStints.map((stint, index) => (
        <span
          key={index}
          className={`${styles.stint} ${styles[stint.compound]} ${index < racedStints.length ? styles.raced : ''}`}
          style={{ flexGrow: stint.laps }}
        >
          {!thin && label(stint)}
        </span>
      ))}
    </span>
  );
}
