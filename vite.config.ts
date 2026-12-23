import { defineConfig } from 'vite';
import { resolve } from 'node:path';
import { matches } from './server/dev.ts';

export default defineConfig({
  plugins: [matches()],
  server: {
    host: '0.0.0.0',
    port: 5173,
    strictPort: true, // the port is mapped through Compose, so never drift to another
    allowedHosts: ['.local', '.lan', '.home'],
    watch: { ignored: ['**/shots/**', '**/.cache/**'] },
  },
  // Found up front, so a fresh clone does not reload the page halfway through its first load
  optimizeDeps: { include: ['three', 'three/examples/jsm/geometries/ConvexGeometry.js', 'three/examples/jsm/libs/meshopt_decoder.module.js', 'three/examples/jsm/loaders/GLTFLoader.js', 'three/examples/jsm/math/ConvexHull.js', 'three/examples/jsm/utils/BufferGeometryUtils.js', '@dimforge/rapier3d-compat'] },
  build: {
    target: 'es2022',
    chunkSizeWarningLimit: 7000,
    rollupOptions: { input: { main: resolve(import.meta.dirname, 'index.html') } },
  },
});
