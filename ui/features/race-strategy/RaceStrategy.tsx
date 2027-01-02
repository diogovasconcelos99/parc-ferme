import { useEffect, useRef, useState } from 'react';
import type { Strategy } from '../../../engine';
import { Button } from '../../shared/components/Button';
import { Fact } from '../../shared/components/Fact';
import { PlanEditor } from '../../shared/components/PlanEditor';
import panels from '../../shared/components/PlanPanels.module.css';
import { RainIcon } from '../../shared/components/RainIcon';
import { Screen } from '../../shared/components/Screen';
import screen from '../../shared/components/Screen.module.css';
import { SuggestedPlans } from '../../shared/components/SuggestedPlans';
import { Table } from '../../shared/components/Table';
import { Marker, NumberCell, NumberHeader, TableRow } from '../../shared/components/TableCells';
import { TyreTable } from '../../shared/components/TyreTable';
import { NO_QUALIFYING_TIME_MARK, NO_QUALIFYING_TIME_TITLE } from '../../shared/format';
import { withStartingCompound, type PlanCheck } from '../../shared/plans';
import type { RaceStrategyView } from './raceStrategyView';
import styles from './RaceStrategy.module.css';
import { StartingTyre, StopsToCome, TrackScale } from './WetStart';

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
  const check = wetStart ? NOTHING_TO_CHECK : checkPlan(plan);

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
            disabled={busy || check.problems.length > 0}
          >
            Start race
          </Button>
        </>
      }
      wide
      fillsWindow
    >
      <dl className={panels.facts}>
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

      <div className={`${panels.columns} ${screen.fill}`}>
        {wetStart ? (
          <>
            <StartingTyre
              tyres={wetStart.tyres}
              value={plan.startingCompound}
              onPick={(compound) => setPlan(withStartingCompound(plan, compound))}
              onReset={() => setPlan(teamPlan)}
            />
            <div className={panels.tyresAndPlans}>
              <TrackScale trackNow={view.trackNow} {...wetStart} />
              <StopsToCome />
            </div>
          </>
        ) : (
          <>
            <PlanEditor
              plan={plan}
              teamPlan={teamPlan}
              teamPlanSummary={view.teamStrategySummary}
              laps={view.laps}
              check={check}
              note={
                view.rainExpected !== null && (
                  <p className={styles.rainNote}>
                    If rain is on the way, your team plans the stops again on lap 1, when the
                    forecast comes in.
                  </p>
                )
              }
              onPlan={setPlan}
            />
            <div className={panels.tyresAndPlans}>
              <TyreTable tyres={view.tyres} />
              <SuggestedPlans
                options={view.options}
                plan={plan}
                laps={view.laps}
                onPlan={setPlan}
              />
            </div>
          </>
        )}

        <section ref={gridPanel} className={panels.panel}>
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
