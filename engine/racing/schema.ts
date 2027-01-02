/** What a race weekend is run on and what it records: circuits, entries, results and points. */
import { z } from 'zod';
import { idSchema, nameSchema } from '../shared';

const id = idSchema;
const name = nameSchema;

/**
 * A dry tyre, or slick, from the fastest, which wears soonest, to the slowest, which lasts longest.
 * Each one's pace and wear are balance data.
 */
export const dryCompoundSchema = z.enum(['soft', 'medium', 'hard']);

/** The dry compounds, softest first. */
export const DRY_COMPOUNDS: readonly TyreCompound[] = dryCompoundSchema.options;

/** Any tyre: a slick, or one of the two for a wet track, intermediates and full wets. */
export const tyreCompoundSchema = z.enum([...dryCompoundSchema.options, 'intermediate', 'wet']);

export const circuitSchema = z
  .strictObject({
    id,
    /** The circuit's full name. */
    name,
    /** Where the circuit is, in English. Not always the country a race is named after. */
    country: name,
    /** How many laps a race here lasts. */
    laps: z.number().int().min(1),
    /**
     * The time a pit stop costs against staying out, in seconds: the pit lane at its speed limit
     * and the stop itself.
     */
    pitLossInSeconds: z.number().positive(),
    /**
     * How hard the circuit is on tyres, from 1 (gentle) to 5 (severe). The tyre model turns it into
     * how fast tyres wear.
     */
    tyreStress: z.number().int().min(1).max(5),
    /**
     * The quickest lap the tyre model can give here, in seconds: the top pace on fresh softs with
     * no noise. Missing in careers started before it was kept, which use the balance's one.
     */
    referenceLapInSeconds: z.number().positive().optional(),
    /**
     * The chance of rain at some point of a race here, on average: each race draws its own around
     * it, and the balance can turn rain off everywhere (see weather.ts).
     */
    rainChance: z.number().min(0).max(1),
  })
  .readonly();

/** One car on the grid. */
export const entrySchema = z.strictObject({ driverId: id, teamId: id }).readonly();

/** A stop in a strategy: the car comes in at the end of `lap` and leaves on `compound`. */
const plannedStopSchema = z
  .strictObject({
    /** The car's in-lap: the stop's pit loss goes on this lap, and the new set starts the next. */
    lap: z.number().int().min(1),
    compound: tyreCompoundSchema,
  })
  .readonly();

/** A stop a car has made, or a change of tyres while the race was suspended, which is not a pit stop. */
const madeStopSchema = plannedStopSchema
  .unwrap()
  .extend({
    /**
     * Set when the car changed tyres only while the race was suspended after `lap`: it lost no time
     * in the pits. Left out for a pit stop, even one whose new set was changed again in a suspension.
     */
    duringSuspension: z.literal(true).optional(),
  })
  .readonly();

/**
 * A car's plan for a race: its starting compound and its stops, in lap order. Whether it fits a
 * circuit and the pit rules is checked by `strategyProblems`, which needs the circuit's laps.
 */
export const strategySchema = z
  .strictObject({
    startingCompound: tyreCompoundSchema,
    stops: z.array(plannedStopSchema).readonly(),
  })
  .readonly();

/** Why a car did not finish: its own failure, contact with another car, or its driver's error. */
export const retirementCauseSchema = z.enum(['mechanical', 'crash', 'error']);

/**
 * What each kind of damage a car has costs it, in seconds a lap: 0 for a kind it does not have. A car
 * with none at all has null instead.
 */
const carDamageSchema = z
  .strictObject({
    /** Floor damage: stays to the flag. */
    permanentInSecondsPerLap: z.number().min(0),
    /** Until a stop changes the wing. */
    frontWingInSecondsPerLap: z.number().min(0),
    /** Until a stop changes the tyres. */
    blownTyreInSecondsPerLap: z.number().min(0),
  })
  .readonly();

/**
 * One car in a race state. Its randomness comes from the race seed and its grid slot alone, so no
 * other car's strategy or retirement can change it.
 */
