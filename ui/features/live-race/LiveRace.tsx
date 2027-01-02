import { Activity, useMemo, useState, type ReactNode } from 'react';
import type {
  CircuitOutline,
  RaceCall,
  RestartChoice,
  Strategy,
  TyreCompound,
} from '../../../engine';
import { Screen } from '../../shared/components/Screen';
import screen from '../../shared/components/Screen.module.css';
import { CompoundBadge } from '../../shared/components/CompoundBadge';
import { StintBar } from '../../shared/components/StintBar';
import { finishCell, NO_VALUE } from '../../shared/format';
import { CircuitMap } from './circuit-map/CircuitMap';
import { pitStaysOf } from './circuit-map/carPlaces';
import { CompactTower, type TowerMode } from './timing-tower/CompactTower';
import { FastestLapLine } from './timing-tower/FastestLapLine';
import { FullTower } from './timing-tower/FullTower';
import type { PitLaneReason } from './timing-tower/towerParts';
import { useOvertakingDriverIds } from './timing-tower/overtakes';
import { PauseIcon, PlayIcon } from './PlaybackIcons';
import { circuitPathsOf } from './circuit-map/circuitPaths';
import { raceEventsOf } from './toasts/raceEvents';
import { RaceToasts } from './toasts/RaceToasts';
import { damageToAnswerAt } from './timeline/damage';
import { weatherCallAt } from './timeline/weatherCalls';
import { isSamePlan } from '../../shared/plans';
import { RestartMenu } from './restart-menu/RestartMenu';
import type { RestartMenuView } from './restart-menu/restartMenuView';
import { everyCarInAtInSeconds, type RedFlagPeriod } from './timeline/redFlagPeriods';
import { PitCallButtons } from './pit-wall/PitCallButtons';
import styles from './LiveRace.module.css';
import type { LiveRaceRow, LiveRaceView, PitCallView } from './liveRaceView';
import {
  nextCallAt,
  playerPitEntriesInSeconds,
  slowDownsInSeconds,
  type CallSlot,
} from './pit-wall/pitCalls';
import { WeatherStrip } from './weather-strip/WeatherStrip';
import type { WetTrack } from '../../shared/trackCondition';
import { PLAYBACK_SPEEDS, useRaceClock } from './timeline/raceClock';
import type { RaceTimeline } from './timeline/raceTimeline';
import type { PitPlans as PitPlansView } from './pit-wall/pitPlansView';
import { PitPlans } from './pit-wall/PitPlans';
import { Button } from '../../shared/components/Button';

const PLACE_CHANGE_STYLES = {
  worse: styles.worsePlace,
  same: undefined,
  better: styles.betterPlace,
};

const DAMAGE_STYLES = {
  none: styles.noDamage,
  damaged: styles.damaged,
  critical: styles.criticalDamage,
};

interface LiveRaceProps {
  readonly timeline: RaceTimeline;
  /** The circuit drawn beside the table, with a dot for each running car. */
  readonly outline: CircuitOutline;
  readonly playerDriverId: string;
  /** How wet the track is called wet and very wet, for the toasts. */
  readonly wetTrack: WetTrack;
  /** The race as it stands at a time on the race clock, once started or still on the grid. */
  readonly viewAt: (raceTimeInSeconds: number, started: boolean) => LiveRaceView;
  /** The player's pit panel at a time on the race clock, with the lap a call made then is for. */
  readonly pitCallAt: (
    raceTimeInSeconds: number,
    started: boolean,
    callLap: number | null,
  ) => PitCallView;
  /**
   * What boxing and staying out each leave the player with, for a call about the weather, the safety
   * car or damage, at a time on the race clock, with the compound their car boxes for as things stand, or
   * null when it stays out.
   */
  readonly pitPlansFor: (
    callSlot: CallSlot,
    situation: { readonly boxingFor: TyreCompound | null; readonly raceTimeInSeconds: number },
  ) => PitPlansView | null;
  /** Makes a pit call: the race is worked out again from the lap it is for. */
  readonly onCall: (call: RaceCall) => void;
  /**
   * What the player chooses from in a race suspension their car is in, once every car has come in.
   */
  readonly restartMenuFor: (redFlag: RedFlagPeriod) => RestartMenuView;
  /**
   * Starts the race again after a suspension: the race is worked out again from there on the
   * player's choice, or stays on their team's plan with none.
   */
  readonly onRestart: (stoppedAfterLap: number, choice: RestartChoice | null) => void;
  /** Buttons that change the game are disabled while true. */
  readonly busy?: boolean;
  /** Records the race and opens its result, from the flag: the only way off this screen. */
  readonly onFinish: () => void;
}

