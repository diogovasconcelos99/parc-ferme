/** Two cars fighting for a place through their pit stops: the undercut and the overcut. */
import { pitStopsOf, type RaceState } from '../engine/racing';

/** The gaps the undercut and overcut successes are broken down by, in seconds: up to each. */
export const GAP_BANDS: readonly { readonly label: string; readonly upToInSeconds: number }[] = [
  { label: '0-1s', upToInSeconds: 1 },
  { label: '1-3s', upToInSeconds: Infinity },
];

/** The gap band a gap falls in. */
export function gapBandOf(gapInSeconds: number): string {
  const band = GAP_BANDS.find(({ upToInSeconds }) => gapInSeconds <= upToInSeconds);
  if (!band) throw new RangeError(`No gap band holds ${gapInSeconds} seconds`);
  return band.label;
}

/**
 * Whether a car is ahead of the target at the end of the first lap, from `fromLap` on, by which
 * both have made one more stop than the car had before it. If they never both do, it is judged at
 * the flag. Null when either car breaks down first. `laps[i]` is the race after i laps.
 */
export function aheadOnceBothStopped(
  laps: readonly RaceState[],
  fromLap: number,
  driverId: string,
  targetDriverId: string,
): boolean | null {
  const carIn = (race: RaceState, id: string) => {
    const car = race.cars.find((candidate) => candidate.entry.driverId === id);
    if (!car) throw new RangeError(`${id} is not in this race`);
    return car;
  };
  const before = laps[fromLap - 1];
  if (!before) throw new RangeError(`The race has no lap ${fromLap}`);
  const stopsBefore = pitStopsOf(carIn(before, driverId).stopsMade).length;
  let ahead: boolean | null = null;
  for (const race of laps.slice(fromLap)) {
    const car = carIn(race, driverId);
    const target = carIn(race, targetDriverId);
    if (car.retiredOnLap !== null || target.retiredOnLap !== null) return null;
    ahead = race.cars.indexOf(car) < race.cars.indexOf(target);
    const haveBothStopped = [car, target].every(
      ({ stopsMade }) => pitStopsOf(stopsMade).length > stopsBefore,
    );
    if (haveBothStopped) break;
  }
  return ahead;
}
