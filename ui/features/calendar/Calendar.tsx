import { DriverLink } from '../../shared/components/DriverLink';
import { Screen } from '../../shared/components/Screen';
import screenStyles from '../../shared/components/Screen.module.css';
import { SeasonEndActions } from '../../shared/components/SeasonEndActions';
import { SeasonPicker } from '../../shared/components/SeasonPicker';
import { Table } from '../../shared/components/Table';
import { playerStatusLine } from '../../shared/format';
import type { CalendarRound } from './calendarView';
import { SeasonSummary } from './SeasonSummary';
import type { SeasonSummaryView } from './seasonSummaryView';
import { Button } from '../../shared/components/Button';
import { CellDetail, TableRow, NumberCell, NumberHeader } from '../../shared/components/TableCells';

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
  /** Opens the result of a round already run, by its 1-based number. */
  readonly onRace: (round: number) => void;
  /** Opens a driver's profile. */
  readonly onDriver: (driverId: string) => void;
  /** Offered instead of Sim race and Next race once every round is run. */
  readonly onNextSeason: () => void;
  /** How the season ended, once every round is run. */
  readonly summary?: SeasonSummaryView | null;
  /** True when going on leads to the player's offers. */
  readonly toOffers?: boolean;
  /** Shows the season's final standings. */
  readonly onStandings: () => void;
  /** Opens a team's profile. */
  readonly onTeam: (teamId: string) => void;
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
  onRace,
  onDriver,
  onNextSeason,
  summary = null,
  toOffers = false,
  onStandings,
  onTeam,
}: CalendarProps) {
  const next = rounds.find((r) => r.status === 'next');
  return (
    <Screen
      title={next ? `${year} calendar` : `${year} season complete`}
      headerActions={
        currentYear &&
        next && (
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
        )
      }
    >
      <div className={screenStyles.intro}>
        <p>
          <SeasonPicker year={year} years={years} onYear={onYear} />
        </p>
        <p>
          {playerStatusLine({
            driverName,
            teamName,
            retiredAfter,
            year,
            currentSeason: currentYear,
          })}
        </p>
        {next && (
          <p>
            Next: {next.circuitName}, {next.country}, round {next.round} of {rounds.length}
          </p>
        )}
      </div>
      {!next && summary && (
        <SeasonSummary
          summary={summary}
          teamName={teamName}
          /* A player who has just retired has no contract left to report. */
          contract={currentYear && retiredAfter === null ? (toOffers ? 'ends' : 'continues') : null}
          onDriver={onDriver}
          onTeam={onTeam}
          actions={
            currentYear ? (
              <SeasonEndActions
                driverName={driverName}
                canRetire={canRetire}
                onRetire={onRetire}
                onNextSeason={onNextSeason}
                busy={busy}
                toOffers={toOffers}
              >
                <Button onClick={onStandings}>Final standings</Button>
              </SeasonEndActions>
            ) : (
              <Button onClick={onStandings}>Final standings</Button>
            )
          }
        />
      )}
      <Table>
        <thead>
          <tr>
            <NumberHeader>Rd</NumberHeader>
            <th scope="col">Circuit</th>
            <th scope="col" title="Started first on the grid">
              Pole
            </th>
            <th scope="col">Winner</th>
            <NumberHeader title="Your starting position">Quali</NumberHeader>
            <NumberHeader title="Your finish">Race</NumberHeader>
          </tr>
        </thead>
        <tbody>
          {rounds.map((r) => (
            <TableRow key={r.round} highlighted={r.status === 'next'}>
              <NumberCell>{r.round}</NumberCell>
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
              <NumberCell>{r.playerGrid ?? ''}</NumberCell>
              <NumberCell>{r.playerFinish ?? ''}</NumberCell>
            </TableRow>
          ))}
        </tbody>
      </Table>
    </Screen>
  );
}
