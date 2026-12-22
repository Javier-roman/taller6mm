import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    coverage: {
      provider: 'v8',
      include: ['src/**/*.ts'],
      exclude: ['src/**/*.test.ts', 'src/engine/testkit.ts', 'src/oro/**', 'src/contract/fixtures.ts'],
      // docs/08 §2: ≥ 90 % en compat.
      thresholds: { lines: 90, statements: 90, functions: 90, branches: 80 },
    },
  },
});
