import { useCallback, useEffect, useRef, useState } from 'react';
import { TeamColourBar } from '../../shared/components/TeamColourBar';
import styles from './IncidentToasts.module.css';
import type { RaceIncident } from './incidents';
import type { LiveRaceRow } from './liveRaceView';
import { subscribeToEvents, type PreciseRaceTime } from './raceClock';

/** How long a toast stays up, in milliseconds of screen time, whatever the race's speed. */
export const TOAST_DURATION_IN_MILLISECONDS = 5000;
/** The most toasts up at once: a new one takes the place of the oldest. */
export const MOST_TOASTS = 3;

type ToastRow = Pick<LiveRaceRow, 'driverId' | 'driverName' | 'driverCode' | 'teamId' | 'isPlayer'>;

/**
 * A toast for each incident as the clock reaches it, the newest on top, in the map's top right
 * corner, where a single toast is clear of the track on every circuit. Toasts stay up while the race is paused, and
 * skipping ahead takes them all down without showing what it skipped.
 */
export function IncidentToasts({
  incidents,
  preciseTime,
  paused,
  rows,
}: {
  readonly incidents: readonly RaceIncident[];
  readonly preciseTime: PreciseRaceTime;
  readonly paused: boolean;
  /** Every car in the race, for its driver's code and team. */
  readonly rows: readonly ToastRow[];
}) {
  const [shownIncidents, setShownIncidents] = useState<readonly RaceIncident[]>([]);

  useEffect(
    () =>
      subscribeToEvents(
        preciseTime,
        incidents,
        (incident) => incident.timeInSeconds,
        (incident) => setShownIncidents((shown) => [incident, ...shown].slice(0, MOST_TOASTS)),
      ),
    [preciseTime, incidents],
  );
  useEffect(
    () =>
      preciseTime.subscribe((skipped) => {
        if (skipped) setShownIncidents([]);
      }),
    [preciseTime],
  );
  const takeDown = useCallback(
    (id: string) => setShownIncidents((shown) => shown.filter((incident) => incident.id !== id)),
    [],
  );

  return (
    <div className={styles.toasts} role="log" aria-label="Race incidents">
      {shownIncidents.map((incident) => (
        <IncidentToast
          key={incident.id}
          incident={incident}
          paused={paused}
          rows={rows}
          onExpire={takeDown}
        />
      ))}
    </div>
  );
}

function IncidentToast({
  incident: { id, title, lap, cars },
  paused,
  rows,
  onExpire,
}: {
  readonly incident: RaceIncident;
  readonly paused: boolean;
  readonly rows: readonly ToastRow[];
  readonly onExpire: (id: string) => void;
}) {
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

  const toastCars = cars.flatMap(({ driverId, retired }) => {
    const row = rows.find((candidate) => candidate.driverId === driverId);
    return row ? { ...row, retired } : [];
  });
  const hasRetirement = cars.some((car) => car.retired);
  const hasPlayer = toastCars.some((car) => car.isPlayer);
  return (
    <div className={`${styles.toast} ${hasPlayer ? styles.player : ''}`}>
      <div className={styles.heading}>
        <strong className={hasRetirement ? styles.retirement : styles.timeLoss}>{title}</strong>{' '}
        <span className={styles.lap}>Lap {lap}</span>
      </div>
      <div className={styles.cars}>
        {toastCars.map(({ driverId, driverName, driverCode, teamId, retired }) => (
          <span key={driverId}>
            <TeamColourBar teamId={teamId} />
            <abbr className={styles.code} title={driverName}>
              {driverCode}
            </abbr>
            {retired && <span className={styles.out}> out</span>}
          </span>
        ))}
      </div>
    </div>
  );
}
