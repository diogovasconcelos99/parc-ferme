import { DRY_COMPOUNDS, type TyreCompound } from '../../../../engine';
import { Button } from '../../../shared/components/Button';
import { CompoundButtons } from '../../../shared/components/CompoundButtons';
import { COMPOUND_NAMES, WET_COMPOUNDS } from '../../../shared/compounds';
import type { PitCallView } from '../liveRaceView';
import styles from './PitCallButtons.module.css';

interface PitCallButtonsProps {
  readonly call: Pick<PitCallView, 'heading' | 'boxFor'>;
  readonly disabled?: boolean;
  /** The compound to box for, or null to stay out. */
  readonly onCall: (boxFor: TyreCompound | null) => void;
}

/** A button per compound to box for, and one to stay out: the one the car is doing is marked. */
export function PitCallButtons({ call, disabled = false, onCall }: PitCallButtonsProps) {
  const isStayingOut = call.boxFor === null;
  return (
    <div className={styles.buttons}>
      <strong>{call.heading} for</strong>
      <PitCompoundButtons call={call} disabled={disabled} onCall={onCall} />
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

/** A button per compound, dry and wet, to box for it: the one the car boxes for is filled and ringed. */
export function PitCompoundButtons({
  call: { heading, boxFor },
  disabled = false,
  onCall,
}: PitCallButtonsProps) {
  return (
    <div className={boxFor === null ? undefined : styles.boxing}>
      <CompoundButtons
        groupLabel={`${heading} for`}
        compounds={[...DRY_COMPOUNDS, ...WET_COMPOUNDS]}
        value={boxFor ?? undefined}
        disabled={disabled}
        labelOf={(compound) =>
          `${compound === boxFor ? 'Boxing' : 'Box'} for ${COMPOUND_NAMES[compound]}`
        }
        onPick={(compound) => {
          if (compound !== boxFor) onCall(compound);
        }}
      />
    </div>
  );
}
