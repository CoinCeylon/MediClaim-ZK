import { defineConfig } from 'vite';
import path from 'node:path';
import react from '@vitejs/plugin-react';
import wasm from 'vite-plugin-wasm';
import tailwindcss from '@tailwindcss/vite';
import { nodePolyfills } from 'vite-plugin-node-polyfills';

// https://vite.dev/config/
export default defineConfig({
  cacheDir: './.vite',
  build: {
    target: 'esnext',
    minify: false,
  },
  server: {
    fs: {
      allow: [path.resolve(import.meta.dirname, '..')],
    },
  },
  plugins: [
    react(),
    tailwindcss(),
    nodePolyfills({
      globals: {
        Buffer: true,
        global: true,
        process: true,
      },
    }),
    wasm(),
  ],
  define: {
    'process.version': JSON.stringify('v20.0.0'),
    'process.env': {},
  },
  resolve: {
    extensions: ['.mjs', '.js', '.ts', '.jsx', '.tsx', '.json', '.wasm'],
    mainFields: ['browser', 'module', 'main'],
    alias: {
      '@': '/src',
      '@midnight-contract': path.resolve(import.meta.dirname, '../contracts/midnight/managed/claim_verifier'),
      '@midnight-ntwrk/compact-runtime': path.resolve(
        import.meta.dirname,
        'node_modules/@midnight-ntwrk/compact-runtime',
      ),
    },
    dedupe: ['react', 'react-dom'],
  },
});