const carStateSchema = z
  .strictObject({
    entry: entrySchema,
    /** Where the car started: 0 is pole. It picks the car's draws from the race seed. */
    gridSlot: z.number().int().min(0),
    /**
     * The car's race pace on the day, in pace points: car and driver with the driver's form, plus
     * the race's noise. Fixed when the race starts.
     */
    racePace: z.number(),
    /** The chance of a mechanical failure on each lap, which over the race leaves its reliability. */
    failureChancePerLap: z.number().min(0).max(1),
    /**
     * The laps the car has completed: as many as the race while it is running, one fewer than the lap
     * it retired on once it has, and fewer than the race for a lapped car that has finished.
     */
    lapsCompleted: z.number().int().min(0),
    /**
     * How long the car has taken over the laps completed, in seconds, from the start, where each
     * grid slot sits a little behind the one ahead. Gaps are differences between these.
     */
    raceTimeInSeconds: z.number().min(0),
    /**
     * The lap the car would have run last time round with nobody in its way, in seconds, its noise
     * and any pit loss included, so it differs from the lap it ran only by traffic. Null before the
     * first lap. Kept for showing: the race never reads it.
     */
    cleanAirLastLapInSeconds: z.number().min(0).nullable(),
    /** The compound the car starts on: none until it chooses one, before the first lap. */
    startingCompound: tyreCompoundSchema.nullable(),
    /** The laps done on the set the car is on: 0 when it is fresh. */
    tyreAge: z.number().int().min(0),
    /**
     * The stops already made, in lap order, one a lap at most, with the changes of tyres while the race
     * was suspended. With the starting compound they make the stints.
     */
    stopsMade: z.array(madeStopSchema).readonly(),
    /** The stops still planned, in lap order. */
    plannedStops: z.array(plannedStopSchema).readonly(),
    /** The lap on which the car retired, or null while it is running or once it has finished. */
    retiredOnLap: z.number().int().min(1).nullable(),
    /** Why it retired: null for a car that has not. */
    retirementCause: retirementCauseSchema.nullable(),
    /** The race time a mechanical failure stopped it at, in seconds. Only for a car that had one. */
    failedAtInSeconds: z.number().min(0).optional(),
    /** The driver's chance on each lap of a wide moment, on tyres short of the cliff. */
    wideMomentChancePerLap: z.number().min(0).max(1),
    /** The same for a spin that only costs time. */
    spinChancePerLap: z.number().min(0).max(1),
    /** The same for an error that retires the car. */
    retiringErrorChancePerLap: z.number().min(0).max(1),
    /**
     * The car's race time at each overtaking spot on the last lap, in seconds. Only in a race
     * with battles. Kept for showing: the race never reads it.
     */
    lastLapSpotTimesInSeconds: z.array(z.number().min(0)).readonly().optional(),
    /**
     * The car's race time at the pit entry on the last lap, in seconds. Only from the lap the safety
     * car is called on until cars queue behind it, while it settles what a stop costs.
     */
    lastLapPitEntryInSeconds: z.number().min(0).optional(),
    /** The damage contact has left the car with, or null when it has none. */
    damage: carDamageSchema.nullable(),
    /**
     * How much longer the car's stop on the last lap took than a normal one, for a new front wing and
     * the penalties it served, in seconds. Only for a stop that did.
     */
    lastLapExtraStopInSeconds: z.number().min(0).optional(),
    /**
     * The car's next stop, when its team brought it forward to serve a penalty: the lap it is now on
     * and the one it was planned for before. Until the car next stops. Kept for showing: the race
     * never reads it.
     */
    stopForPenalty: z
      .strictObject({ lap: z.number().int().min(1), plannedForLap: z.number().int().min(1) })
      .readonly()
      .optional(),
    /**
     * The car's planned stops before its team changed them for a safety car, when it weighed a stop on
     * the next lap. Until that lap. The car may start it before the safety car comes out, as a car well
     * behind can bring it out late on the lap before: until then this is still the plan.
     */
    stopsBeforeSafetyCar: z.array(plannedStopSchema).readonly().optional(),
    /**
     * The slower car that passed this one and that it is fighting to get back past, with the laps
     * still to come on which it does. Only in a race with battles.
     */
    fightBack: z
      .strictObject({ againstDriverId: id, lapsLeft: z.number().int().min(1) })
      .readonly()
      .optional(),
  })
  .readonly();

