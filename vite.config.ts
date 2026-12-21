import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

// https://vitejs.dev/config/
// Base path: production builds target the GitHub Pages project site
// (https://iant89.github.io/fsm-architect/); the dev server stays at root
// for the Arena preview. For a custom-domain root deploy, build with
// base '/' here (the Pages workflow in .github/workflows/pages.yml).
export default defineConfig(({ mode }) => ({
  base: mode === 'production' ? '/fsm-architect/' : '/',
  plugins: [react()],
  server: {
    host: '0.0.0.0',
    port: 5173,
    allowedHosts: true,
  },
  preview: {
    host: '0.0.0.0',
    port: 4173,
  },
  test: {
    environment: 'node',
    include: ['src/**/*.test.ts'],
  },
}));
