import { TeamColourBar } from '../../shared/components/TeamColourBar';
import { finishCell, NO_VALUE } from '../../shared/format';
import { ChequeredFlagIcon } from './ChequeredFlagIcon';
import type { LiveRaceRow } from './liveRaceView';
import { StopwatchIcon } from './StopwatchIcon';
import styles from './Tower.module.css';

/* The parts of a row that the compact and full towers share. */

/** True for a car that broke down: it reads OUT and is dimmed. */
export function isRetired({ position, disqualified }: LiveRaceRow): boolean {
  return position === null && !disqualified;
}

/** Stands out the player's row and dims a car that broke down. */
export function rowClassNameOf(row: LiveRaceRow): string | undefined {
  const className = [row.isPlayer && styles.player, isRetired(row) && styles.retired]
    .filter(Boolean)
    .join(' ');
  return className || undefined;
}

export function PositionCell({ row }: { readonly row: LiveRaceRow }) {
  const retired = isRetired(row);
  return (
    <td className={styles.positionCell}>
      <span className={positionClassName(row)}>{retired ? 'OUT' : finishCell(row)}</span>
    </td>
  );
}

function positionClassName(row: LiveRaceRow): string | undefined {
  if (isRetired(row)) return styles.out;
  if (row.disqualified) return styles.disqualified;
  return row.position === 1 ? styles.leader : styles.position;
}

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
      {row.fastestLap && <StopwatchIcon />}
    </td>
  );
}

/* The arrow says which way as well as the colour, and is read out as words. */
export function Places({ placesGained }: { readonly placesGained: number | null }) {
  if (placesGained === null) return NO_VALUE;
  if (placesGained === 0) return '–';
  const places = Math.abs(placesGained);
  const gained = placesGained > 0;
  return (
    <span
      className={gained ? styles.gained : styles.lost}
      role="img"
      aria-label={`${gained ? 'Up' : 'Down'} ${places}`}
    >
      {gained ? '▲' : '▼'} {places}
    </span>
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
