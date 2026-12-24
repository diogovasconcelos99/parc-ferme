import { DriverCell } from '../../shared/components/DriverCell';
import { Screen } from '../../shared/components/Screen';
import { Table } from '../../shared/components/Table';
import { SeasonTeam } from '../../shared/components/SeasonTeam';
import { rating } from '../../shared/format';
import type { FreeAgentRow, FreeAgentsView } from './freeAgentsView';
import {
  DebugCell,
  DebugHeader,
  EmptyCell,
  NumberCell,
  NumberHeader,
  TableRow,
} from '../../shared/components/TableCells';

interface FreeAgentsProps {
  readonly view: FreeAgentsView;
  readonly onDriver: (driverId: string) => void;
  readonly onTeam: (teamId: string) => void;
}

function LastRaced({ row, onTeam }: { row: FreeAgentRow; onTeam: (teamId: string) => void }) {
  if (row.lastSeason !== null && row.lastTeamId !== null) {
    return (
      <SeasonTeam
        year={row.lastSeason}
        teamId={row.lastTeamId}
        teamName={row.lastTeamName}
        onTeam={onTeam}
      />
    );
  }
  return row.prospectSince !== null ? `Prospect since ${row.prospectSince}` : 'Never';
}

export function FreeAgents({ view, onDriver, onTeam }: FreeAgentsProps) {
  return (
    <Screen title="Free agents">
      <p>
        Drivers without a seat in {view.year}, best rated first. Teams sign from this pool each
        winter, together with the drivers whose contract ends and new prospects.
      </p>
      <Table>
        <caption>Pool</caption>
        <thead>
          <tr>
            <NumberHeader>#</NumberHeader>
            <th scope="col">Driver</th>
            <NumberHeader>Age</NumberHeader>
            <DebugHeader title="Debug: race pace">Race</DebugHeader>
            <DebugHeader title="Debug: qualifying pace">Quali</DebugHeader>
            <DebugHeader title="Debug: the overall pace teams rate the driver at, projected ahead while still improving">
              Rated
            </DebugHeader>
            <th scope="col">Last raced</th>
            <NumberHeader title="Winters in a row the driver can still go unsigned, the coming one included, before retiring">
              Winters left
            </NumberHeader>
          </tr>
        </thead>
        <tbody>
          {view.rows.length === 0 ? (
            <tr>
              <EmptyCell colSpan={8}>No free agents</EmptyCell>
            </tr>
          ) : (
            view.rows.map((row, index) => (
              <TableRow key={row.driverId} highlighted={row.isPlayer}>
                <NumberCell>{index + 1}</NumberCell>
                <DriverCell
                  driverId={row.driverId}
                  name={row.name}
                  nationality={row.nationality}
                  titles={row.titles}
                  onDriver={onDriver}
                />
                <NumberCell>{row.age}</NumberCell>
                <DebugCell>{rating(row.racePace)}</DebugCell>
                <DebugCell>{rating(row.qualifyingPace)}</DebugCell>
                <DebugCell>{rating(row.ratedPace)}</DebugCell>
                <td>
                  <LastRaced row={row} onTeam={onTeam} />
                </td>
                <NumberCell>{row.seatlessWintersLeft}</NumberCell>
              </TableRow>
            ))
          )}
        </tbody>
      </Table>
    </Screen>
  );
}
