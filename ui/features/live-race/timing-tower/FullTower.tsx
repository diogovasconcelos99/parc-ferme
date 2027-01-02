import { CompoundBadge } from '../../../shared/components/CompoundBadge';
import { Places } from '../../../shared/components/Places';
import { StintList } from '../../../shared/components/StintList';
import styles from './FullTower.module.css';
import type { LiveRaceRow } from '../liveRaceView';
import type { SectorCell, SectorMark } from './sectorCells';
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

interface FullTowerProps {
  readonly rows: readonly LiveRaceRow[];
  /** The cars in the pit lane now, by driver id, with why. */
  readonly inPitLane: ReadonlyMap<string, PitLaneReason>;
  /** The cars that have just overtaken, which are highlighted. */
  readonly overtakingDriverIds?: ReadonlySet<string>;
  /** Shows the columns kept for balancing the game. */
  readonly debug: boolean;
}

/**
 * Every column of the timing, in the compact tower's rows: each column is as wide as its widest
 * value, so nothing moves as the race runs.
 */
export function FullTower({ rows, inPitLane, overtakingDriverIds, debug }: FullTowerProps) {
  return (
    <div className={styles.tower}>
      <div className={`${tower.scroll} ${styles.scroll}`}>
        <table className={`${tower.table} ${styles.table}`} aria-label="Timing tower">
          <thead>
            <tr>
              <th scope="col" className={styles.position}>
                Pos
              </th>
              <th scope="col" className={styles.driver}>
                Driver
              </th>
              <th
                scope="col"
                className={styles.places}
                title="Places gained or lost from the grid so far"
              >
                +/-
              </th>
              <th
                scope="col"
                className={styles.tyres}
                title="The last two sets of tyres: each one's compound and the laps completed on it"
              >
                Tyres
              </th>
              {SECTOR_LABELS.map((label) => (
                <th
                  key={label}
                  scope="col"
                  className={styles.sector}
                  title="Purple: best of the race. Green: the driver's best. Yellow: neither. Grey: slowed by the safety car or a red flag."
                >
                  {label}
                </th>
              ))}
              <th
                scope="col"
                className={styles.lapTime}
                title="The car's time over the last lap it completed, a stop's whole pit loss included. Purple: fastest of the race. Green: the driver's best."
              >
                Last lap
              </th>
              {debug && (
                <>
                  <th
                    scope="col"
                    className={styles.lapTime}
                    title="Debug: what the last lap would have been with nobody ahead"
                  >
                    Clean air
                  </th>
                  <th
                    scope="col"
                    className={styles.passChance}
                    title="Debug: the chance of passing the car ahead over a whole lap, if neither stops, updated after overtakes, and how its lap compares to that car's without lap noise: minus is quicker"
                  >
                    Pass chance
                  </th>
                </>
              )}
              <th scope="col" className={styles.interval} title="Behind the car ahead">
                Int.
              </th>
              <th
                scope="col"
                className={styles.gap}
                title="Behind the leader, in laps for a lapped car; for a car that retired, why; for a disqualified car, the rule it broke"
              >
                Gap
              </th>
              <th scope="col" className={styles.finish} aria-label="Finish" />
            </tr>
          </thead>
          <tbody>
            {rows.map((row) => (
              <FullRow
                key={row.driverId}
                row={row}
                inPitLane={inPitLane.get(row.driverId)}
                overtaking={overtakingDriverIds?.has(row.driverId) ?? false}
                debug={debug}
              />
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}

const SECTOR_LABELS = ['S1', 'S2', 'S3'];

/* The sets the tower has room for. A car that has used more has the full list on hover. */
const TYRE_SETS_SHOWN = 2;

function FullRow({
  row,
  inPitLane,
  overtaking,
  debug,
}: {
  readonly row: LiveRaceRow;
  readonly inPitLane: PitLaneReason | undefined;
  readonly overtaking: boolean;
  readonly debug: boolean;
}) {
  return (
    <tr className={rowClassNameOf(row, overtaking)}>
      <PositionCell row={row} overtaking={overtaking} />
      <DriverCell row={row} />
      <td className={styles.number}>
        <Places placesGained={row.placesGained} />
      </td>
      <td className={styles.tyreCell}>
        {row.stints.length > 0 ? (
          <StintList stints={row.stints} latestShown={TYRE_SETS_SHOWN} />
        ) : (
          row.compound && <CompoundBadge compound={row.compound} />
        )}
      </td>
      {SECTOR_LABELS.map((label, sector) => (
        <SectorTimeCell key={label} cell={row.sectors[sector]} />
      ))}
      <td className={styles.number}>
        <MarkedTime time={row.lastLap} mark={row.lastLapBest} />
      </td>
      {debug && (
        <>
          <td className={styles.debug}>{row.cleanAirLap}</td>
          <td className={styles.debug}>{row.passChance}</td>
        </>
      )}
      <td className={styles.number}>{pitLaneMark(row, inPitLane) ?? withoutUnit(row.interval)}</td>
      <td className={styles.number}>{pitLaneMark(row, inPitLane) ?? withoutUnit(row.gap)}</td>
      <FlagCell row={row} />
    </tr>
  );
}

function SectorTimeCell({ cell }: { readonly cell: SectorCell | undefined }) {
  return (
    <td className={styles.number}>
      <MarkedTime time={cell?.time} mark={cell?.mark} />
    </td>
  );
}

/* A time in its colour, with the meaning on hover so it does not hang on the colour alone. */
function MarkedTime({
  time,
  mark,
}: {
  readonly time: string | undefined;
  readonly mark: SectorMark | null | undefined;
}) {
  const shown = mark ? MARKS[mark] : null;
  return (
    <span className={shown?.className} title={shown?.meaning}>
      {time}
    </span>
  );
}

const MARKS = {
  'race-best': { className: styles.raceBest, meaning: 'Best of the race' },
  'personal-best': { className: styles.personalBest, meaning: "Driver's best" },
  slowed: { className: styles.slowedSector, meaning: 'Slowed by the safety car or a red flag' },
  neutral: { className: styles.neutralSector, meaning: 'No best' },
};
