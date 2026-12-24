import { DriverLink } from './DriverLink';
import { DriverMarkers } from './DriverMarkers';
import { CellDetail } from './TableCells';

interface DriverCellProps {
  readonly driverId: string;
  readonly name: string;
  readonly nationality: string;
  /** Titles won so far, for the champion marker. */
  readonly titles: number;
  readonly onDriver: (driverId: string) => void;
}

/** A table cell naming a driver, with their champion mark and nationality. */
export function DriverCell({ driverId, name, nationality, titles, onDriver }: DriverCellProps) {
  return (
    <td>
      <DriverLink driverId={driverId} name={name} onDriver={onDriver} />
      <DriverMarkers rookie={false} titles={titles} />
      <CellDetail>{nationality}</CellDetail>
    </td>
  );
}
