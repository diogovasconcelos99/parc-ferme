import { DriverLink } from '../../shared/components/DriverLink';
import { StopwatchIcon } from '../../shared/components/StopwatchIcon';
import styles from './FastestLapLine.module.css';
import type { FastestLapView } from './raceResultView';

/** The race's fastest lap, over the result: who set it, its time and its lap. */
export function FastestLapLine({
  fastestLap: { driverId, driverName, isPlayer, lapTime, lap },
  onDriver,
}: {
  readonly fastestLap: FastestLapView;
  /** Opens a driver's profile. */
  readonly onDriver: (driverId: string) => void;
}) {
  return (
    <p className={`${styles.line} ${isPlayer ? styles.player : ''}`}>
      <StopwatchIcon />
      <span className={styles.quiet}>Fastest lap</span>{' '}
      <span>
        <DriverLink driverId={driverId} name={driverName} onDriver={onDriver} />
      </span>{' '}
      <strong className={styles.time}>{lapTime}</strong>{' '}
      <span className={styles.quiet}>Lap {lap}</span>
    </p>
  );
}
