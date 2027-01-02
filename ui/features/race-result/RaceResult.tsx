import { DriverLink } from '../../shared/components/DriverLink';
import { Places } from '../../shared/components/Places';
import { Screen } from '../../shared/components/Screen';
import { StopwatchIcon } from '../../shared/components/StopwatchIcon';
import { StintList } from '../../shared/components/StintList';
import { Table } from '../../shared/components/Table';
import { TeamLink } from '../../shared/components/TeamLink';
import { finishCell, NO_QUALIFYING_TIME_MARK, NO_QUALIFYING_TIME_TITLE } from '../../shared/format';
import { FastestLapLine } from './FastestLapLine';
import styles from './RaceResult.module.css';
import type { RaceResultView } from './raceResultView';
import { RaceStorySummary } from './RaceStorySummary';
import { Button } from '../../shared/components/Button';
import { Marker, NumberCell, NumberHeader, TableRow } from '../../shared/components/TableCells';

interface RaceResultProps {
  readonly race: RaceResultView;
  readonly onCalendar: () => void;
  readonly onStandings: () => void;
  /** Opens a driver's profile. */
  readonly onDriver: (driverId: string) => void;
  /** Opens a team's profile. */
  readonly onTeam: (teamId: string) => void;
}

export function RaceResult({ race, onCalendar, onStandings, onDriver, onTeam }: RaceResultProps) {
  return (
    <Screen
      title={race.circuitName}
      subtitle={[
        race.year,
        `Round ${race.round} of ${race.rounds}`,
        race.country,
        ...(race.safetyCarLaps === null ? [] : [`Safety car: laps ${race.safetyCarLaps}`]),
        ...(race.redFlagLine === null ? [] : [race.redFlagLine]),
      ].join(' · ')}
      headerActions={
        <>
          <Button onClick={onStandings}>Standings</Button>
          <Button variant="primary" onClick={onCalendar}>
            Back to calendar
          </Button>
        </>
      }
    >
      {race.story && <RaceStorySummary story={race.story} />}
      {race.fastestLap && <FastestLapLine fastestLap={race.fastestLap} onDriver={onDriver} />}
      <Table>
        <thead>
          <tr>
            <NumberHeader>Pos</NumberHeader>
            <th scope="col">Driver</th>
            <th scope="col">Team</th>
            <NumberHeader title="Where the car started, then the places it gained or lost">
              Grid
              {/* Holds the header over the grid slot, not the change beside it. */}
              <span className={styles.change} />
            </NumberHeader>
            <th scope="col" title="Each set of tyres: its compound and the laps completed on it">
              Tyres
            </th>
            <NumberHeader title="Behind the winner, in laps for a lapped car; for a car that did not finish, why it retired and on which lap; for a disqualified car, the rule it broke">
              Gap
            </NumberHeader>
            <NumberHeader>Pts</NumberHeader>
          </tr>
        </thead>
        <tbody>
          {race.rows.map((row) => (
            <TableRow key={row.driverId} highlighted={row.isPlayer}>
              <NumberCell>{finishCell(row)}</NumberCell>
              <td>
                <DriverLink driverId={row.driverId} name={row.driverName} onDriver={onDriver} />
                {row.driverId === race.fastestLap?.driverId && (
                  <span className={styles.stopwatch}>
                    <StopwatchIcon />
                  </span>
                )}
                {row.noQualifyingTime && (
                  <Marker title={NO_QUALIFYING_TIME_TITLE}>{NO_QUALIFYING_TIME_MARK}</Marker>
                )}
                {row.penaltyInSeconds > 0 && (
                  <Marker title={`${row.penaltyInSeconds} s penalty added at the flag`}>
                    {`+${row.penaltyInSeconds} s`}
                  </Marker>
                )}
              </td>
              <td>
                <TeamLink teamId={row.teamId} name={row.teamName} onTeam={onTeam} />
              </td>
              <NumberCell>
                {row.grid}
                <span className={styles.change}>
                  {row.placesGained !== null && <Places placesGained={row.placesGained} />}
                </span>
              </NumberCell>
              <td>
                <StintList stints={row.stints} />
              </td>
              <NumberCell title={row.gapTitle ?? undefined}>{row.gap}</NumberCell>
              <NumberCell>{row.points}</NumberCell>
            </TableRow>
          ))}
        </tbody>
      </Table>
    </Screen>
  );
}
