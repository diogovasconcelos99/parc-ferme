/**
 * What penalties for contact do over a race: how many there are, where they end up, and whether those
 * added at the flag change the result.
 */
import type { World } from '../engine';
import type { RaceResult } from '../engine/racing';

export interface PenaltyOutcomes {
  readonly given: number;
  /** Those of them for contact that put the other car out, which are bigger. */
  readonly forRetiringContact: number;
  /** Where they ended up: each penalty given is in one of these four. */
  readonly servedRacing: number;
  /** Served on a lap a safety car was out, the one it was called on included. */
  readonly servedWithSafetyCar: number;
  readonly addedAtFlag: number;
  /** Not served, and not added either: the car had retired or was disqualified. */
  readonly neverCounted: number;
  /** Whether any classified car finishes elsewhere than where it crossed the line among them. */
  readonly changesOrder: boolean;
  /** The same for the first three places, whoever is in them. */
  readonly changesPodium: boolean;
  readonly changesWinner: boolean;
}

/** The penalties of a race and what they did to its result. */
export function penaltyOutcomesOf(
  { classified, details }: RaceResult,
  {
    retiringContactPenaltyInSeconds,
  }: Pick<World['balance']['penalties'], 'retiringContactPenaltyInSeconds'>,
): PenaltyOutcomes {
  const {
    penalties = [],
    safetyCars = [],
    lapsDown = [],
    gapsToLeaderInSeconds = [],
  } = details ?? {};
  const served = penalties.flatMap(({ servedOnLap }) => (servedOnLap === null ? [] : servedOnLap));
  const servedWithSafetyCar = served.filter((lap) =>
    safetyCars.some(({ calledOnLap, lastLap }) => lap >= calledOnLap && lap <= lastLap),
  ).length;

  const addedInSeconds = new Map(classified.map(({ driverId }) => [driverId, 0]));
  let addedAtFlag = 0;
  for (const { driverId, sizeInSeconds, servedOnLap } of penalties) {
    const addedSoFarInSeconds = addedInSeconds.get(driverId);
    if (servedOnLap !== null || addedSoFarInSeconds === undefined) continue;
    addedInSeconds.set(driverId, addedSoFarInSeconds + sizeInSeconds);
    addedAtFlag += 1;
  }

  /*
   * The gaps have the added penalties in them, so taking those off gives the order over the line. Each
   * is to the first car on as many laps.
   */
  const overTheLine = classified
    .map(({ driverId }, place) => ({
      driverId,
      lapsDown: lapsDown[place] ?? 0,
      gapInSeconds: (gapsToLeaderInSeconds[place] ?? 0) - (addedInSeconds.get(driverId) ?? 0),
    }))
    .sort((a, b) => a.lapsDown - b.lapsDown || a.gapInSeconds - b.gapInSeconds);
  const changesTop = (places: number) =>
    classified
      .slice(0, places)
      .some(({ driverId }, place) => driverId !== overTheLine[place]?.driverId);

  return {
    given: penalties.length,
    forRetiringContact: penalties.filter(
      ({ sizeInSeconds }) => sizeInSeconds === retiringContactPenaltyInSeconds,
    ).length,
    servedRacing: served.length - servedWithSafetyCar,
    servedWithSafetyCar,
    addedAtFlag,
    neverCounted: penalties.length - served.length - addedAtFlag,
    changesOrder: changesTop(classified.length),
    changesPodium: changesTop(3),
    changesWinner: changesTop(1),
  };
}
