import { defineConfig } from 'vitest/config';
export default defineConfig({
  test: {
    env: {
      NODE_ENV: 'test',
      DATABASE_URL: process.env.TEST_DATABASE_URL ?? 'postgres://pagehero:pagehero@localhost:5432/pagehero_test',
      META_MODE: 'mock',
      STORAGE_DIR: './storage-test',
      SEND_RATE_PER_SECOND: '1000',
    },
    globalSetup: './test/globalSetup.ts',
    fileParallelism: false,
    testTimeout: 20000,
    hookTimeout: 30000,
  },
});
