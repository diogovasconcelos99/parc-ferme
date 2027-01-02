/**
 * Public API of the racing context. Import from here, never from its files.
 *
 * A race weekend: circuits, entries, qualifying and the race, their results, points and standings.
 */
export { raceBalanceSchema, type RaceBalance } from './balance';
export { overtakingSpotsOf, pitEntryAtOf, type OvertakingSpot } from './on-track/overtakingSpots';
export { carAndDriverPace } from './pace';
export { simulateQualifying } from './qualifying';
export { raceOnGrid, simulateRace, type PlayerStrategy, type RaceInput } from './race';
export {
  firstLapChangedBy,
  firstLapChangedByRestart,
  isOnChosenStops,
  playRace,
  playerRaceOf,
  raceWithPlayerStops,
  runRace,
  stopsAfterCall,
  withCall,
  withWeatherPlan,
  type PlayerRace,
  type RaceCall,
  type RestartChoice,
} from './playerRace';
export { endsFightBack, fightBackStartedByPass } from './on-track/battles';
export { damageLossInSecondsPerLap, wingChangeInSeconds, withDamage } from './on-track/damage';
export { pendingPenaltyInSeconds } from './on-track/penalties';
export { planTimeInSeconds } from './strategy/planTime';
export {
  isSlowedBySafetyCar,
  lastLapPitLossInSeconds,
  safetyCarStopCostInSeconds,
} from './on-track/safetyCar';
export { isRestartLap } from './on-track/redFlag';
export {
  restartOutlookOf,
  restartProblems,
  restartTimeBehindFastestInSeconds,
  type RestartOutlook,
} from './strategy/restartOutlook';
export { createRace, type RaceSetup } from './createRace';
export { strategyProblems } from './raceActions';
export { breaksPitRules, raceResultOf } from './raceResult';
export { isFinishNear, isRaceFinished } from './finish';
export { lapsToFlag, runToFlag, stepLap } from './raceState';
export { followingGapOf, passOddsOnNextLap } from './lap/passOdds';
export {
  raceWeatherOf,
  weatherOutlookOf,
  wetnessOnLap,
  type WeatherOutlook,
} from './weather/weather';
export { forecastOf, type Forecast } from './weather/forecast';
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
  type MadeStop,
  type OvertakingMove,
  type BlueFlag,
  type Penalty,
  type PlannedStop,
  type PointsSystem,
  type RaceResult,
  type RaceState,
  type RedFlag,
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
} from './strategy/strategyOptions';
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
export { pitStopsOf, stintsOf, type Stint } from './strategy/stints';
export { strategyOfCode, type RacedStrategy } from './strategy/strategyCode';
export {
  compoundsUsed,
  isChangeForWeather,
  lastLapBeforeCliff,
  meetsCompoundRule,
  stopCostInSeconds,
  currentCompound,
  tyreEstimates,
  type TyreEstimate,
} from './strategy/tyres';
export { constructorStandings, driverStandings, type Standing } from './standings';
