import type { TyreCompound } from '../../../engine';
import { COMPOUND_NAMES } from '../compounds';
import styles from './CompoundButtons.module.css';
import { CompoundIcon } from './CompoundIcon';

interface CompoundButtonsProps {
  /** What the choice is for, such as "Starting tyre". */
  readonly groupLabel: string;
  readonly value?: TyreCompound;
  readonly disabled?: boolean;
  readonly onPick: (compound: TyreCompound) => void;
}

const COMPOUNDS = Object.keys(COMPOUND_NAMES) as TyreCompound[];

/** A round button per dry compound, in the compound's colour, with its letter. */
export function CompoundButtons({
  groupLabel,
  value,
  disabled = false,
  onPick,
}: CompoundButtonsProps) {
  return (
    <div className={styles.circles} role="group" aria-label={groupLabel}>
      {COMPOUNDS.map((compound) => (
        <button
          key={compound}
          type="button"
          className={styles.circle}
          aria-label={COMPOUND_NAMES[compound]}
          aria-pressed={compound === value}
          disabled={disabled}
          onClick={() => onPick(compound)}
        >
          <CompoundIcon compound={compound} filled={compound === value} />
        </button>
      ))}
    </div>
  );
}
