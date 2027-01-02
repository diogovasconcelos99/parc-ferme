/** Tuning knobs of the race model. */
import { z } from 'zod';

/** How one tyre compound performs at a circuit of the reference tyre stress, 3, and lap. */
const compoundBalanceSchema = z
  .strictObject({
    /** The time the compound adds to every lap on fresh tyres, in seconds: 0 for the soft. */
    paceOffsetInSeconds: z.number().min(0),
    /**
     * The time each worn lap adds to every lap after it, before the cliff, in seconds. Lap times
     * grow in a straight line with tyre age, so a stint's lost time grows with its length squared.
     */
    wearInSecondsPerLap: z.number().min(0),
    /** The worn laps after which the tyre falls off its cliff and loses far more each lap. */
    cliffLap: z.number().min(0),
    /** The extra time each worn lap past the cliff adds, on top of the wear, in seconds. */
    dropOffInSecondsPerLap: z.number().min(0),
  })
  .readonly();

/** What a wet track costs each kind of tyre (see `wetTrackLossInSeconds` in tyres.ts). */
const wetTrackBalanceSchema = z
  .strictObject({
    /** The wetness from which intermediates are quicker than slicks, and the track counts as wet. */
    wetFrom: z.number().gt(0).max(1),
    /** The wetness from which full wets are quicker than intermediates. */
    veryWetFrom: z.number().gt(0).max(1),
    /**
     * How much slower each tyre's lap is on a soaked track, of wetness 1, than on a dry one, in
     * seconds: a track half as wet costs half of it. How far the three are apart also sets what the
     * wet tyres lose on a dry track, as the crossovers above always hold.
     */
    slickLossInSeconds: z.number().min(0),
    intermediateLossInSeconds: z.number().min(0),
    wetLossInSeconds: z.number().min(0),
  })
  .refine(({ wetFrom, veryWetFrom }) => wetFrom < veryWetFrom, 'Very wet must be wetter than wet')
  .refine(
    ({ slickLossInSeconds, intermediateLossInSeconds, wetLossInSeconds }) =>
      slickLossInSeconds > intermediateLossInSeconds &&
      intermediateLossInSeconds > wetLossInSeconds,
    'Water must cost slicks the most and full wets the least',
  )
  .readonly();

/** How lap times are made: pace in seconds, the compounds, and how circuits wear tyres. */
const tyreBalanceSchema = z
  .strictObject({
    /**
     * The lap time of a car with the top pace on fresh softs, with no noise, in seconds, at a
     * circuit without a reference lap of its own. It is also the lap the compounds' wear is
     * written for (see `lapTimeWearShare`).
     */
    referenceLapInSeconds: z.number().positive(),
    /** What one point of race pace is worth on a lap, in seconds. */
    pacePointInSeconds: z.number().min(0),
    /**
     * How much faster tyres wear for each step of tyre stress above 3, as a factor: each step
     * multiplies the wear by it, and each step below 3 divides by it.
     */
    stressWearFactor: z.number().positive(),
    /**
     * How much of a circuit's lap time goes into its tyre wear, from 0 to 1. At 0, a lap wears tyres
     * the same however long it is. At 1, a lap 20% longer than `referenceLapInSeconds` wears them 20%
     * more, and one 20% shorter 20% less.
     */
    lapTimeWearShare: z.number().min(0).max(1),
    compounds: z
      .strictObject({
        soft: compoundBalanceSchema,
        medium: compoundBalanceSchema,
        hard: compoundBalanceSchema,
        intermediate: compoundBalanceSchema,
        wet: compoundBalanceSchema,
      })
      .readonly(),
    wetTrack: wetTrackBalanceSchema,
    /**
     * The time a new set loses on its out-lap, the first lap after a stop, while its tyres are
     * cold, in seconds. The set a car starts the race on loses nothing. Optional, as saves may not
     * have it: without it, new tyres are at their best straight away.
     */
    outLapLossInSeconds: z.number().min(0).optional(),
  })
  .readonly();

/** The rules on tyres and stops. They move to the ruleset when series become data. */
const pitRulesSchema = z
  .strictObject({
    /**
     * How many different dry compounds a car must use, so with 2 every car stops at least once. One
     * that has raced on intermediates or full wets is exempt.
     */
    minimumDryCompounds: z.number().int().min(1),
  })
  .readonly();

