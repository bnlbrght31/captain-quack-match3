import { defineConfig } from 'vitest/config';

// Separate config so `npm test` never runs the (slow) level calibration.
export default defineConfig({
  test: {
    include: ['tools/calibrate.ts'],
    environment: 'node',
    reporters: ['default'],
  },
});
