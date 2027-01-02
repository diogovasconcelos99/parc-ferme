import { useEffect, useRef, useState } from 'react';
import type { Strategy } from '../../../../engine';
import { Button } from '../../../shared/components/Button';
import { CompoundBadge } from '../../../shared/components/CompoundBadge';
import { Fact } from '../../../shared/components/Fact';
import { PlanEditor } from '../../../shared/components/PlanEditor';
import panels from '../../../shared/components/PlanPanels.module.css';
import { Screen } from '../../../shared/components/Screen';
import screen from '../../../shared/components/Screen.module.css';
import { StintList } from '../../../shared/components/StintList';
import { SuggestedPlans } from '../../../shared/components/SuggestedPlans';
import { Table } from '../../../shared/components/Table';
import { NumberCell, NumberHeader, TableRow } from '../../../shared/components/TableCells';
import { TyreTable } from '../../../shared/components/TyreTable';
import { WeatherStrip } from '../weather-strip/WeatherStrip';
import styles from './RestartMenu.module.css';
import type { RestartMenuView } from './restartMenuView';

interface RestartMenuProps {
  readonly view: RestartMenuView;
  /** Buttons that change the game are disabled while true. */
  readonly busy?: boolean;
  /** Goes back to the race, on the grid, with the player's car on this plan. */
  readonly onRestart: (plan: Strategy) => void;
}

/**
 * The race while it is suspended, once every car is in: the player's tyre for the restart and their
 * stops for the laps left, starting from the team's plan, laid out as the strategy screen is before
 * the race. Beside the plan are the tyres as they will be on the restart lap, the suggested plans,
 * and the restart order with the set each car came in on. What the others restart on only shows on
 * the grid. It waits for as long as the player takes.
 */
export function RestartMenu({ view, busy = false, onRestart }: RestartMenuProps) {
  const { teamPlan, racedStints, laps, lapsLeft } = view;
  const [plan, setPlan] = useState<Strategy>(teamPlan);
  const orderPanel = useRef<HTMLElement>(null);
  const check = view.checkPlan(plan);

  /* The order scrolls in its column, so it starts where the player's car can be seen. */
  useEffect(() => {
    orderPanel.current?.querySelector('[aria-current]')?.scrollIntoView?.({ block: 'nearest' });
  }, []);

  return (
    <Screen
      title={view.circuitName}
      subtitle={`${view.year} · Round ${view.round} of ${view.rounds} · ${view.country} · ${view.suspensionLine}`}
      headerActions={
        <Button
          variant="primary"
          onClick={() => onRestart(plan)}
          disabled={busy || check.problems.length > 0}
        >
          Restart race
        </Button>
      }
      wide
      fillsWindow
    >
      <dl className={panels.facts}>
        <Fact label="Restart">
          P{view.restartPosition} of {view.order.length}
        </Fact>
        <Fact label="Laps left">
          {lapsLeft} of {laps}
        </Fact>
        <Fact label="Raced on so far">
          <span className={styles.compounds}>
            {view.usedCompounds.map((compound) => (
              <CompoundBadge key={compound} compound={compound} />
            ))}
          </span>
        </Fact>
        <Fact label="Est. time lost per stop">{view.stopCostInSeconds.toFixed(1)} s</Fact>
        <Fact label="Floor damage">{view.floorDamage}</Fact>
        <Fact label="Penalties">{view.penalties}</Fact>
        {/* The forecast has it too. */}
        {!view.weather && <Fact label="Track now">{view.trackNow}</Fact>}
      </dl>
      {view.weather && (
        <div className={styles.forecast}>
          <WeatherStrip weather={view.weather} />
        </div>
      )}

      <div className={`${panels.columns} ${screen.fill}`}>
        <PlanEditor
          plan={plan}
          teamPlan={teamPlan}
          teamPlanSummary={view.teamPlanSummary}
          laps={laps}
          racedStints={racedStints}
          compounds={view.tyres.map(({ compound }) => compound)}
          check={check}
          onPlan={setPlan}
        />
        <div className={panels.tyresAndPlans}>
          <TyreTable tyres={view.tyres} note="Estimates for your car on the restart lap" />
          <SuggestedPlans
            options={view.options}
            plan={plan}
            laps={laps}
            lapsBefore={laps - lapsLeft}
            onPlan={setPlan}
          />
        </div>
        <section ref={orderPanel} className={panels.panel}>
          <Table>
            <caption>Restart order</caption>
            <thead>
              <tr>
                <NumberHeader>Pos</NumberHeader>
                <th scope="col">Driver</th>
                <th scope="col">Team</th>
                <th scope="col">Came in on</th>
              </tr>
            </thead>
            <tbody>
              {view.order.map((row) => (
                <TableRow
                  key={row.driverId}
                  highlighted={row.isPlayer}
                  aria-current={row.isPlayer || undefined}
                >
                  <NumberCell>{row.position}</NumberCell>
                  <td>{row.driverName}</td>
                  <td>{row.teamName}</td>
                  <td>
                    <StintList stints={row.cameInOn ? [row.cameInOn] : []} />
                  </td>
                </TableRow>
              ))}
            </tbody>
          </Table>
        </section>
      </div>
    </Screen>
  );
}
