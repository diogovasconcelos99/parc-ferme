import type { ReactNode } from 'react';
import { stintsOf, type Strategy } from '../../../engine';
import { secondsBehind } from '../format';
import {
  canAddStop,
  isDrivable,
  withStartingCompound,
  withStopAdded,
  withStopChanged,
  withStopRemoved,
  type PlanCheck,
} from '../plans';
import { Button } from './Button';
import { CompoundButtons } from './CompoundButtons';
import styles from './PlanEditor.module.css';
import panels from './PlanPanels.module.css';
import { StintBar } from './StintBar';

interface PlanEditorProps {
  readonly plan: Strategy;
  /** The plan the player can always go back to. */
  readonly teamPlan: Strategy;
  readonly teamPlanSummary: string;
  readonly laps: number;
  readonly check: PlanCheck;
  /** Shown between how the plan compares and its stops. */
  readonly note?: ReactNode;
  readonly onPlan: (plan: Strategy) => void;
}

/**
 * The player's plan in a panel: its stints, its problems or how it compares with the fastest plan, then
 * the tyre to start on and each stop, to change, add or remove.
 */
export function PlanEditor({
  plan,
  teamPlan,
  teamPlanSummary,
  laps,
  check: { problems, timeBehindFastestInSeconds },
  note,
  onPlan,
}: PlanEditorProps) {
  return (
    <section className={panels.panel} aria-labelledby="your-plan">
      <div className={panels.panelHeader}>
        <h2 id="your-plan">Your plan</h2>
        <Button variant="action-link" onClick={() => onPlan(teamPlan)}>
          Reset to team plan
        </Button>
      </div>
      <p className={panels.quiet}>Team plan: {teamPlanSummary}</p>
      {isDrivable(plan, laps) && <StintBar stints={stintsOf(plan, laps)} />}
      <div className={styles.comparison}>
        {problems.length > 0 ? (
          <ul className={styles.problems} aria-label="Problems with the plan">
            {problems.map((problem) => (
              <li key={problem}>{problem}</li>
            ))}
          </ul>
        ) : (
          <p className={styles.behind}>
            <PlanComparison seconds={timeBehindFastestInSeconds} />
          </p>
        )}
      </div>
      {note}
      <div className={styles.stint}>
        <strong>Start</strong>
        <span className={panels.quiet}>Lap 1</span>
        <CompoundButtons
          groupLabel="Starting tyre"
          value={plan.startingCompound}
          onPick={(compound) => onPlan(withStartingCompound(plan, compound))}
        />
      </div>
      {plan.stops.map((stop, index) => {
        const name = `Stop ${index + 1}`;
        return (
          <div key={index} className={styles.stint}>
            <strong>{name}</strong>
            <div>
              <span className={panels.quiet}>box on lap</span>
              <LapStepper
                name={name}
                lap={stop.lap}
                lastLap={laps - 1}
                onLap={(lap) => onPlan(withStopChanged(plan, index, { lap }))}
              />
            </div>
            <CompoundButtons
              groupLabel={`${name} tyre`}
              value={stop.compound}
              onPick={(compound) => onPlan(withStopChanged(plan, index, { compound }))}
            />
            <Button
              variant="action-link"
              aria-label={`Remove ${name.toLowerCase()}`}
              onClick={() => onPlan(withStopRemoved(plan, index))}
            >
              Remove
            </Button>
          </div>
        );
      })}
      <Button onClick={() => onPlan(withStopAdded(plan, laps))} disabled={!canAddStop(plan, laps)}>
        Add stop
      </Button>
    </section>
  );
}

/* How a plan that may be raced compares with the fastest option, to the tenth shown. */
function PlanComparison({ seconds }: { readonly seconds: number | null }) {
  const behind = secondsBehind(seconds);
  if (behind === secondsBehind(0))
    return <span className={styles.match}>Matches the fastest plan</span>;
  return (
    <>
      Behind the fastest plan: <strong>{behind}</strong>
    </>
  );
}

interface LapStepperProps {
  /** The stop's name, such as "Stop 1". */
  readonly name: string;
  readonly lap: number;
  readonly lastLap: number;
  readonly onLap: (lap: number) => void;
}

/* The lap to pit on: typed, or moved a lap at a time within the race. */
function LapStepper({ name, lap, lastLap, onLap }: LapStepperProps) {
  const step = (change: number) =>
    onLap(Math.min(lastLap, Math.max(1, (Number.isNaN(lap) ? 0 : lap) + change)));
  return (
    <span className={styles.stepper}>
      <Button aria-label={`${name} a lap earlier`} disabled={lap <= 1} onClick={() => step(-1)}>
        −
      </Button>
      <input
        type="number"
        aria-label={`${name} lap`}
        min={1}
        max={lastLap}
        value={Number.isNaN(lap) ? '' : lap}
        onChange={(event) => onLap(event.target.valueAsNumber)}
      />
      <Button aria-label={`${name} a lap later`} disabled={lap >= lastLap} onClick={() => step(1)}>
        +
      </Button>
    </span>
  );
}
