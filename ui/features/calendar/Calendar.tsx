import { DriverLink } from '../../shared/components/DriverLink';
import { Screen } from '../../shared/components/Screen';
import { SeasonEndActions } from '../../shared/components/SeasonEndActions';
import { SeasonPicker } from '../../shared/components/SeasonPicker';
import { Table } from '../../shared/components/Table';
import { playerStatusLine } from '../../shared/format';
import type { CalendarRound } from './calendarView';
import { Button } from '../../shared/components/Button';
import { CellDetail, TableRow } from '../../shared/components/TableCells';

interface CalendarProps {
  readonly year: number;
  /** Every season of the career, oldest first, for the season picker. */
  readonly years: readonly number[];
  /**
   * False for a past season, shown for reference: the buttons that play the game are then
   * hidden, since they always act on the current season.
   */
  readonly currentYear: boolean;
  /** Shows another season of the career. */
  readonly onYear: (year: number) => void;
  /** Who the player races as. */
  readonly driverName: string;
  /** The player's team that season. Null if they had no seat. */
  readonly teamName: string | null;
  /** The last season before the player retired, if they retired after this one or earlier. */
  readonly retiredAfter?: number | null;
  /** Offers Retire: the current season is complete and the player has not retired. */
  readonly canRetire?: boolean;
  readonly onRetire: () => void;
  readonly rounds: readonly CalendarRound[];
  /** Buttons that change the game are disabled while true, for example while the last race is being saved. */
  readonly busy?: boolean;
  /**
   * Opens the strategy screen for the next race. Offered only while the player has a seat, that
   * is while `teamName` is not null.
   */
  readonly onNextRace: () => void;
  /** Runs the next race at once, with the player's car on its team plan. */
  readonly onSimRace: () => void;
  /** Runs every remaining race at once. Offered alongside Sim race. */
  readonly onSimToSeasonEnd: () => void;
  readonly onStandings: () => void;
  readonly onHistory: () => void;
  readonly onRecords: () => void;
  /** Shows the drivers without a seat this season. */
  readonly onFreeAgents: () => void;
  /** Shows every driver who has retired. */
  readonly onRetiredDrivers: () => void;
  /** Shows every driver who debuted in the career, and the prospects still waiting. */
  readonly onRookies: () => void;
  /** Shows every driver who moved to a new team in the career. */
  readonly onTransfers: () => void;
  /** Debug: completes the next ten seasons at once. */
  readonly onSimSeasons: () => void;
  readonly onMenu: () => void;
  /** Opens the result of a round already run, by its 1-based number. */
  readonly onRace: (round: number) => void;
  /** Opens a driver's profile. */
  readonly onDriver: (driverId: string) => void;
  /** Offered instead of Sim race and Next race once every round is run. */
  readonly onNextSeason: () => void;
}

export function Calendar({
  year,
  years,
  currentYear,
  onYear,
  driverName,
  teamName,
  retiredAfter = null,
  canRetire = false,
  onRetire,
  rounds,
  busy = false,
  onNextRace,
  onSimRace,
  onSimToSeasonEnd,
  onStandings,
  onHistory,
  onRecords,
  onFreeAgents,
  onRetiredDrivers,
  onRookies,
  onTransfers,
  onSimSeasons,
  onMenu,
  onRace,
  onDriver,
  onNextSeason,
}: CalendarProps) {
  const next = rounds.find((r) => r.status === 'next');
  return (
    <Screen
      title={`${year} calendar`}
      actions={
        <>
          <Button onClick={onMenu}>Main menu</Button>
          <Button onClick={onStandings}>Standings</Button>
          <Button onClick={onHistory}>History</Button>
          <Button onClick={onRecords}>Records</Button>
          <Button onClick={onFreeAgents}>Free agents</Button>
          <Button onClick={onRetiredDrivers}>Retired drivers</Button>
          <Button onClick={onRookies}>Rookies</Button>
          <Button onClick={onTransfers}>Transfers</Button>
          {currentYear && (
            <Button variant="debug" onClick={onSimSeasons} disabled={busy}>
              Sim 10 seasons (debug)
            </Button>
          )}
          {!currentYear ? null : next ? (
            <>
              <Button onClick={onSimToSeasonEnd} disabled={busy}>
                Sim to season end
              </Button>
              <Button onClick={onSimRace} disabled={busy}>
                Sim race
              </Button>
              {teamName !== null && (
                <Button variant="primary" onClick={onNextRace} disabled={busy}>
                  Next race
                </Button>
              )}
            </>
          ) : (
            <SeasonEndActions
              driverName={driverName}
              canRetire={canRetire}
              onRetire={onRetire}
              onNextSeason={onNextSeason}
              busy={busy}
            />
          )}
        </>
      }
    >
      <p>
        <SeasonPicker year={year} years={years} onYear={onYear} />
      </p>
      <p>
        {playerStatusLine({ driverName, teamName, retiredAfter, year, currentSeason: currentYear })}
      </p>
      <p>
        {next
          ? `Next: ${next.circuitName}, ${next.country}, round ${next.round} of ${rounds.length}`
          : 'The season is complete.'}
      </p>
      <Table>
        <thead>
          <tr>
            <th scope="col">Rd</th>
            <th scope="col">Circuit</th>
            <th scope="col" title="Started first on the grid">
              Pole
            </th>
            <th scope="col">Winner</th>
            <th scope="col" title="Your starting position">
              Quali
            </th>
            <th scope="col" title="Your finish">
              Race
            </th>
          </tr>
        </thead>
        <tbody>
          {rounds.map((r) => (
            <TableRow key={r.round} highlighted={r.status === 'next'}>
              <td>{r.round}</td>
              <td>
                {r.status === 'done' ? (
                  <Button variant="link" onClick={() => onRace(r.round)}>
                    {r.circuitName}
                  </Button>
                ) : (
                  r.circuitName
                )}
                <CellDetail>{r.country}</CellDetail>
              </td>
              <td>
                {r.poleId && r.poleName ? (
                  <DriverLink driverId={r.poleId} name={r.poleName} onDriver={onDriver} />
                ) : (
                  ''
                )}
              </td>
              <td>
                {r.winnerId && r.winnerName ? (
                  <DriverLink driverId={r.winnerId} name={r.winnerName} onDriver={onDriver} />
                ) : r.status === 'next' ? (
                  'Next'
                ) : (
                  ''
                )}
              </td>
              <td>{r.playerGrid ?? ''}</td>
              <td>{r.playerFinish ?? ''}</td>
            </TableRow>
          ))}
        </tbody>
      </Table>
    </Screen>
  );
}
