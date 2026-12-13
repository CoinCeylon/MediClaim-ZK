import { defineConfig } from 'vitest/config';
import path from 'node:path';

export default defineConfig({
  test: {
    environment: 'node',
    include: ['tests/**/*.test.ts'],
  },
  resolve: {
    alias: {
      '@': '/src',
      '@midnight-contract': path.resolve(import.meta.dirname, '../contracts/midnight/managed/claim_verifier'),
      '@midnight-ntwrk/compact-runtime': path.resolve(
        import.meta.dirname,
        'node_modules/@midnight-ntwrk/compact-runtime',
      ),
    },
  },
});