/**
 * A car trying to pass the one ahead: it gets past, or is denied. At an overtaking spot, unless it
 * is quick enough to pass anywhere.
 */
const overtakingMoveSchema = z
  .strictObject({
    /**
     * How far round the lap it happened, from 0 to 1: at a spot, or, for a car quick enough to pass
     * anywhere, where it caught the other.
     */
    at: z.number().gt(0).max(1),
    /** When it happened, in seconds, for a pass where the car caught the other. */
    timeInSeconds: z.number().optional(),
    attackerDriverId: id,
    defenderDriverId: id,
    passed: z.boolean(),
  })
  .readonly();

/** Contact between two cars at a spot, or one driver's own error there, and what it did. */
const incidentSchema = z
  .strictObject({
    /** A driver's own error is a `wide-moment` when it costs little, else an `error`. */
    kind: z.enum(['contact', 'error', 'wide-moment']),
    /** How far round the lap it happened, from 0 to 1: at a spot. */
    at: z.number().gt(0).max(1),
    /** In contact, the attacking car, then the one it was trying to pass; else the car that erred. */
    cars: z
      .array(
        z
          .strictObject({
            driverId: id,
            retired: z.boolean(),
            /** The time a car that carries on lost to it, in seconds. */
            lostTimeInSeconds: z.number().min(0),
            /** The damage it did to a car that carries on. Left out when it did none. */
            damage: carDamageSchema.optional(),
          })
          .readonly(),
      )
      .min(1)
      .max(2)
      .readonly(),
  })
  .readonly();

/** Time a driver must give up for causing contact (see penalties.ts). */
const penaltySchema = z
  .strictObject({
    driverId: id,
    /** The lap of the contact: the penalty is given as the car at fault ends it. */
    givenOnLap: z.number().int().min(1),
    sizeInSeconds: z.number().min(0),
    /**
     * The in-lap of the stop it was served at. Null until then, and for good when the car makes no
     * other stop: the time is then added at the flag.
     */
    servedOnLap: z.number().int().min(1).nullable(),
  })
  .readonly();

/** The laps a safety car is out: the one it is called on, and the last one before racing again. */
const safetyCarLapsShape = {
  calledOnLap: z.number().int().min(1),
  lastLap: z.number().int().min(1),
};

const safetyCarSchema = z
  .strictObject({
    ...safetyCarLapsShape,
    /** The race time from which every car slows, in seconds. */
    calledAtInSeconds: z.number().min(0),
    /**
     * By driver id, the lap on which each car first reaches the pit entry after the call: the one
     * its team weighs a stop on. A car that retires on the lap of the call has none.
     */
    firstPitEntryLaps: z.record(id, z.number().int().min(1)).readonly(),
    /** The lap the leader first drives behind it: every car has had its first pit entry by then. */
    joinsOnLap: z.number().int().min(2),
  })
  .readonly();

/** A red flag as it is called: the race runs on at the yellow flag pace until it stops. */
const redFlagCalledShape = {
  /** The lap of the crash. */
  calledOnLap: z.number().int().min(1),
  /**
   * The race time of the crash, in seconds. Every car slows from then, or from the call of a safety car
   * that came out earlier on the lap.
   */
  calledAtInSeconds: z.number().min(0),
};
const redFlagCalledSchema = z.strictObject(redFlagCalledShape).readonly();

/** The laps of a red flag: the one of the crash, and the one at whose end the race stopped. */
const redFlagLapsShape = {
  calledOnLap: redFlagCalledShape.calledOnLap,
  /** The lap the leader was on at the time of the crash. The restart is on the next one. */
  stoppedAfterLap: z.number().int().min(1),
};