/**
 * The player's race, played on its race clock: a map of the circuit with a dot for each car, beside
 * a timing tower of every car in race order, with the player's pit wall across the screen under
 * both. The tower shows position, driver code, tyre and one value of the player's choosing until
 * asked for the full timing, where Debug adds the columns for balancing the game. It starts paused
 * on the grid, at 1x; the player can play, pause and pick a speed. A button for each compound boxes
 * the player's car for it, on the lap it is on until it reaches the pit entry and on the next lap
 * after, and Stay out keeps it on track: the one it is doing is already marked. When the car starts
 * a lap its team would box on for the weather, the safety car comes out, or contact does damage
 * worth boxing for, the race slows down to 1x, and until the player's car next reaches the pit
 * entry the pit wall is outlined, with boxing and staying out as two cards and the team's choice
 * marked, for the player to change or let be. Sim to flag jumps to the end of the race, still on
 * this screen. The race's fastest lap stays over the tower. Crashes, driver errors, breakdowns, new
 * fastest laps not about to be beaten, penalties, the safety car, rain starting and what the team
 * plans for it pop up as toasts over the map as they happen. Rain starting only tells: it never
 * slows the race down. A strip across the top of the pit wall has how wet the track is and, from
 * lap 1, the forecast for the whole race. The tower's header says when the safety car is out and
 * when it goes in. A red flag slows the race down to 1x too: the header says so until the restart,
 * each car's gap makes way for PIT LANE as it comes in, and no call can be made. Once the last car
 * is in, the race pauses. Plan the restart on the pit wall, or Play, then opens the restart menu in
 * place of this screen, for the player to choose their tyre and the stops left: the one decision the
 * race waits for. Restart race brings the race back, paused on the grid until the player presses Play. A player whose car is out gets
 * no menu, only the pause, and Sim to flag goes past every red flag on the team's plan. A penalty
 * still to be served is marked in the tower, and the pit wall has the place it would leave the
 * player in and counts it in what a stop costs. The player leaves only through Race result, at the
 * flag, which records the race with the calls made, so how it was watched never changes how it
 * ends.
 */
