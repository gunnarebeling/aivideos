import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    environment: 'node',
    globals: true,
    timeout: 60000, // Video processing can take time
    hookTimeout: 60000, // Setup hooks need time for video generation
    setupFiles: ['./tests/setup.ts'],
    include: ['tests/**/*.test.ts'],
    exclude: ['node_modules', 'dist'],
    pool: 'forks', // Run tests in separate processes to avoid conflicts
    poolOptions: {
      forks: {
        singleFork: true // Run all tests sequentially in a single process
      }
    }
  },
  resolve: {
    alias: {
      '@': './src'
    }
  }
});