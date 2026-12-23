import { useState, type ReactNode } from 'react';
import { stintsOf, type Strategy } from '../../../engine';
import { COMPOUND_LETTERS } from '../../shared/compounds';
import { CompoundButtons } from '../../shared/components/CompoundButtons';
import { DriverLink } from '../../shared/components/DriverLink';
import { Screen } from '../../shared/components/Screen';
import { StintBar } from '../../shared/components/StintBar';
import { Table } from '../../shared/components/Table';
import { TeamLink } from '../../shared/components/TeamLink';
import {
  NO_QUALIFYING_TIME_MARK,
  NO_QUALIFYING_TIME_TITLE,
  secondsBehind,
} from '../../shared/format';
import {
  MOST_PLANNED_STOPS,
  withStartingCompound,
  withStopAdded,
  withStopChanged,
  withStopRemoved,
  type PlanCheck,
  type RaceStrategyView,
} from './raceStrategyView';
import styles from './RaceStrategy.module.css';
import { Button } from '../../shared/components/Button';
import { Marker, TableRow } from '../../shared/components/TableCells';

interface RaceStrategyProps {
  readonly view: RaceStrategyView;
  /** The problems of a plan for this race, else its time behind the fastest option. */
  readonly checkPlan: (plan: Strategy) => PlanCheck;
  /** Buttons that change the game are disabled while true. */
  readonly busy?: boolean;
  /** Runs the race with the player's car on this plan. */
  readonly onStart: (plan: Strategy) => void;
  /** Leaves without racing: the race stays next, on the same grid. */
  readonly onBack: () => void;
  readonly onDriver: (driverId: string) => void;
  readonly onTeam: (teamId: string) => void;
}

/* How much of the suggested plans and the grid shows before asking for all of it. */
const PLANS_SHOWN = 4;
const GRID_ROWS_SHOWN = 8;

/**
 * The next race after qualifying: the player's plan for it, starting from the team's plan, beside
 * the suggested plans and the grid. The player can load any suggestion, or edit the starting
 * compound and each stop, and starts the race once the plan keeps to the pit rules. The plan is
 * not kept on leaving.
 */
