import react from '@vitejs/plugin-react';
import { defineConfig } from 'vitest/config';

export default defineConfig({
  plugins: [react()],
  build: {
    /*
     * SVGs stay as separate files: an inlined one becomes a data: URL, which the
     * Content-Security-Policy in public/_headers blocks. Other assets keep Vite's default limit.
     */
    assetsInlineLimit: (filePath) => (filePath.endsWith('.svg') ? false : undefined),
  },
  test: {
    environment: 'node',
    include: ['engine/**/*.test.ts', 'ui/**/*.test.{ts,tsx}', 'tests/**/*.test.ts'],
    /* Every test starts with empty mock call records, so a call check never sees another test. */
    clearMocks: true,
  },
});
