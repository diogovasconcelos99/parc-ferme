import { readFileSync } from 'node:fs';
import react from '@vitejs/plugin-react';
import type { Plugin } from 'vite';
import { defineConfig } from 'vitest/config';

/*
 * The site and the release zip are copies of the game, so they have to carry its license and the
 * notices of the packages bundled into it. The scripts built with --ssr are never published.
 */
function shipLicenses(): Plugin {
  return {
    name: 'ship-licenses',
    apply: (_config, { command, isSsrBuild }) => command === 'build' && !isSsrBuild,
    generateBundle() {
      for (const fileName of ['LICENSE', 'THIRD_PARTY_NOTICES.md']) {
        const source = readFileSync(new URL(fileName, import.meta.url));
        this.emitFile({ type: 'asset', fileName, source });
      }
    },
  };
}

export default defineConfig({
  plugins: [react(), shipLicenses()],
  build: {
    /*
     * SVGs stay as separate files: an inlined one becomes a data: URL, which the
     * Content-Security-Policy in public/_headers blocks. Other assets keep Vite's default limit.
     */
    assetsInlineLimit: (filePath) => (filePath.endsWith('.svg') ? false : undefined),
  },
  test: {
    environment: 'node',
    /* Every test starts with empty mock call records, so a call check never sees another test. */
    clearMocks: true,
    /*
     * Unit tests sit next to their code. The simulation tests in tests/ run whole races and
     * seasons and take much longer, so CI runs the two as separate jobs. `npm test` runs both.
     */
    projects: [
      {
        extends: true,
        test: { name: 'unit', include: ['engine/**/*.test.ts', 'ui/**/*.test.{ts,tsx}'] },
      },
      { extends: true, test: { name: 'simulation', include: ['tests/**/*.test.ts'] } },
    ],
  },
});
