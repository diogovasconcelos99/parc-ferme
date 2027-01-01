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

export function InBox() {
  return <span className={styles.inBox}>IN BOX</span>;
}

/** True where the gap makes way for IN BOX: a car still racing, in the pit lane. */
export function showsInBox(row: LiveRaceRow, inBox: boolean): boolean {
  return inBox && row.position !== null && !row.tookFlag;
}

/** A gap for a column that is all seconds, so the unit is left off. */
export function withoutUnit(gap: string): string {
  return gap.replace(/ s$/, '');
}
