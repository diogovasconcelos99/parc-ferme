import {
  CAREER_TOTALS_COLUMNS,
  CareerTotalsCells,
  CareerTotalsHeaders,
} from '../../shared/components/CareerTotalsColumns';
import { DriverLink } from '../../shared/components/DriverLink';
import { DriverMarkers } from '../../shared/components/DriverMarkers';
import { Screen } from '../../shared/components/Screen';
import { Table } from '../../shared/components/Table';
import { TeamLink } from '../../shared/components/TeamLink';
import { rating, RETIREMENT_REASON_LABELS } from '../../shared/format';
import type { RetiredDriverRow } from './retiredDriversView';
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

interface RetiredDriversProps {
  readonly rows: readonly RetiredDriverRow[];
  readonly onDriver: (driverId: string) => void;
  readonly onTeam: (teamId: string) => void;
  readonly onBack: () => void;
}

export function RetiredDrivers({ rows, onDriver, onTeam, onBack }: RetiredDriversProps) {
  return (
    <Screen title="Retired drivers" actions={<Button onClick={onBack}>Back</Button>}>
      <p>Most recent retirements first. Totals count this career&apos;s seasons only.</p>
      <Table>
        <caption>Retired</caption>
        <thead>
          <tr>
            <th
              scope="col"
              title="The last season before retiring, raced or sat out without a seat"
            >
              After
            </th>
            <th scope="col">Driver</th>
            <th
              scope="col"
              title="Why they retired: the age roll after a season, or too many winters in a row without a seat"
            >
              Reason
            </th>
            <NumberHeader title="Age in the last season before retiring">Age</NumberHeader>
            <th scope="col">Last raced</th>
            <DebugHeader title="Debug: race pace when they retired">Race</DebugHeader>
            <DebugHeader title="Debug: qualifying pace when they retired">Quali</DebugHeader>
            <CareerTotalsHeaders />
          </tr>
        </thead>
        <tbody>
          {rows.length === 0 ? (
            <tr>
              <EmptyCell colSpan={7 + CAREER_TOTALS_COLUMNS}>No retired drivers yet</EmptyCell>
            </tr>
          ) : (
            rows.map((row) => (
              <TableRow key={row.driverId} highlighted={row.isPlayer}>
                <td>{row.retiredAfter}</td>
                <td>
                  <DriverLink driverId={row.driverId} name={row.name} onDriver={onDriver} />
                  <DriverMarkers rookie={false} titles={row.titles} />
                  <CellDetail>{row.nationality}</CellDetail>
                </td>
                <td>{RETIREMENT_REASON_LABELS[row.reason]}</td>
                <NumberCell>{row.age}</NumberCell>
                <td>
                  {row.lastSeason !== null && row.lastTeamId && (
                    <>
                      {row.lastSeason},{' '}
                      <TeamLink teamId={row.lastTeamId} name={row.lastTeamName} onTeam={onTeam} />
                    </>
                  )}
                </td>
                <DebugCell>{rating(row.racePace)}</DebugCell>
                <DebugCell>{rating(row.qualifyingPace)}</DebugCell>
                <CareerTotalsCells totals={row} />
              </TableRow>
            ))
          )}
        </tbody>
      </Table>
    </Screen>
  );
}
