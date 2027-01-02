import { useCallback, useEffect, useRef, useState, type ReactNode } from 'react';
import { TeamColourBar } from '../../../shared/components/TeamColourBar';
import { decimal, lapTime, percent } from '../../../shared/format';
import type { LappedByLeaderEvent } from '../timeline/blueFlags';
import type { FastestLap } from '../timeline/fastestLaps';
import type { RaceIncident } from './incidents';
import type { LiveRaceRow, StopCosts } from '../liveRaceView';
import type { PenaltyEvent } from '../timeline/penalties';
import { subscribeToEvents, type PreciseRaceTime } from '../timeline/raceClock';
import type { RaceEvent, RedFlagEvent, SafetyCarEvent } from './raceEvents';
import type { RainEvent } from '../timeline/rain';
import type { TeamMessage } from '../timeline/weatherCalls';
import { TRACK_CONDITION_NAMES } from '../../../shared/trackCondition';
import styles from './RaceToasts.module.css';

/** How long a toast stays up, in milliseconds of screen time, whatever the race's speed. */
export const TOAST_DURATION_IN_MILLISECONDS = 5000;
/** The most toasts up at once: a new one takes the place of the oldest. */
export const MOST_TOASTS = 3;

type ToastRow = Pick<LiveRaceRow, 'driverId' | 'driverName' | 'driverCode' | 'teamId' | 'isPlayer'>;

/**
 * A toast for each event as the clock reaches it, the newest on top, in the map's top right corner,
 * where a single toast is clear of the track on every circuit. A new fastest lap takes down the
 * toast of the one it beat. Toasts stay up while the race is paused, and skipping ahead takes them
 * all down without showing what it skipped.
 */
export function RaceToasts({
  events,
  preciseTime,
  paused,
  rows,
  stopCosts,
}: {
  readonly events: readonly RaceEvent[];
  readonly preciseTime: PreciseRaceTime;
  readonly paused: boolean;
  /** Every car in the race, for its driver's code and team. */
  readonly rows: readonly ToastRow[];
  readonly stopCosts: StopCosts;
}) {
  const [shownEvents, setShownEvents] = useState<readonly RaceEvent[]>([]);

  useEffect(
    () =>
      subscribeToEvents(
        preciseTime,
        events,
        (event) => event.timeInSeconds,
        (event) => setShownEvents((shown) => withNewest(shown, event)),
      ),
    [preciseTime, events],
  );
  useEffect(
    () =>
      preciseTime.subscribe((skipped) => {
        if (skipped) setShownEvents([]);
      }),
    [preciseTime],
  );
  const takeDown = useCallback(
    (id: string) => setShownEvents((shown) => shown.filter((event) => event.id !== id)),
    [],
  );

  return (
    <div className={styles.toasts} role="log" aria-label="Race events">
      {shownEvents.map((event) => (
        <RaceToast
          key={event.id}
          event={event}
          paused={paused}
          rows={rows}
          stopCosts={stopCosts}
          onExpire={takeDown}
        />
      ))}
    </div>
  );
}

/* The toasts up once `event` has its own: a fastest lap leaves no other fastest lap up. */
function withNewest(shown: readonly RaceEvent[], event: RaceEvent): readonly RaceEvent[] {
  const kept = isFastestLap(event) ? shown.filter((other) => !isFastestLap(other)) : shown;
  return [event, ...kept].slice(0, MOST_TOASTS);
}

function isFastestLap(event: RaceEvent): event is FastestLap {
  return 'lapTimeInMilliseconds' in event;
}

