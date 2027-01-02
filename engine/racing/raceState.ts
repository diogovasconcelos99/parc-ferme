/**
 * The race state: a race run lap by lap, as `state + action -> new state`. A strategy is applied
 * as race actions before the start (see createRace.ts), and `stepLap` runs one lap for every car at
 * a time (see lap/): lap times from the tyre model, overtaking, contact, pit stops and mechanical
 * failures. `runToFlag` runs every lap still to come at once (the quick sim), and `raceResultOf`
 * turns the finished race into a race result (see raceResult.ts): seasons race this way, through
 * `simulateRace`.
 *
 * All of a race's randomness comes from its seed, after the draws qualifying and the AI strategies
 * take from it (see raceDraws.ts), and each car's draws on each lap are picked by its grid slot
 * and the lap alone (`floatAtDraw`), so the same seed and actions always give the same race, and
 * changing one car's strategy never changes another car's luck.
 */
import type { RaceBalance } from './balance';
import { isFinishNear, isRaceFinished, lapsToSettledFinish } from './finish';
import type { LapOptions, WorkingRace } from './lap/lapRun';
import { advanceRacedLap } from './lap/racedLap';
import { advanceRedFlagLap } from './lap/redFlagLap';
import { advanceSafetyCarLap } from './lap/safetyCarLap';
import { planForWeather } from './lap/teamStops';
import type { RaceState } from './schema';

/**
 * The race after its next lap. Every running car may break down, with its failure chance per lap,
 * and otherwise laps in the tyre model's time with its lap noise, plus the pit loss if it pits and
 * `outLapLossInSeconds` on the lap after a stop. Cars on track then settle their places from the
 * front: a car has a chance of passing the car ahead that grows with how much quicker it would lap in
 * clean air without the lap noise, and falls with the gap it starts the lap with (see
 * `passChanceOf`); a car that does not pass is held up about `followingGapInSeconds` behind (see `followingGapOf`). Pitting cars
 * take no part in that and rejoin wherever their race time puts them, on their new compound from
 * the next lap. Throws once the race is over.
 *
 * With `overtaking.battles` in the balance, a circuit with overtaking spots settles traffic at each
 * of them instead (see `runBattleLap`), and the race records the lap's moves and each car's time at
 * each spot. There a move may end in contact instead (see contact.ts), which retires a car or costs
 * it time, unless the race has crashes off. A car that carries on may be damaged (see damage.ts), and
 * its team then weighs a stop as it reaches the pit entry on that lap. A crash or a breakdown may
 * bring out the safety car (see safetyCar.ts), and every team then weighs a stop as its car next
 * reaches the pit entry. In both cases the player's call for the lap comes first. A crash may also stop
 * the race (see redFlag.ts): every team then plans the rest of it, and the cars start again in the order
 * they were running. A driver at fault
 * for contact may get a penalty as the lap ends (see penalties.ts).
 *
 * Near the end of the race `options.finish` says when the winner takes the flag, and a car yet to start
 * the lap by then has finished its race (see finish.ts). Without it every running car runs the lap.
 */
export function stepLap(
  race: RaceState,
  balance: RaceBalance,
  options: LapOptions = {},
): RaceState {
  if (isRaceFinished(race)) throw new RangeError('The race is already over');
  const working: WorkingRace = { ...race, cars: race.cars.map((car) => ({ ...car })) };
  advanceLap(working, balance, options);
  return working;
}

/**
 * The race at the chequered flag, with no stops for decisions on the way: the last state `lapsToFlag`
 * gives. The state is copied once until the finish is near, not on every lap. A race already over comes
 * back as it was, copied.
 */
export function runToFlag(race: RaceState, balance: RaceBalance): RaceState {
  const working: WorkingRace = { ...race, cars: race.cars.map((car) => ({ ...car })) };
  while (!isRaceFinished(working) && !isFinishNear(working, balance)) advanceLap(working, balance);
  return lapsToFlag(working, balance).at(-1) ?? working;
}

/**
 * Every state of a race from this one to the chequered flag: the race as it is, then the race after
 * each lap still to run, each run as `stepLap` runs it, with the cars the winner has lapped finishing
 * on fewer (see finish.ts). Index i holds the race after i more laps. A race already over gives only
 * itself.
 */
export function lapsToFlag(race: RaceState, balance: RaceBalance): RaceState[] {
  const laps = lapsToSettledFinish(
    race,
    { raceOf: (state) => state, runLap: (state, finish) => stepLap(state, balance, { finish }) },
    balance,
  );
  return [race, ...laps];
}

/* Runs the next lap on a working copy, changing it in place, on track, behind the safety car or to a stoppage. */
function advanceLap(race: WorkingRace, balance: RaceBalance, options: LapOptions = {}): void {
  const lap = race.lapsCompleted + 1;
  /* One that a red flag takes over from stays until the race stops, for what it changed. */
  const isSafetyCarIn = race.safetyCar && lap > race.safetyCar.lastLap && !race.redFlag;
  if (isSafetyCarIn) race.safetyCar = undefined;
  planForWeather(race, lap, balance, options);
  if (race.redFlag) advanceRedFlagLap(race, race.redFlag, balance, options);
  else if (race.safetyCar) advanceSafetyCarLap(race, race.safetyCar, balance, options);
  else advanceRacedLap(race, balance, options);
}
