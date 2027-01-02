import type { ReactNode } from 'react';
import { StopwatchIcon } from '../../../shared/components/StopwatchIcon';
import { TeamColourBar } from '../../../shared/components/TeamColourBar';
import { finishCell } from '../../../shared/format';
import { ChequeredFlagIcon } from './ChequeredFlagIcon';
import type { LiveRaceRow } from '../liveRaceView';
import { penaltyMark } from '../timeline/penalties';
import styles from './Tower.module.css';

/* The parts of a row that the compact and full towers share. */

/** True for a car that retired: it reads OUT and is dimmed. */
function isRetired({ position, disqualified }: LiveRaceRow): boolean {
  return position === null && !disqualified;
}

/** Stands out the player's row, dims a car that retired and flashes one that has overtaken. */
export function rowClassNameOf(row: LiveRaceRow, overtaking = false): string | undefined {
  const className = [
    row.isPlayer && styles.player,
    isRetired(row) && styles.retired,
    overtaking && styles.overtaking,
  ]
    .filter(Boolean)
    .join(' ');
  return className || undefined;
}

export function PositionCell({
  row,
  overtaking = false,
}: {
  readonly row: LiveRaceRow;
  readonly overtaking?: boolean;
}) {
  return (
    <td className={styles.positionCell}>
      {overtaking && (
        <span className={styles.overtakeArrow} role="img" aria-label="Overtook">
          ▲
        </span>
      )}
      {isRetired(row) ? 'OUT' : finishCell(row)}
    </td>
  );
}

/** Team, code and one mark: the penalty a car has still to serve comes before the fastest lap. */
export function DriverCell({
  row,
  className,
}: {
  readonly row: LiveRaceRow;
  readonly className?: string | undefined;
}) {
  return (
    <td className={className}>
      <TeamColourBar teamId={row.teamId} />
      <abbr className={styles.code} title={row.driverName}>
        {row.driverCode}
      </abbr>
      {row.penaltyInSeconds > 0 ? (
        <span className={styles.penalty} title={`${row.penaltyInSeconds} s penalty still to serve`}>
          {penaltyMark(row.penaltyInSeconds)}
        </span>
      ) : (
        row.fastestLap && <StopwatchIcon />
      )}
    </td>
  );
}

export function FlagCell({ row }: { readonly row: LiveRaceRow }) {
  return <td className={styles.flagCell}>{row.tookFlag && <ChequeredFlagIcon />}</td>;
}

/** Why a car is in the pit lane: to stop, or as a red flag has stopped the race. */
export type PitLaneReason = 'stop' | 'red-flag';

/**
 * What takes the place of a car's gap while it is in the pit lane, IN BOX or PIT LANE. Null for one on
 * track, or out of the race.
 */
export function pitLaneMark(row: LiveRaceRow, reason: PitLaneReason | undefined): ReactNode {
  if (!reason || row.position === null || row.tookFlag) return null;
  return reason === 'stop' ? (
    <span className={styles.inBox}>IN BOX</span>
  ) : (
    <span className={styles.inPitLane}>PIT LANE</span>
  );
}

/** A gap for a column that is all seconds, so the unit is left off. */
export function withoutUnit(gap: string): string {
  return gap.replace(/ s$/, '');
}
