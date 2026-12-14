import { defineConfig } from 'tsup';

export default defineConfig({
  entry: ['src/index.ts'],
  format: ['cjs', 'esm'],
  dts: true,
  sourcemap: false,
  clean: true,
  minify: true,
  // esbuild already tree-shakes; the extra Rollup pass would strip the "use client" banner.
  treeshake: false,
  // Bundling strips per-file "use client" directives; re-add one so the
  // package works in React Server Components apps (Next.js App Router).
  banner: { js: '"use client";' },
  external: [
    'react',
    'react-dom',
    '@tanstack/react-virtual',
  ],
});
