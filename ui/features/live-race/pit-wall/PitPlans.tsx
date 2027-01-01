import { useId } from 'react';
import type { TyreCompound } from '../../../../engine';
import { Button } from '../../../shared/components/Button';
import { StintBar } from '../../../shared/components/StintBar';
import { PitCompoundButtons } from './PitCallButtons';
import type { PitCallView } from '../liveRaceView';
import type { PitPlans as PitPlansView } from './pitPlansView';
import styles from './PitPlans.module.css';

/* The most stints whose labels fit in full. */
const MOST_FULL_LABELS = 3;

interface PitPlansProps {
  readonly plans: PitPlansView;
  readonly call: Pick<PitCallView, 'heading' | 'boxFor' | 'chosenBy' | 'warningLine'>;
  readonly disabled?: boolean;
  /** The compound to box for, or null to stay out. */
  readonly onCall: (boxFor: TyreCompound | null) => void;
}

/**
 * Boxing and staying out as two cards, each with the plan it leaves and what it leads to. The one the
 * car is doing is outlined and says whose choice it is, and has any warning about its plan. Boxing has
 * a button for each compound; the whole of the other card stays out.
 */
export function PitPlans({ plans, call, disabled = false, onCall }: PitPlansProps) {
  const noteId = useId();
  const { boxing, stayingOut } = plans;
  const isCompact = [boxing, stayingOut].some(({ stints }) => stints.length > MOST_FULL_LABELS);
  return (
    <div className={styles.plans} role="group" aria-label="Pit plans">
      <div className={styles.card} data-selected={boxing.selected}>
        <span className={styles.heading}>
          <strong>{call.heading}</strong>
          <PitCompoundButtons call={call} disabled={disabled} onCall={onCall} />
          {boxing.selected && <ChosenBy call={call} />}
        </span>
        <PlanDetail plan={boxing} isCompact={isCompact} warningLine={call.warningLine} />
      </div>
      <Button
        className={styles.card}
        data-selected={stayingOut.selected}
        aria-label="Stay out"
        aria-describedby={noteId}
        aria-pressed={stayingOut.selected}
        disabled={disabled}
        onClick={() => {
          if (!stayingOut.selected) onCall(null);
        }}
      >
        <span className={styles.heading}>
          <strong>Stay out</strong>
          {stayingOut.selected && <ChosenBy call={call} />}
        </span>
        <PlanDetail
          plan={stayingOut}
          isCompact={isCompact}
          warningLine={call.warningLine}
          noteId={noteId}
        />
      </Button>
    </div>
  );
}

function ChosenBy({ call: { chosenBy } }: { readonly call: Pick<PitCallView, 'chosenBy'> }) {
  return (
    <span className={styles.chosenBy}>
      <span className={styles.tick} aria-hidden="true">
        ✓
      </span>{' '}
      {chosenBy}
    </span>
  );
}

/* A plan's stints over its note. A warning is about the plan the car is on, and takes its note's line. */
function PlanDetail({
  plan: { stints, note, selected },
  isCompact,
  warningLine,
  noteId,
}: {
  readonly plan: PitPlansView['boxing'];
  readonly isCompact: boolean;
  readonly warningLine: string | null;
  readonly noteId?: string;
}) {
  return (
    <>
      <StintBar stints={stints} compact={isCompact} />
      {selected && warningLine !== null ? (
        <span id={noteId} className={`${styles.note} ${styles.warning}`} role="alert">
          {warningLine}
        </span>
      ) : (
        <span id={noteId} className={styles.note} title={note}>
          {note}
        </span>
      )}
    </>
  );
}
