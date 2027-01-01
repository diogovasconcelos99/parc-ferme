/**
 * Public API of the racing context. Import from here, never from its files.
 *
 * A race weekend: circuits, entries, qualifying and the race, their results, points and standings.
 */
export { raceBalanceSchema } from './balance';
export { overtakingSpotsOf, pitEntryAtOf, type OvertakingSpot } from './overtakingSpots';
export { carAndDriverPace } from './pace';
export { simulateQualifying } from './qualifying';
export { raceOnGrid, simulateRace, type PlayerStrategy, type RaceInput } from './race';
export {
  firstLapChangedBy,
  playRace,
  playerRaceOf,
  raceWithPlayerStops,
  runRace,
  stopsAfterCall,
  withCall,
  withWeatherPlan,
  type PlayerRace,
  type RaceCall,
} from './playerRace';
export { endsFightBack, fightBackStartedByPass } from './battles';
export { damageLossInSecondsPerLap, wingChangeInSeconds, withDamage } from './damage';
export { pendingPenaltyInSeconds } from './penalties';
export { planTimeInSeconds } from './planTime';
export {
  isSlowedBySafetyCar,
  lastLapPitLossInSeconds,
  safetyCarStopCostInSeconds,
} from './safetyCar';
export {
  breaksPitRules,
  createRace,
  followingGapOf,
  isRaceFinished,
  lapsToFlag,
  passOddsOnNextLap,
  raceResultOf,
  runToFlag,
  stepLap,
  strategyProblems,
} from './raceState';
export { raceWeatherOf, weatherOutlookOf, wetnessOnLap, type WeatherOutlook } from './weather';
export { forecastOf, type Forecast } from './forecast';
export {
  circuitSchema,
  DRY_COMPOUNDS,
  entrySchema,
  failuresAreBackOfGrid,
  pointsSchema,
  raceResultSchema,
  type CarDamage,
  type CarState,
  type Circuit,
  type Entry,
  type Incident,
  type OvertakingMove,
  type Penalty,
  type PlannedStop,
  type PointsSystem,
  type RaceResult,
  type RaceState,
  type SafetyCar,
  type RetirementCause,
  type Strategy,
  type TyreCompound,
} from './schema';
export {
  aiStrategies,
  stopOnLapPlanner,
  strategyOptions,
  strategyTimeBehindFastestInSeconds,
  type StrategyOption,
} from './strategyOptions';
export {
  lapIncidentsOf,
  lapPassesOf,
  lapTimeLossesOf,
  lapTimingPointsOf,
  timingPointShares,
  TIMING_POINTS_PER_SECTOR,
  type SectorEnds,
  type TimedIncident,
  type TimeLoss,
  type TimedPass,
} from './sectorTimes';
export { stintsOf, type Stint } from './stints';
export { strategyOfCode } from './strategyCode';
export {
  compoundsUsed,
  isChangeForWeather,
  lastLapBeforeCliff,
  meetsCompoundRule,
  stopCostInSeconds,
  currentCompound,
  tyreEstimates,
  type TyreEstimate,
} from './tyres';
export { constructorStandings, driverStandings, type Standing } from './standings';