const redFlagSchema = z
  .strictObject({
    ...redFlagCalledShape,
    ...redFlagLapsShape,
    /** By driver id, the race time each running car got to the pit lane at, in seconds. */
    arrivalTimesInSeconds: z.record(id, z.number().min(0)).readonly(),
    /**
     * The race time of the restart, in seconds: when the last car was in, as a suspension adds no race
     * time. Each car starts again a little after it, by its place in the queue.
     */
    restartsAtInSeconds: z.number().min(0),
  })
  .readonly();

/** A car let by as it laps another, which both lose a little time to (see blueFlags.ts). */
const blueFlagSchema = z
  .strictObject({
    lappedDriverId: id,
    lappingDriverId: id,
    /** The lap the lapped car is on. */
    lap: z.number().int().min(1),
    /** How many laps further on the lapping car is, so its own lap is `lap + lapsAhead`. */
    lapsAhead: z.number().int().min(1),
    /** How far round the lap they meet, from 0 to 1. */
    at: z.number().gt(0).max(1),
    /** The race time the lapped car gets there at in clean air, in seconds. */
    timeInSeconds: z.number().min(0),
    lappedCarLostTimeInSeconds: z.number().min(0),
    lappingCarLostTimeInSeconds: z.number().min(0),
  })
  .readonly();

/** A spell of rain, in laps from the start of the race, fractions of a lap included. */
const showerSchema = z
  .strictObject({
    /** Below 0 for one that began before the race. */
    startsAtLap: z.number(),
    /** Past the race's laps for one that outlasts it. */
    endsAtLap: z.number(),
    /** How wet it makes the track if it lasts long enough, from 0 to 1. */
    strength: z.number().min(0).max(1),
  })
  .readonly();

const raceWeatherSchema = z
  .strictObject({
    /** In the order they start: none in a race without rain. */
    showers: z.array(showerSchema).readonly(),
    /** How wet the whole track is on each lap, lap 1 first, from 0 (dry) to 1. */
    wetnessByLap: z.array(z.number().min(0).max(1)).readonly(),
  })
  .readonly();

/** The fastest lap of a race: who set it, on which lap, and its time to the thousandth. */
const fastestLapShape = {
  driverId: id,
  lap: z.number().int().min(1),
  lapTimeInSeconds: z.number().positive(),
};

/** A race in progress. It moves on only through race actions and laps. */
export const raceStateSchema = z
  .strictObject({
    /** The circuit raced on: its laps, pit loss and tyre stress. */
    circuit: circuitSchema,
    /** The race seed: all of the race's randomness comes from it. */
    seed: z.number().int().min(0),
    /**
     * The laps run so far: 0 before the start, the circuit's laps at the flag. Each car has its own
     * count, which stops when it does.
     */
    lapsCompleted: z.number().int().min(0),
    /**
     * Every car: the running ones in running order, which is the order of their race times, then the
     * lapped ones that have finished, by laps completed and then race time, then the retired ones, the
     * latest to retire first.
     */
    cars: z.array(carStateSchema).readonly(),
    /**
     * The last lap's passes and denied passes, in the order they happened. Only in a race with
     * battles. Kept for showing: the race never reads it.
     */
    lastLapMoves: z.array(overtakingMoveSchema).readonly().optional(),
    /** The last lap's contacts and driver errors, in order. Only in a race with battles. */
    lastLapIncidents: z.array(incidentSchema).readonly().optional(),
    /**
     * The safety car, from the lap it is called on to the last lap it is out: racing starts again on
     * the lap after. Only in a race with battles.
     */
    safetyCar: safetyCarSchema.optional(),
    /**
     * Every safety car of the race so far, in order, the one out now included. Kept for showing and
     * for the result: the race never reads it.
     */
    safetyCars: z.array(safetyCarSchema).readonly(),
    /** The red flag called, until the race stops for it. Only in a race with battles. */
    redFlag: redFlagCalledSchema.optional(),
    /** Every red flag the race has stopped for so far, in order. */
    redFlags: z.array(redFlagSchema).readonly(),
    /**
     * Every blue flag since the start, the last safety car or the last restart, as the last two give
     * lapped cars their laps back. They tell who has let whom by, and what the lapping cars lose on laps
     * still to come.
     */
    blueFlags: z.array(blueFlagSchema).readonly(),
    /**
     * Every penalty of the race so far, in the order given. One still to be served is not in the
     * car's race time, so it changes nothing on track.
     */
    penalties: z.array(penaltySchema).readonly(),
    /**
     * The fastest lap so far, with the race time it was completed at, in seconds. Laps the safety
     * car or a red flag slowed do not count. Null before a car completes one that does. Kept for the
     * result: the race never reads it.
     */
    fastestLap: z
      .strictObject({ ...fastestLapShape, completedAtInSeconds: z.number().min(0) })
      .readonly()
      .nullable(),
    /** Whether moves can end in contact: the career's choice when the race starts. */
    crashesEnabled: z.boolean(),
    /** The weather of the whole race, fixed when it starts. */
    weather: raceWeatherSchema,
  })
  .readonly();

