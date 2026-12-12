import { defineConfig } from 'vitest/config';

export default defineConfig({
  // Relative base so the build works from a GitHub Pages sub-path (milestone 7).
  base: './',
  test: {
    include: ['src/**/*.test.ts'],
    environment: 'node',
  },
});
