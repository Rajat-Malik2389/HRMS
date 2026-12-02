import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    environment: 'node',
    include: ['tests/**/*.test.ts'],
    // Integration tests share one database, so run files one after another.
    fileParallelism: false,
    testTimeout: 20000,
    // Safe defaults so `src/config/env.ts` validates in tests.
    // The real database for integration tests comes from MONGODB_TEST_URI.
    env: {
      NODE_ENV: 'test',
      MONGODB_URI: process.env.MONGODB_TEST_URI ?? 'mongodb://127.0.0.1:27017/hrms_test',
      JWT_ACCESS_SECRET: 'test-access-secret-that-is-long-enough-123',
      JWT_REFRESH_SECRET: 'test-refresh-secret-that-is-long-enough-456',
      CLIENT_URL: 'http://localhost:5173',
    },
  },
});