/** How AI teams vary their strategies around the fastest plan. */
const aiStrategyBalanceSchema = z
  .strictObject({
    /**
     * How close to the fastest plan, in seconds over the race, a plan must be for an AI car to
     * pick it: the closer, the likelier. 0 puts every car on the fastest plan.
     */
    planWindowInSeconds: z.number().min(0),
    /**
     * The most laps an AI car moves each of its stops from the plan's lap, earlier or later, at
     * random. 0 keeps every stop on its planned lap.
     */
    maxStopLapShift: z.number().int().min(0),
    /**
     * The same for a stop planned while the track is wet or rain is ahead, from its best lap in the
     * forecast. Each car draws it once for each of those stops.
     */
    maxWeatherStopLapShift: z.number().int().min(0),
  })
  .readonly();

/** Where cars stand when the race state starts them off the grid. */
const startBalanceSchema = z
  .strictObject({
    /** How far each grid slot starts behind the one ahead of it, in seconds: pole starts at 0. */
    gapInSecondsPerGridSlot: z.number().min(0),
  })
  .readonly();

/** How cars fight over a place at overtaking spots. */
const battleBalanceSchema = z
  .strictObject({
    /**
     * What a tow is worth at the strongest spot, in seconds a lap of pace advantage: weaker spots
     * are worth their share of it. A car no quicker than the one ahead gains all of it. A quicker
     * car only counts as at least this much quicker, so a tow never adds to a big advantage.
     */
    towInSeconds: z.number().min(0),
    /** What a car close behind another loses over a whole lap in its dirty air, in seconds. */
    dirtyAirInSecondsPerLap: z.number().min(0),
    /** What a move costs both cars, whether it passes or is denied, in seconds. */
    fightLossInSeconds: z.number().min(0),
    /** The denied moves for each pass, for a car right on the tail of the one ahead. */
    deniedMovesPerPass: z.number().min(0),
    /**
     * How much quicker a lap than the car ahead, on pace and tyres alone, a car must be to get past
     * wherever it catches it, without waiting for a spot, in seconds. Optional: without it, every
     * pass is at a spot.
     */
    passAnywhereAdvantageInSeconds: z.number().positive().optional(),
    /**
     * What a car gains on a slower car that passed it, to take the place back: `advantageInSeconds`
     * added to its pace advantage on that car, for the rest of the lap and `laps` more. Optional:
     * without it, a car passed has no more chance than any other.
     */
    fightBack: z
      .strictObject({ advantageInSeconds: z.number().min(0), laps: z.number().int().min(1) })
      .readonly()
      .optional(),
  })
  .readonly();

/** Contact between cars in a move, and what it does to them (see contact.ts). */
const crashBalanceSchema = z
  .strictObject({
    /** The chance that a move between two cars of equal pace ends in contact. 0 means never. */
    contactChanceAtEqualPace: z.number().min(0).max(1),
    /** How much quicker a lap either car must be for a move to carry no risk, in seconds. */
    noContactPaceGapInSeconds: z.number().positive(),
    /** The share of contacts that retire one of the two cars. */
    oneRetiresShare: z.number().min(0).max(1),
    /** The share of contacts that retire both. In the rest, both cars lose time. */
    bothRetireShare: z.number().min(0).max(1),
    /** The least and the most time a car that carries on loses, in seconds (see lostTime.ts). */
    minimumLostTimeInSeconds: z.number().min(0),
    maximumLostTimeInSeconds: z.number().min(0),
  })
  .refine(
    ({ oneRetiresShare, bothRetireShare }) => oneRetiresShare + bothRetireShare <= 1,
    'The shares of contacts that retire cars cannot add up to more than 1',
  )
  .refine(
    ({ minimumLostTimeInSeconds, maximumLostTimeInSeconds }) =>
      minimumLostTimeInSeconds <= maximumLostTimeInSeconds,
    'The least time lost cannot be more than the most',
  )
  .readonly();

