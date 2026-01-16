import { defineConfig } from 'tsup';

export default defineConfig({
  entry: ['src/index.ts'],
  format: ['esm', 'cjs'],
  dts: true,
  minify: true,
  clean: true,
  splitting: false,
  treeshake: true,
  noExternal: ['fflate'],
  sourcemap: false,

  // 1. 显式设置平台为中性，不偏向 Node 也不偏向 Browser
  // 这会阻止 esbuild 自动注入 Node.js 的内置模块引用
  platform: 'neutral',
  shims: false,
  target: 'esnext',
});
