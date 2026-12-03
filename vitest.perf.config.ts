import { defineConfig } from 'vitest/config';

/** Benchmarks and long-running scenarios: `npm run perf` (not part of `npm test`). */
export default defineConfig({
  test: {
    environment: 'node',
    include: ['src/**/*.perf.ts', 'src/**/*.perf.mjs'],
    testTimeout: 1_800_000,
    hookTimeout: 1_800_000,
    reporters: ['verbose'],
  },
});
