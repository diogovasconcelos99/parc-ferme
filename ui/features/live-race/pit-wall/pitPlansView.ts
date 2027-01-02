/**
 * What the player has to choose between when the weather changes, the safety car comes out or contact
 * damages their car: boxing or staying out, each as the race plan it leaves. The team's own choice, or
 * the player's in place of it, is the one marked.
 */
import {
  byId,
  compoundsUsed,
  currentCompound,
  damageLossInSecondsPerLap,
  isChangeForWeather,
  nextCircuitIdOf,
  planTimeInSeconds,
  safetyCarStopCostInSeconds,
  stopCostInSeconds,
  stopOnLapPlanner,
  wingChangeInSeconds,
  type Career,
  type Stint,
  type Strategy,
  type TyreCompound,
} from '../../../../engine';
import { damageAt, damageToAnswerAt, stayingOutLossOf } from '../timeline/damage';
import { finalLapOf, stintsToFlag } from '../timeline/lapsDown';
import { penaltyAtStopOn } from '../timeline/penalties';
import type { CallSlot } from './pitCalls';
import { raceForecastOf } from '../timeline/rain';
import { pointTimeAt, raceAt, type RaceTimeline } from '../timeline/raceTimeline';
import { safetyCarAt } from '../timeline/safetyCarPeriods';
import { trackReasonOf, weatherCallAt } from '../timeline/weatherCalls';

/* A loss shown to the tenth of a second: less than this shows as none. */
const LEAST_LOSS_SHOWN_IN_SECONDS = 0.05;

/** One of the two choices. */
interface PitPlan {
  /** The player's whole race on it: the stints so far and the ones it plans. */
  readonly stints: readonly Stint[];
  /** What it leads to, in a sentence or two. */
  readonly note: string;
  /** True for the one the car is doing. */
  readonly selected: boolean;
}

export interface PitPlans {
  /** "Rejoin P13 or better.", then why to: "Track wet from lap 14, new wing, 5 s penalty." */
  readonly boxing: PitPlan;
  /**
   * For a stop for the weather, when the team would ask again and what waiting costs: "Your team asks
   * again on lap 15, est. 3.7 s lost by then." Otherwise "Next stop on lap 26." or "No more stops.",
   * what damage costs until then, "Est. loss 4.2 s by lap 26.", or the time added for want of a stop to
   * serve it at, "5 s added at the flag."
   */
  readonly stayingOut: PitPlan;
}

/**
 * The plans boxing and staying out leave, for the call the player may make about the safety car,
 * damage done on the lap, the weather, or any of them at once.
 * `boxingFor` is the compound the car boxes for as things stand, or null when it stays out: boxing is
 * then for the compound its team would pick. `raceTimeInSeconds` is the time now, so nothing still to
 * happen is given away, and `planAfter` gives the player's race on a choice, once the lap has been run
 * (`runsLap`) for a call about something that has happened on it. Null when there is nothing to choose
 * about, or the player's car is no longer running.
 */
