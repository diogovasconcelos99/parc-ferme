import { DriverLink } from '../../shared/components/DriverLink';
import { Screen } from '../../shared/components/Screen';
import { SeasonEndActions, type SeasonEndChoices } from '../../shared/components/SeasonEndActions';
import { SeasonPicker } from '../../shared/components/SeasonPicker';
import { Table } from '../../shared/components/Table';
import { playerStatusLine } from '../../shared/format';
import type { OutlinePoint } from '../../../engine';
import type { CalendarRound } from './calendarView';
import { CountryFlag } from '../../shared/components/CountryFlag';
import { NextRaceCard, type RaceActions } from './NextRaceCard';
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
  readonly rounds: readonly CalendarRound[];
  /** The next race's track, drawn beside it. Null once every round is run. */
  readonly nextRaceTrack: readonly OutlinePoint[] | null;
  /** Buttons that change the game are disabled while true, for example while the last race is being saved. */
  readonly busy?: boolean;
  /** Whether the races still to come can end a move in contact. */
  readonly crashesEnabled: boolean;
  readonly onCrashesEnabled: (crashesEnabled: boolean) => void;
  /** Offered while a round is left to run. Next race also needs a seat, so a non-null `teamName`. */
  readonly raceActions: RaceActions;
  /** Opens the result of a round already run, by its 1-based number. */
  readonly onRace: (round: number) => void;
  /** Opens a driver's profile. */
  readonly onDriver: (driverId: string) => void;
  /** Offered instead of the race actions once every round is run. */
  readonly seasonEnd: SeasonEndChoices;
  /** How the season ended, once every round is run. */
  readonly summary?: SeasonSummaryView | null;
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
  rounds,
  nextRaceTrack,
  busy = false,
  crashesEnabled,
  onCrashesEnabled,
  raceActions,
  onRace,
  onDriver,
  seasonEnd,
  summary = null,
  onStandings,
  onTeam,
}: CalendarProps) {
  const next = rounds.find((round) => round.status === 'next');
  return (
    <Screen
      title={next ? 'Calendar' : 'Season complete'}
      titleAside={<SeasonPicker year={year} years={years} onYear={onYear} />}
      subtitle={playerStatusLine({
        driverName,
        teamName,
        retiredAfter,
        year,
        currentSeason: currentYear,
      })}
    >
      {currentYear && next && nextRaceTrack && (
        <NextRaceCard
          round={next.round}
          totalRounds={rounds.length}
          circuitName={next.circuitName}
          country={next.country}
          trackPoints={nextRaceTrack}
          hasSeat={teamName !== null}
          busy={busy}
          crashesEnabled={crashesEnabled}
          onCrashesEnabled={onCrashesEnabled}
          {...raceActions}
        />
      )}
      {!next && summary && (
        <SeasonSummary
          summary={summary}
          teamName={teamName}
          /* A player who has just retired has no contract left to report. */
          contract={
            currentYear && retiredAfter === null
              ? seasonEnd.toOffers
                ? 'ends'
                : 'continues'
              : null
          }
          onDriver={onDriver}
          onTeam={onTeam}
          actions={
            currentYear ? (
              <SeasonEndActions driverName={driverName} busy={busy} {...seasonEnd}>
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
          {rounds.map((round) => (
            <TableRow key={round.round} highlighted={round.status === 'next'}>
              <NumberCell>{round.round}</NumberCell>
              <td>
                <CountryFlag country={round.country} />
                {round.status === 'done' ? (
                  <Button variant="link" onClick={() => onRace(round.round)}>
                    {round.circuitName}
                  </Button>
                ) : (
                  round.circuitName
                )}
                <CellDetail inline>{round.country}</CellDetail>
              </td>
              <td>
                {round.poleId && round.poleName ? (
                  <DriverLink
                    driverId={round.poleId}
                    name={round.poleName}
                    onDriver={onDriver}
                    showBadges={false}
                    showFlag={false}
                  />
                ) : (
                  ''
                )}
              </td>
              <td>
                {round.winnerId && round.winnerName ? (
                  <DriverLink
                    driverId={round.winnerId}
                    name={round.winnerName}
                    onDriver={onDriver}
                    showBadges={false}
                    showFlag={false}
                  />
                ) : (
                  ''
                )}
              </td>
              <NumberCell>{round.playerGrid ?? ''}</NumberCell>
              <NumberCell>{round.playerFinish ?? ''}</NumberCell>
            </TableRow>
          ))}
        </tbody>
      </Table>
    </Screen>
  );
}
