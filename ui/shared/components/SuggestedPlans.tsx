import type { Strategy } from '../../../engine';
import { secondsBehind } from '../format';
import { isSamePlan, plannedStints, shortPlan, type StrategyOptionRow } from '../plans';
import panels from './PlanPanels.module.css';
import { StintBar } from './StintBar';
import styles from './SuggestedPlans.module.css';

interface SuggestedPlansProps {
  /** The plans to choose from, fastest first. */
  readonly options: readonly StrategyOptionRow[];
  /** The player's plan: the suggestion it matches is marked. */
  readonly plan: Strategy;
  readonly laps: number;
  /** The laps raced before these plans, when they are for a restart. */
  readonly lapsBefore?: number;
  readonly onPlan: (plan: Strategy) => void;
}

/** The plans the player can load with one click, each with its stops, stints and time. */
export function SuggestedPlans({
  options,
  plan,
  laps,
  lapsBefore = 0,
  onPlan,
}: SuggestedPlansProps) {
  return (
    <section className={panels.panel} aria-labelledby="suggested-plans">
      <div className={panels.panelHeader}>
        <h2 id="suggested-plans">Suggested plans</h2>
      </div>
      <ul className={styles.plans}>
        {options.map((option) => (
          <li key={option.summary}>
            <button
              type="button"
              className={styles.plan}
              aria-label={`Use ${option.summary}`}
              aria-pressed={isSamePlan(option.strategy, plan)}
              title={option.summary}
              onClick={() => onPlan(option.strategy)}
            >
              <span className={styles.planLine}>
                <span>{shortPlan(option.strategy)}</span>
                <span className={panels.quiet}>
                  {option.timeBehindFastestInSeconds === 0
                    ? 'fastest'
                    : secondsBehind(option.timeBehindFastestInSeconds)}
                </span>
              </span>
              <StintBar thin stints={plannedStints(option.strategy, laps, lapsBefore)} />
            </button>
          </li>
        ))}
      </ul>
    </section>
  );
}