export function pitPlansView(
  { world, season, playerDriverId }: Career,
  timeline: RaceTimeline,
  { lap, safetyCarCalledOnLap }: CallSlot,
  {
    boxingFor,
    raceTimeInSeconds,
  }: { readonly boxingFor: TyreCompound | null; readonly raceTimeInSeconds: number },
  planAfter: (boxFor: TyreCompound | null, options: { readonly runsLap: boolean }) => Strategy,
): PitPlans | null {
  const { balance } = world;
  const circuit = byId(world.circuits, nextCircuitIdOf(season) ?? '');
  const safetyCar = timeline.safetyCarPeriods.find(
    ({ calledOnLap }) => calledOnLap === safetyCarCalledOnLap,
  );
  const hit = damageToAnswerAt(timeline, playerDriverId, lap, raceTimeInSeconds);
  const weatherCall = weatherCallAt(timeline, lap, raceTimeInSeconds);
  const choiceFromInSeconds =
    safetyCar?.calledAtInSeconds ?? hit?.timeInSeconds ?? weatherCall?.timeInSeconds;
  const car = timeline.cars.find(({ entry }) => entry.driverId === playerDriverId);
  const atLapStart = car?.lapStates[lap - 1];
  const from = atLapStart && currentCompound(atLapStart);
  if (!circuit || choiceFromInSeconds === undefined || !car || !atLapStart || !from) return null;

  const damage = damageAt(timeline, { car, lapsCompleted: lap - 1 }, raceTimeInSeconds);
  const penalty = penaltyAtStopOn(timeline, playerDriverId, { stopLap: lap, raceTimeInSeconds });
  const wingChange = wingChangeInSeconds(damage, timeline.laps - lap, balance.damage);
  const forecast = raceForecastOf(timeline);
  /* A safety car already out makes a later stop cheaper too, for as long as it stays. */
  const safetyCarOut = safetyCar ?? safetyCarAt(timeline.safetyCarPeriods, raceTimeInSeconds);
  const safetyCarOnLap = safetyCarOut && lap <= safetyCarOut.lastLap ? safetyCarOut : undefined;
  const outlook = { forecast, safetyCar: safetyCarOnLap };
  const tyresOn = { compound: from, tyreAge: atLapStart.tyreAge };

  const teamsCompound = weatherCall?.compound ?? teamsCompoundOnLap() ?? from;
  const boxFor = boxingFor ?? teamsCompound;
  const options = { runsLap: safetyCar !== undefined || hit !== undefined };
  const stayingOut = planAfter(null, options);
  const nextStop = stayingOut.stops.find((stop) => stop.lap > lap);
  const { running } = raceAt(timeline, raceTimeInSeconds);
  const lastLap = finalLapOf(timeline, running, playerDriverId);
  return {
    boxing: {
      stints: stintsToFlag(planAfter(boxFor, options), lastLap),
      note: [
        rejoinNoteOf(placeAfterLosing(timeline, playerDriverId, choiceFromInSeconds, timeLost())),
        reasonsToBox(),
      ]
        .filter((sentence) => sentence !== '')
        .join(' '),
      selected: boxingFor !== null,
    },
    stayingOut: {
      stints: stintsToFlag(stayingOut, lastLap),
      note: stayingOutNote(),
      selected: boxingFor === null,
    },
  };

  /* Why to box on this lap: "Track wet from lap 14, new wing, 5 s penalty." */
  function reasonsToBox(): string {
    const track =
      from && isChangeForWeather(from, boxFor)
        ? trackReasonOf(forecast, { lap, from, compound: boxFor }, balance.tyres.wetTrack)
        : null;
    const reasons = [
      ...(track === null ? [] : [track]),
      ...(safetyCarOnLap ? ['stop cheaper now'] : []),
      ...((damage?.blownTyreInSecondsPerLap ?? 0) > 0 ? ['fixes the blown tyre'] : []),
      ...(wingChange > 0 ? ['new wing'] : []),
      ...(penalty > 0 ? [`${penalty} s penalty`] : []),
    ].join(', ');
    return reasons === '' ? '' : `${reasons.charAt(0).toUpperCase()}${reasons.slice(1)}.`;
  }

  function stayingOutNote(): string {
    const forWeather = waitingForWeatherNote();
    if (forWeather !== null) return forWeather;
    if (hit && damage) {
      const laps = { lap, nextStopLap: nextStop?.lap ?? null, laps: timeline.laps };
      return `${stayingOutLossOf(damage, laps, balance.damage)}.`;
    }
    if (nextStop) return `Next stop on lap ${nextStop.lap}.`;
    return penalty > 0 ? `${penalty} s added at the flag.` : 'No more stops.';
  }

  /*
   * What waiting leads to when the team would box for the weather: null when it would not, and when
   * it would rather stay out.
   */
  function waitingForWeatherNote(): string | null {
    if (!from || !nextStop || !isChangeForWeather(from, teamsCompound)) return null;
    if (!weatherCall && hit) return null;
    const lostInSeconds = lostByStayingOut();
    if (lostInSeconds >= LEAST_LOSS_SHOWN_IN_SECONDS) {
      return `Your team asks again on lap ${nextStop.lap}, est. ${lostInSeconds.toFixed(1)} s lost by then.`;
    }
    return weatherCall ? `Your team asks again on lap ${nextStop.lap}.` : null;
  }

  /* How much longer the rest of the race takes than boxing now for the compound the team would pick. */
  function lostByStayingOut(): number {
    if (!circuit) return 0;
    const timeOf = ({ stops }: Strategy) =>
      planTimeInSeconds(
        { tyresOn, fromLap: lap, stops: stops.filter((stop) => stop.lap >= lap), damage },
        outlook,
        circuit,
        balance,
      );
    return timeOf(stayingOut) - timeOf(planAfter(teamsCompound, options));
  }

  /*
   * What boxing costs from the moment there was a choice to make. A damaged car has also lost time in
   * the contact, and loses more on the rest of the lap.
   */
  function timeLost(): number {
    if (!circuit) return 0;
    const extra = wingChange + penalty;
    if (safetyCarOnLap) {
      const isOutLapRaced = lap === safetyCarOnLap.lastLap;
      return safetyCarStopCostInSeconds(circuit, balance, { isOutLapRaced }) + extra;
    }
    const lostOnLap = hit
      ? hit.lostTimeInSeconds + damageLossInSecondsPerLap(damage) * (1 - hit.share)
      : 0;
    return stopCostInSeconds(circuit, balance.tyres) + extra + lostOnLap;
  }

  function teamsCompoundOnLap(): TyreCompound | undefined {
    if (!circuit || !atLapStart) return undefined;
    const planStop = stopOnLapPlanner(circuit, balance, outlook);
    const plan = planStop({ tyresOn, lap, usedCompounds: compoundsUsed(atLapStart), damage });
    return plan?.stops[0]?.compound;
  }
}

/*
 * The place a car would have after losing so much time, from the gaps behind it as it had the choice,
 * if no car behind it stopped too. Most do, so it is about the worst it can expect. Null when the car
 * is not running.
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
    const timeOf = (timed: typeof car) =>
      pointTimeAt(timeline, timed, pointsPassed, raceTimeInSeconds) ?? 0;
    return timeOf(car) - timeOf(player.car) < lostInSeconds;
  });
  return index + 1 + overtakenBy.length;
}

/* "Rejoin P13 or better.", as other cars are likely to box too. */
function rejoinNoteOf(place: number | null): string {
  if (place === null) return '';
  return place === 1 ? 'Rejoin P1.' : `Rejoin P${place} or better.`;
}
