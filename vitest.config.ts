import { defineConfig } from 'vitest/config';
import path from 'path';

export default defineConfig({
  test: {
    globals: true,
    environment: 'node',
    alias: {
      // 开发模式：将 @tinylunar 指向源码入口
      '@tinylunar': path.resolve(__dirname, './src/index.ts'),
    },
    include: ['tests/**/*.test.ts'],
  },
});
