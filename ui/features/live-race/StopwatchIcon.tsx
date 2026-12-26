import styles from './CompactTower.module.css';

/** The mark of the race's fastest lap: a stopwatch on purple, as on a broadcast. */
export function StopwatchIcon() {
  return (
    <span className={styles.fastestLap} role="img" aria-label="Fastest lap" title="Fastest lap">
      <svg viewBox="0 0 16 16" aria-hidden="true">
        <circle cx="8" cy="9.25" r="5.25" />
        <path d="M8 6.5v2.75l1.9 1.2M6.2 1.5h3.6M8 1.5V4M12 4.6l1-1" />
      </svg>
    </span>
  );
}
