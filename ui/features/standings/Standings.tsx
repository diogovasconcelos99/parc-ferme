import { DriverLink } from '../../shared/components/DriverLink';
import { DriverMarkers } from '../../shared/components/DriverMarkers';
import { Screen } from '../../shared/components/Screen';
import screenStyles from '../../shared/components/Screen.module.css';
import { SeasonEndActions } from '../../shared/components/SeasonEndActions';
import { SeasonPicker } from '../../shared/components/SeasonPicker';
import { Table } from '../../shared/components/Table';
import { TeamLink } from '../../shared/components/TeamLink';
import { percent, rating, signed } from '../../shared/format';
import type { StandingRow, StandingsView } from './standingsView';
import {
  DebugCell,
  DebugHeader,
  NumberCell,
  NumberHeader,
  TableRow,
} from '../../shared/components/TableCells';

interface StandingsProps {
  readonly standings: StandingsView;
  /** Every season of the career, oldest first, for the season picker. */
  readonly years: readonly number[];
  /** False for a past season: Next season is then not offered. */
  readonly currentYear: boolean;
  /** Shows another season of the career. */
  readonly onYear: (year: number) => void;
  /** Opens a driver's profile. */
  readonly onDriver: (driverId: string) => void;
  /** Opens a team's profile. */
  readonly onTeam: (teamId: string) => void;
  /** Offered once the season is complete. */
  readonly onNextSeason: () => void;
  /** True when going on leads to the player's offers. */
  readonly toOffers?: boolean;
  /** The player's driver, named when asking to confirm retiring. */
  readonly driverName: string;
  /** Offers Retire: the current season is complete and the player has not retired. */
  readonly canRetire?: boolean;
  readonly onRetire: () => void;
  /** Next season is disabled while true, for example while the last race is being saved. */
  readonly busy?: boolean;
}

function StandingsTable({
  caption,
  rows,
  onDriver,
  onTeam,
}: {
  caption: string;
  rows: readonly StandingRow[];
  /** Set for the drivers' table: names open driver profiles and a team column is shown. */
  onDriver?: (driverId: string) => void;
  onTeam: (teamId: string) => void;
}) {
  const drivers = onDriver !== undefined;
  return (
    <Table>
      <caption>{caption}</caption>
      <thead>
        <tr>
          <NumberHeader>Pos</NumberHeader>
          <th scope="col">{drivers ? 'Driver' : 'Team'}</th>
          {drivers && <th scope="col">Team</th>}
          <NumberHeader>Wins</NumberHeader>
          <NumberHeader>Poles</NumberHeader>
          <NumberHeader>Pod</NumberHeader>
          <NumberHeader>DNF</NumberHeader>
          {drivers && <DebugHeader title="Debug: driver qualifying pace">Quali</DebugHeader>}
          <DebugHeader title="Debug: driver race pace or car rating">
            {drivers ? 'Race' : 'Car'}
          </DebugHeader>
          {!drivers && <DebugHeader title="Debug: chance a car finishes">Rel</DebugHeader>}
          {drivers && <DebugHeader title="Debug: driver season form offset">Form</DebugHeader>}
          <DebugHeader title="Debug: position on pace alone">Exp</DebugHeader>
          <NumberHeader>Pts</NumberHeader>
        </tr>
      </thead>
      <tbody>
        {rows.map((row) => (
          <TableRow key={row.id} highlighted={row.isPlayer}>
            <NumberCell>{row.position}</NumberCell>
            <td>
              {onDriver ? (
                <>
                  <DriverLink driverId={row.id} name={row.name} onDriver={onDriver} />
                  {row.markers && <DriverMarkers {...row.markers} />}
                </>
              ) : (
                <TeamLink teamId={row.id} name={row.name} onTeam={onTeam} />
              )}
            </td>
            {drivers && (
              <td>
                {row.teamId && row.teamName ? (
                  <TeamLink teamId={row.teamId} name={row.teamName} onTeam={onTeam} />
                ) : null}
              </td>
            )}
            <NumberCell>{row.wins}</NumberCell>
            <NumberCell>{row.poles}</NumberCell>
            <NumberCell>{row.podiums}</NumberCell>
            <NumberCell>{row.dnfs}</NumberCell>
            {drivers && <DebugCell>{rating(row.debug.qualifying ?? 0)}</DebugCell>}
            <DebugCell>{rating(row.debug.race)}</DebugCell>
            {!drivers && <DebugCell>{percent(row.debug.reliability ?? 0)}</DebugCell>}
            {drivers && <DebugCell>{signed(row.debug.form ?? 0)}</DebugCell>}
            <DebugCell>{row.debug.expected}</DebugCell>
            <NumberCell>{row.points}</NumberCell>
          </TableRow>
        ))}
      </tbody>
    </Table>
  );
}

export function Standings({
  standings,
  years,
  currentYear,
  onYear,
  onDriver,
  onTeam,
  onNextSeason,
  driverName,
  canRetire = false,
  onRetire,
  busy = false,
  toOffers = false,
}: StandingsProps) {
  const { year, drivers, constructors, complete } = standings;
  const [champion] = drivers;
  const [constructorsChampion] = constructors;
  return (
    <Screen
      title={complete ? `${year} final standings` : `${year} standings`}
      headerActions={
        currentYear &&
        complete && (
          <SeasonEndActions
            driverName={driverName}
            canRetire={canRetire}
            onRetire={onRetire}
            onNextSeason={onNextSeason}
            busy={busy}
            toOffers={toOffers}
          />
        )
      }
    >
      <div className={screenStyles.intro}>
        <p>
          <SeasonPicker year={year} years={years} onYear={onYear} />
        </p>
        {complete && champion && constructorsChampion && (
          <p>
            Champion: <strong>{champion.name}</strong>. Constructors' champion:{' '}
            <strong>{constructorsChampion.name}</strong>.
          </p>
        )}
      </div>
      <StandingsTable caption="Drivers" rows={drivers} onDriver={onDriver} onTeam={onTeam} />
      <StandingsTable caption="Constructors" rows={constructors} onTeam={onTeam} />
    </Screen>
  );
}
