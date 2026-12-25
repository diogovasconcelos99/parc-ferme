/*
 * Public API of the engine: what the UI and the scripts use. It re-exports from the contexts'
 * own public APIs (each folder's index.ts); everything else stays internal to the engine. See
 * ARCHITECTURE.md for the contexts and the direction their dependencies run in.
 */
export {
  advanceRace,
  advanceToSeasonEnd,
  careerSeason,
  careerSeasons,
  careerStartYear,
  createGameState,
  deserializeGameState,
  freeAgentsOf,
  raceAtStart,
  retirePlayer,
  runOffSeason,
  serializeGameState,
  simulateSeasons,
  startCareer,
  startNextSeason,
  upcomingPlayerMarket,
  upcomingRaceWeekend,
  type Career,
  type GameState,
  type OffSeason,
  type UpcomingRaceWeekend,
} from './career';
export {
  ageIn,
  isActive,
  isProspect,
  isRookieIn,
  overallPace,
  type Driver,
  type RetirementReason,
} from './driver';
export { SIT_OUT, type ContractOffer, type PlayerChoice, type PlayerMarket } from './market';
export {
  breaksPitRules,
  constructorStandings,
  compoundsUsed,
  currentCompound,
  driverStandings,
  lastLapBeforeCliff,
  passOddsOnNextLap,
  playRace,
  playerRaceOf,
  raceWithPlayerStops,
  stintsOf,
  stopCostInSeconds,
  stopsAfterCall,
  strategyOfCode,
  strategyProblems,
  strategyTimeBehindFastestInSeconds,
  type CarState,
  type Circuit,
  type Entry,
  type PlayerRace,
  type RaceCall,
  type RaceResult,
  type RaceState,
  type Stint,
  type Standing,
  type Strategy,
  type TyreCompound,
} from './racing';
export {
  driversOfTeam,
  isSeasonComplete,
  lastSeasonsRaced,
  nextCircuitIdOf,
  simulateSeason,
  teamOfDriver,
  type Season,
} from './season';
export {
  average,
  byId,
  compareIds,
  createRng,
  rankAmong,
  standardDeviation,
  type Rng,
} from './shared';
export { developCars, isRegulationYear } from './team';
export {
  careerStats,
  expectedPositions,
  noDriverStats,
  runningCareerStats,
  type CareerStats,
  type Champion,
  type DriverSeason,
  type DriverStats,
  type HeadToHead,
  type TeamSeason,
  type TeamStats,
} from './stats';
export {
  SEED_YEAR,
  circuitOutlineOf,
  isSeedDriver,
  loadSeedWorld,
  type CircuitOutline,
  type OutlinePoint,
  type World,
} from './world';