export function RaceStrategy({
  view,
  checkPlan,
  busy = false,
  onStart,
  onBack,
  onDriver,
  onTeam,
}: RaceStrategyProps) {
  const [plan, setPlan] = useState<Strategy>(view.teamStrategy);
  const [allPlans, setAllPlans] = useState(false);
  const [fullGrid, setFullGrid] = useState(false);
  const { problems, timeBehindFastestInSeconds } = checkPlan(plan);

  const plans = allPlans ? view.options : view.options.slice(0, PLANS_SHOWN);

  return (
    <Screen
      title={view.circuitName}
      subtitle={`${view.year} · Round ${view.round} of ${view.rounds} · ${view.country} · Strategy`}
      headerStart={
        <Button onClick={onBack} disabled={busy}>
          Back
        </Button>
      }
      headerActions={
        <Button
          variant="primary"
          onClick={() => onStart(plan)}
          disabled={busy || problems.length > 0}
        >
          Start race
        </Button>
      }
    >
      <dl className={styles.facts}>
        <Fact label="Grid">P{view.gridPosition}</Fact>
        <Fact label="Laps">{view.laps}</Fact>
        <Fact label="Est. time lost per stop">{view.stopCostInSeconds.toFixed(1)} s</Fact>
        <Fact label="Tyre stress">{view.tyreStress} of 5</Fact>
      </dl>

      <div className={styles.columns}>
        <section className={styles.panel} aria-labelledby="your-plan">
          <div className={styles.panelHeader}>
            <h2 id="your-plan">Your plan</h2>
            <Button variant="link" onClick={() => setPlan(view.teamStrategy)}>
              Reset to team plan
            </Button>
          </div>
          <p className={styles.quiet}>Team plan: {view.teamStrategySummary}</p>
          {isDrivable(plan, view.laps) && <StintBar stints={stintsOf(plan, view.laps)} />}

          <div className={styles.stint}>
            <strong>Start</strong>
            <span className={styles.quiet}>Lap 1</span>
            <CompoundButtons
              groupLabel="Starting tyre"
              value={plan.startingCompound}
              onPick={(compound) => setPlan(withStartingCompound(plan, compound))}
            />
          </div>
          {plan.stops.map((stop, index) => {
            const name = `Stop ${index + 1}`;
            return (
              <div key={index} className={styles.stint}>
                <strong>{name}</strong>
                <LapStepper
                  name={name}
                  lap={stop.lap}
                  lastLap={view.laps - 1}
                  onLap={(lap) => setPlan(withStopChanged(plan, index, { lap }))}
                />
                <CompoundButtons
                  groupLabel={`${name} tyre`}
                  value={stop.compound}
                  onPick={(compound) => setPlan(withStopChanged(plan, index, { compound }))}
                />
                <Button
                  variant="link"
                  aria-label={`Remove ${name.toLowerCase()}`}
                  onClick={() => setPlan(withStopRemoved(plan, index))}
                >
                  Remove
                </Button>
              </div>
            );
          })}
          <Button
            onClick={() => setPlan(withStopAdded(plan, view.laps))}
            disabled={plan.stops.length >= MOST_PLANNED_STOPS}
          >
            Add stop
          </Button>

          {problems.length > 0 ? (
            <ul className={styles.problems} aria-label="Problems with the plan">
              {problems.map((problem) => (
                <li key={problem}>{problem}</li>
              ))}
            </ul>
          ) : (
            <p className={styles.behind}>
              Behind the fastest plan: <strong>{secondsBehind(timeBehindFastestInSeconds)}</strong>
            </p>
          )}
        </section>

        <section className={styles.panel} aria-labelledby="suggested-plans">
          <div className={styles.panelHeader}>
            <h2 id="suggested-plans">Suggested plans</h2>
          </div>
          <ul className={styles.plans}>
            {plans.map((option) => (
              <li key={option.summary}>
                <button
                  type="button"
                  className={styles.plan}
                  aria-label={`Use ${option.summary}`}
                  aria-pressed={isSamePlan(option.strategy, plan)}
                  title={option.summary}
                  onClick={() => setPlan(option.strategy)}
                >
                  <span className={styles.planLine}>
                    <span>{shortPlan(option.strategy)}</span>
                    <span className={styles.quiet}>
                      {option.timeBehindFastestInSeconds === 0
                        ? 'fastest'
                        : secondsBehind(option.timeBehindFastestInSeconds)}
                    </span>
                  </span>
                  <StintBar thin stints={stintsOf(option.strategy, view.laps)} />
                </button>
              </li>
            ))}
          </ul>
          {view.options.length > PLANS_SHOWN && (
            <Button variant="link" onClick={() => setAllPlans(!allPlans)}>
              {allPlans ? 'Show fewer' : `Show all ${view.options.length}`}
            </Button>
          )}
        </section>

        <section className={styles.panel}>
          <Table>
            <caption>Grid</caption>
            <thead>
              <tr>
                <th scope="col">Pos</th>
                <th scope="col">Driver</th>
                <th scope="col">Team</th>
              </tr>
            </thead>
            <tbody>
              {(fullGrid ? view.grid : shortGrid(view.grid)).map((row) => (
                <TableRow key={row.driverId} highlighted={row.isPlayer}>
                  <td>{row.position}</td>
                  <td>
                    <DriverLink driverId={row.driverId} name={row.driverName} onDriver={onDriver} />
                    {row.noQualifyingTime && (
                      <Marker title={NO_QUALIFYING_TIME_TITLE}>{NO_QUALIFYING_TIME_MARK}</Marker>
                    )}
                  </td>
                  <td>
                    <TeamLink teamId={row.teamId} name={row.teamName} onTeam={onTeam} />
                  </td>
                </TableRow>
              ))}
            </tbody>
          </Table>
          {view.grid.length > GRID_ROWS_SHOWN && (
            <Button variant="link" onClick={() => setFullGrid(!fullGrid)}>
              {fullGrid ? 'Short grid' : 'Full grid'}
            </Button>
          )}
        </section>
      </div>
    </Screen>
  );
}

function Fact({ label, children }: { readonly label: string; readonly children: ReactNode }) {
  return (
    <div className={styles.fact}>
      <dt>{label}</dt>
      <dd>{children}</dd>
    </div>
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

/* Whether a plan's stops fall in order within the race, so that its stints can be drawn. */
function isDrivable({ stops }: Strategy, laps: number): boolean {
  return stops.every(
    ({ lap }, index) => Number.isInteger(lap) && lap > (stops[index - 1]?.lap ?? 0) && lap < laps,
  );
}

function isSamePlan(one: Strategy, other: Strategy): boolean {
  return (
    one.startingCompound === other.startingCompound &&
    one.stops.length === other.stops.length &&
    one.stops.every(
      (stop, index) =>
        stop.lap === other.stops[index]?.lap && stop.compound === other.stops[index]?.compound,
    )
  );
}

/*
 * A plan in few words, its compounds by letter so that they do not rest on colour alone:
 * "S-S-M · laps 20, 39".
 */
function shortPlan({ startingCompound, stops }: Strategy): string {
  const compounds = [startingCompound, ...stops.map(({ compound }) => compound)]
    .map((compound) => COMPOUND_LETTERS[compound])
    .join('-');
  if (stops.length === 0) return `${compounds} · no stops`;
  const laps = stops.map(({ lap }) => lap).join(', ');
  return `${compounds} · ${stops.length === 1 ? 'lap' : 'laps'} ${laps}`;
}

/* The front of the grid, always with the player's car in it. */
function shortGrid(grid: RaceStrategyView['grid']): RaceStrategyView['grid'] {
  const front = grid.slice(0, GRID_ROWS_SHOWN);
  const player = grid.find((row) => row.isPlayer);
  if (!player || front.includes(player)) return front;
  return [...grid.slice(0, GRID_ROWS_SHOWN - 1), player];
}
