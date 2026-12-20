import { useMemo } from 'react';
import type { CircuitOutline } from '../../../engine';
import { Screen } from '../../shared/components/Screen';
import screen from '../../shared/components/Screen.module.css';
import { Table } from '../../shared/components/Table';
import table from '../../shared/components/Table.module.css';
import { CircuitMap } from './CircuitMap';
import { circuitPathsOf } from './circuitPaths';
import styles from './LiveRace.module.css';
import type { LiveRaceView } from './liveRaceView';
import { PLAYBACK_SPEEDS, useRaceClock } from './raceClock';
import type { RaceTimeline } from './raceTimeline';

interface LiveRaceProps {
  readonly timeline: RaceTimeline;
  /** The circuit drawn beside the table, with a dot for each running car. */
  readonly outline: CircuitOutline;
  readonly playerDriverId: string;
  /** The race as it stands at a time on the race clock, once started or still on the grid. */
  readonly viewAt: (raceTimeInSeconds: number, started: boolean) => LiveRaceView;
  /** Buttons that change the game are disabled while true. */
  readonly busy?: boolean;
  /** Records the race and opens its result: the only way off this screen. */
  readonly onFinish: () => void;
}

/**
 * The player's race, played on its race clock: every car in race order with its tyres, last lap,
 * interval and gap, beside a map of the circuit with a dot for each car. It starts paused on the
 * grid, at 1x; the player can play, pause and pick a speed, and
 * leaves only through Sim to flag or, at the flag, Race result. Both record the race as worked out
 * before the start, so how it was watched never changes how it ends.
 */
export function LiveRace({
  timeline,
  outline,
  playerDriverId,
  viewAt,
  busy = false,
  onFinish,
}: LiveRaceProps) {
  const clock = useRaceClock(timeline.momentsInSeconds, timeline.finishInSeconds);
  const view = viewAt(clock.shownTimeInSeconds, clock.started);
  const paths = useMemo(() => circuitPathsOf(outline), [outline]);

  return (
    <Screen
      wide
      fillsWindow
      title={`Race: ${view.circuitName}`}
      actions={
        <button type="button" onClick={onFinish} disabled={busy}>
          {view.finished ? 'Race result' : 'Sim to flag'}
        </button>
      }
    >
      <p>
        {view.year}, round {view.round} of {view.rounds}, {view.country}
      </p>
      {!view.finished && (
        <div className={styles.controls} role="toolbar" aria-label="Playback">
          <button type="button" onClick={clock.playing ? clock.pause : clock.play}>
            {clock.playing ? 'Pause' : 'Play'}
          </button>
          {PLAYBACK_SPEEDS.map((speed) => (
            <button
              key={speed}
              type="button"
              aria-pressed={clock.speed === speed}
              disabled={clock.speed === speed}
              onClick={() => clock.chooseSpeed(speed)}
            >
              {speed}x
            </button>
          ))}
        </div>
      )}
      <p>{view.lapLine}</p>
      {view.planLine !== null && <p>{view.planLine}</p>}
      <div className={`${styles.race} ${screen.fill}`}>
        <div className={styles.tableColumn}>
          <Table>
            <thead>
              <tr>
                <th scope="col">Pos</th>
                <th scope="col">Driver</th>
                <th scope="col">Team</th>
                <th
                  scope="col"
                  title="Each set of tyres: its compound and the laps completed on it"
                >
                  Tyres
                </th>
                <th
                  scope="col"
                  className={table.number}
                  title="The car's time over the last lap it completed, a stop's whole pit loss included"
                >
                  Last lap
                </th>
                <th scope="col" className={table.number} title="Behind the car ahead">
                  Interval
                </th>
                <th
                  scope="col"
                  className={table.number}
                  title="Behind the leader; for a car that broke down, the lap it broke down on"
                >
                  Gap
                </th>
              </tr>
            </thead>
            <tbody>
              {view.rows.map((row) => (
                <tr key={row.driverId} className={row.isPlayer ? table.highlight : undefined}>
                  <td>{row.position ?? 'DNF'}</td>
                  <td>{row.driverName}</td>
                  <td>{row.teamName}</td>
                  <td>{row.tyres}</td>
                  <td className={table.number}>{row.lastLap}</td>
                  <td className={table.number}>{row.interval}</td>
                  <td className={table.number}>{row.gap}</td>
                </tr>
              ))}
            </tbody>
          </Table>
        </div>
        <div className={styles.mapColumn}>
          <CircuitMap
            paths={paths}
            timeline={timeline}
            preciseTime={clock.preciseTime}
            playerDriverId={playerDriverId}
          />
        </div>
      </div>
    </Screen>
  );
}