/** The damage contact leaves a car that carries on with (see damage.ts). */
const damageBalanceSchema = z
  .strictObject({
    /**
     * The chance that a car carrying on from contact has each kind of damage: at most one of them
     * from one contact. 0 means never.
     */
    permanentChance: z.number().min(0).max(1),
    frontWingChance: z.number().min(0).max(1),
    blownTyreChance: z.number().min(0).max(1),
    /** The least and the most floor damage costs, in seconds a lap. */
    minimumPermanentLossInSecondsPerLap: z.number().min(0),
    maximumPermanentLossInSecondsPerLap: z.number().min(0),
    /** The least and the most a damaged front wing costs, in seconds a lap. */
    minimumFrontWingLossInSecondsPerLap: z.number().min(0),
    maximumFrontWingLossInSecondsPerLap: z.number().min(0),
    /** What a new front wing adds to the time of a normal stop, in seconds. */
    frontWingChangeInSeconds: z.number().min(0),
    /** What a blown tyre multiplies the circuit's reference lap by. */
    blownTyreLapMultiplier: z.number().min(1),
  })
  .refine(
    ({ permanentChance, frontWingChance, blownTyreChance }) =>
      permanentChance + frontWingChance + blownTyreChance <= 1 + 1e-9,
    'The chances of each kind of damage cannot add up to more than 1',
  )
  .refine(
    ({ minimumPermanentLossInSecondsPerLap, maximumPermanentLossInSecondsPerLap }) =>
      minimumPermanentLossInSecondsPerLap <= maximumPermanentLossInSecondsPerLap,
    'The least floor damage cannot cost more than the most',
  )
  .refine(
    ({ minimumFrontWingLossInSecondsPerLap, maximumFrontWingLossInSecondsPerLap }) =>
      minimumFrontWingLossInSecondsPerLap <= maximumFrontWingLossInSecondsPerLap,
    'The least front wing damage cannot cost more than the most',
  )
  .readonly();

/** Who is blamed for contact, and the time penalties that follow (see penalties.ts). */
const penaltyBalanceSchema = z
  .strictObject({
    /** The share of contacts that are the attacking driver's fault. 0 means none. */
    attackerAtFaultShare: z.number().min(0).max(1),
    /** The share that are the other driver's fault. The rest are racing incidents. */
    defenderAtFaultShare: z.number().min(0).max(1),
    /** The penalty for contact the other car carries on from, in seconds. */
    contactPenaltyInSeconds: z.number().min(0),
    /** The penalty for contact that puts the other car out of the race, in seconds. */
    retiringContactPenaltyInSeconds: z.number().min(0),
    /**
     * How much time over the race, by the tyre model, a team gives up to serve a penalty sooner, by
     * bringing its next stop forward, in seconds. 0 moves it only when that costs nothing.
     */
    earlierStopWindowInSeconds: z.number().min(0),
  })
  .refine(
    ({ attackerAtFaultShare, defenderAtFaultShare }) =>
      attackerAtFaultShare + defenderAtFaultShare <= 1 + 1e-9,
    "The shares of contacts that are a driver's fault cannot add up to more than 1",
  )
  .readonly();

/** The least and the most time a kind of driver error costs, in seconds (see lostTime.ts). */
const lostTimeRangeSchema = z
  .strictObject({
    minimumLostTimeInSeconds: z.number().min(0),
    maximumLostTimeInSeconds: z.number().min(0),
  })
  .refine(
    ({ minimumLostTimeInSeconds, maximumLostTimeInSeconds }) =>
      minimumLostTimeInSeconds <= maximumLostTimeInSeconds,
    'The least time lost cannot be more than the most',
  )
  .readonly();

/** A driver's own errors, and what they cost (see errors.ts). */
const errorBalanceSchema = z
  .strictObject({
    /** The chance of running wide, which costs a little time, over a race. 0 means never. */
    wideMomentChancePerRace: z.number().min(0).max(1),
    /** The chance of a spin that only costs time, over a race. 0 means never. */
    spinChancePerRace: z.number().min(0).max(1),
    /** The chance of an error that retires the car, over a race. 0 means never. */
    retirementChancePerRace: z.number().min(0).max(1),
    /** What tyres past their cliff multiply the chances of a wide moment and of a spin by. */
    pastCliffTimeLossMultiplier: z.number().min(1),
    /** The same for the chance of retiring. */
    pastCliffRetirementMultiplier: z.number().min(1),
    /** What a wet track multiplies the chances of a wide moment and of a spin by. */
    wetTimeLossMultiplier: z.number().min(1),
    /** The same for the chance of retiring. */
    wetRetirementMultiplier: z.number().min(1),
    /** What the wrong tyre for a wet track multiplies all three chances by, on top of that. */
    wrongTyreMultiplier: z.number().min(1),
    wideMomentLostTime: lostTimeRangeSchema,
    spinLostTime: lostTimeRangeSchema,
  })
  .readonly();