/**
 * A choice that changes a race state. A strategy is applied as a `chooseStartingTyre` and one
 * `pit` for each planned stop.
 */
export const raceActionSchema = z.discriminatedUnion('type', [
  z
    .strictObject({
      type: z.literal('chooseStartingTyre'),
      driverId: id,
      compound: tyreCompoundSchema,
    })
    .readonly(),
  z
    .strictObject({
      type: z.literal('pit'),
      driverId: id,
      lap: z.number().int().min(1),
      compound: tyreCompoundSchema,
    })
    .readonly(),
]);

/**
 * A car's strategy as it was raced, written short to keep saves small: the starting compound's
 * letter, then each stop made as its in-lap and the new compound's letter, such as "M27H" for
 * medium, then hard from lap 28. An R before the letter marks a change of tyres while the race was
 * suspended: "M27RH". `strategyCode` writes one and `strategyOfCode` reads it.
 */
export const strategyCodeSchema = z.string().regex(/^[SMHIW](?:[1-9]\d*R?[SMHIW])*$/);

/**
 * How each car's race went, beyond its position, in the order of the result's own lists: the
 * classified cars, then the retired ones, then the disqualified ones.
 */
const raceDetailsSchema = z
  .strictObject({
    /**
     * Each car's strategy as raced, as a strategy code: the classified cars, then the retired ones,
     * whose stops end where they broke down, then the disqualified ones.
     */
    strategyCodes: z.array(strategyCodeSchema).readonly(),
    /** The lap each retired car retired on, in `retired` order: it completed the ones before. */
    retiredOnLaps: z.array(z.number().int().min(1)).readonly(),
    /** Why each retired car retired, in `retired` order. */
    retirementCauses: z.array(retirementCauseSchema).readonly(),
    /**
     * How many laps short of the race's each classified car finished, in `classified` order, then each
     * disqualified one: 0 for the winner.
     */
    lapsDown: z.array(z.number().int().min(0)).readonly(),
    /**
     * How far each classified car finished behind the winner, or, for a lapped car, behind the first
     * one classified on as many laps, in `classified` order, in seconds to the thousandth: 0 for that
     * car and the winner. Penalties added at the flag are included.
     */
    gapsToLeaderInSeconds: z.array(z.number().min(0)).readonly(),
    /**
     * By any car, one that later retired or was disqualified included. Null if none completed a lap
     * that no safety car or red flag slowed.
     */
    fastestLap: z.strictObject(fastestLapShape).readonly().nullable(),
    /** The laps each safety car was out, in order: empty for a race without one. */
    safetyCars: z.array(z.strictObject(safetyCarLapsShape).readonly()).readonly(),
    /** The laps of each red flag, in order: empty for a race without one. */
    redFlags: z.array(z.strictObject(redFlagLapsShape).readonly()).readonly(),
    /** Every penalty of the race, in the order given: empty for a race without one. */
    penalties: z.array(penaltySchema).readonly(),
    /** Whether intermediates were quicker than slicks on at least one lap. */
    wetRace: z.boolean(),
  })
  .readonly();

