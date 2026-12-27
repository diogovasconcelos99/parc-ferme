import { NO_VALUE } from '../format';
import styles from './Places.module.css';

/**
 * Places gained or lost from the grid, as an arrow and a count. The arrow says which way as well as
 * the colour, and is read out as words.
 */
export function Places({ placesGained }: { readonly placesGained: number | null }) {
  if (placesGained === null) return NO_VALUE;
  if (placesGained === 0) return '–';
  const places = Math.abs(placesGained);
  const gained = placesGained > 0;
  return (
    <span
      className={gained ? styles.gained : styles.lost}
      role="img"
      aria-label={`${gained ? 'Up' : 'Down'} ${places}`}
    >
      {gained ? '▲' : '▼'} {places}
    </span>
  );
}
