import { Table } from './Table';
import { NumberCell } from './TableCells';

/** A label and its value, as shown in a profile's facts tables. */
export type Fact = readonly [label: string, value: string];

interface FactsTableProps {
  readonly caption: string;
  /** In display order. */
  readonly rows: readonly Fact[];
}

/** A short label-and-value table, such as a profile's career totals. */
export function FactsTable({ caption, rows }: FactsTableProps) {
  return (
    <Table variant="compact">
      <caption>{caption}</caption>
      <tbody>
        {rows.map(([label, value]) => (
          <tr key={label}>
            <th scope="row">{label}</th>
            <NumberCell>{value}</NumberCell>
          </tr>
        ))}
      </tbody>
    </Table>
  );
}
