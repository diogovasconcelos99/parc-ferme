import { CompoundBadge } from '../../../shared/components/CompoundBadge';
import { Places } from '../../../shared/components/Places';
import { Button } from '../../../shared/components/Button';
import styles from './CompactTower.module.css';
import type { LiveRaceRow } from '../liveRaceView';
import tower from './Tower.module.css';
import {
  DriverCell,
  FlagCell,
  pitLaneMark,
  PositionCell,
  rowClassNameOf,
  type PitLaneReason,
  withoutUnit,
} from './towerParts';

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
  /** The cars in the pit lane now, by driver id, with why. */
  readonly inPitLane: ReadonlyMap<string, PitLaneReason>;
  /** The cars that have just overtaken, which are highlighted. */
  readonly overtakingDriverIds?: ReadonlySet<string>;
  readonly mode: TowerMode;
  readonly onMode: (mode: TowerMode) => void;
}

/**
 * The tower as it opens, after a broadcast's: position, team, driver code and tyre, with one value
 * column that the buttons above it switch.
 */
export function CompactTower({
  rows,
  inPitLane,
  overtakingDriverIds,
  mode,
  onMode,
}: CompactTowerProps) {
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
      <div className={tower.scroll}>
        <table className={tower.table} aria-label="Timing tower">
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
                inPitLane={inPitLane.get(row.driverId)}
                overtaking={overtakingDriverIds?.has(row.driverId) ?? false}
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
  inPitLane,
  overtaking,
  mode,
}: {
  readonly row: LiveRaceRow;
  readonly inPitLane: PitLaneReason | undefined;
  readonly overtaking: boolean;
  readonly mode: TowerMode;
}) {
  return (
    <tr className={rowClassNameOf(row, overtaking)}>
      <PositionCell row={row} overtaking={overtaking} />
      <DriverCell row={row} className={styles.driverCell} />
      <td className={styles.valueCell}>
        {pitLaneMark(row, inPitLane) ?? <Value row={row} mode={mode} />}
      </td>
      <td className={styles.tyreCell}>
        {row.compound ? <CompoundBadge compound={row.compound} /> : '-'}
      </td>
      <FlagCell row={row} />
    </tr>
  );
}

/* A car out of the order says why, whatever the mode. */
function Value({ row, mode }: { readonly row: LiveRaceRow; readonly mode: TowerMode }) {
  if (row.position === null) return row.gap;
  if (mode === 'places') return <Places placesGained={row.placesGained} />;
  if (mode === 'tyres') return `${row.tyreAge} ${row.tyreAge === 1 ? 'lap' : 'laps'}`;
  if (row.raceTime !== null) return row.raceTime;
  if (row.position === 1) return mode === 'interval' ? 'Interval' : 'Leader';
  return withoutUnit(mode === 'interval' ? row.interval : row.gap);
}
