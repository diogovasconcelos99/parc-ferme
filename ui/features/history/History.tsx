import { BadgeIcons } from '../../shared/components/DriverBadges';
import { DriverLink } from '../../shared/components/DriverLink';
import { Screen } from '../../shared/components/Screen';
import { Table } from '../../shared/components/Table';
import { TeamLink } from '../../shared/components/TeamLink';
import type { HistoryRow } from './historyView';
import { Button } from '../../shared/components/Button';
import { TableRow } from '../../shared/components/TableCells';

interface HistoryProps {
  /** Newest first. */
  readonly rows: readonly HistoryRow[];
  readonly onDriver: (driverId: string) => void;
  readonly onTeam: (teamId: string) => void;
  /** Opens that season's final standings. */
  readonly onYear: (year: number) => void;
}

export function History({ rows, onDriver, onTeam, onYear }: HistoryProps) {
  return (
    <Screen title="History">
      {rows.length === 0 ? (
        <p>No season has been completed yet.</p>
      ) : (
        <Table>
          <caption>Champions</caption>
          <thead>
            <tr>
              <th scope="col">Year</th>
              <th scope="col">Drivers' champion</th>
              <th scope="col">Driving for</th>
              <th scope="col">Constructors' champion</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((row) => (
              <TableRow key={row.year} highlighted={row.isPlayer}>
                <td>
                  <Button variant="link" onClick={() => onYear(row.year)}>
                    {row.year}
                  </Button>
                </td>
                <td>
                  <DriverLink
                    driverId={row.driverId}
                    name={row.driverName}
                    onDriver={onDriver}
                    showBadges={false}
                  />
                  <BadgeIcons {...row.driverBadges} />
                </td>
                <td>
                  <TeamLink teamId={row.driverTeamId} name={row.driverTeamName} onTeam={onTeam} />
                </td>
                <td>
                  <TeamLink
                    teamId={row.constructorId}
                    name={row.constructorName}
                    onTeam={onTeam}
                    showFlag
                  />
                </td>
              </TableRow>
            ))}
          </tbody>
        </Table>
      )}
    </Screen>
  );
}
