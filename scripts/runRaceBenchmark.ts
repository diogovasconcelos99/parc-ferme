/**
 * Usage: npm run bench:race -- [--races 23000 | --seasons 300] [--runs 10]
 *
 * Times the race state (see raceSimulationExecTimes.ts) and projects what 10,000 seasons of the seed
 * calendar would take, against the budget of 750 µs a race. With --seasons, times that many whole
 * seasons instead (qualifying, the AI strategies and the race of every round) and projects the
 * same 10,000 seasons from them.
 *
 * With --runs, does all of that as many times, one after another, and gives the average, the median
 * and the standard deviation of the runs. Each run is a process of its own, as how fast one goes
 * depends on how the JavaScript engine happens to optimise it.
 */
import { fork } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { parseArgs } from 'node:util';
import { average, loadSeedWorld, standardDeviation, type World } from '../engine';
import { raceSimulationExecTimes, seasonSimulationExecTimes } from './raceSimulationExecTimes';
import { median } from './stats';

const BUDGET_IN_MICROSECONDS_PER_RACE = 750;
const BALANCE_RUN_SEASONS = 10_000;

const { values } = parseArgs({
  options: {
    races: { type: 'string', default: '23000' },
    seasons: { type: 'string' },
    runs: { type: 'string', default: '1' },
  },
});
const races = positiveInteger(values.races, '--races');
const seasons =
  values.seasons === undefined ? undefined : positiveInteger(values.seasons, '--seasons');
const runs = positiveInteger(values.runs, '--runs');

if (runs > 1) {
  await benchRepeatedly(runs);
} else {
  const world = loadSeedWorld();
  const microseconds =
    seasons === undefined ? benchRaces(races, world) : benchSeasons(seasons, world);
  /* Only a run started by `benchRepeatedly` has anyone to tell. */
  process.send?.(microseconds);
}

async function benchRepeatedly(runCount: number) {
  const unit = seasons === undefined ? 'a race' : 'a race weekend';
  const timesInMicroseconds: number[] = [];
  for (let run = 1; run <= runCount; run++) {
    const microseconds = await benchInItsOwnProcess();
    timesInMicroseconds.push(microseconds);
    console.log(`Run ${run} of ${runCount}: ${microseconds.toFixed(0)} µs ${unit}`);
  }

  const figures = [
    ['Average', average(timesInMicroseconds)],
    ['Median', median(timesInMicroseconds)],
    ['Standard deviation', standardDeviation(timesInMicroseconds)],
    ['Fastest', Math.min(...timesInMicroseconds)],
    ['Slowest', Math.max(...timesInMicroseconds)],
  ] as const;
  const budget = seasons === undefined ? ` (budget ${BUDGET_IN_MICROSECONDS_PER_RACE})` : '';
  console.log(`\n${runCount} runs, in µs ${unit}${budget}`);
  for (const [label, microseconds] of figures) {
    console.log(`${label.padEnd(20)}${microseconds.toFixed(0).padStart(6)}`);
  }
}

/* One run of this script with the same races or seasons: the microseconds it measured. */
function benchInItsOwnProcess(): Promise<number> {
  const size = seasons === undefined ? ['--races', String(races)] : ['--seasons', String(seasons)];
  return new Promise((resolve, reject) => {
    const run = fork(fileURLToPath(import.meta.url), size, {
      stdio: ['ignore', 'ignore', 'inherit', 'ipc'],
    });
    run.on('message', (microseconds) => resolve(Number(microseconds)));
    run.on('error', reject);
    /* After a message this changes nothing: the promise is settled. */
    run.on('exit', (code) => reject(new Error(`A run ended with code ${code} and no time`)));
  });
}

/* Gives the microseconds a race took. */
function benchRaces(raceCount: number, world: World): number {
  /* A short run first, so the timed one runs on optimised code. */
  raceSimulationExecTimes(Math.min(raceCount, 500), world);
  const { carLaps, milliseconds, microsecondsPerRace } = raceSimulationExecTimes(raceCount, world);
  const balanceRunSeconds =
    (microsecondsPerRace * world.circuits.length * BALANCE_RUN_SEASONS) / 1_000_000;

  console.log(`${raceCount} races, ${carLaps} car laps in ${(milliseconds / 1000).toFixed(1)} s`);
  console.log(
    `${microsecondsPerRace.toFixed(0)} µs a race (budget ${BUDGET_IN_MICROSECONDS_PER_RACE}), ` +
      `${((milliseconds * 1_000_000) / carLaps).toFixed(0)} ns a car lap`,
  );
  console.log(
    `${BALANCE_RUN_SEASONS} seasons of ${world.circuits.length} races: about ${balanceRunSeconds.toFixed(0)} s`,
  );
  return microsecondsPerRace;
}

/* Gives the microseconds a race weekend took. */
function benchSeasons(seasonCount: number, world: World): number {
  /* A short run first, so the timed one runs on optimised code, on seeds of its own. */
  seasonSimulationExecTimes(Math.min(seasonCount, 20), world, 1_000_000);
  const { milliseconds, millisecondsPerSeason, microsecondsPerWeekend } = seasonSimulationExecTimes(
    seasonCount,
    world,
  );
  const balanceRunSeconds = (millisecondsPerSeason * BALANCE_RUN_SEASONS) / 1000;

  console.log(`${seasonCount} seasons in ${(milliseconds / 1000).toFixed(1)} s`);
  console.log(
    `${millisecondsPerSeason.toFixed(2)} ms a season, ` +
      `${microsecondsPerWeekend.toFixed(0)} µs a race weekend (qualifying, strategies and race)`,
  );
  console.log(`${BALANCE_RUN_SEASONS} seasons: about ${balanceRunSeconds.toFixed(0)} s`);
  return microsecondsPerWeekend;
}

function positiveInteger(value: string | undefined, flag: string): number {
  const number = Number(value);
  if (!Number.isInteger(number) || number < 1) {
    throw new RangeError(`${flag} must be a positive integer`);
  }
  return number;
}
