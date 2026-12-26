import styles from './CompactTower.module.css';

/** The mark of a car that has taken the flag. */
export function ChequeredFlagIcon() {
  return (
    <svg className={styles.flag} viewBox="0 0 12 12" role="img" aria-label="Took the flag">
      <rect className={styles.flagCloth} width="12" height="12" />
      <path d="M0 0h3v3H0zM6 0h3v3H6zM3 3h3v3H3zM9 3h3v3H9zM0 6h3v3H0zM6 6h3v3H6zM3 9h3v3H3zM9 9h3v3H9z" />
    </svg>
  );
}
