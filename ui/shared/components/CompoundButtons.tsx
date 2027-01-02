import { DRY_COMPOUNDS, type TyreCompound } from '../../../engine';
import { COMPOUND_NAMES } from '../compounds';
import styles from './CompoundButtons.module.css';
import { CompoundIcon } from './CompoundIcon';

interface CompoundButtonsProps {
  /** What the choice is for, such as "Starting tyre". */
  readonly groupLabel: string;
  /** The compounds to choose from, in order: the dry ones unless told otherwise. */
  readonly compounds?: readonly TyreCompound[] | undefined;
  readonly value?: TyreCompound | undefined;
  readonly disabled?: boolean;
  /** What a compound's button is called: its name unless told otherwise. */
  readonly labelOf?: (compound: TyreCompound) => string;
  readonly onPick: (compound: TyreCompound) => void;
}

/**
 * A round button per compound, in the compound's colour, with its letter. The picked one is filled and
 * ringed, and the others are dimmed. What holds them sets `--compound-button-size`,
 * `--compound-button-gap` and `--compound-ring-gap` for smaller ones.
 */
export function CompoundButtons({
  groupLabel,
  compounds = DRY_COMPOUNDS,
  value,
  disabled = false,
  labelOf = (compound) => COMPOUND_NAMES[compound],
  onPick,
}: CompoundButtonsProps) {
  return (
    <div className={styles.circles} role="group" aria-label={groupLabel}>
      {compounds.map((compound) => (
        <button
          key={compound}
          type="button"
          className={styles.circle}
          title={COMPOUND_NAMES[compound]}
          aria-label={labelOf(compound)}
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
