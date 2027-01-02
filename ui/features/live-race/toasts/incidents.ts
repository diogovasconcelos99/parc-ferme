/**
 * What goes wrong in a race, for the live race to tell the player as it happens: contacts, driver
 * errors and mechanical failures, each at its time on the race clock.
 */
import { lapIncidentsOf, type RetirementCause } from '../../../../engine';
import { RETIREMENT_CAUSE_TITLES } from '../../../shared/format';
import { damageNameOf } from '../timeline/damage';
import type { RaceTimeline } from '../timeline/raceTimeline';

export interface IncidentCar {
  readonly driverId: string;
  readonly retired: boolean;
  /** What it damaged on a car that carries on, such as "front wing", or null. */
  readonly damage: string | null;
  /** What it cost the car there and then, or null for one that is out or was only damaged. */
  readonly lostTimeInSeconds: number | null;
}

export interface RaceIncident {
  readonly id: string;
  /** What happened, such as "Wide moment" or "Crash". */
  readonly title: string;
  readonly lap: number;
  readonly timeInSeconds: number;
  /** The cars it retired, delayed or damaged. A car a contact left unharmed is not one of them. */
  readonly cars: readonly IncidentCar[];
}

/* An incident that only costs time has no retirement cause to be named after. */
const TIME_LOSS_TITLES = {
  contact: 'Contact',
  error: 'Spin',
  'wide-moment': 'Wide moment',
} as const;
const RETIREMENT_CAUSES: Readonly<Record<keyof typeof TIME_LOSS_TITLES, RetirementCause>> = {
  contact: 'crash',
  error: 'error',
  'wide-moment': 'error',
};

/** Every incident of a race that cost a car time or its race, in the order they happen on screen. */
export function raceIncidentsOf(timeline: RaceTimeline): readonly RaceIncident[] {
  const contactsAndErrors = timeline.lapEndStates.flatMap((state) =>
    lapIncidentsOf(state)
      .filter(({ harmedCars }) => harmedCars.length > 0)
      .map(({ kind, timeInSeconds, harmedCars }) =>
        incidentOf({
          title: harmedCars.some((car) => car.retired)
            ? RETIREMENT_CAUSE_TITLES[RETIREMENT_CAUSES[kind]]
            : TIME_LOSS_TITLES[kind],
          lap: state.lapsCompleted,
          timeInSeconds,
          cars: harmedCars.map(({ driverId, retired, damage, lostTimeInSeconds }) => ({
            driverId,
            retired,
            damage: damage ? damageNameOf(damage) : null,
            lostTimeInSeconds: lostTimeInSeconds > 0 ? lostTimeInSeconds : null,
          })),
        }),
      ),
  );
  const mechanicalFailures = timeline.cars.flatMap((car) =>
    car.retirementCause === 'mechanical' &&
    car.retiredOnLap !== null &&
    car.retiresAtInSeconds !== null
      ? incidentOf({
          title: RETIREMENT_CAUSE_TITLES.mechanical,
          lap: car.retiredOnLap,
          timeInSeconds: car.retiresAtInSeconds,
          cars: [
            {
              driverId: car.entry.driverId,
              retired: true,
              damage: null,
              lostTimeInSeconds: null,
            },
          ],
        })
      : [],
  );
  return [...contactsAndErrors, ...mechanicalFailures].sort(
    (a, b) => a.timeInSeconds - b.timeInSeconds,
  );
}

function incidentOf(incident: Omit<RaceIncident, 'id'>): RaceIncident {
  const driverIds = incident.cars.map((car) => car.driverId);
  return { ...incident, id: [incident.timeInSeconds, ...driverIds].join(' ') };
}
