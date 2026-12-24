import react from '@vitejs/plugin-react';
import { defineConfig } from 'vite';

export default defineConfig({
  plugins: [react()],
  // The page lives under the Home Assistant Ingress prefix: relative URLs only. No data: URLs, the CSP is default-src 'self'.
  base: './',
  build: { assetsInlineLimit: 0, chunkSizeWarningLimit: 800 },
});
