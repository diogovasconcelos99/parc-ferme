import { StintBar } from '../../shared/components/StintBar';
import type { SafetyCarPlan } from './safetyCarPlansView';
import styles from './SafetyCarPlans.module.css';

/**
 * Boxing and staying out as the plans they leave, one over the other, where the pit wall has the
 * player's stints. The one the car is doing stands out.
 */
export function SafetyCarPlans({ plans }: { readonly plans: readonly SafetyCarPlan[] }) {
  return (
    <ul className={styles.plans} aria-label="Safety car plans">
      {plans.map(({ label, stints, note, selected }) => (
        <li key={label} aria-current={selected ? 'true' : undefined}>
          <span className={styles.label}>{label}</span>
          <StintBar stints={stints} />
          <span className={styles.note}>{note}</span>
        </li>
      ))}
    </ul>
  );
}
