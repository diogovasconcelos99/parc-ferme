import type { TyreCompound } from '../../../engine';
import { Button } from '../../shared/components/Button';
import { CompoundBadge } from '../../shared/components/CompoundBadge';
import { COMPOUND_NAMES } from '../../shared/compounds';
import type { PitCallView } from './liveRaceView';
import styles from './PitCallButtons.module.css';

interface PitCallButtonsProps {
  /** What the buttons do, such as "Box this lap for". */
  readonly heading: string;
  readonly tyres: PitCallView['tyres'];
  readonly disabled?: boolean;
  /** The compound to box for, or null to stay out. */
  readonly onCall: (boxFor: TyreCompound | null) => void;
}

/** A button per compound to box for, and one to cancel the stop once a compound is picked. */
export function PitCallButtons({ heading, tyres, disabled = false, onCall }: PitCallButtonsProps) {
  return (
    <div className={styles.buttons} role="group" aria-label={heading}>
      <strong>{heading}</strong>
      {tyres.map(({ compound, label, selected }) => (
        <Button
          key={compound}
          className={`${styles.tyre} ${styles[compound]}`}
          aria-label={label}
          aria-pressed={selected}
          disabled={disabled}
          onClick={() => {
            if (!selected) onCall(compound);
          }}
        >
          {selected ? <span aria-hidden="true">✓</span> : <CompoundBadge compound={compound} />}
          {COMPOUND_NAMES[compound]}
        </Button>
      ))}
      {tyres.some((tyre) => tyre.selected) && (
        <Button variant="danger-outline" disabled={disabled} onClick={() => onCall(null)}>
          Cancel stop
        </Button>
      )}
    </div>
  );
}
