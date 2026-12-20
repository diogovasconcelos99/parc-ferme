/**
 * Public API of the live-race feature. Import from here, never from its files.
 *
 * The player's race, watched on its race clock until the flag.
 */
export { LiveRace } from './LiveRace';
export { liveRaceOf, type LiveRaceSoFar } from './liveRaceCache';
export { decisionPromptView, liveRaceView, type DecisionPromptView } from './liveRaceView';
