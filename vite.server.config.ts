// Bundles the match server into one file with everything it needs, so the shared container gets no source and no packages.
import { defineConfig } from 'vite';

export default defineConfig({
  ssr: { noExternal: true, target: 'node' },
  build: { ssr: 'server/main.ts', outDir: 'dist-server', target: 'node24', copyPublicDir: false, emptyOutDir: true, rollupOptions: { output: { entryFileNames: 'main.mjs', codeSplitting: false } } },
});
