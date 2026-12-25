import { DriverLink } from '../../shared/components/DriverLink';
import { Screen } from '../../shared/components/Screen';
import { Table } from '../../shared/components/Table';
import { TableGrid } from '../../shared/components/TableGrid';
import { TeamLink } from '../../shared/components/TeamLink';
import type { RecordTable } from './historyView';
import { EmptyCell, TableRow, NumberCell } from '../../shared/components/TableCells';

interface RecordsProps {
  readonly tables: readonly RecordTable[];
  readonly onDriver: (driverId: string) => void;
  readonly onTeam: (teamId: string) => void;
}

export function Records({ tables, onDriver, onTeam }: RecordsProps) {
  return (
    <Screen title="Records">
      <p>Since the start of this career.</p>
      <TableGrid>
        {tables.map((recordTable) => (
          <Table key={recordTable.title} variant="compact">
            <caption>{recordTable.title}</caption>
            <tbody>
              {recordTable.rows.length === 0 ? (
                <tr>
                  <EmptyCell colSpan={3}>None yet</EmptyCell>
                </tr>
              ) : (
                recordTable.rows.map((row) => (
                  <TableRow key={row.id} highlighted={row.isPlayer}>
                    <NumberCell>{row.rank}</NumberCell>
                    <td>
                      {recordTable.kind === 'driver' ? (
                        <DriverLink driverId={row.id} name={row.name} onDriver={onDriver} />
                      ) : (
                        <TeamLink teamId={row.id} name={row.name} onTeam={onTeam} showFlag />
                      )}
                    </td>
                    <NumberCell>{row.value}</NumberCell>
                  </TableRow>
                ))
              )}
            </tbody>
          </Table>
        ))}
      </TableGrid>
    </Screen>
  );
}
