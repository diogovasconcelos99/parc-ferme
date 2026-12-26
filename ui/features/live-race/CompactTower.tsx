import { CompoundBadge } from '../../shared/components/CompoundBadge';
import { TeamColourBar } from '../../shared/components/TeamColourBar';
import { Button } from '../../shared/components/Button';
import { finishCell } from '../../shared/format';
import { ChequeredFlagIcon } from './ChequeredFlagIcon';
import styles from './CompactTower.module.css';
import type { LiveRaceRow } from './liveRaceView';
import { StopwatchIcon } from './StopwatchIcon';

/** What the tower's one value column shows. */
export type TowerMode = 'interval' | 'gap' | 'places' | 'tyres';

const MODES: readonly { readonly mode: TowerMode; readonly label: string }[] = [
  { mode: 'interval', label: 'Interval' },
  { mode: 'gap', label: 'Gap' },
  { mode: 'places', label: '+/-' },
  { mode: 'tyres', label: 'Tyres' },
];

interface CompactTowerProps {
  readonly rows: readonly LiveRaceRow[];
  /** The cars in the pit lane now. */
  readonly inBoxDriverIds: ReadonlySet<string>;
  readonly mode: TowerMode;
  readonly onMode: (mode: TowerMode) => void;
}

/**
 * The tower as it opens, after a broadcast's: position, team, driver code and tyre, with one value
 * column that the buttons above it switch.
 */
export function CompactTower({ rows, inBoxDriverIds, mode, onMode }: CompactTowerProps) {
  const modeLabel = MODES.find((option) => option.mode === mode)?.label;
  return (
    <div className={styles.tower}>
      <div className={styles.modes} role="group" aria-label="Tower shows">
        {MODES.map((option) => (
          <Button
            key={option.mode}
            aria-pressed={mode === option.mode}
            onClick={() => onMode(option.mode)}
          >
            {option.label}
          </Button>
        ))}
      </div>
      <div className={styles.scroll}>
        <table className={styles.table} aria-label="Timing tower">
          <thead className={styles.hiddenHeader}>
            <tr>
              <th scope="col">Pos</th>
              <th scope="col">Driver</th>
              <th scope="col">{modeLabel}</th>
              <th scope="col">Tyre</th>
              <th scope="col">Finish</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((row) => (
              <TowerRow
                key={row.driverId}
                row={row}
                inBox={inBoxDriverIds.has(row.driverId)}
                mode={mode}
              />
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}

function TowerRow({
  row,
  inBox,
  mode,
}: {
  readonly row: LiveRaceRow;
  readonly inBox: boolean;
  readonly mode: TowerMode;
}) {
  const retired = row.position === null && !row.disqualified;
  const rowClassName = [row.isPlayer && styles.player, retired && styles.retired]
    .filter(Boolean)
    .join(' ');
  return (
    <tr className={rowClassName || undefined}>
      <td className={styles.positionCell}>
        <span
          className={
            retired
              ? styles.out
              : row.disqualified
                ? styles.disqualified
                : row.position === 1
                  ? styles.leader
                  : styles.position
          }
        >
          {retired ? 'OUT' : finishCell(row)}
        </span>
      </td>
      <td className={styles.driverCell}>
        <TeamColourBar teamId={row.teamId} />
        <abbr className={styles.code} title={row.driverName}>
          {row.driverCode}
        </abbr>
        {row.fastestLap && <StopwatchIcon />}
      </td>
      <td className={styles.valueCell}>
        {inBox && row.position !== null && !row.tookFlag ? (
          <span className={styles.inBox}>IN BOX</span>
        ) : (
          <Value row={row} mode={mode} />
        )}
      </td>
      <td className={styles.tyreCell}>
        {row.compound ? <CompoundBadge compound={row.compound} /> : '-'}
      </td>
      <td className={styles.flagCell}>{row.tookFlag && <ChequeredFlagIcon />}</td>
    </tr>
  );
}

/* A car out of the order says why, whatever the mode. */
function Value({ row, mode }: { readonly row: LiveRaceRow; readonly mode: TowerMode }) {
  if (row.position === null) return row.gap;
  if (mode === 'places') return <Places placesGained={row.placesGained ?? 0} />;
  if (mode === 'tyres') return `${row.tyreAge} ${row.tyreAge === 1 ? 'lap' : 'laps'}`;
  if (row.raceTime !== null) return row.raceTime;
  if (row.position === 1) return mode === 'interval' ? 'Interval' : 'Leader';
  /* The column is all seconds, so the unit is left off. */
  return (mode === 'interval' ? row.interval : row.gap).replace(/ s$/, '');
}

/* The arrow says which way as well as the colour, and is read out as words. */
function Places({ placesGained }: { readonly placesGained: number }) {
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
