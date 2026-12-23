import { ArrowIcon } from '../../shared/components/ArrowIcon';
import { DriverLink } from '../../shared/components/DriverLink';
import { DriverMarkers } from '../../shared/components/DriverMarkers';
import { Screen } from '../../shared/components/Screen';
import { Table } from '../../shared/components/Table';
import { TeamLink } from '../../shared/components/TeamLink';
import { ordinal, rating } from '../../shared/format';
import type { TransferRow } from './transfersView';
import { Button } from '../../shared/components/Button';
import {
  CellDetail,
  DebugCell,
  DebugHeader,
  EmptyCell,
  NumberCell,
  NumberHeader,
  Rank,
  TableRow,
} from '../../shared/components/TableCells';

interface TransfersProps {
  readonly rows: readonly TransferRow[];
  readonly onDriver: (driverId: string) => void;
  readonly onTeam: (teamId: string) => void;
  readonly onBack: () => void;
}

/** The note under the transfer for a driver who sat seasons out before the move. */
function timeOut({ fromYear, seasonsOut }: TransferRow): string {
  return `last raced ${fromYear}, ${seasonsOut} ${seasonsOut === 1 ? 'season' : 'seasons'} out`;
}

export function Transfers({ rows, onDriver, onTeam, onBack }: TransfersProps) {
  return (
    <Screen title="Transfers" actions={<Button onClick={onBack}>Back</Button>}>
      <p>
        Every driver who moved to a new team in this career, most recent first, including drivers
        coming back after time out. Debuts and renewals are not listed.
      </p>
      <Table>
        <caption>Transfers</caption>
        <thead>
          <tr>
            <th scope="col" title="The season raced for the new team">
              Season
            </th>
            <th scope="col">Driver</th>
            <NumberHeader title="Age in the season of the move">Age</NumberHeader>
            <th scope="col" title="From the team last raced for to the new team">
              Transfer
            </th>
            <DebugHeader title="Debug: the old team's car rating, and its rank, in the season last raced for it">
              From car
            </DebugHeader>
            <DebugHeader title="Debug: the new team's car rating, and its rank, in the season of the move">
              To car
            </DebugHeader>
          </tr>
        </thead>
        <tbody>
          {rows.length === 0 ? (
            <tr>
              <EmptyCell colSpan={6}>No transfers yet</EmptyCell>
            </tr>
          ) : (
            rows.map((row) => (
              <TableRow key={`${row.driverId}-${row.year}`} highlighted={row.isPlayer}>
                <td>{row.year}</td>
                <td>
                  <DriverLink driverId={row.driverId} name={row.name} onDriver={onDriver} />
                  <DriverMarkers rookie={false} titles={row.titles} />
                  <CellDetail>{row.nationality}</CellDetail>
                </td>
                <NumberCell>{row.age}</NumberCell>
                <td>
                  <TeamLink teamId={row.fromTeamId} name={row.fromTeamName} onTeam={onTeam} />
                  <ArrowIcon label="to" />
                  <TeamLink teamId={row.toTeamId} name={row.toTeamName} onTeam={onTeam} />
                  {row.seasonsOut > 0 && <CellDetail>{timeOut(row)}</CellDetail>}
                </td>
                <DebugCell>
                  {rating(row.fromCarRating)} <Rank>({ordinal(row.fromCarRank)})</Rank>
                </DebugCell>
                <DebugCell>
                  {rating(row.toCarRating)} <Rank>({ordinal(row.toCarRank)})</Rank>
                </DebugCell>
              </TableRow>
            ))
          )}
        </tbody>
      </Table>
    </Screen>
  );
}
