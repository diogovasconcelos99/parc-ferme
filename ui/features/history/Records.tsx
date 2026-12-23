import { DriverLink } from '../../shared/components/DriverLink';
import { Screen } from '../../shared/components/Screen';
import { Table } from '../../shared/components/Table';
import { TeamLink } from '../../shared/components/TeamLink';
import type { RecordTable } from './historyView';
import { Button } from '../../shared/components/Button';
import { EmptyCell, TableRow } from '../../shared/components/TableCells';

interface RecordsProps {
  readonly tables: readonly RecordTable[];
  readonly onDriver: (driverId: string) => void;
  readonly onTeam: (teamId: string) => void;
  readonly onBack: () => void;
}

export function Records({ tables, onDriver, onTeam, onBack }: RecordsProps) {
  return (
    <Screen title="Records" actions={<Button onClick={onBack}>Back</Button>}>
      <p>Since the start of this career.</p>
      {tables.map((t) => (
        <Table key={t.title} variant="compact">
          <caption>{t.title}</caption>
          <tbody>
            {t.rows.length === 0 ? (
              <tr>
                <EmptyCell colSpan={3}>None yet</EmptyCell>
              </tr>
            ) : (
              t.rows.map((row, index) => (
                <TableRow key={row.id} highlighted={row.isPlayer}>
                  <td>{index + 1}</td>
                  <td>
                    {t.kind === 'driver' ? (
                      <DriverLink driverId={row.id} name={row.name} onDriver={onDriver} />
                    ) : (
                      <TeamLink teamId={row.id} name={row.name} onTeam={onTeam} />
                    )}
                  </td>
                  <td>{row.value}</td>
                </TableRow>
              ))
            )}
          </tbody>
        </Table>
      ))}
    </Screen>
  );
}
