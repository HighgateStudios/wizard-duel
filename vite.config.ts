import { defineConfig } from 'vite';
import { resolve } from 'node:path';

export default defineConfig({
  server: {
    host: '0.0.0.0',
    port: 5173,
    strictPort: true, // the port is mapped through Compose, so never drift to another
    allowedHosts: ['.local', '.lan', '.home'],
    watch: { ignored: ['**/shots/**', '**/.cache/**'] },
  },
  build: {
    target: 'es2022',
    chunkSizeWarningLimit: 4000,
    rollupOptions: { input: { main: resolve(import.meta.dirname, 'index.html') } },
  },
});
