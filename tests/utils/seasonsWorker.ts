/** Worker thread: simulates some of the balance test's seasons and sends their summary back. */
import { parentPort, workerData } from 'node:worker_threads';
import { loadSeedWorld } from '../../engine';
import { summarise } from '../../scripts/stats';

export interface SeasonsToRun {
  readonly seasons: number;
  readonly firstSeed: number;
}

const { seasons, firstSeed } = workerData as SeasonsToRun;
parentPort?.postMessage(summarise(loadSeedWorld(), seasons, firstSeed));
