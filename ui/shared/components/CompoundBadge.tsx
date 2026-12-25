import type { TyreCompound } from '../../../engine';
import { COMPOUND_LETTERS, COMPOUND_NAMES } from '../compounds';
import styles from './CompoundBadge.module.css';

/** A compound's letter ringed in its colour. */
export function CompoundBadge({ compound }: { readonly compound: TyreCompound }) {
  return (
    <span
      className={`${styles.badge} ${styles[compound]}`}
      role="img"
      aria-label={COMPOUND_NAMES[compound]}
    >
      {COMPOUND_LETTERS[compound]}
    </span>
  );
}
