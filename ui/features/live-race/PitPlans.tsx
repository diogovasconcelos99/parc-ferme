import { StintBar } from '../../shared/components/StintBar';
import type { PitPlan } from './pitPlansView';
import styles from './PitPlans.module.css';

/* The most stints whose labels fit in full. */
const MOST_FULL_LABELS = 3;

/**
 * Boxing and staying out as the plans they leave, one over the other, where the pit wall has the
 * player's stints. The one the car is doing stands out.
 */
export function PitPlans({ plans }: { readonly plans: readonly PitPlan[] }) {
  const isCompact = plans.some(({ stints }) => stints.length > MOST_FULL_LABELS);
  return (
    <ul className={styles.plans} aria-label="Pit plans">
      {plans.map(({ label, stints, note, selected }) => (
        <li key={label} aria-current={selected ? 'true' : undefined}>
          <span className={styles.label}>{label}</span>
          <StintBar stints={stints} compact={isCompact} />
          <span className={styles.note}>{note}</span>
        </li>
      ))}
    </ul>
  );
}
