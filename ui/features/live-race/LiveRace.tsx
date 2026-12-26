import { useMemo, useState, type ReactNode } from 'react';
import type { CircuitOutline, RaceCall } from '../../../engine';
import { Screen } from '../../shared/components/Screen';
import screen from '../../shared/components/Screen.module.css';
import { Table } from '../../shared/components/Table';
import { TeamColourBar } from '../../shared/components/TeamColourBar';
import { CompoundBadge } from '../../shared/components/CompoundBadge';
import { StintBar } from '../../shared/components/StintBar';
import { StintList } from '../../shared/components/StintList';
import { finishCell, placesChange } from '../../shared/format';
import { CircuitMap } from './CircuitMap';
import { PauseIcon, PlayIcon } from './PlaybackIcons';
import { circuitPathsOf } from './circuitPaths';
import { PitCallButtons } from './PitCallButtons';
import styles from './LiveRace.module.css';
import type { LiveRaceRow, LiveRaceView, PitCallView } from './liveRaceView';
import { callLapAt, playerPitEntriesInSeconds } from './pitCalls';
import { PLAYBACK_SPEEDS, useRaceClock } from './raceClock';
import type { RaceTimeline } from './raceTimeline';
import type { SectorCell } from './sectorCells';
import { Button } from '../../shared/components/Button';
import {
  DebugCell,
  DebugHeader,
  NumberCell,
  NumberHeader,
  TableRow,
} from '../../shared/components/TableCells';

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
 * The player's race, played on its race clock: a map of the circuit with a dot for each car, beside
 * a timing tower of every car in race order, with the player's pit wall across the screen under
 * both. The tower shows position, places gained, driver, tyre and interval until asked for all its columns, debug
 * ones included. It starts paused on the grid, at 1x; the player can play, pause and pick a speed.
 * A button for each compound boxes the player's car for it, on the lap it is on until it reaches
 * the pit entry and on the next lap after; on a lap the plan stops, the planned compound is already
 * selected, and Cancel stop stays out. The player leaves only through Sim to flag or, at the flag, Race result. Both record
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
  const [allColumns, setAllColumns] = useState(false);
  const player = view.rows.find((row) => row.isPlayer);

  return (
    <Screen
      wide
      fillsWindow
      title={view.circuitName}
      subtitle={`${view.year} · Round ${view.round} of ${view.rounds} · ${view.country}`}
      headerActions={
        <>
          <label className={styles.progress}>
            <strong>{view.lapLine}</strong>
            <progress value={view.lap} max={view.laps} />
          </label>
          {!view.finished && (
            <div className={styles.controls} role="toolbar" aria-label="Playback">
              <Button
                variant="primary"
                className={styles.playPause}
                aria-label={clock.playing ? 'Pause' : 'Play'}
                title={clock.playing ? 'Pause' : 'Play'}
                onClick={clock.playing ? clock.pause : clock.play}
              >
                {clock.playing ? <PauseIcon /> : <PlayIcon />}
              </Button>
              <div className={styles.speeds}>
                {PLAYBACK_SPEEDS.map((speed) => (
                  <Button
                    key={speed}
                    aria-pressed={clock.speed === speed}
                    disabled={clock.speed === speed}
                    onClick={() => clock.chooseSpeed(speed)}
                  >
                    {speed}x
                  </Button>
                ))}
              </div>
            </div>
          )}
          <Button
            variant={view.finished ? 'primary' : 'secondary'}
            onClick={onFinish}
            disabled={busy}
          >
            {view.finished ? 'Race result' : 'Sim to flag'}
          </Button>
        </>
      }
    >
      <div className={`${styles.race} ${screen.fill}`}>
        <div className={styles.tower}>
          <div className={`${styles.tableColumn} ${allColumns ? styles.fixedColumns : ''}`}>
            {allColumns ? <FullTable rows={view.rows} /> : <CompactTable rows={view.rows} />}
          </div>
          <Button variant="action-link" onClick={() => setAllColumns(!allColumns)}>
            {allColumns ? 'Fewer columns' : 'All columns and debug'}
          </Button>
        </div>
        <div className={styles.map}>
          <CircuitMap
            paths={paths}
            timeline={timeline}
            preciseTime={clock.preciseTime}
            playerDriverId={playerDriverId}
          />
        </div>
        <section className={styles.pitWall} aria-label="Pit wall">
          <div className={styles.pitWallLayout}>
            {player && (
              <dl className={styles.figures}>
                <Figure label="Position" valueClassName={styles.positionValue}>
                  {player.position === null ? finishCell(player) : `P${player.position}`}
                </Figure>
                <Figure label="Gap ahead" valueClassName={styles.gapValue}>
                  {player.interval}
                </Figure>
                <Figure label="Tyres" valueClassName={styles.tyreValue}>
                  <Tyre row={player} />
                </Figure>
                {/* Kept at the flag, with no stop left, so the stints beside it do not move. */}
                <Figure label="Est. time lost per stop">{view.stopCost ?? '-'}</Figure>
              </dl>
            )}
            {view.playerStints && (
              <div className={styles.stints}>
                <StintBar stints={view.playerStints} />
                {view.planLine !== null && <p>{view.planLine}</p>}
              </div>
            )}
            {/* Always here, at one height, so a call or a warning never resizes the map. */}
            <div className={styles.callSlot}>
              {callLap !== null && (
                <section className={styles.pitCall} aria-label="Pit call">
                  <PitCallButtons
                    heading={pitCall.heading ?? ''}
                    tyres={pitCall.tyres}
                    disabled={busy}
                    onCall={(boxFor) => onCall({ lap: callLap, boxFor })}
                  />
                  <div>
                    <p>
                      <strong>{pitCall.callLine}</strong>
                    </p>
                    {/* A warning takes the tyres' line. */}
                    {pitCall.warningLine !== null ? (
                      <p className={styles.warning} role="alert">
                        {pitCall.warningLine}
                      </p>
                    ) : (
                      pitCall.tyresLine !== null && <p>{pitCall.tyresLine}</p>
                    )}
                  </div>
                </section>
              )}
              {view.disqualifiedLine !== null && (
                <p className={styles.warning} role="status">
                  {view.disqualifiedLine}
                </p>
              )}
            </div>
          </div>
        </section>
      </div>
    </Screen>
  );
}