export const raceResultSchema = z
  .strictObject({
    circuitId: id,
    /** Every entry in starting order, from qualifying: index 0 started on pole. */
    grid: z.array(entrySchema).readonly(),
    /**
     * Finishers in finishing order: index 0 is the winner. Penalties not served by the flag count, so
     * this can differ from the order they crossed the line in.
     */
    classified: z.array(entrySchema).readonly(),
    /** Cars that did not finish. They have no position. */
    retired: z.array(entrySchema).readonly(),
    /**
     * Cars that took the chequered flag against the pit rules, in the order they finished: they
     * have no position and score nothing, and the cars behind them move up. Missing when there are
     * none, and in results recorded before it was kept.
     */
    disqualified: z.array(entrySchema).readonly().optional(),
    /**
     * Cars whose qualifying ended in a mechanical failure, so they set no time: the back of the
     * grid, in grid order. Missing in results recorded before it was kept.
     */
    qualifyingFailures: z.array(entrySchema).readonly().optional(),
    /**
     * Each car's strategy as raced, and how far it finished behind or the lap it broke down on. Missing
     * in results recorded before they were kept.
     */
    details: raceDetailsSchema.optional(),
  })
  .refine(
    ({ classified, retired, disqualified = [], details }) =>
      details === undefined ||
      (details.strategyCodes.length === classified.length + retired.length + disqualified.length &&
        details.retiredOnLaps.length === retired.length &&
        details.retirementCauses.length === retired.length &&
        details.lapsDown.length === classified.length + disqualified.length &&
        details.gapsToLeaderInSeconds.length === classified.length),
    'The details must list every car of the result, in its order',
  )
  .readonly();

export const pointsSchema = z
  .strictObject({
    /** Points by finishing position: index 0 is the winner. Later positions score nothing. */
    race: z
      .array(z.number().int().min(0))
      .min(1)
      .refine(
        (table) => table.every((value, i) => i === 0 || value <= (table[i - 1] ?? 0)),
        'A lower position cannot score more than a higher one',
      )
      .readonly(),
  })
  .readonly();

export type TyreCompound = z.infer<typeof tyreCompoundSchema>;
export type Circuit = z.infer<typeof circuitSchema>;
export type Entry = z.infer<typeof entrySchema>;
export type PlannedStop = z.infer<typeof plannedStopSchema>;
export type MadeStop = z.infer<typeof madeStopSchema>;
export type Strategy = z.infer<typeof strategySchema>;
export type CarDamage = z.infer<typeof carDamageSchema>;
export type CarState = z.infer<typeof carStateSchema>;
export type RetirementCause = z.infer<typeof retirementCauseSchema>;
export type Incident = z.infer<typeof incidentSchema>;
export type Penalty = z.infer<typeof penaltySchema>;
export type OvertakingMove = z.infer<typeof overtakingMoveSchema>;
export type RaceState = z.infer<typeof raceStateSchema>;
export type BlueFlag = z.infer<typeof blueFlagSchema>;
export type SafetyCar = z.infer<typeof safetyCarSchema>;
export type RedFlag = z.infer<typeof redFlagSchema>;
export type RedFlagCalled = z.infer<typeof redFlagCalledSchema>;
export type Shower = z.infer<typeof showerSchema>;
export type RaceWeather = z.infer<typeof raceWeatherSchema>;
export type RaceAction = z.infer<typeof raceActionSchema>;
export type RaceDetails = z.infer<typeof raceDetailsSchema>;
export type RaceResult = z.infer<typeof raceResultSchema>;
export type PointsSystem = z.infer<typeof pointsSchema>;

/* The cars without a qualifying time start last, so they must be the grid's tail, in its order. */
export function failuresAreBackOfGrid({
  grid,
  qualifyingFailures = [],
}: {
  readonly grid: readonly { readonly driverId: string }[];
  readonly qualifyingFailures?: readonly { readonly driverId: string }[] | undefined;
}): boolean {
  const backOfGrid = grid.slice(grid.length - qualifyingFailures.length);
  return (
    qualifyingFailures.length <= grid.length &&
    qualifyingFailures.every((car, index) => car.driverId === backOfGrid[index]?.driverId)
  );
}
