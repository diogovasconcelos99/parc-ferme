import { useMemo } from 'react';
import type { CircuitOutline, RaceCall } from '../../../engine';
import { Screen } from '../../shared/components/Screen';
import screen from '../../shared/components/Screen.module.css';
import { Table } from '../../shared/components/Table';
import table from '../../shared/components/Table.module.css';
import { finishCell, placesChange } from '../../shared/format';
import { CircuitMap } from './CircuitMap';
import { circuitPathsOf } from './circuitPaths';
import styles from './LiveRace.module.css';
import type { LiveRaceView, PitCallView } from './liveRaceView';
import { callLapAt, playerPitEntriesInSeconds } from './pitCalls';
import { PLAYBACK_SPEEDS, useRaceClock } from './raceClock';
import type { RaceTimeline } from './raceTimeline';

interface LiveRaceProps {
  readonly timeline: RaceTimeline;
  /** The circuit drawn beside the table, with a dot for each running car. */
  readonly outline: CircuitOutline;
  readonly playerDriverId: string;
  /** The race as it stands at a time on the race clock, once started or still on the grid. */
  readonly viewAt: (raceTimeInSeconds: number, started: boolean) => LiveRaceView;
  /** The player's pit panel at a time on the race clock, with the lap a call made then is for. */
  readonly pitCallAt: (raceTimeInSeconds: number, callLap: number | null) => PitCallView;
  /** Makes a pit call: the race is worked out again from the lap it is for. */
  readonly onCall: (call: RaceCall) => void;
  /** Buttons that change the game are disabled while true. */
  readonly busy?: boolean;
  /** Records the race and opens its result: the only way off this screen. */
  readonly onFinish: () => void;
}

/**
 * The player's race, played on its race clock: every car in race order with its tyres, last lap,
 * interval and gap, beside a map of the circuit with a dot for each car. It starts paused on the
 * grid, at 1x; the player can play, pause and pick a speed. A tyre circle for each compound boxes
 * the player's car for it, on the lap it is on until it reaches the pit entry and on the next lap
 * after; on a lap the plan stops, the planned compound is already selected, and unselecting it
 * stays out. The player leaves only through Sim to flag or, at the flag, Race result. Both record
 * the race with the calls made, so how it was watched never changes how it ends.
 */
export function LiveRace({
  timeline,
  outline,
  playerDriverId,
  viewAt,
  pitCallAt,
  onCall,
  busy = false,
  onFinish,
}: LiveRaceProps) {
  const paths = useMemo(() => circuitPathsOf(outline), [outline]);
  /* The screen is drawn again as the player's car reaches the pit entry, where a call moves on. */
  const momentsInSeconds = useMemo(
    () =>
      [
        ...new Set([
          ...timeline.momentsInSeconds,
          ...playerPitEntriesInSeconds(timeline, paths, playerDriverId),
        ]),
      ].sort((a, b) => a - b),
    [timeline, paths, playerDriverId],
  );
  const clock = useRaceClock(momentsInSeconds, timeline.finishInSeconds);
  const view = viewAt(clock.shownTimeInSeconds, clock.started);
  const pitCall = pitCallAt(
    clock.shownTimeInSeconds,
    callLapAt(timeline, paths, playerDriverId, clock.shownTimeInSeconds),
  );
  const { callLap } = pitCall;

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
      {view.disqualifiedLine !== null && (
        <p className={styles.warning} role="status">
          {view.disqualifiedLine}
        </p>
      )}
      {callLap !== null && (
        <section className={styles.pitCall} aria-label="Pit call">
          <div className={styles.circles} role="group" aria-label="Box for">
            {pitCall.tyres.map(({ compound, letter, label, selected }) => (
              <button
                key={compound}
                type="button"
                className={`${styles.circle} ${styles[compound]}`}
                aria-label={label}
                aria-pressed={selected}
                disabled={busy}
                onClick={() => onCall({ lap: callLap, boxFor: selected ? null : compound })}
              >
                {letter}
              </button>
            ))}
          </div>
          <div>
            <p>{pitCall.callLine}</p>
            {pitCall.tyresLine !== null && <p>{pitCall.tyresLine}</p>}
            {pitCall.warningLine !== null && (
              <p className={styles.warning} role="alert">
                {pitCall.warningLine}
              </p>
            )}
          </div>
        </section>
      )}
      <div className={`${styles.race} ${screen.fill}`}>
        <div className={styles.tableColumn}>
          <Table>
            <thead>
              <tr>
                <th scope="col">Pos</th>
                <th
                  scope="col"
                  className={table.number}
                  title="Places gained from the grid so far, or lost with a minus"
                >
                  +/-
                </th>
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
                <th
                  scope="col"
                  className={table.debug}
                  title="Debug: what the last lap would have been with nobody ahead"
                >
                  Clean air
                </th>
                <th
                  scope="col"
                  className={table.debug}
                  title="Debug: the chance of passing the car ahead on the lap the car is on, if neither stops, and how its lap compares to that car's without lap noise: minus is quicker"
                >
                  Pass chance
                </th>
                <th scope="col" className={table.number} title="Behind the car ahead">
                  Interval
                </th>
                <th
                  scope="col"
                  className={table.number}
                  title="Behind the leader; for a car that broke down, the lap it broke down on; for a disqualified car, the rule it broke"
                >
                  Gap
                </th>
              </tr>
            </thead>
            <tbody>
              {view.rows.map((row) => (
                <tr key={row.driverId} className={row.isPlayer ? table.highlight : undefined}>
                  <td>{finishCell(row)}</td>
                  <td className={`${table.number} ${placesClass(row.placesGained)}`}>
                    {placesChange(row.placesGained)}
                  </td>
                  <td>{row.driverName}</td>
                  <td>{row.teamName}</td>
                  <td>{row.tyres}</td>
                  <td className={table.number}>{row.lastLap}</td>
                  <td className={table.debug}>{row.cleanAirLap}</td>
                  <td className={table.debug}>{row.passChance}</td>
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

/* The colour of a car's places gained: none while it is where it started, or has no position. */
function placesClass(placesGained: number | null): string {
  if (!placesGained) return '';
  return (placesGained > 0 ? styles.gained : styles.lost) ?? '';
}
