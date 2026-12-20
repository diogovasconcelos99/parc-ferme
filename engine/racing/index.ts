/**
 * Public API of the racing context. Import from here, never from its files.
 *
 * A race weekend: circuits, entries, qualifying and the race, their results, points and standings.
 */
export {
  raceBalanceSchema,
  type AiStrategyBalance,
  type OvertakingBalance,
  type TyreBalance,
} from './balance';
export {
  nextDecisionPoint,
  planAnswer,
  stopsAfterAnswer,
  type DecisionAnswer,
  type DecisionPoint,
  type PlayerRace,
  type RaceCall,
} from './decisionPoints';
export { carAndDriverPace } from './pace';
export { DEFAULT_PIT_WINDOW_LAPS, pitWindowOf, type PitWindow } from './pitWindow';
export { simulateQualifying, type QualifyingInput, type QualifyingOutcome } from './qualifying';
export {
  raceOnGrid,
  simulateRace,
  type PlayerStrategy,
  type RaceInput,
  type RaceStartInput,
} from './race';
export {
  answerDecisionPoint,
  playerRaceOf,
  raceWithPlayerStops,
  runDecisionLap,
  runRace,
  runToDecisionPoint,
  type RacePiece,
} from './raceInPieces';
export {
  applyRaceAction,
  createRace,
  currentCompound,
  isRaceFinished,
  lapsToFlag,
  raceResultOf,
  runToFlag,
  stepLap,
  strategyActions,
  strategyProblems,
  type RaceSetup,
} from './raceState';
export {
  carStateSchema,
  circuitSchema,
  entrySchema,
  failuresAreBackOfGrid,
  plannedStopSchema,
  pointsSchema,
  raceActionSchema,
  raceDetailsSchema,
  raceResultSchema,
  raceStateSchema,
  strategyCodeSchema,
  strategySchema,
  tyreCompoundSchema,
  type CarState,
  type Circuit,
  type Entry,
  type PlannedStop,
  type PointsSystem,
  type RaceAction,
  type RaceDetails,
  type RaceResult,
  type RaceState,
  type Strategy,
  type TyreCompound,
} from './schema';
export {
  aiStrategies,
  strategyOptions,
  strategyTimeBehindFastestInSeconds,
  type AiStrategySetup,
  type StrategyOption,
} from './strategyOptions';
export { stintsOf, type Stint } from './stints';
export { strategyCode, strategyOfCode } from './strategyCode';
export { lapTime, wearMultiplier, type LapInput } from './tyres';
export { constructorStandings, driverStandings, type Standing } from './standings';
