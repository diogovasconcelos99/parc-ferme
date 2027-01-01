import styles from './RainIcon.module.css';

/** A raindrop, as tall as the text beside it, which says what it stands for. */
export function RainIcon() {
  return (
    <svg className={styles.icon} viewBox="0 0 24 24" aria-hidden="true">
      <path d="M12 2.5S4.8 10.6 4.8 15a7.2 7.2 0 0 0 14.4 0C19.2 10.6 12 2.5 12 2.5Z" />
    </svg>
  );
}
