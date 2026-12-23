import {
  CAREER_TOTALS_COLUMNS,
  CareerTotalsCells,
  CareerTotalsHeaders,
} from '../../shared/components/CareerTotalsColumns';
import { DriverLink } from '../../shared/components/DriverLink';
import { Screen } from '../../shared/components/Screen';
import { Table } from '../../shared/components/Table';
import { TeamLink } from '../../shared/components/TeamLink';
import { rating } from '../../shared/format';
import type { RookieRow } from './rookiesView';
import { Button } from '../../shared/components/Button';
import {
  CellDetail,
  DebugCell,
  DebugHeader,
  EmptyCell,
  NumberCell,
  NumberHeader,
} from '../../shared/components/TableCells';

interface RookiesProps {
  readonly rows: readonly RookieRow[];
  readonly onDriver: (driverId: string) => void;
  readonly onTeam: (teamId: string) => void;
  readonly onBack: () => void;
}

export function Rookies({ rows, onDriver, onTeam, onBack }: RookiesProps) {
  return (
    <Screen title="Rookies" actions={<Button onClick={onBack}>Back</Button>}>
      <p>
        Every driver who debuted in this career, newest first, after the prospects still waiting for
        a seat. Totals count this career&apos;s seasons only.
      </p>
      <Table>
        <caption>Debuts</caption>
        <thead>
          <tr>
            <th scope="col" title="The first season raced">
              Debut
            </th>
            <th scope="col">Driver</th>
            <NumberHeader title="Age in the debut season, or now while waiting">Age</NumberHeader>
            <th scope="col">Debut team</th>
            <DebugHeader title="Debug: race pace at debut, or now while waiting">Race</DebugHeader>
            <DebugHeader title="Debug: qualifying pace at debut, or now while waiting">
              Quali
            </DebugHeader>
            <CareerTotalsHeaders />
          </tr>
        </thead>
        <tbody>
          {rows.length === 0 ? (
            <tr>
              <EmptyCell colSpan={6 + CAREER_TOTALS_COLUMNS}>No rookies yet</EmptyCell>
            </tr>
          ) : (
            rows.map((row) => (
              <tr key={row.driverId}>
                <td>{row.debutYear ?? 'Waiting'}</td>
                <td>
                  <DriverLink driverId={row.driverId} name={row.name} onDriver={onDriver} />
                  <CellDetail>
                    {row.nationality}
                    {row.retiredAfter !== null && `, retired after ${row.retiredAfter}`}
                  </CellDetail>
                </td>
                <NumberCell>{row.age}</NumberCell>
                <td>
                  {row.debutTeamId && (
                    <TeamLink teamId={row.debutTeamId} name={row.debutTeamName} onTeam={onTeam} />
                  )}
                </td>
                <DebugCell>{rating(row.racePace)}</DebugCell>
                <DebugCell>{rating(row.qualifyingPace)}</DebugCell>
                <CareerTotalsCells totals={row} />
              </tr>
            ))
          )}
        </tbody>
      </Table>
    </Screen>
  );
}
