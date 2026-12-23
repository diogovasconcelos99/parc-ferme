import { DriverLink } from '../../shared/components/DriverLink';
import { DriverMarkers } from '../../shared/components/DriverMarkers';
import { Screen } from '../../shared/components/Screen';
import { Table } from '../../shared/components/Table';
import { TeamLink } from '../../shared/components/TeamLink';
import { rating } from '../../shared/format';
import type { FreeAgentRow, FreeAgentsView } from './freeAgentsView';
import { Button } from '../../shared/components/Button';
import {
  CellDetail,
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
  readonly onBack: () => void;
}

function LastRaced({ row, onTeam }: { row: FreeAgentRow; onTeam: (teamId: string) => void }) {
  if (row.lastSeason !== null && row.lastTeamId !== null) {
    return (
      <>
        {row.lastSeason},{' '}
        <TeamLink teamId={row.lastTeamId} name={row.lastTeamName} onTeam={onTeam} />
      </>
    );
  }
  return row.prospectSince !== null ? `Prospect since ${row.prospectSince}` : 'Never';
}

export function FreeAgents({ view, onDriver, onTeam, onBack }: FreeAgentsProps) {
  return (
    <Screen title="Free agents" actions={<Button onClick={onBack}>Back</Button>}>
      <p>
        Drivers without a seat in {view.year}, best rated first. Teams sign from this pool each
        winter, together with the drivers whose contract ends and new prospects.
      </p>
      <Table>
        <caption>Pool</caption>
        <thead>
          <tr>
            <th scope="col">#</th>
            <th scope="col">Driver</th>
            <NumberHeader>Age</NumberHeader>
            <DebugHeader title="Debug: race pace">Race</DebugHeader>
            <DebugHeader title="Debug: qualifying pace">Quali</DebugHeader>
            <DebugHeader title="Debug: the overall pace teams rate the driver at, projected ahead while still improving">
              Rated
            </DebugHeader>
            <th scope="col">Last raced</th>
            <th
              scope="col"
              title="Winters in a row the driver can still go unsigned, the coming one included, before retiring"
            >
              Winters left
            </th>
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
                <td>{index + 1}</td>
                <td>
                  <DriverLink driverId={row.driverId} name={row.name} onDriver={onDriver} />
                  <DriverMarkers rookie={false} titles={row.titles} />
                  <CellDetail>{row.nationality}</CellDetail>
                </td>
                <NumberCell>{row.age}</NumberCell>
                <DebugCell>{rating(row.racePace)}</DebugCell>
                <DebugCell>{rating(row.qualifyingPace)}</DebugCell>
                <DebugCell>{rating(row.ratedPace)}</DebugCell>
                <td>
                  <LastRaced row={row} onTeam={onTeam} />
                </td>
                <td>{row.seatlessWintersLeft}</td>
              </TableRow>
            ))
          )}
        </tbody>
      </Table>
    </Screen>
  );
}