/* The tower as it opens: who is where, what they have gained, on what, and how far behind the car ahead. */
function CompactTable({ rows }: { readonly rows: readonly LiveRaceRow[] }) {
  return (
    <Table>
      <thead>
        <tr>
          <NumberHeader className={styles.positionColumn}>Pos</NumberHeader>
          <PlacesHeader />
          <th scope="col">Driver</th>
          <th scope="col" className={styles.tyreColumn}>
            Tyre
          </th>
          <NumberHeader className={styles.gapColumn} title="Behind the car ahead">
            Int.
          </NumberHeader>
        </tr>
      </thead>
      <tbody>
        {rows.map((row) => (
          <TableRow key={row.driverId} highlighted={row.isPlayer}>
            <NumberCell>{finishCell(row)}</NumberCell>
            <PlacesCell placesGained={row.placesGained} />
            <td>
              <TeamColourBar teamId={row.teamId} />
              {row.driverName}
            </td>
            <td>
              <Tyre row={row} />
            </td>
            {/* A car out of the order says why in its place. */}
            <NumberCell>{row.position === null ? row.gap : row.interval}</NumberCell>
          </TableRow>
        ))}
      </tbody>
    </Table>
  );
}

function FullTable({ rows }: { readonly rows: readonly LiveRaceRow[] }) {
  return (
    <Table variant="dense">
      <thead>
        <tr>
          <NumberHeader className={styles.positionColumn}>Pos</NumberHeader>
          <PlacesHeader />
          <th scope="col" className={styles.driverColumn}>
            Driver
          </th>
          <th scope="col" className={styles.teamColumn}>
            Team
          </th>
          <th
            scope="col"
            className={styles.tyreHistoryColumn}
            title="The last sets of tyres: each one's compound and the laps completed on it"
          >
            Tyres
          </th>
          {SECTOR_LABELS.map((label) => (
            <NumberHeader
              key={label}
              className={styles.sectorColumn}
              title="Purple: best of the race. Green: the driver's best. Yellow: neither."
            >
              {label}
            </NumberHeader>
          ))}
          <NumberHeader
            className={styles.lapTimeColumn}
            title="The car's time over the last lap it completed, a stop's whole pit loss included"
          >
            Last lap
          </NumberHeader>
          <DebugHeader
            className={styles.lapTimeColumn}
            title="Debug: what the last lap would have been with nobody ahead"
          >
            Clean air
          </DebugHeader>
          <DebugHeader
            className={styles.passChanceColumn}
            title="Debug: the chance of passing the car ahead on the lap the car is on, if neither stops, and how its lap compares to that car's without lap noise: minus is quicker"
          >
            Pass chance
          </DebugHeader>
          <NumberHeader className={styles.gapColumn} title="Behind the car ahead">
            Interval
          </NumberHeader>
          <NumberHeader
            className={styles.gapColumn}
            title="Behind the leader; for a car that broke down, the lap it broke down on; for a disqualified car, the rule it broke"
          >
            Gap
          </NumberHeader>
        </tr>
      </thead>
      <tbody>
        {rows.map((row) => (
          <TableRow key={row.driverId} highlighted={row.isPlayer}>
            <NumberCell>{finishCell(row)}</NumberCell>
            <PlacesCell placesGained={row.placesGained} />
            <td title={row.driverName}>
              <TeamColourBar teamId={row.teamId} />
              {row.driverName}
            </td>
            <td title={row.teamName}>{row.teamName}</td>
            <td>
              <StintList stints={row.stints} latestShown={TYRE_SETS_SHOWN} />
            </td>
            {SECTOR_LABELS.map((label, sector) => (
              <SectorTimeCell key={label} cell={row.sectors[sector]} />
            ))}
            <NumberCell>{row.lastLap}</NumberCell>
            <DebugCell>{row.cleanAirLap}</DebugCell>
            <DebugCell>{row.passChance}</DebugCell>
            <NumberCell>{row.interval}</NumberCell>
            <NumberCell>{row.gap}</NumberCell>
          </TableRow>
        ))}
      </tbody>
    </Table>
  );
}

