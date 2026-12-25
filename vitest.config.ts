import { defineConfig } from 'vitest/config';

// The procedural campus tests build large meshes synchronously. With an
// unbounded worker pool the CPU contention pushes them past Vitest's 5s
// default even though every file passes on its own. Two workers and a
// generous ceiling keep the full suite deterministic on modest machines.
export default defineConfig({
  test: {
    maxWorkers: 2,
    testTimeout: 20000,
  },
});
