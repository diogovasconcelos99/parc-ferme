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

/** A button per compound to box for, and one to stay out: the one the car is doing is ticked. */
export function PitCallButtons({ heading, tyres, disabled = false, onCall }: PitCallButtonsProps) {
  const isStayingOut = !tyres.some((tyre) => tyre.selected);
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
      <Button
        className={styles.stayOut}
        aria-pressed={isStayingOut}
        disabled={disabled}
        onClick={() => {
          if (!isStayingOut) onCall(null);
        }}
      >
        {isStayingOut && <span aria-hidden="true">✓</span>}
        Stay out
      </Button>
    </div>
  );
}