/** What a car about to be lapped and the one lapping it lose as it lets it by (see blueFlags.ts). */
const blueFlagBalanceSchema = z
  .strictObject({
    /** What a lapped car loses, in seconds, before the variation. 0 means no blue flags at all. */
    lappedCarLossInSeconds: z.number().min(0),
    /** What the car lapping it loses, in seconds, before the variation. */
    lappingCarLossInSeconds: z.number().min(0),
    /** How far either way from its average each loss can be, in seconds, though never below 0. */
    lossVariationInSeconds: z.number().min(0),
  })
  .readonly();

/** When a crash stops the race (see redFlag.ts). Mechanical failures never do. */
const redFlagBalanceSchema = z
  .strictObject({
    /** The chance that contact or a driver error that retires one car stops it. 0 means never. */
    chanceWhenOneCarRetires: z.number().min(0).max(1),
    /** The same for contact that retires both cars. */
    chanceWhenBothCarsRetire: z.number().min(0).max(1),
  })
  .readonly();

/** When the safety car comes out, and what it changes (see safetyCar.ts). */
const safetyCarBalanceSchema = z
  .strictObject({
    /** The chance that contact or a driver error that retires a car brings it out. 0 means never. */
    chanceAfterCrash: z.number().min(0).max(1),
    /** The chance that a mechanical failure brings it out. 0 means never. */
    chanceAfterMechanicalFailure: z.number().min(0).max(1),
    /**
     * The fewest and the most laps it stays out, counting the lap it is called on. It stays longer
     * than the most when the last car needs more laps to catch the queue.
     */
    shortestStayInLaps: z.number().int().min(1),
    longestStayInLaps: z.number().int().min(1),
    /** What the yellow flag pace multiplies a lap by, before the safety car joins. */
    yellowLapMultiplier: z.number().min(1),
    /** What driving behind the safety car multiplies a lap by: more, so that the field closes up. */
    queueLapMultiplier: z.number().min(1),
    /**
     * What a lap is multiplied by for a car still to catch the queue once the safety car has joined:
     * less than the yellow flag pace, so that the back of the field gets there sooner.
     */
    catchUpLapMultiplier: z.number().min(1),
    /** How far apart cars queue behind it, in seconds, before each car's noise (see raceNoise.ts). */
    queueGapInSeconds: z.number().min(0),
    /** The share of the circuit's pit loss that a stop costs while it is out. */
    pitLossShare: z.number().min(0).max(1),
    /**
     * The least and the most time over the rest of the race that a stop must gain for a team to
     * make it while the safety car is out, in seconds. Each team draws its own between the two.
     */
    leastGainToBoxInSeconds: z.number(),
    mostGainToBoxInSeconds: z.number(),
    /**
     * The same for a stop that changes to or from intermediates or full wets, after what the stop
     * costs. Below 0 a team boxes even at that much of a loss, for the places it may gain.
     */
    leastGainToBoxForWeatherInSeconds: z.number(),
    mostGainToBoxForWeatherInSeconds: z.number(),
  })
  .refine(
    ({ shortestStayInLaps, longestStayInLaps }) => shortestStayInLaps <= longestStayInLaps,
    'The shortest stay cannot be longer than the longest',
  )
  .refine(
    ({ yellowLapMultiplier, queueLapMultiplier }) => yellowLapMultiplier <= queueLapMultiplier,
    'Cars cannot catch a queue that is quicker than the yellow flag pace',
  )
  .refine(
    ({ yellowLapMultiplier, catchUpLapMultiplier }) => catchUpLapMultiplier <= yellowLapMultiplier,
    'Cars catching the queue cannot be slower than the yellow flag pace',
  )
  .refine(
    ({ leastGainToBoxInSeconds, mostGainToBoxInSeconds }) =>
      leastGainToBoxInSeconds <= mostGainToBoxInSeconds,
    'The least gain to box cannot be more than the most',
  )
  .refine(
    ({ leastGainToBoxForWeatherInSeconds, mostGainToBoxForWeatherInSeconds }) =>
      leastGainToBoxForWeatherInSeconds <= mostGainToBoxForWeatherInSeconds,
    'The least gain to box for the weather cannot be more than the most',
  )
  .readonly();

