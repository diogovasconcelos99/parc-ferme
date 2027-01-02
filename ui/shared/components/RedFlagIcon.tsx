import styles from './RedFlagIcon.module.css';

/** A small red flag, for a set of tyres fitted while the race was suspended. */
export function RedFlagIcon() {
  return (
    <svg
      className={styles.icon}
      viewBox="0 0 12 12"
      role="img"
      aria-label="Fitted under a red flag"
    >
      <title>Fitted under a red flag</title>
      <path className={styles.pole} d="M2 1v11" />
      <path className={styles.cloth} d="M2.5 1H11L9 4l2 3H2.5z" />
    </svg>
  );
}
