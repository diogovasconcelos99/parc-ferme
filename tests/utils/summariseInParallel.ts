/**
 * Runs `summarise` on many seasons in worker threads. Vitest runs the engine a good deal slower than
 * its built code, and only on one core per test file, so this builds it first and shares the seasons
 * out.
 */
import { fileURLToPath } from 'node:url';
import { Worker } from 'node:worker_threads';
import { build, type Rollup } from 'vite';
import type { Summary } from '../../scripts/stats';
import type { SeasonsToRun } from './seasonsWorker';

/**
 * The summaries of `parts` runs of `seasonsPerPart` seasons each, on consecutive season seeds from 0
 * on: between them, the same seasons as one run of them all.
 */
export async function summariseInParallel(
  parts: number,
  seasonsPerPart: number,
): Promise<Summary[]> {
  const code = await workerCode();
  return Promise.all(
    Array.from({ length: parts }, (_, part) =>
      summaryFrom(code, { seasons: seasonsPerPart, firstSeed: part * seasonsPerPart }),
    ),
  );
}

/* The worker and all it imports as one script, kept in memory: CommonJS, as `eval` expects. */
async function workerCode(): Promise<string> {
  const result = (await build({
    configFile: false,
    publicDir: false,
    logLevel: 'warn',
    ssr: { noExternal: true },
    build: {
      ssr: fileURLToPath(new URL('./seasonsWorker.ts', import.meta.url)),
      write: false,
      rollupOptions: { output: { format: 'cjs' } },
    },
  })) as Rollup.RollupOutput;
  return result.output[0].code;
}

function summaryFrom(code: string, seasonsToRun: SeasonsToRun): Promise<Summary> {
  return new Promise((resolve, reject) => {
    const worker = new Worker(code, { eval: true, workerData: seasonsToRun });
    worker.on('message', resolve);
    worker.on('error', reject);
    /* After a message this changes nothing: the promise is settled. */
    worker.on('exit', (exitCode) =>
      reject(new Error(`A worker ended with code ${exitCode} and no summary`)),
    );
  });
}