/** How often it rains, and what showers do to the track (see weather.ts). */
const weatherBalanceSchema = z
  .strictObject({
    /** What every circuit's rain chance is multiplied by. 0 means it never rains. */
    rainChanceMultiplier: z.number().min(0),
    /** The chance that a race it rains in has a second shower. */
    secondShowerChance: z.number().min(0).max(1),
    /** The shortest and the longest a shower lasts, as shares of the race's laps. */
    shortestShowerShare: z.number().min(0),
    longestShowerShare: z.number().min(0),
    /** The earliest and the latest a shower starts, in the same shares: below 0 is before the race. */
    earliestStartShare: z.number(),
    latestStartShare: z.number(),
    /** The weakest and the strongest a shower is: how wet it makes the track in the end. */
    leastStrength: z.number().min(0).max(1),
    mostStrength: z.number().min(0).max(1),
    /** How much of the way up to the rain's strength the track gets on each lap it soaks. */
    soakingShare: z.number().gt(0).max(1),
    /** How much wetness the track would lose over a whole race without rain. */
    dryingPerRace: z.number().gt(0),
  })
  .refine(
    ({ shortestShowerShare, longestShowerShare }) => shortestShowerShare <= longestShowerShare,
    'The shortest shower cannot last longer than the longest',
  )
  .refine(
    ({ earliestStartShare, latestStartShare }) => earliestStartShare <= latestStartShare,
    'The earliest start of a shower cannot come after the latest',
  )
  .refine(
    ({ leastStrength, mostStrength }) => leastStrength <= mostStrength,
    'The weakest shower cannot be stronger than the strongest',
  )
  .readonly();

/** When a car in the race state gets past the one ahead, and what happens when it cannot. */
const overtakingBalanceSchema = z
  .strictObject({
    /**
     * The gap to the car ahead, at the start of a lap or of the way to an overtaking spot, at which a
     * car keeps half of its pass chance, in seconds. A car held up right behind keeps all of it, and
     * the share falls along a bell curve from there (see `gapShareOf`). The dirty air and the denied
     * moves fade along the same curve. Optional, as older saves do not have it and keep the gap
     * threshold below, which it replaces.
     */
    halfPassChanceGapInSeconds: z.number().positive().optional(),
    /**
     * Older saves only: how close behind the car ahead a car must start a lap to try a pass, in
     * seconds.
     */
    gapThresholdInSeconds: z.number().min(0).optional(),
    /**
     * How much quicker than the car ahead a car must be on the lap for an even chance (50%) to pass
     * it, in seconds: both laps as they would be in clean air without the lap noise, so a car passes
     * on its pace and tyres, never on a lucky lap. The chance grows smoothly from 0 for a car that is
     * no quicker towards 1. The higher this is, the harder passing gets. Optional, as older saves do
     * not have it and keep the two deltas below, which it replaces.
     */
    evenPassChanceDeltaInSeconds: z.number().positive().optional(),
    /** Older saves only: how much quicker a car must be on the lap to be sure to pass, in seconds. */
    paceDeltaInSeconds: z.number().min(0).optional(),
    /**
     * Older saves only: gives a quicker car up to the pace delta a chance to pass, which grows with
     * the square of how much quicker it is. This is how much quicker it would have to be for the
     * chance to reach 1, in seconds. Without it, a car up to the pace delta quicker never passes.
     */
    passChanceDeltaInSeconds: z.number().positive().optional(),
    /**
     * How far behind the car ahead a car ends a lap when it is held up, unable to pass, in
     * seconds, before each lap's noise (see raceNoise.ts). It keeps the running order the order of
     * race times.
     */
    followingGapInSeconds: z.number().min(0),
    /**
     * How much quicker than the car ahead a car must be to be sure to pass, in seconds, on the even
     * pass chance's curve. Optional: without it the chance never reaches 1.
     */
    certainPassAdvantageInSeconds: z.number().positive().optional(),
    /**
     * Battles at the circuit's overtaking spots. Optional: without it, passing is settled once a
     * lap, at the line.
     */
    battles: battleBalanceSchema.optional(),
  })
  .refine(
    ({ evenPassChanceDeltaInSeconds = 0, certainPassAdvantageInSeconds }) =>
      certainPassAdvantageInSeconds === undefined ||
      certainPassAdvantageInSeconds > evenPassChanceDeltaInSeconds,
    'A certain pass needs a bigger advantage than an even chance',
  )
  .refine(
    ({ evenPassChanceDeltaInSeconds, paceDeltaInSeconds }) =>
      evenPassChanceDeltaInSeconds !== undefined || paceDeltaInSeconds !== undefined,
    'Overtaking needs an even pass chance delta, or a pace delta',
  )
  .refine(
    ({ halfPassChanceGapInSeconds, gapThresholdInSeconds }) =>
      halfPassChanceGapInSeconds !== undefined || gapThresholdInSeconds !== undefined,
    'Overtaking needs a half pass chance gap, or a gap threshold',
  )
  .refine(
    ({ halfPassChanceGapInSeconds, followingGapInSeconds }) =>
      halfPassChanceGapInSeconds === undefined ||
      halfPassChanceGapInSeconds > followingGapInSeconds,
    'The pass chance must halve further back than the following gap',
  )
  .readonly();

