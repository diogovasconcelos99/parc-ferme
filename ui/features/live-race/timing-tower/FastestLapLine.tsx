import { StopwatchIcon } from '../../../shared/components/StopwatchIcon';
import { TeamColourBar } from '../../../shared/components/TeamColourBar';
import styles from './FastestLapLine.module.css';
import type { FastestLapView } from '../liveRaceView';

/**
 * The race's fastest lap so far, over the timing tower: who set it, its time and its lap. It keeps
 * its place before the first lap is complete, so the tower under it never moves.
 */
export function FastestLapLine({ fastestLap }: { readonly fastestLap: FastestLapView | null }) {
  return (
    <div className={`${styles.line} ${fastestLap?.isPlayer ? styles.player : ''}`}>
      <p className={styles.content}>
        <StopwatchIcon />
        {fastestLap ? (
          <>
            <span>
              <TeamColourBar teamId={fastestLap.teamId} />
              <abbr className={styles.code} title={fastestLap.driverName}>
                {fastestLap.driverCode}
              </abbr>
            </span>{' '}
            <strong className={styles.time}>{fastestLap.lapTime}</strong>{' '}
            <span className={styles.lap}>Lap {fastestLap.lap}</span>
          </>
        ) : (
          <span className={styles.lap}>No lap set yet</span>
        )}
      </p>
    </div>
  );
}
