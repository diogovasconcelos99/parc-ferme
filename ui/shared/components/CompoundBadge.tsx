import type { TyreCompound } from '../../../engine';
import { COMPOUND_NAMES } from '../compounds';
import styles from './CompoundBadge.module.css';
import { CompoundIcon } from './CompoundIcon';

/** A compound's letter ringed in its colour. */
export function CompoundBadge({ compound }: { readonly compound: TyreCompound }) {
  return (
    <span className={styles.badge} role="img" aria-label={COMPOUND_NAMES[compound]}>
      <CompoundIcon compound={compound} />
    </span>
  );
}
