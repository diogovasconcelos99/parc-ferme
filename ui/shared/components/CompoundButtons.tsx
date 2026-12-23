import type { TyreCompound } from '../../../engine';
import { COMPOUND_LETTERS, COMPOUND_NAMES } from '../compounds';
import styles from './CompoundButtons.module.css';

export interface CompoundButton {
  readonly compound: TyreCompound;
  readonly label: string;
  readonly selected: boolean;
}

interface CompoundButtonsProps {
  /** What the choice is for, such as "Starting tyre". */
  readonly groupLabel: string;
  /** Defaults to every dry compound by its name, with `value` selected. */
  readonly options?: readonly CompoundButton[];
  readonly value?: TyreCompound;
  readonly disabled?: boolean;
  readonly onPick: (compound: TyreCompound) => void;
}

const COMPOUNDS = Object.keys(COMPOUND_NAMES) as TyreCompound[];

/** A round button per compound, in the compound's colour, with its letter. */
export function CompoundButtons({
  groupLabel,
  value,
  options = COMPOUNDS.map((compound) => ({
    compound,
    label: COMPOUND_NAMES[compound],
    selected: compound === value,
  })),
  disabled = false,
  onPick,
}: CompoundButtonsProps) {
  return (
    <div className={styles.circles} role="group" aria-label={groupLabel}>
      {options.map(({ compound, label, selected }) => (
        <button
          key={compound}
          type="button"
          className={`${styles.circle} ${styles[compound]}`}
          aria-label={label}
          aria-pressed={selected}
          disabled={disabled}
          onClick={() => onPick(compound)}
        >
          {COMPOUND_LETTERS[compound]}
        </button>
      ))}
    </div>
  );
}
