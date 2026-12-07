import react from '@vitejs/plugin-react';
import { defineConfig } from 'vite';

// In dev the API is proxied: the back-office and /api share one origin (cookies SameSite=Strict).
export default defineConfig({
  plugins: [react()],
  server: {
    port: 5173,
    proxy: { '/api': { target: 'http://localhost:4000', changeOrigin: false } },
  },
});