export function LiveRace({
  timeline,
  outline,
  playerDriverId,
  wetTrack,
  viewAt,
  pitCallAt,
  pitPlansFor,
  onCall,
  restartMenuFor,
  onRestart,
  busy = false,
  onFinish,
}: LiveRaceProps) {
  const paths = useMemo(() => circuitPathsOf(outline), [outline]);
  const pitStays = useMemo(() => pitStaysOf(timeline, paths), [timeline, paths]);
  /*
   * The screen is drawn again as the player's car reaches the pit entry, where a call moves on, as
   * their team asks about the weather, and as any car enters or leaves the pit lane, which the tower shows.
   */
  const momentsInSeconds = useMemo(
    () =>
      [
        ...new Set([
          ...timeline.momentsInSeconds,
          ...playerPitEntriesInSeconds(timeline, paths, playerDriverId),
          ...timeline.weatherCalls.map(({ timeInSeconds }) => timeInSeconds),
          ...pitStays.flatMap((stay) => [stay.fromInSeconds, stay.toInSeconds]),
          ...timeline.redFlagPeriods.map(everyCarInAtInSeconds),
        ]),
      ].sort((a, b) => a - b),
    [timeline, paths, playerDriverId, pitStays],
  );
  const slowDownsAtInSeconds = useMemo(
    () => slowDownsInSeconds(timeline, paths, playerDriverId),
    [timeline, paths, playerDriverId],
  );
  /*
   * With every car in, the race waits for the player to go on to the restart menu. As at the start of
   * the race, the cars then wait on the grid for them to press Play.
   */
  const pausesAtInSeconds = useMemo(
    () =>
      timeline.redFlagPeriods.flatMap((redFlag) => [
        ...(isPlayerIn(redFlag, playerDriverId) ? [everyCarInAtInSeconds(redFlag)] : []),
        redFlag.restartsAtInSeconds,
      ]),
    [timeline, playerDriverId],
  );
  const clock = useRaceClock(
    momentsInSeconds,
    timeline.finishInSeconds,
    slowDownsAtInSeconds,
    pausesAtInSeconds,
  );
  const view = viewAt(clock.shownTimeInSeconds, clock.started);
  const overtakingDriverIds = useOvertakingDriverIds(clock.preciseTime, timeline.passes);
  const raceEvents = useMemo(() => raceEventsOf(timeline, wetTrack), [timeline, wetTrack]);
  const inPitLane = new Map(
    pitStays
      .filter(
        ({ fromInSeconds, toInSeconds }) =>
          clock.shownTimeInSeconds >= fromInSeconds && clock.shownTimeInSeconds < toInSeconds,
      )
      .map(({ driverId, reason }) => [driverId, reason] as const),
  );
  const callSlot = nextCallAt(timeline, paths, playerDriverId, clock.shownTimeInSeconds);
  const pitCall = pitCallAt(clock.shownTimeInSeconds, clock.started, callSlot?.lap ?? null);
  /* The team would box for the weather, the safety car is out, or the car has just been damaged. */
  const isChoiceDue =
    callSlot !== null &&
    (callSlot.safetyCarCalledOnLap !== null ||
      damageToAnswerAt(timeline, playerDriverId, callSlot.lap, clock.shownTimeInSeconds) !==
        undefined ||
      weatherCallAt(timeline, callSlot.lap, clock.shownTimeInSeconds) !== undefined);
  const pitPlans = isChoiceDue
    ? pitPlansFor(callSlot, {
        boxingFor: pitCall.boxFor,
        raceTimeInSeconds: clock.shownTimeInSeconds,
      })
    : null;
  const call = (boxFor: TyreCompound | null) => {
    if (callSlot) onCall({ ...callSlot, boxFor });
  };
  /* The latest restart the player has chosen for, so that the race is back on the grid. */
  const [chosenRestartInSeconds, setChosenRestartInSeconds] = useState(0);
  const suspension = timeline.redFlagPeriods.find(
    (redFlag) =>
      redFlag.restartsAtInSeconds === clock.shownTimeInSeconds &&
      redFlag.restartsAtInSeconds > chosenRestartInSeconds &&
      isPlayerIn(redFlag, playerDriverId),
  );
  const isRestartPlanDue = timeline.redFlagPeriods.some(
    (redFlag) =>
      everyCarInAtInSeconds(redFlag) === clock.shownTimeInSeconds &&
      isPlayerIn(redFlag, playerDriverId),
  );
  const [fullTiming, setFullTiming] = useState(false);
  const [debug, setDebug] = useState(false);
  const [towerMode, setTowerMode] = useState<TowerMode>('interval');
  const player = view.rows.find((row) => row.isPlayer);
  const isStopped = view.redFlagLine === 'Red flag' || view.redFlagLine === 'Race suspended';
  const stripClassName = isStopped
    ? `${styles.flagOut} ${styles.redFlagOut}`
    : view.redFlagLine !== null
      ? `${styles.flagOut} ${styles.restarting}`
      : view.safetyCarLine !== null
        ? styles.flagOut
        : '';

  const restart = (
    { calledOnLap, stoppedAfterLap, restartsAtInSeconds }: RedFlagPeriod,
    plan: Strategy,
    teamPlan: Strategy,
  ) => {
    setChosenRestartInSeconds(restartsAtInSeconds);
    /* The team's plan is what the race has already. */
    const choice = isSamePlan(plan, teamPlan) ? null : { calledOnLap, stoppedAfterLap, plan };
    onRestart(stoppedAfterLap, choice);
  };

  const race = (
    <Screen
      wide
      fillsWindow
      title={view.circuitName}
      subtitle={`${view.year} · Round ${view.round} of ${view.rounds} · ${view.country}`}
      headerActions={
        <>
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
            onClick={view.finished ? onFinish : clock.skipToFinish}
            disabled={busy}
          >
            {view.finished ? 'Race result' : 'Sim to flag'}
          </Button>
        </>
      }
    >
      <div className={`${styles.race} ${screen.fill}`}>
        <div className={styles.tower}>
          <div className={styles.header}>
            <label className={`${styles.progress} ${stripClassName}`}>
              <span className={styles.brand}>
                {view.redFlagLine ?? view.safetyCarLine ?? 'Parc Fermé'}
              </span>
              <strong>{view.lapLine}</strong>
              <progress value={view.lap} max={view.laps} />
            </label>
            {fullTiming && (
              <Button
                variant="debug"
                className={styles.debugToggle}
                aria-pressed={debug}
                onClick={() => setDebug(!debug)}
              >
                Debug
              </Button>
            )}
          </div>
          <FastestLapLine fastestLap={view.fastestLap} />
          {fullTiming ? (
            <FullTower
              rows={view.rows}
              inPitLane={inPitLane}
              overtakingDriverIds={overtakingDriverIds}
              debug={debug}
            />
          ) : (
            <CompactTower
              rows={view.rows}
              inPitLane={inPitLane}
              overtakingDriverIds={overtakingDriverIds}
              mode={towerMode}
              onMode={setTowerMode}
            />
          )}
          <Button variant="action-link" onClick={() => setFullTiming(!fullTiming)}>
            {fullTiming ? 'Compact tower' : 'Full timing'}
          </Button>
        </div>
        <div className={styles.map}>
          <CircuitMap
            paths={paths}
            timeline={timeline}
            preciseTime={clock.preciseTime}
            playerDriverId={playerDriverId}
          />
          <RaceToasts
            events={raceEvents}
            preciseTime={clock.preciseTime}
            paused={!clock.playing && !view.finished}
            rows={view.rows}
            stopCosts={pitCall.stopCosts}
          />
        </div>
        <section className={styles.pitWall} aria-label="Pit wall">
          <div className={`${styles.pitWallLayout} ${isChoiceDue ? styles.awaitingChoice : ''}`}>
            <WeatherStrip weather={view.weather} />
            {player && (
              <dl className={styles.figures}>
                <Figure
                  label="Position"
                  valueClassName={styles.positionValue}
                  detail={view.placeWithPenalties?.line}
                  detailClassName={
                    view.placeWithPenalties
                      ? PLACE_CHANGE_STYLES[view.placeWithPenalties.change]
                      : undefined
                  }
                >
                  {player.position === null ? finishCell(player) : `P${player.position}`}
                </Figure>
                <Figure label="Gap ahead" valueClassName={styles.gapValue}>
                  {player.interval}
                </Figure>
                <Figure label="Tyres" valueClassName={styles.tyreValue}>
                  <Tyre row={player} />
                </Figure>
                {/* Kept at the flag, with no stop left, so the stints beside it do not move. */}
                <Figure
                  label="Est. time lost per stop"
                  valueClassName={`${styles.stopValue} ${pitCall.isStopCheaper ? styles.cheaperStop : ''}`}
                  detail={pitCall.stopCostIncludes}
                >
                  {pitCall.stopCost ?? NO_VALUE}
                  {pitCall.stopCostNote !== null && (
                    <span className={styles.valueNote}> {pitCall.stopCostNote}</span>
                  )}
                </Figure>
                <Figure
                  label="Est. damage loss per lap"
                  valueClassName={`${styles.damageValue} ${view.damage ? DAMAGE_STYLES[view.damage.severity] : ''}`}
                >
                  {view.damage?.lossPerLap ?? NO_VALUE}
                  {view.damage && view.damage.kinds !== null && (
                    <span className={styles.valueNote}> {view.damage.kinds}</span>
                  )}
                </Figure>
              </dl>
            )}
            {view.playerStints && (
              <div className={`${styles.stints} ${pitPlans ? styles.besideChoice : ''}`}>
                <StintBar stints={view.playerStints} />
                {view.planLine !== null && <p>{view.planLine}</p>}
              </div>
            )}
            {/* Always here, at one height, so a call or a warning never resizes the map. */}
            <div className={`${styles.callSlot} ${pitPlans ? styles.choice : ''}`}>
              {pitPlans && (
                <section className={styles.pitPlans} aria-label="Pit call">
                  <PitPlans plans={pitPlans} call={pitCall} disabled={busy} onCall={call} />
                </section>
              )}
              {callSlot !== null && !pitPlans && (
                <section className={styles.pitCall} aria-label="Pit call">
                  <PitCallButtons call={pitCall} disabled={busy} onCall={call} />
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
              {isRestartPlanDue && (
                <div className={styles.restartPlanDue}>
                  <div>
                    <p>
                      <strong>Every car is in the pit lane.</strong>
                    </p>
                    <p>Choose your tyres and the stops left.</p>
                  </div>
                  {/* The restart is a moment away on the clock, and the menu opens there. */}
                  <Button variant="primary" disabled={busy} onClick={clock.play}>
                    Plan the restart
                  </Button>
                </div>
              )}
              {isStopped && !isRestartPlanDue && player && player.position !== null && (
                <div>
                  <p>
                    <strong>Red flag: no stops until the restart.</strong>
                  </p>
                  <p>New tyres are free while the race is suspended.</p>
                  <p>{carsInLine(view.rows, inPitLane)}</p>
                </div>
              )}
              {view.disqualifiedLine !== null && (
                <p className={styles.warning} role="status">
                  {view.disqualifiedLine}
                </p>
              )}
              {view.penaltiesLine !== null && (
                <p role="status">
                  <strong>{view.penaltiesLine}</strong>
                </p>
              )}
            </div>
          </div>
        </section>
      </div>
    </Screen>
  );
  const menu = suspension && restartMenuFor(suspension);

  /* Under the menu the race keeps its place, its toasts and how the tower is set. */
  return (
    <>
      <Activity mode={menu ? 'hidden' : 'visible'}>{race}</Activity>
      {suspension && menu && (
        <RestartMenu
          key={suspension.restartsAtInSeconds}
          view={menu}
          busy={busy}
          onRestart={(plan) => restart(suspension, plan, menu.teamPlan)}
        />
      )}
    </>
  );
}

/* Whether the player's car came in for a red flag, rather than being out of the race by then. */
function isPlayerIn({ arrivalTimesInSeconds }: RedFlagPeriod, playerDriverId: string): boolean {
  return arrivalTimesInSeconds[playerDriverId] !== undefined;
}

/* "5 of 19 cars in the pit lane.", of the cars still running. */
function carsInLine(
  rows: readonly LiveRaceRow[],
  inPitLane: ReadonlyMap<string, PitLaneReason>,
): string {
  const running = rows.filter(({ position }) => position !== null);
  const carsIn = running.filter(({ driverId }) => inPitLane.has(driverId)).length;
  return `${carsIn} of ${running.length} cars in the pit lane.`;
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
  detail,
  detailClassName,
  children,
}: {
  readonly label: string;
  /** Holds room for the widest value, so that a change of value moves nothing beside it. */
  readonly valueClassName?: string | undefined;
  /** A line under the value, whose room is held when there is none. */
  readonly detail?: string | null | undefined;
  readonly detailClassName?: string | undefined;
  readonly children: ReactNode;
}) {
  return (
    <div>
      <dt>{label}</dt>
      <dd className={valueClassName}>{children}</dd>
      {detail && <dd className={`${styles.figureDetail} ${detailClassName ?? ''}`}>{detail}</dd>}
    </div>
  );
}
