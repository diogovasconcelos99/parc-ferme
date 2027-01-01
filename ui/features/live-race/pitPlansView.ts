/**
 * What the player has to choose between when the safety car comes out or contact damages their car:
 * boxing or staying out, each as the race plan it leaves. The team's own choice, or the player's in place of it, is the one ticked.
 */
import {
  byId,
  compoundsUsed,
  currentCompound,
  forecastOf,
  damageLossInSecondsPerLap,
  nextCircuitIdOf,
  safetyCarStopCostInSeconds,
  stopCostInSeconds,
  stopOnLapPlanner,
  stintsOf,
  wingChangeInSeconds,
  type Career,
  type Stint,
  type Strategy,
  type TyreCompound,
} from '../../../engine';
import { COMPOUND_NAMES } from '../../shared/compounds';
import { damageAt, damageToAnswerAt, stayingOutLossOf } from './damage';
import { penaltyAtStopOn } from './penalties';
import type { CallSlot } from './pitCalls';
import { raceAt, type RaceTimeline } from './raceTimeline';

/** One of the two choices. */
export interface PitPlan {
  /** "Box for Medium" or "Stay out". */
  readonly label: string;
  /** The player's whole race on it: the stints so far and the ones it plans. */
  readonly stints: readonly Stint[];
  /**
   * What it leads to: "Rejoin P13 or better" for boxing, and for staying out "Next stop on lap 26" or
   * "No more stops", what the damage costs until then, "Est. loss 4.2 s by lap 26", or the time added
   * for want of a stop to serve it at, "5 s added at the flag".
   */
  readonly note: string;
  /** True for the one the car is doing. */
  readonly selected: boolean;
}

/**
 * The plans boxing and staying out leave, for the call the player may make about the safety car, or
 * else about damage done on the lap.
 * `boxingFor` is the compound the car boxes for as things stand, or null when it stays out: boxing is
 * then for the compound its team would pick. `raceTimeInSeconds` is the time now, for the penalties
 * given by then, and `planAfter` gives the player's race on a choice. Empty when the player's car is no
 * longer running.
 */
export function pitPlansView(
  { world, season, playerDriverId }: Career,
  timeline: RaceTimeline,
  { lap, safetyCarCalledOnLap }: CallSlot,
  {
    boxingFor,
    raceTimeInSeconds,
  }: { readonly boxingFor: TyreCompound | null; readonly raceTimeInSeconds: number },
  planAfter: (boxFor: TyreCompound | null) => Strategy,
): readonly PitPlan[] {
  const { balance } = world;
  const circuit = byId(world.circuits, nextCircuitIdOf(season) ?? '');
  const safetyCar = timeline.safetyCarPeriods.find(
    ({ calledOnLap }) => calledOnLap === safetyCarCalledOnLap,
  );
  const hit = safetyCar ? undefined : damageToAnswerAt(timeline, playerDriverId, lap, Infinity);
  const car = timeline.cars.find(({ entry }) => entry.driverId === playerDriverId);
  const atLapStart = car?.lapStates[lap - 1];
  const tyresOn = atLapStart && currentCompound(atLapStart);
  if (!circuit || !(safetyCar ?? hit) || !car || !atLapStart || !tyresOn) return [];
  const damage = damageAt(timeline, { car, lapsCompleted: lap - 1 }, Infinity);
  const penalty = penaltyAtStopOn(timeline, playerDriverId, { stopLap: lap, raceTimeInSeconds });

  const boxFor = boxingFor ?? teamsCompound() ?? tyresOn;
  const stayingOut = planAfter(null);
  const nextStop = stayingOut.stops.find((stop) => stop.lap > lap);
  return [
    {
      label: `Box for ${COMPOUND_NAMES[boxFor]}`,
      stints: stintsOf(planAfter(boxFor), timeline.laps),
      note: rejoinNoteOf(
        placeAfterLosing(
          timeline,
          playerDriverId,
          safetyCar?.calledAtInSeconds ?? hit?.timeInSeconds ?? 0,
          timeLostBoxing(),
        ),
      ),
      selected: boxingFor !== null,
    },
    {
      label: 'Stay out',
      stints: stintsOf(stayingOut, timeline.laps),
      note:
        hit && damage
          ? stayingOutLossOf(
              damage,
              { lap, nextStopLap: nextStop?.lap ?? null, laps: timeline.laps },
              balance.damage,
            )
          : nextStop
            ? `Next stop on lap ${nextStop.lap}`
            : penalty > 0
              ? `${penalty} s added at the flag`
              : 'No more stops',
      selected: boxingFor === null,
    },
  ];

  /*
   * What boxing costs from the moment there was a choice to make. A damaged car has also lost time in
   * the contact, and loses more on the rest of the lap.
   */
  function timeLostBoxing(): number {
    if (!circuit) return 0;
    const extra = wingChangeInSeconds(damage, timeline.laps - lap, balance.damage) + penalty;
    if (safetyCar) {
      const isOutLapRaced = lap === safetyCar.lastLap;
      return safetyCarStopCostInSeconds(circuit, balance, { isOutLapRaced }) + extra;
    }
    const lostOnLap = hit
      ? hit.lostTimeInSeconds + damageLossInSecondsPerLap(damage) * (1 - hit.share)
      : 0;
    return stopCostInSeconds(circuit, balance.tyres) + extra + lostOnLap;
  }

  function teamsCompound(): TyreCompound | undefined {
    if (!circuit || !atLapStart || !tyresOn) return undefined;
    const atStart = timeline.raceStates[0];
    const outlook = atStart && { forecast: forecastOf(atStart.weather), safetyCar };
    const stop = stopOnLapPlanner(
      circuit,
      balance,
      outlook,
    )({
      tyresOn: { compound: tyresOn, tyreAge: atLapStart.tyreAge },
      lap,
      usedCompounds: compoundsUsed(atLapStart),
      damage,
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
