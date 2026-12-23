import { championMark, championTitle, ROOKIE_MARK } from '../format';
import { Marker } from './TableCells';

interface DriverMarkersProps {
  /** True in the driver's first season. */
  readonly rookie: boolean;
  /** Titles won so far. */
  readonly titles: number;
}

/** Small tags after a driver's name: rookie and champion. Nothing for a driver with neither. */
export function DriverMarkers({ rookie, titles }: DriverMarkersProps) {
  return (
    <>
      {rookie && <Marker title="Rookie">{ROOKIE_MARK}</Marker>}
      {titles > 0 && <Marker title={championTitle(titles)}>{championMark(titles)}</Marker>}
    </>
  );
}