const SECTOR_LABELS = ['S1', 'S2', 'S3'];

/* A sector time in its colour, with the meaning on hover so it does not hang on the colour alone. */
function SectorTimeCell({ cell }: { readonly cell: SectorCell | undefined }) {
  const mark = cell?.mark ? SECTOR_MARKS[cell.mark] : null;
  return (
    <NumberCell className={mark?.className ?? ''}>
      <span title={mark?.meaning}>{cell?.time}</span>
    </NumberCell>
  );
}

const SECTOR_MARKS = {
  'race-best': { className: styles.raceBest, meaning: 'Best of the race' },
  'personal-best': { className: styles.personalBest, meaning: "Driver's best" },
  neutral: { className: styles.neutralSector, meaning: 'No best' },
};

/* The sets the tower has room for. A car that has used more shows the latest, the full list on hover. */
const TYRE_SETS_SHOWN = 3;

/* The places gained column, the same in both towers. */
function PlacesHeader() {
  return (
    <NumberHeader
      className={styles.placesColumn}
      title="Places gained from the grid so far, or lost with a minus"
    >
      +/-
    </NumberHeader>
  );
}

function PlacesCell({ placesGained }: { readonly placesGained: number | null }) {
  return (
    <NumberCell className={placesClass(placesGained)}>{placesChange(placesGained)}</NumberCell>
  );
}

/* A car's current set: the compound's letter ringed in its colour, then the laps on it. */
function Tyre({ row: { compound, tyreAge } }: { readonly row: LiveRaceRow }) {
  if (!compound) return '-';
  return (
    <span className={styles.tyre}>
      <CompoundBadge compound={compound} /> {tyreAge}
    </span>
  );
}

function Figure({
  label,
  valueClassName,
  children,
}: {
  readonly label: string;
  /** Holds room for the widest value, so that a change of value moves nothing beside it. */
  readonly valueClassName?: string | undefined;
  readonly children: ReactNode;
}) {
  return (
    <div>
      <dt>{label}</dt>
      <dd className={valueClassName}>{children}</dd>
    </div>
  );
}

/* The colour of a car's places gained: none while it is where it started, or has no position. */
function placesClass(placesGained: number | null): string {
  if (!placesGained) return '';
  return (placesGained > 0 ? styles.gained : styles.lost) ?? '';
}