function RaceToast({
  event,
  paused,
  rows,
  stopCosts,
  onExpire,
}: {
  readonly event: RaceEvent;
  readonly paused: boolean;
  readonly rows: readonly ToastRow[];
  readonly stopCosts: StopCosts;
  readonly onExpire: (id: string) => void;
}) {
  const { id } = event;
  const remainingInMilliseconds = useRef(TOAST_DURATION_IN_MILLISECONDS);
  useEffect(() => {
    if (paused) return;
    const resumedAt = performance.now();
    const timer = setTimeout(() => onExpire(id), remainingInMilliseconds.current);
    return () => {
      clearTimeout(timer);
      remainingInMilliseconds.current -= performance.now() - resumedAt;
    };
  }, [id, paused, onExpire]);

  if ('safetyCar' in event) return <SafetyCarToast event={event} stopCosts={stopCosts} />;
  if ('redFlag' in event) return <RedFlagToast event={event} />;
  if ('rainsUntilLap' in event) return <RainToast rain={event} />;
  if ('message' in event) return <TeamMessageToast teamMessage={event} />;
  if ('penaltyInSeconds' in event) return <PenaltyToast penalty={event} rows={rows} />;
  if ('lappedDriverId' in event) return <LappedToast lapping={event} rows={rows} />;
  return isFastestLap(event) ? (
    <FastestLapToast fastestLap={event} rows={rows} />
  ) : (
    <IncidentToast incident={event} rows={rows} />
  );
}

/* It does not say what brought it out: that has a toast of its own, right under this one. */
function SafetyCarToast({
  event: { safetyCar, lap },
  stopCosts,
}: {
  readonly event: SafetyCarEvent;
  readonly stopCosts: StopCosts;
}) {
  return safetyCar === 'called' ? (
    <Toast title="Safety car" titleClassName={styles.safetyCar} lap={lap}>
      Boxing now costs {stopCosts.behindSafetyCar}
    </Toast>
  ) : (
    <Toast title="Green flag" titleClassName={styles.greenFlag} lap={lap}>
      Boxing costs {stopCosts.racing} again
    </Toast>
  );
}

/* Like the safety car's, it leaves what brought it out to the toast under it. */
function RedFlagToast({ event: { redFlag, lap, lapsLeft } }: { readonly event: RedFlagEvent }) {
  return redFlag === 'called' ? (
    <Toast title="Red flag" titleClassName={styles.redFlag} lap={lap}>
      <span className={styles.sentences}>
        The race stops at the end of this lap. New tyres are free until the restart.
      </span>
    </Toast>
  ) : (
    <Toast title="Restart" titleClassName={styles.greenFlag} lap={lap}>
      Standing start, {lapsLeft} {lapsLeft === 1 ? 'lap' : 'laps'} left
    </Toast>
  );
}

/* "Until lap 30, 85% strength. Track wet from lap 19, very wet from lap 24." */
function RainToast({
  rain: { rainsUntilLap, strength, wetFrom, staysDamp, lap },
}: {
  readonly rain: RainEvent;
}) {
  const track = wetFrom
    .map(({ condition, lap: fromLap }) => {
      return `${TRACK_CONDITION_NAMES[condition].toLowerCase()} from lap ${fromLap}`;
    })
    .join(', ');
  return (
    <Toast title="Rain" titleClassName={styles.rain} lap={lap}>
      <span className={styles.sentences}>
        {rainsUntilLap === null ? 'To the flag' : `Until lap ${rainsUntilLap}`}
        {`, ${percent(strength)} strength.`}
        {track !== '' && ` Track ${track}.`}
        {staysDamp && ' The track gets no more than damp.'}
      </span>
    </Toast>
  );
}

/* "Box for the rain?": "Your team wants Intermediate. Track wet from lap 14." */
function TeamMessageToast({
  teamMessage: { title, message, lap },
}: {
  readonly teamMessage: TeamMessage;
}) {
  return (
    <Toast title={title} titleClassName={styles.rain} lap={lap}>
      <span className={styles.sentences}>{message}</span>
    </Toast>
  );
}

function FastestLapToast({
  fastestLap: { driverId, lap, lapTimeInMilliseconds },
  rows,
}: {
  readonly fastestLap: FastestLap;
  readonly rows: readonly ToastRow[];
}) {
  const row = rows.find((candidate) => candidate.driverId === driverId);
  return (
    <Toast
      title="Fastest lap"
      titleClassName={styles.fastestLap}
      lap={lap}
      hasPlayer={row?.isPlayer ?? false}
    >
      {row && <ToastCar row={row} />}
      <span className={styles.lapTime}>{lapTime(lapTimeInMilliseconds / 1000)}</span>
    </Toast>
  );
}

