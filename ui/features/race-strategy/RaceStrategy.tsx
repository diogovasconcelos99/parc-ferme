import { useEffect, useRef, useState, type ReactNode } from 'react';
import { stintsOf, type Strategy } from '../../../engine';
import { COMPOUND_LETTERS, COMPOUND_NAMES } from '../../shared/compounds';
import { CompoundBadge } from '../../shared/components/CompoundBadge';
import { CompoundButtons } from '../../shared/components/CompoundButtons';
import { RainIcon } from '../../shared/components/RainIcon';
import { Screen } from '../../shared/components/Screen';
import screen from '../../shared/components/Screen.module.css';
import { StintBar } from '../../shared/components/StintBar';
import { Table } from '../../shared/components/Table';
import {
  NO_QUALIFYING_TIME_MARK,
  NO_QUALIFYING_TIME_TITLE,
  secondsBehind,
} from '../../shared/format';
import {
  canAddStop,
  withStartingCompound,
  withStopAdded,
  withStopChanged,
  withStopRemoved,
  type PlanCheck,
  type RaceStrategyView,
} from './raceStrategyView';
import styles from './RaceStrategy.module.css';
import { Button } from '../../shared/components/Button';
import { StartingTyre, StopsToCome, TrackScale } from './WetStart';
import { Marker, TableRow, NumberCell, NumberHeader } from '../../shared/components/TableCells';

/* On a wet start any tyre will do, and there are no stops to time yet. */
const NOTHING_TO_CHECK: PlanCheck = { problems: [], timeBehindFastestInSeconds: null };

interface RaceStrategyProps {
  readonly view: RaceStrategyView;
  /** The problems of a plan for a dry start, else its time behind the fastest option. */
  readonly checkPlan: (plan: Strategy) => PlanCheck;
  /** Buttons that change the game are disabled while true. */
  readonly busy?: boolean;
  /** Runs the race with the player's car on this plan. */
  readonly onStart: (plan: Strategy) => void;
  /** Leaves without racing: the race stays next, on the same grid. */
  readonly onBack: () => void;
}

/**
 * The next race after qualifying: the player's plan for it, starting from the team's plan, beside
 * what to expect of the tyres, the suggested plans and the grid. The player can load any suggestion,
 * or edit the starting compound and each stop, and starts the race once the plan keeps to the pit
 * rules. On a wet or damp track they only pick the tyre to start on, dry or wet, as the team plans the
 * stops on lap 1. The plan is not kept on leaving.
 */
