/**
 * What the player has to choose between when the safety car comes out: boxing or staying out, each as
 * the race plan it leaves. The team's own choice, or the player's in place of it, is the one ticked.
 */
import {
  byId,
  compoundsUsed,
  currentCompound,
  nextCircuitIdOf,
  safetyCarStopCostInSeconds,
  stopOnLapPlanner,
  stintsOf,
  type Career,
  type Stint,
  type Strategy,
  type TyreCompound,
} from '../../../engine';
import { COMPOUND_NAMES } from '../../shared/compounds';
import type { CallSlot } from './pitCalls';
import { raceAt, type RaceTimeline } from './raceTimeline';

/** One of the two choices. */
export interface SafetyCarPlan {
  /** "Box for Medium" or "Stay out". */
  readonly label: string;
  /** The player's whole race on it: the stints so far and the ones it plans. */
  readonly stints: readonly Stint[];
  /** What it leads to: "Rejoin P13 or better", "Next stop on lap 26" or "No more stops". */
  readonly note: string;
  /** True for the one the car is doing. */
  readonly selected: boolean;
}

/**
 * The plans boxing and staying out leave, for the call the player may make about the safety car.
 * `boxingFor` is the compound the car boxes for as things stand, or null when it stays out: boxing is
 * then for the compound its team would pick. `planAfter` gives the player's race on a choice. Empty
 * when the player's car is no longer running.
 */
export function safetyCarPlansView(
  { world, season, playerDriverId }: Career,
  timeline: RaceTimeline,
  { lap, safetyCarCalledOnLap }: CallSlot,
  boxingFor: TyreCompound | null,
  planAfter: (boxFor: TyreCompound | null) => Strategy,
): readonly SafetyCarPlan[] {
  const { balance } = world;
  const circuit = byId(world.circuits, nextCircuitIdOf(season) ?? '');
  const safetyCar = timeline.safetyCarPeriods.find(
    ({ calledOnLap }) => calledOnLap === safetyCarCalledOnLap,
  );
  const car = timeline.raceStates[lap - 1]?.cars.find(
    ({ entry }) => entry.driverId === playerDriverId,
  );
  const tyresOn = car && currentCompound(car);
  if (!circuit || !safetyCar || !car || !tyresOn) return [];

  const boxFor = boxingFor ?? teamsCompound() ?? tyresOn;
  const stopCostInSeconds = safetyCarStopCostInSeconds(circuit, balance, {
    isOutLapRaced: lap === safetyCar.lastLap,
  });
  const placeAfterStop = placeAfterLosing(
    timeline,
    playerDriverId,
    safetyCar.calledAtInSeconds,
    stopCostInSeconds,
  );
  const stayingOut = planAfter(null);
  const nextStop = stayingOut.stops.find((stop) => stop.lap > lap);
  return [
    {
      label: `Box for ${COMPOUND_NAMES[boxFor]}`,
      stints: stintsOf(planAfter(boxFor), timeline.laps),
      note: rejoinNoteOf(placeAfterStop),
      selected: boxingFor !== null,
    },
    {
      label: 'Stay out',
      stints: stintsOf(stayingOut, timeline.laps),
      note: nextStop ? `Next stop on lap ${nextStop.lap}` : 'No more stops',
      selected: boxingFor === null,
    },
  ];

  function teamsCompound(): TyreCompound | undefined {
    if (!circuit || !car || !tyresOn) return undefined;
    const stop = stopOnLapPlanner(
      circuit,
      balance,
    )({
      tyresOn: { compound: tyresOn, tyreAge: car.tyreAge },
      lap,
      usedCompounds: compoundsUsed(car),
      damage: car.damage,
    });
    return stop?.stops[0]?.compound;
  }
}

/*
 * The place a car would have after losing so much time, from the gaps behind it as the safety car
 * came out, if no car behind it stopped too. Most do, so it is about the worst it can expect. Null
 * when the car is not running.
 */
function placeAfterLosing(
  timeline: RaceTimeline,
  driverId: string,
  raceTimeInSeconds: number,
  lostInSeconds: number,
): number | null {
  const { running } = raceAt(timeline, raceTimeInSeconds);
  const index = running.findIndex(({ car }) => car.entry.driverId === driverId);
  const player = running[index];
  if (!player) return null;
  const overtakenBy = running.slice(index + 1).filter(({ car, pointsPassed }) => {
    const timeOf = ({ timingTimesInSeconds }: typeof car) =>
      timingTimesInSeconds[pointsPassed] ?? 0;
    return timeOf(car) - timeOf(player.car) < lostInSeconds;
  });
  return index + 1 + overtakenBy.length;
}

/* "Rejoin P13 or better", as other cars are likely to box too. */
function rejoinNoteOf(place: number | null): string {
  if (place === null) return '';
  return place === 1 ? 'Rejoin P1' : `Rejoin P${place} or better`;
}