/* It names the other driver, as the contact may have been most of a lap ago. */
function PenaltyToast({
  penalty: { driverId, otherDriverId, penaltyInSeconds, lap },
  rows,
}: {
  readonly penalty: PenaltyEvent;
  readonly rows: readonly ToastRow[];
}) {
  const row = rows.find((candidate) => candidate.driverId === driverId);
  const other = rows.find((candidate) => candidate.driverId === otherDriverId);
  return (
    <Toast
      title={`${penaltyInSeconds} s penalty`}
      titleClassName={styles.penalty}
      lap={lap}
      hasPlayer={row?.isPlayer ?? false}
    >
      {row && <ToastCar row={row} />}
      <span className={styles.reason}>
        {other ? `for contact with ${other.driverCode}` : 'for contact'}
      </span>
    </Toast>
  );
}

/* "STR lapped by NOR": the driver being lapped comes first. */
function LappedToast({
  lapping: { lappedDriverId, lappingDriverId, lap },
  rows,
}: {
  readonly lapping: LappedByLeaderEvent;
  readonly rows: readonly ToastRow[];
}) {
  const lapped = rows.find(({ driverId }) => driverId === lappedDriverId);
  const lapping = rows.find(({ driverId }) => driverId === lappingDriverId);
  return (
    <Toast
      title="Blue flag"
      titleClassName={styles.blueFlag}
      lap={lap}
      hasPlayer={Boolean(lapped?.isPlayer || lapping?.isPlayer)}
    >
      {lapped && <ToastCar row={lapped} />}
      <span className={styles.reason}>lapped by</span>
      {lapping && <ToastCar row={lapping} />}
    </Toast>
  );
}

function IncidentToast({
  incident: { title, lap, cars },
  rows,
}: {
  readonly incident: RaceIncident;
  readonly rows: readonly ToastRow[];
}) {
  const toastCars = cars.flatMap(({ driverId, ...harm }) => {
    const row = rows.find((candidate) => candidate.driverId === driverId);
    return row ? { row, ...harm } : [];
  });
  return (
    <Toast
      title={title}
      titleClassName={cars.some((car) => car.retired) ? styles.retirement : styles.timeLoss}
      lap={lap}
      hasPlayer={toastCars.some(({ row }) => row.isPlayer)}
    >
      {toastCars.map(({ row, ...harm }) => (
        <ToastCar key={row.driverId} row={row} {...harm} />
      ))}
    </Toast>
  );
}

function Toast({
  title,
  titleClassName,
  lap,
  hasPlayer = false,
  children,
}: {
  readonly title: string;
  readonly titleClassName: string | undefined;
  readonly lap: number;
  /** The player's own car is in it, which outlines it. */
  readonly hasPlayer?: boolean;
  readonly children: ReactNode;
}) {
  return (
    <div className={`${styles.toast} ${hasPlayer ? styles.player : ''}`}>
      <div className={styles.heading}>
        <strong className={titleClassName}>{title}</strong>{' '}
        <span className={styles.lap}>Lap {lap}</span>
      </div>
      <div className={styles.cars}>{children}</div>
    </div>
  );
}

function ToastCar({
  row: { driverName, driverCode, teamId },
  retired = false,
  damage = null,
  lostTimeInSeconds = null,
}: {
  readonly row: ToastRow;
  readonly retired?: boolean;
  /** What of the car is damaged, such as "front wing". */
  readonly damage?: string | null;
  readonly lostTimeInSeconds?: number | null;
}) {
  return (
    <span className={styles.car}>
      <TeamColourBar teamId={teamId} />
      <abbr className={styles.code} title={driverName}>
        {driverCode}
      </abbr>
      {retired && <span className={styles.out}> out</span>}
      {damage !== null && <span className={styles.damage}> {damage}</span>}
      {lostTimeInSeconds !== null && (
        <>
          {damage !== null && ','}{' '}
          <span className={styles.lostTime}>lost {decimal(lostTimeInSeconds)} s</span>
        </>
      )}
    </span>
  );
}
