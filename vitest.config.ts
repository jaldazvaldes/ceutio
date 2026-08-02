import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    environment: 'node',
    include: ['tests/unit/**/*.test.ts', 'tests/simulation/**/*.test.ts'],
    coverage: {
      reporter: ['text', 'html'],
    },
  },
});