export function RaceStrategy({
  view,
  checkPlan,
  busy = false,
  onStart,
  onBack,
}: RaceStrategyProps) {
  const { wetStart } = view;
  const teamPlan: Strategy = wetStart ? { ...view.teamStrategy, stops: [] } : view.teamStrategy;
  const [plan, setPlan] = useState<Strategy>(teamPlan);
  const gridPanel = useRef<HTMLElement>(null);
  const { problems, timeBehindFastestInSeconds } = wetStart ? NOTHING_TO_CHECK : checkPlan(plan);

  /* The grid scrolls in its column, so it starts where the player's car can be seen. */
  useEffect(() => {
    gridPanel.current?.querySelector('[aria-current]')?.scrollIntoView?.({ block: 'nearest' });
  }, []);

  return (
    <Screen
      title={view.circuitName}
      subtitle={`${view.year} · Round ${view.round} of ${view.rounds} · ${view.country} · Strategy`}
      headerActions={
        <>
          <Button onClick={onBack} disabled={busy}>
            Back
          </Button>
          <Button
            variant="primary"
            onClick={() => onStart(plan)}
            disabled={busy || problems.length > 0}
          >
            Start race
          </Button>
        </>
      }
      wide
      fillsWindow
    >
      <dl className={styles.facts}>
        <Fact label="Grid">P{view.gridPosition}</Fact>
        <Fact label="Laps">{view.laps}</Fact>
        <Fact label="Est. time lost per stop">{view.stopCostInSeconds.toFixed(1)} s</Fact>
        <Fact label="Tyre stress">{view.tyreStress} of 5</Fact>
        <Fact label="Track now">{view.trackNow}</Fact>
        {view.rainExpected !== null && (
          <Fact label="Rain expected" className={styles.rainExpected}>
            <RainIcon /> {view.rainExpected}
          </Fact>
        )}
      </dl>

      <div className={`${styles.columns} ${screen.fill}`}>
        {wetStart ? (
          <>
            <StartingTyre
              tyres={wetStart.tyres}
              value={plan.startingCompound}
              onPick={(compound) => setPlan(withStartingCompound(plan, compound))}
              onReset={() => setPlan(teamPlan)}
            />
            <div className={styles.tyresAndPlans}>
              <TrackScale trackNow={view.trackNow} {...wetStart} />
              <StopsToCome />
            </div>
          </>
        ) : (
          <>
            <section className={styles.panel} aria-labelledby="your-plan">
              <div className={styles.panelHeader}>
                <h2 id="your-plan">Your plan</h2>
                <Button variant="action-link" onClick={() => setPlan(view.teamStrategy)}>
                  Reset to team plan
                </Button>
              </div>
              <p className={styles.quiet}>Team plan: {view.teamStrategySummary}</p>
              {isDrivable(plan, view.laps) && <StintBar stints={stintsOf(plan, view.laps)} />}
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
              {view.rainExpected !== null && (
                <p className={styles.rainNote}>
                  If rain is on the way, your team plans the stops again on lap 1, when the forecast
                  comes in.
                </p>
              )}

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
                    <div>
                      <span className={styles.quiet}>box on lap</span>
                      <LapStepper
                        name={name}
                        lap={stop.lap}
                        lastLap={view.laps - 1}
                        onLap={(lap) => setPlan(withStopChanged(plan, index, { lap }))}
                      />
                    </div>
                    <CompoundButtons
                      groupLabel={`${name} tyre`}
                      value={stop.compound}
                      onPick={(compound) => setPlan(withStopChanged(plan, index, { compound }))}
                    />
                    <Button
                      variant="action-link"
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
                disabled={!canAddStop(plan, view.laps)}
              >
                Add stop
              </Button>
            </section>

            <div className={styles.tyresAndPlans}>
              <TyreTable tyres={view.tyres} />
              <section className={styles.panel} aria-labelledby="suggested-plans">
                <div className={styles.panelHeader}>
                  <h2 id="suggested-plans">Suggested plans</h2>
                </div>
                <ul className={styles.plans}>
                  {view.options.map((option) => (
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
              </section>
            </div>
          </>
        )}

        <section ref={gridPanel} className={styles.panel}>
          <Table>
            <caption>Grid</caption>
            <thead>
              <tr>
                <NumberHeader>Pos</NumberHeader>
                <th scope="col">Driver</th>
                <th scope="col">Team</th>
              </tr>
            </thead>
            <tbody>
              {view.grid.map((row) => (
                <TableRow
                  key={row.driverId}
                  highlighted={row.isPlayer}
                  aria-current={row.isPlayer || undefined}
                >
                  <NumberCell>{row.position}</NumberCell>
                  <td>
                    {row.driverName}
                    {row.noQualifyingTime && (
                      <Marker title={NO_QUALIFYING_TIME_TITLE}>{NO_QUALIFYING_TIME_MARK}</Marker>
                    )}
                  </td>
                  <td>{row.teamName}</td>
                </TableRow>
              ))}
            </tbody>
          </Table>
        </section>
      </div>
    </Screen>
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

/* What each compound offers the player's car. Its wear holds only until its cliff. */
function TyreTable({ tyres }: Pick<RaceStrategyView, 'tyres'>) {
  return (
    <section className={styles.panel} aria-labelledby="tyres">
      <div className={styles.panelHeader}>
        <h2 id="tyres">Tyres</h2>
        <span className={styles.quiet}>Estimates for your car in clean air</span>
      </div>
      <Table>
        <thead>
          <tr>
            <th scope="col">Tyre</th>
            <NumberHeader>New tyre lap</NumberHeader>
            <NumberHeader>Loss per lap</NumberHeader>
            <NumberHeader>Cliff after</NumberHeader>
          </tr>
        </thead>
        <tbody>
          {tyres.map(({ compound, newTyreLap, lossPerLap, cliffAfter }) => (
            <tr key={compound}>
              <td>
                <span className={styles.tyre}>
                  <CompoundBadge compound={compound} />
                  <span aria-hidden="true">{COMPOUND_NAMES[compound]}</span>
                </span>
              </td>
              <NumberCell>
                <strong>{newTyreLap}</strong>
              </NumberCell>
              <NumberCell>{lossPerLap}</NumberCell>
              <NumberCell>{cliffAfter}</NumberCell>
            </tr>
          ))}
        </tbody>
      </Table>
    </section>
  );
}

function Fact({
  label,
  className,
  children,
}: {
  readonly label: string;
  readonly className?: string | undefined;
  readonly children: ReactNode;
}) {
  return (
    <div className={`${styles.fact} ${className ?? ''}`}>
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
 * "S-S-M · box laps 20, 39".
 */
function shortPlan({ startingCompound, stops }: Strategy): string {
  const compounds = [startingCompound, ...stops.map(({ compound }) => compound)]
    .map((compound) => COMPOUND_LETTERS[compound])
    .join('-');
  if (stops.length === 0) return `${compounds} · no stops`;
  const laps = stops.map(({ lap }) => lap).join(', ');
  return `${compounds} · box ${stops.length === 1 ? 'lap' : 'laps'} ${laps}`;
}
