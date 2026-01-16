import { defineConfig } from 'vitest/config';
import path from 'path';

export default defineConfig({
  test: {
    globals: true,
    environment: 'node',
    alias: {
      '@tinylunar': path.resolve(__dirname, './dist/index.js'),
    },
    include: ['tests/**/*.test.ts'],
  },
});
