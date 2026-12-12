import { build } from 'vite';
await build({
  configFile: 'vite.main.config.mts',
  define: {
    MAIN_WINDOW_VITE_DEV_SERVER_URL: 'undefined',
    MAIN_WINDOW_VITE_NAME: JSON.stringify('main_window'),
  },
  build: {
    outDir: '.vite/e2e/build',
    emptyOutDir: true,
    lib: { entry: 'src/main.ts', formats: ['cjs'], fileName: () => 'main.cjs' },
    rollupOptions: {
      external: ['electron', 'electron-squirrel-startup', /^node:/],
    },
  },
});
await build({
  configFile: 'vite.preload.config.mts',
  build: {
    outDir: '.vite/e2e/build',
    emptyOutDir: false,
    lib: {
      entry: 'src/preload.ts',
      formats: ['cjs'],
      fileName: () => 'preload.cjs',
    },
    rollupOptions: {
      external: ['electron', 'electron-squirrel-startup', /^node:/],
    },
  },
});
await build({
  configFile: 'vite.renderer.config.mts',
  base: './',
  build: { outDir: '.vite/e2e/renderer/main_window', emptyOutDir: true },
});