/**
 * How teammates' mechanical failures are evened out: for each one more failure a driver has had
 * than their teammate over the last `seasons` seasons, their failure chance falls by
 * `chanceChangePerFailure` of itself and the teammate's rises by the same share.
 */
export const failureBalancingSchema = z
  .strictObject({
    chanceChangePerFailure: z.number().min(0).max(1),
    /** How many seasons count, the one being raced included. */
    seasons: z.number().int().min(1),
  })
  .readonly();

/*
 * A plain object, not read-only, so the world's balance can spread its fields: they sit at the top
 * level of balance.json.
 */
export const raceBalanceSchema = z.strictObject({
  /** How much car rating and driver skill count towards race pace. Must add up to 1. */
  weights: z
    .strictObject({ car: z.number().min(0).max(1), driver: z.number().min(0).max(1) })
    .refine(({ car, driver }) => Math.abs(car + driver - 1) < 1e-9, 'Weights must add up to 1')
    .readonly(),
  /** Standard deviation of the per-race randomness, in rating points. */
  raceNoise: z.number().min(0),
  /** Standard deviation of the randomness of a qualifying lap, in rating points. */
  qualifyingNoise: z.number().min(0),
  /**
   * A car's chance of failing to set a qualifying time, as a share of its chance of failing in
   * the race: qualifying is much shorter. 1 makes them equal.
   */
  qualifyingFailureShare: z.number().min(0).max(1),
  /**
   * Older saves only: ignored. A lap's noise is a share of the circuit's lap (see raceNoise.ts).
   */
  lapNoiseInSeconds: z.number().min(0).optional(),
  failureBalancing: failureBalancingSchema,
  start: startBalanceSchema,
  overtaking: overtakingBalanceSchema,
  crashes: crashBalanceSchema,
  damage: damageBalanceSchema,
  penalties: penaltyBalanceSchema,
  errors: errorBalanceSchema,
  blueFlags: blueFlagBalanceSchema,
  safetyCar: safetyCarBalanceSchema,
  redFlags: redFlagBalanceSchema,
  weather: weatherBalanceSchema,
  tyres: tyreBalanceSchema,
  pitRules: pitRulesSchema,
  aiStrategy: aiStrategyBalanceSchema,
});

export type RaceBalance = Readonly<z.infer<typeof raceBalanceSchema>>;
export type TyreBalance = z.infer<typeof tyreBalanceSchema>;
export type OvertakingBalance = z.infer<typeof overtakingBalanceSchema>;
export type CrashBalance = z.infer<typeof crashBalanceSchema>;
export type DamageBalance = z.infer<typeof damageBalanceSchema>;
export type PenaltyBalance = z.infer<typeof penaltyBalanceSchema>;
export type ErrorBalance = z.infer<typeof errorBalanceSchema>;
export type SafetyCarBalance = z.infer<typeof safetyCarBalanceSchema>;
export type RedFlagBalance = z.infer<typeof redFlagBalanceSchema>;
export type WeatherBalance = z.infer<typeof weatherBalanceSchema>;
export type BattleBalance = z.infer<typeof battleBalanceSchema>;
