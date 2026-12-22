import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

export default defineConfig({
  root: 'web',
  plugins: [react()],
  build: { outDir: '../dist', emptyOutDir: true, chunkSizeWarningLimit: 1600 },
  server: { port: 5174, host: '127.0.0.1', proxy: { '/api': 'http://127.0.0.1:8788' } },
});
