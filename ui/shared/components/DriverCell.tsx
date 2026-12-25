import { DriverLink } from './DriverLink';
import { CellDetail } from './TableCells';

interface DriverCellProps {
  readonly driverId: string;
  readonly name: string;
  readonly nationality: string;
  readonly onDriver: (driverId: string) => void;
}

/** A table cell naming a driver, with their badges and nationality. */
export function DriverCell({ driverId, name, nationality, onDriver }: DriverCellProps) {
  return (
    <td>
      <DriverLink driverId={driverId} name={name} onDriver={onDriver} />
      <CellDetail>{nationality}</CellDetail>
    </td>
  );
}
